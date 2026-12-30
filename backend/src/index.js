const http = require("http");
const express = require("express");
const cors = require("cors");
const config = require("./config");
const { initWebSocketServer } = require("./ws");
const { useSupabase } = require("./supabaseClient");
const { getModelStatus } = require("./mlClient");

const telemetryRoutes = require("./routes/telemetry");
const potholeRoutes = require("./routes/potholes");
const adminRoutes = require("./routes/admin");
const firmwareRoutes = require("./routes/firmware");

const app = express();
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: "2mb" }));

app.get("/api/health", async (_req, res) => {
  const ml = await getModelStatus();
  res.json({
    status: "ok",
    service: "pothole-detection-backend",
    storage_mode: useSupabase ? "supabase_postgis" : "in_memory_demo",
    ml_service_reachable: ml.reachable,
    timestamp: new Date().toISOString(),
  });
});

app.use("/api/telemetry", telemetryRoutes);
app.use("/api/potholes", potholeRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/firmware", firmwareRoutes);

const server = http.createServer(app);
initWebSocketServer(server);

server.listen(config.port, "0.0.0.0", () => {
  console.log(
    `[Backend] Listening on http://0.0.0.0:${config.port} (WS: ws://0.0.0.0:${config.port}/ws)`
  );
  console.log(
    `[Backend] Storage mode: ${useSupabase ? "Supabase PostgreSQL + PostGIS" : "In-memory Demo Fallback (set SUPABASE_URL & SUPABASE_SERVICE_ROLE_KEY in .env)"}`
  );
  console.log(`[Backend] ML Service URL: ${config.mlServiceUrl}`);
});
