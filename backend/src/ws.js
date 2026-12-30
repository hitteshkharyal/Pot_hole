const { WebSocketServer } = require("ws");

// Latest GPS coordinates reported by connected web/mobile clients keyed by device_token
const deviceGpsCache = new Map();
let wss = null;

function initWebSocketServer(server) {
  wss = new WebSocketServer({ server, path: "/ws" });

  wss.on("connection", (ws) => {
    ws.send(
      JSON.stringify({
        type: "connected",
        message: "Connected to Pothole Detection live telemetry stream",
        timestamp: new Date().toISOString(),
      })
    );

    ws.on("message", (raw) => {
      try {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "register_gps" && msg.device_token) {
          if (typeof msg.latitude === "number" && typeof msg.longitude === "number") {
            updateDeviceGps(msg.device_token, {
              latitude: msg.latitude,
              longitude: msg.longitude,
              speed_kmh: Number(msg.speed_kmh || 0),
              heading: typeof msg.heading === "number" ? msg.heading : null,
            });
          }
          ws.deviceToken = msg.device_token;
        }
      } catch {
        // Ignore malformed client message
      }
    });
  });

  return wss;
}

function updateDeviceGps(deviceToken, coords) {
  if (!deviceToken) return;
  deviceGpsCache.set(deviceToken, {
    ...coords,
    updatedAt: Date.now(),
  });
}

function getDeviceGps(deviceToken, maxAgeMs = 60000) {
  if (!deviceToken) return null;
  const entry = deviceGpsCache.get(deviceToken);
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > maxAgeMs) return null;
  return entry;
}

function listConnectedDevices() {
  const now = Date.now();
  return Array.from(deviceGpsCache.entries()).map(([token, data]) => ({
    device_token: token,
    latitude: data.latitude,
    longitude: data.longitude,
    speed_kmh: data.speed_kmh,
    age_seconds: Math.round((now - data.updatedAt) / 1000),
    active: now - data.updatedAt < 60000,
  }));
}

function broadcast(eventType, payload) {
  if (!wss) return;
  const message = JSON.stringify({
    type: eventType,
    payload,
    timestamp: new Date().toISOString(),
  });
  for (const client of wss.clients) {
    if (client.readyState === 1) {
      client.send(message);
    }
  }
}

module.exports = {
  initWebSocketServer,
  updateDeviceGps,
  getDeviceGps,
  listConnectedDevices,
  broadcast,
};
