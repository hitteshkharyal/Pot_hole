-- ==============================================================================
-- Pothole Detection & Driver Alert System
-- Database Schema for Supabase (PostgreSQL 15+ with PostGIS)
-- ==============================================================================
-- Run this entire file in the Supabase SQL Editor (Project -> SQL Editor -> New Query)

-- 1. Extensions (installed in `extensions` schema so Supabase's public.rls_auto_enable
-- trigger does not fail on public.spatial_ref_sys ownership)
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS "pgcrypto" SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS "postgis" SCHEMA extensions;
SET search_path TO public, extensions;

-- ==============================================================================
-- 2. Custom Types (idempotent)
-- ==============================================================================
DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('driver', 'admin');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE pothole_severity AS ENUM ('low', 'medium', 'high');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE pothole_status AS ENUM ('active', 'repaired', 'fake', 'pending_review');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE pothole_source AS ENUM ('mobile_mpu', 'esp32', 'nodemcu', 'manual_pin');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE predicted_label_type AS ENUM ('pothole', 'speed_bump', 'normal', 'noise');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE verified_label_type AS ENUM ('pothole', 'fake');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE removal_reason AS ENUM ('filled', 'fake', 'duplicate');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
    CREATE TYPE removal_status AS ENUM ('pending', 'approved', 'rejected');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- ==============================================================================
-- 3. Tables
-- ==============================================================================

-- 3.1 Users profile table (linked to Supabase auth.users)
CREATE TABLE IF NOT EXISTS public.users (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    email TEXT UNIQUE NOT NULL,
    role user_role NOT NULL DEFAULT 'driver',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Automatically mirror new auth.users signups into public.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    INSERT INTO public.users (id, email, role)
    VALUES (NEW.id, COALESCE(NEW.email, ''), 'driver')
    ON CONFLICT (id) DO NOTHING;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 3.2 Potholes table
CREATE TABLE IF NOT EXISTS public.potholes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    location GEOGRAPHY(POINT, 4326) NOT NULL,
    latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
    longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
    severity pothole_severity NOT NULL DEFAULT 'medium',
    confidence_score DOUBLE PRECISION NOT NULL DEFAULT 0.5 CHECK (confidence_score >= 0.0 AND confidence_score <= 1.0),
    status pothole_status NOT NULL DEFAULT 'active',
    source pothole_source NOT NULL DEFAULT 'mobile_mpu',
    confirm_count INTEGER NOT NULL DEFAULT 1 CHECK (confirm_count >= 0),
    smooth_pass_count INTEGER NOT NULL DEFAULT 0 CHECK (smooth_pass_count >= 0),
    fake_votes INTEGER NOT NULL DEFAULT 0 CHECK (fake_votes >= 0),
    reported_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    last_verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Keep PostGIS location synced automatically from latitude & longitude
CREATE OR REPLACE FUNCTION public.sync_pothole_location()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, extensions
AS $$
BEGIN
    NEW.location := ST_SetSRID(ST_MakePoint(NEW.longitude, NEW.latitude), 4326)::geography;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_pothole_location ON public.potholes;
CREATE TRIGGER trg_sync_pothole_location
    BEFORE INSERT OR UPDATE OF latitude, longitude ON public.potholes
    FOR EACH ROW EXECUTE FUNCTION public.sync_pothole_location();

-- Spatial & operational indexes
CREATE INDEX IF NOT EXISTS idx_potholes_location_gist
    ON public.potholes USING GIST (location);
CREATE INDEX IF NOT EXISTS idx_potholes_status
    ON public.potholes (status);
CREATE INDEX IF NOT EXISTS idx_potholes_created_at
    ON public.potholes (created_at DESC);

-- 3.3 Sensor Samples (ML Training & Active Learning Store)
CREATE TABLE IF NOT EXISTS public.sensor_samples (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pothole_id UUID REFERENCES public.potholes(id) ON DELETE SET NULL,
    device_type TEXT NOT NULL,
    speed_kmh DOUBLE PRECISION NOT NULL CHECK (speed_kmh >= 0),
    raw_window_json JSONB NOT NULL,
    extracted_features JSONB,
    predicted_label predicted_label_type NOT NULL DEFAULT 'normal',
    user_verified_label verified_label_type DEFAULT NULL,
    used_for_training BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_sensor_samples_pothole_id
    ON public.sensor_samples (pothole_id);
CREATE INDEX IF NOT EXISTS idx_sensor_samples_active_learning
    ON public.sensor_samples (user_verified_label, used_for_training)
    WHERE user_verified_label IS NOT NULL;

-- 3.4 Removal Requests (User feedback & Admin moderation queue)
CREATE TABLE IF NOT EXISTS public.removal_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    pothole_id UUID NOT NULL REFERENCES public.potholes(id) ON DELETE CASCADE,
    requested_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
    reason removal_reason NOT NULL,
    status removal_status NOT NULL DEFAULT 'pending',
    admin_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_removal_requests_status
    ON public.removal_requests (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_removal_requests_pothole_id
    ON public.removal_requests (pothole_id);

-- ==============================================================================
-- 4. PostGIS RPC Functions
-- ==============================================================================

-- 4.1 Returns active potholes within radius_meters along with distance (m) and bearing (deg 0-360)
CREATE OR REPLACE FUNCTION public.get_potholes_ahead(
    user_lat DOUBLE PRECISION,
    user_lng DOUBLE PRECISION,
    radius_meters INTEGER DEFAULT 80
)
RETURNS TABLE (
    id UUID,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    severity pothole_severity,
    confidence_score DOUBLE PRECISION,
    status pothole_status,
    source pothole_source,
    confirm_count INTEGER,
    smooth_pass_count INTEGER,
    fake_votes INTEGER,
    last_verified_at TIMESTAMPTZ,
    distance_meters DOUBLE PRECISION,
    bearing_degrees DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
    SELECT
        p.id,
        p.latitude,
        p.longitude,
        p.severity,
        p.confidence_score,
        p.status,
        p.source,
        p.confirm_count,
        p.smooth_pass_count,
        p.fake_votes,
        p.last_verified_at,
        ST_Distance(
            p.location,
            ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography
        ) AS distance_meters,
        (
            MOD(
                (DEGREES(
                    ST_Azimuth(
                        ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
                        p.location
                    )
                ) + 360.0)::numeric,
                360.0
            )
        )::double precision AS bearing_degrees
    FROM public.potholes p
    WHERE p.status = 'active'
      AND ST_DWithin(
          p.location,
          ST_SetSRID(ST_MakePoint(user_lng, user_lat), 4326)::geography,
          radius_meters
      )
    ORDER BY distance_meters ASC;
$$;

-- 4.2 Finds nearest active pothole within cluster_radius meters for deduplication
CREATE OR REPLACE FUNCTION public.find_nearby_pothole(
    lat DOUBLE PRECISION,
    lng DOUBLE PRECISION,
    cluster_radius INTEGER DEFAULT 10
)
RETURNS TABLE (
    id UUID,
    latitude DOUBLE PRECISION,
    longitude DOUBLE PRECISION,
    severity pothole_severity,
    confidence_score DOUBLE PRECISION,
    confirm_count INTEGER,
    smooth_pass_count INTEGER,
    fake_votes INTEGER,
    distance_meters DOUBLE PRECISION
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
    SELECT
        p.id,
        p.latitude,
        p.longitude,
        p.severity,
        p.confidence_score,
        p.confirm_count,
        p.smooth_pass_count,
        p.fake_votes,
        ST_Distance(
            p.location,
            ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography
        ) AS distance_meters
    FROM public.potholes p
    WHERE p.status = 'active'
      AND ST_DWithin(
          p.location,
          ST_SetSRID(ST_MakePoint(lng, lat), 4326)::geography,
          cluster_radius
      )
    ORDER BY distance_meters ASC
    LIMIT 1;
$$;

-- ==============================================================================
-- 5. Row Level Security (RLS) Policies
-- ==============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.potholes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sensor_samples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.removal_requests ENABLE ROW LEVEL SECURITY;

-- Helper: check if current authenticated user is an admin
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.users
        WHERE id = auth.uid() AND role = 'admin'
    );
$$;

-- users policies
DROP POLICY IF EXISTS "Users can read own profile" ON public.users;
CREATE POLICY "Users can read own profile"
    ON public.users FOR SELECT
    USING (auth.uid() = id OR public.is_admin());

DROP POLICY IF EXISTS "Admins can update user roles" ON public.users;
CREATE POLICY "Admins can update user roles"
    ON public.users FOR UPDATE
    USING (public.is_admin());

-- potholes policies (public read of active potholes, authenticated/service inserts)
DROP POLICY IF EXISTS "Public can view active potholes" ON public.potholes;
CREATE POLICY "Public can view active potholes"
    ON public.potholes FOR SELECT
    USING (status = 'active' OR public.is_admin());

DROP POLICY IF EXISTS "Authenticated users can report potholes" ON public.potholes;
CREATE POLICY "Authenticated users can report potholes"
    ON public.potholes FOR INSERT
    WITH CHECK (auth.role() = 'authenticated' OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Admins can update potholes" ON public.potholes;
CREATE POLICY "Admins can update potholes"
    ON public.potholes FOR UPDATE
    USING (public.is_admin() OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Admins can delete potholes" ON public.potholes;
CREATE POLICY "Admins can delete potholes"
    ON public.potholes FOR DELETE
    USING (public.is_admin() OR auth.role() = 'service_role');

-- sensor_samples policies (backend service_role and admins)
DROP POLICY IF EXISTS "Admins and service role read sensor samples" ON public.sensor_samples;
CREATE POLICY "Admins and service role read sensor samples"
    ON public.sensor_samples FOR SELECT
    USING (public.is_admin() OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Service role or authenticated insert sensor samples" ON public.sensor_samples;
CREATE POLICY "Service role or authenticated insert sensor samples"
    ON public.sensor_samples FOR INSERT
    WITH CHECK (auth.role() = 'authenticated' OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Admins and service role update sensor samples" ON public.sensor_samples;
CREATE POLICY "Admins and service role update sensor samples"
    ON public.sensor_samples FOR UPDATE
    USING (public.is_admin() OR auth.role() = 'service_role');

-- removal_requests policies
DROP POLICY IF EXISTS "Users read own or admins read all removal requests" ON public.removal_requests;
CREATE POLICY "Users read own or admins read all removal requests"
    ON public.removal_requests FOR SELECT
    USING (requested_by = auth.uid() OR public.is_admin() OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Authenticated users create removal requests" ON public.removal_requests;
CREATE POLICY "Authenticated users create removal requests"
    ON public.removal_requests FOR INSERT
    WITH CHECK (auth.role() = 'authenticated' OR auth.role() = 'service_role');

DROP POLICY IF EXISTS "Admins update removal requests" ON public.removal_requests;
CREATE POLICY "Admins update removal requests"
    ON public.removal_requests FOR UPDATE
    USING (public.is_admin() OR auth.role() = 'service_role');

-- Grant execute permissions on RPC functions to anon/authenticated clients
GRANT EXECUTE ON FUNCTION public.get_potholes_ahead(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.find_nearby_pothole(DOUBLE PRECISION, DOUBLE PRECISION, INTEGER) TO anon, authenticated, service_role;
