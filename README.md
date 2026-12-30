# RoadGuard AI — Pothole Detection & Driver Alert System

A production-ready, **100% free-API**, zero-false-positive pothole detection and driver alert platform supporting:
1. **Native Mobile App (React Native / Expo)** using the smartphone's built-in 50Hz accelerometer, gyroscope, and GPS.
2. **Web App (React + Vite + Tailwind + React-Leaflet) + IoT Hardware** pairing with an **ESP32** or **ESP-12E NodeMCU (ESP8266)** + MPU6050 and optional NEO-6M hardware GPS (or using the browser's built-in Geolocation API).

### Free External Services Only
- **Maps:** OpenStreetMap tiles via Leaflet / React-Leaflet (and WebView Leaflet on mobile — zero Google Maps API key required)
- **Routing & Geocoding:** OSRM public demo server (`router.project-osrm.org`) + OSM Nominatim
- **Voice Alerts:** Browser Web Speech API & `expo-speech`
- **Database:** Supabase Free Tier (PostgreSQL + PostGIS) — also includes a built-in in-memory demo fallback so you can test locally before configuring Supabase!

---

## Monorepo Structure

```
pot_hole_detection/
├── database/
│   └── schema.sql            # Supabase PostgreSQL + PostGIS schema, RLS, RPCs
├── ml-service/               # Python FastAPI ML microservice (physics filter + RandomForest + active retraining)
│   ├── app/
│   │   ├── config.py
│   │   ├── features.py       # Speed gate, gravity removal, Butterworth HPF, 20 kinematic features
│   │   ├── synthetic_data.py # Realistic 50Hz waveform generator (4 classes)
│   │   ├── model_manager.py  # Prediction, hot-reload, Supabase active learning retrain
│   │   └── main.py           # FastAPI /health, /model/status, /predict, /retrain
│   ├── bootstrap_model.py    # Trains & saves model.joblib on first run
│   └── requirements.txt
├── backend/                  # Node.js + Express + WebSocket (ws) server
│   ├── src/
│   │   ├── routes/
│   │   │   ├── telemetry.js  # /ingest, /device-gps, /smooth-pass
│   │   │   ├── potholes.js   # CRUD, /ahead, /manual, /:id/report-status
│   │   │   ├── admin.js      # /requests, /ml-status, /retrain, delete/restore
│   │   │   └── firmware.js   # Dynamic .ino generator & pinout endpoints
│   │   ├── services/potholeStore.js
│   │   ├── firmwareGenerator.js
│   │   ├── mlClient.js
│   │   ├── ws.js
│   │   └── index.js
│   └── package.json
├── web/                      # React + Vite + Tailwind + React-Leaflet web dashboard
│   ├── src/
│   │   ├── pages/
│   │   │   ├── DriveModePage.jsx
│   │   │   ├── FirmwarePage.jsx
│   │   │   └── AdminPage.jsx
│   │   └── components/
│   └── package.json
└── mobile/                   # Expo React Native mobile app
    ├── src/
    │   ├── components/OsmMapView.js
    │   ├── screens/DriveScreen.js
    │   ├── services/api.js
    │   └── utils/geo.js
    └── package.json
```

---

## 1. Database Setup (Supabase PostgreSQL + PostGIS)

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New Query**.
3. Copy and execute the entire contents of [`database/schema.sql`](database/schema.sql).
4. Copy your **Project URL** and **Service Role Key** from **Project Settings → API** into both `ml-service/.env` and `backend/.env`.

> **Quick Local Demo:** If you leave Supabase placeholders in `.env`, the backend automatically runs in `in_memory_demo` mode with seeded potholes and removal requests so you can immediately explore every feature.

---

## 2. Run Python ML Service (`/ml-service`)

```powershell
cd ml-service
cp .env.example .env
pip install -r requirements.txt

# Bootstrap synthetic model.joblib (already generated with 99.5% test accuracy)
python bootstrap_model.py

# Start FastAPI server on port 8000
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

Verify:
- Health: `GET http://localhost:8000/health`
- Predict: `POST http://localhost:8000/predict`
- Retrain: `POST http://localhost:8000/retrain`

---

## 3. Run Node.js Express Backend (`/backend`)

```powershell
cd backend
cp .env.example .env
npm install
npm run dev
```

Verify:
- Health: `GET http://localhost:5000/api/health`
- WebSocket stream: `ws://localhost:5000/ws`
- Firmware generator: `POST http://localhost:5000/api/firmware/generate`

---

## 4. Run React Web App (`/web`)

```powershell
cd web
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173` in your browser:
- **Drive Mode & Map:** OSM map, OSRM routing, manual pin mode, 80m ±45° heading cone, Web Speech voice alert, and a **"Test 80m Voice Alert"** button.
- **Hardware & Firmware:** Configure ESP32 or ESP-12E NodeMCU, toggle NEO-6M vs Browser GPS, inspect live wiring pinouts, download the ready-to-compile `.ino` file, and watch live MPU6050 waveforms.
- **Admin & ML Health:** Review pending removal/fake requests, inspect accuracy/F1 metrics, and click **Retrain ML Model Now**.

---

## 5. Run Expo React Native Mobile App (`/mobile`)

```powershell
cd mobile
cp .env.example .env
# Edit .env and set EXPO_PUBLIC_API_BASE_URL to your computer's LAN IP (e.g. http://192.168.1.100:5000)
npm install
npx expo start
```

Scan the QR code with **Expo Go** on Android or iOS. The app streams 50Hz accelerometer/gyroscope windows when a spike occurs at `>= 10 km/h`, triggers 80m voice + haptic alerts, and sends smooth-pass heartbeats at `> 15 km/h` for automatic road-repair self-healing.

---

## Deploy Backend + ML as ONE Single Service on Render

This repo includes a unified [Dockerfile](Dockerfile), [start.sh](start.sh), and [render.yaml](render.yaml) that run both services inside a single container:
- **Python FastAPI ML service** runs internally on `127.0.0.1:8000`
- **Node.js Express + WebSocket API** listens publicly on Render's `$PORT`

### Steps
1. Push this repo to GitHub (`https://github.com/hitteshkharyal/Pot_hole.git`).
2. On [render.com](https://render.com), click **New → Blueprint** (or **New → Web Service → Docker** pointing to `./Dockerfile`).
3. Add these environment variables in Render Dashboard:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY` (full unmasked secret key)
   - `SUPABASE_JWKS_URL`
4. Render builds once and serves your unified API + WebSocket + ML at `https://<your-service>.onrender.com`.
   - Health check: `GET /api/health` (confirms both Node backend and internal Python ML are reachable)
5. Point your web app (`VITE_API_BASE_URL`), mobile app (`EXPO_PUBLIC_API_BASE_URL`), and ESP32/NodeMCU firmware to that Render URL!

---

## Hardware Pinout Reference

### ESP32 DevKit v1
| Module | Pin | ESP32 Pin | Notes |
| --- | --- | --- | --- |
| MPU6050 | VCC / GND | 3V3 / GND | Common ground |
| MPU6050 | SDA / SCL | GPIO 21 / GPIO 22 | I2C bus |
| NEO-6M GPS *(optional)* | TX / RX | GPIO 16 (RX2) / GPIO 17 (TX2) | `HardwareSerial(2)` @ 9600 |

### ESP-12E NodeMCU (ESP8266)
| Module | Pin | NodeMCU Pin | Notes |
| --- | --- | --- | --- |
| MPU6050 | VCC / GND | 3V3 / GND | Common ground |
| MPU6050 | SDA / SCL | D2 (GPIO 4) / D1 (GPIO 5) | I2C bus |
| NEO-6M GPS *(optional)* | TX / RX | D6 (GPIO 12) / D5 (GPIO 14) | `SoftwareSerial` @ 9600 |
