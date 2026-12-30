# PathaRaksha AI (पथरक्षा) — Pothole Detection & Driver Alert System

A production-ready, **100% free-API**, zero-false-positive pothole detection and driver alert platform supporting:
1. **Native Mobile App (React Native / Expo)** using the smartphone's built-in 50Hz accelerometer, gyroscope, and GPS.
2. **Web App (React + Vite + Tailwind + React-Leaflet) + IoT Hardware** pairing with an **ESP32** or **ESP-12E NodeMCU (ESP8266)** + MPU6050 and optional NEO-6M hardware GPS (or using the browser's built-in Geolocation API).

### Free External Services Only
- **Maps:** OpenStreetMap tiles via Leaflet / React-Leaflet (and WebView Leaflet on mobile — zero Google Maps API key required)
- **Routing & Geocoding:** OSRM public demo server (`router.project-osrm.org`) + OSM Nominatim
- **Voice Alerts:** Browser Web Speech API & `expo-speech`
- **Database:** Supabase Free Tier (PostgreSQL + PostGIS) — with built-in in-memory demo fallback for instant local testing.

---

## Monorepo Structure

```
pot_hole_detection/
├── database/
│   └── schema.sql            # Supabase PostgreSQL + PostGIS schema, RLS, RPCs
├── server/                   # ONE Unified Python FastAPI Server (REST + WebSocket + ML + Firmware Generator)
│   ├── app/
│   │   ├── config.py
│   │   ├── geo.py            # Haversine distance & bearing helpers
│   │   ├── ws.py             # WebSocket hub + ESP device_token GPS pairing
│   │   ├── features.py       # Speed gate, gravity removal, Butterworth HPF, 20 kinematic features
│   │   ├── synthetic_data.py # Realistic 50Hz waveform generator (4 classes)
│   │   ├── model_manager.py  # RandomForest prediction, hot-reload, active learning retrain
│   │   ├── pothole_store.py  # Supabase PostGIS RPCs + in-memory demo fallback
│   │   ├── firmware_generator.py # Dynamic ESP32 / NodeMCU .ino generator
│   │   └── main.py           # Unified FastAPI app (all /api/*, /ws, /predict, /retrain)
│   ├── bootstrap_model.py
│   ├── model.joblib
│   └── requirements.txt
├── web/                      # React + Vite + Tailwind + React-Leaflet web dashboard
└── mobile/                   # Expo React Native mobile app
```

---

## 1. Database Setup (Supabase PostgreSQL + PostGIS)
1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query** and run [`database/schema.sql`](database/schema.sql).
3. Copy your project keys into `server/.env` (or Render environment variables).

---

## 2. Run the Unified FastAPI Server Locally (`/server`)

```powershell
cd server
cp .env.example .env
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 5000 --reload
```

Verify:
- Health: `GET http://localhost:5000/api/health`
- Interactive API docs (Swagger UI): `http://localhost:5000/docs`
- WebSocket stream: `ws://localhost:5000/ws`

---

## 3. Deploy on Render (1 Single Free Service!)

Because the backend and ML classifier are merged into a single Python FastAPI app in `/server`, Render only needs **one** lightweight container (`python:3.11-slim`):

1. Push to GitHub (`https://github.com/hitteshkharyal/Pot_hole.git`).
2. On [render.com](https://render.com), click **New → Blueprint** (or **New → Web Service → Docker** using `./Dockerfile`).
   - *(You can also deploy natively as a Python Web Service with Root Directory `server`, Build `pip install -r requirements.txt`, Start `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.)*
3. Set your environment variables in Render:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (full unmasked secret key)
   - `SUPABASE_JWKS_URL`
4. Verify at `https://<your-service>.onrender.com/api/health`.
5. Point `VITE_API_BASE_URL` (web), `EXPO_PUBLIC_API_BASE_URL` (mobile), and `api_base_url` (ESP32/NodeMCU firmware) to that Render URL.

---

## 4. Run React Web App (`/web`)

```powershell
cd web
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`.

---

## 5. Run Expo React Native Mobile App (`/mobile`)

```powershell
cd mobile
cp .env.example .env
# Set EXPO_PUBLIC_API_BASE_URL to your Render URL or local LAN IP (e.g. http://192.168.1.42:5000)
npm install
npx expo start
```

Scan the QR code with **Expo Go** on Android or iOS.
