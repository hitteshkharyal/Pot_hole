const crypto = require("crypto");
const { supabase, useSupabase } = require("../supabaseClient");
const config = require("../config");
const { haversineMeters, bearingDegrees } = require("../geo");

// ============================================================================
// Seeded in-memory fallback (used ONLY when Supabase credentials aren't set)
// ============================================================================
const mem = {
  potholes: [
    {
      id: "11111111-1111-4111-8111-111111111101",
      latitude: 28.6139,
      longitude: 77.2090,
      severity: "high",
      confidence_score: 0.94,
      status: "active",
      source: "esp32",
      confirm_count: 4,
      smooth_pass_count: 0,
      fake_votes: 0,
      reported_by: null,
      last_verified_at: new Date().toISOString(),
      created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
    },
    {
      id: "11111111-1111-4111-8111-111111111102",
      latitude: 28.6152,
      longitude: 77.2112,
      severity: "medium",
      confidence_score: 0.86,
      status: "active",
      source: "mobile_mpu",
      confirm_count: 2,
      smooth_pass_count: 1,
      fake_votes: 0,
      reported_by: null,
      last_verified_at: new Date().toISOString(),
      created_at: new Date(Date.now() - 86400000).toISOString(),
    },
    {
      id: "11111111-1111-4111-8111-111111111103",
      latitude: 28.6126,
      longitude: 77.2072,
      severity: "low",
      confidence_score: 0.72,
      status: "active",
      source: "nodemcu",
      confirm_count: 1,
      smooth_pass_count: 2,
      fake_votes: 1,
      reported_by: null,
      last_verified_at: new Date().toISOString(),
      created_at: new Date(Date.now() - 3600000 * 10).toISOString(),
    },
  ],
  sensorSamples: [],
  removalRequests: [
    {
      id: "22222222-2222-4222-8222-222222222201",
      pothole_id: "11111111-1111-4111-8111-111111111103",
      requested_by: null,
      reason: "fake",
      status: "pending",
      admin_note: "Possible expansion joint rather than pothole",
      created_at: new Date(Date.now() - 3600000 * 2).toISOString(),
    },
  ],
  newFeedbackSinceRetrain: 0,
};

function mapPredictedLabelToDb(label) {
  if (label === "pothole") return "pothole";
  if (label === "speed_bump") return "speed_bump";
  if (label === "normal_road" || label === "normal") return "normal";
  return "noise";
}

function normalizeSource(source) {
  const s = String(source || "").toLowerCase();
  if (["mobile_mpu", "esp32", "nodemcu", "manual_pin"].includes(s)) return s;
  if (s.includes("esp32")) return "esp32";
  if (s.includes("nodemcu") || s.includes("8266")) return "nodemcu";
  if (s.includes("manual")) return "manual_pin";
  return "mobile_mpu";
}

async function listPotholes({ status = "active" } = {}) {
  if (useSupabase) {
    let query = supabase
      .from("potholes")
      .select(
        "id,latitude,longitude,severity,confidence_score,status,source,confirm_count,smooth_pass_count,fake_votes,reported_by,last_verified_at,created_at"
      )
      .order("created_at", { ascending: false });
    if (status && status !== "all") {
      query = query.eq("status", status);
    }
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  return mem.potholes
    .filter((p) => (status && status !== "all" ? p.status === status : true))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

async function getPotholeById(id) {
  if (useSupabase) {
    const { data, error } = await supabase
      .from("potholes")
      .select(
        "id,latitude,longitude,severity,confidence_score,status,source,confirm_count,smooth_pass_count,fake_votes,reported_by,last_verified_at,created_at"
      )
      .eq("id", id)
      .single();
    if (error) return null;
    return data;
  }
  return mem.potholes.find((p) => p.id === id) || null;
}

async function getPotholesAhead(userLat, userLng, radiusMeters = 80) {
  if (useSupabase) {
    const { data, error } = await supabase.rpc("get_potholes_ahead", {
      user_lat: Number(userLat),
      user_lng: Number(userLng),
      radius_meters: Math.round(Number(radiusMeters)),
    });
    if (error) throw error;
    return data || [];
  }

  return mem.potholes
    .filter((p) => p.status === "active")
    .map((p) => ({
      ...p,
      distance_meters: haversineMeters(userLat, userLng, p.latitude, p.longitude),
      bearing_degrees: bearingDegrees(userLat, userLng, p.latitude, p.longitude),
    }))
    .filter((p) => p.distance_meters <= radiusMeters)
    .sort((a, b) => a.distance_meters - b.distance_meters);
}

async function findNearbyPothole(lat, lng, clusterRadius = config.clusterRadiusMeters) {
  if (useSupabase) {
    const { data, error } = await supabase.rpc("find_nearby_pothole", {
      lat: Number(lat),
      lng: Number(lng),
      cluster_radius: Math.round(Number(clusterRadius)),
    });
    if (error) throw error;
    return data && data.length > 0 ? data[0] : null;
  }

  let best = null;
  for (const p of mem.potholes) {
    if (p.status !== "active") continue;
    const dist = haversineMeters(lat, lng, p.latitude, p.longitude);
    if (dist <= clusterRadius && (!best || dist < best.distance_meters)) {
      best = { ...p, distance_meters: dist };
    }
  }
  return best;
}

async function createPothole({
  latitude,
  longitude,
  severity = "medium",
  confidence_score = 0.8,
  source = "mobile_mpu",
  reported_by = null,
}) {
  const payload = {
    latitude: Number(latitude),
    longitude: Number(longitude),
    severity,
    confidence_score: Math.max(0, Math.min(1, Number(confidence_score))),
    status: "active",
    source: normalizeSource(source),
    confirm_count: 1,
    smooth_pass_count: 0,
    fake_votes: 0,
    reported_by: reported_by || null,
    last_verified_at: new Date().toISOString(),
  };

  if (useSupabase) {
    const { data, error } = await supabase
      .from("potholes")
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const created = {
    id: crypto.randomUUID(),
    ...payload,
    created_at: new Date().toISOString(),
  };
  mem.potholes.unshift(created);
  return created;
}

async function updatePothole(id, patch) {
  if (useSupabase) {
    const { data, error } = await supabase
      .from("potholes")
      .update(patch)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const idx = mem.potholes.findIndex((p) => p.id === id);
  if (idx === -1) return null;
  mem.potholes[idx] = { ...mem.potholes[idx], ...patch };
  return mem.potholes[idx];
}

async function deletePothole(id) {
  if (useSupabase) {
    const { error } = await supabase.from("potholes").delete().eq("id", id);
    if (error) throw error;
    return true;
  }
  const idx = mem.potholes.findIndex((p) => p.id === id);
  if (idx === -1) return false;
  mem.potholes.splice(idx, 1);
  return true;
}

async function insertSensorSample({
  pothole_id = null,
  device_type = "unknown",
  speed_kmh = 0,
  raw_window_json = [],
  extracted_features = {},
  predicted_label = "normal",
  user_verified_label = null,
}) {
  const row = {
    pothole_id,
    device_type,
    speed_kmh: Number(speed_kmh || 0),
    raw_window_json,
    extracted_features,
    predicted_label: mapPredictedLabelToDb(predicted_label),
    user_verified_label,
    used_for_training: false,
  };

  if (useSupabase) {
    const { data, error } = await supabase
      .from("sensor_samples")
      .insert(row)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const created = {
    id: crypto.randomUUID(),
    ...row,
    created_at: new Date().toISOString(),
  };
  mem.sensorSamples.push(created);
  return created;
}

async function markSamplesVerifiedByPothole(potholeId, verifiedLabel) {
  if (useSupabase) {
    const { data, error } = await supabase
      .from("sensor_samples")
      .update({ user_verified_label: verifiedLabel, used_for_training: false })
      .eq("pothole_id", potholeId)
      .select("id");
    if (error) throw error;
    return (data || []).length;
  }

  let updated = 0;
  for (const s of mem.sensorSamples) {
    if (s.pothole_id === potholeId) {
      s.user_verified_label = verifiedLabel;
      s.used_for_training = false;
      updated++;
    }
  }
  mem.newFeedbackSinceRetrain += Math.max(1, updated);
  return updated;
}

async function getPendingFeedbackCount() {
  if (useSupabase) {
    const { count, error } = await supabase
      .from("sensor_samples")
      .select("id", { count: "exact", head: true })
      .not("user_verified_label", "is", null)
      .eq("used_for_training", false);
    if (error) return 0;
    return count || 0;
  }
  return mem.newFeedbackSinceRetrain;
}

async function getFeedbackStats() {
  if (useSupabase) {
    const { count: verifiedTotal } = await supabase
      .from("sensor_samples")
      .select("id", { count: "exact", head: true })
      .not("user_verified_label", "is", null);

    const { count: fakeTotal } = await supabase
      .from("sensor_samples")
      .select("id", { count: "exact", head: true })
      .eq("user_verified_label", "fake");

    const { count: pendingRetrain } = await supabase
      .from("sensor_samples")
      .select("id", { count: "exact", head: true })
      .not("user_verified_label", "is", null)
      .eq("used_for_training", false);

    return {
      total_verified_samples: verifiedTotal || 0,
      fake_feedback_count: fakeTotal || 0,
      pending_retrain_samples: pendingRetrain || 0,
    };
  }

  const verified = mem.sensorSamples.filter((s) => s.user_verified_label);
  return {
    total_verified_samples: verified.length,
    fake_feedback_count: verified.filter((s) => s.user_verified_label === "fake").length,
    pending_retrain_samples: mem.newFeedbackSinceRetrain,
  };
}

function getInlineVerifiedSamples() {
  return mem.sensorSamples
    .filter((s) => s.user_verified_label)
    .map((s) => ({
      speed_kmh: s.speed_kmh,
      raw_window_json: s.raw_window_json,
      extracted_features: s.extracted_features,
      user_verified_label: s.user_verified_label,
    }));
}

function resetPendingRetrainCounter() {
  mem.newFeedbackSinceRetrain = 0;
  for (const s of mem.sensorSamples) {
    if (s.user_verified_label) s.used_for_training = true;
  }
}

async function createRemovalRequest({
  pothole_id,
  requested_by = null,
  reason = "fake",
  admin_note = null,
}) {
  const row = {
    pothole_id,
    requested_by: requested_by || null,
    reason,
    status: "pending",
    admin_note,
  };

  if (useSupabase) {
    const { data, error } = await supabase
      .from("removal_requests")
      .insert(row)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const created = {
    id: crypto.randomUUID(),
    ...row,
    created_at: new Date().toISOString(),
  };
  mem.removalRequests.unshift(created);
  return created;
}

async function listRemovalRequests({ status } = {}) {
  if (useSupabase) {
    let query = supabase
      .from("removal_requests")
      .select(
        "id,pothole_id,requested_by,reason,status,admin_note,created_at,potholes(id,latitude,longitude,severity,confidence_score,status,source,confirm_count,fake_votes)"
      )
      .order("created_at", { ascending: false });
    if (status && status !== "all") {
      query = query.eq("status", status);
    }
    const { data, error } = await query;
    if (error) throw error;
    return data || [];
  }

  return mem.removalRequests
    .filter((r) => (status && status !== "all" ? r.status === status : true))
    .map((r) => ({
      ...r,
      potholes: mem.potholes.find((p) => p.id === r.pothole_id) || null,
    }))
    .sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

async function updateRemovalRequest(id, patch) {
  if (useSupabase) {
    const { data, error } = await supabase
      .from("removal_requests")
      .update(patch)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  const idx = mem.removalRequests.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  mem.removalRequests[idx] = { ...mem.removalRequests[idx], ...patch };
  return mem.removalRequests[idx];
}

module.exports = {
  useSupabase,
  listPotholes,
  getPotholeById,
  getPotholesAhead,
  findNearbyPothole,
  createPothole,
  updatePothole,
  deletePothole,
  insertSensorSample,
  markSamplesVerifiedByPothole,
  getPendingFeedbackCount,
  getFeedbackStats,
  getInlineVerifiedSamples,
  resetPendingRetrainCounter,
  createRemovalRequest,
  listRemovalRequests,
  updateRemovalRequest,
};
