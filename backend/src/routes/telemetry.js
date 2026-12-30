const express = require("express");
const config = require("../config");
const store = require("../services/potholeStore");
const { predictWindow } = require("../mlClient");
const { updateDeviceGps, getDeviceGps, broadcast } = require("../ws");

const router = express.Router();

/**
 * Allows the web/mobile app to push its latest GPS coordinates for pairing
 * with ESP32/NodeMCU hardware running in `device_browser_gps` mode.
 */
router.post("/device-gps", (req, res) => {
  const { device_token, latitude, longitude, speed_kmh = 0, heading = null } = req.body || {};
  if (!device_token || typeof latitude !== "number" || typeof longitude !== "number") {
    return res.status(400).json({ error: "device_token, latitude, and longitude are required" });
  }
  updateDeviceGps(device_token, { latitude, longitude, speed_kmh: Number(speed_kmh), heading });
  broadcast("device_gps", { device_token, latitude, longitude, speed_kmh, heading });
  return res.json({ status: "ok", device_token, latitude, longitude, speed_kmh });
});

/**
 * Core telemetry ingestion endpoint for Mobile App, ESP32, and NodeMCU.
 */
router.post("/ingest", async (req, res) => {
  try {
    const {
      device_token,
      source = "mobile_mpu",
      device_type,
      sample_rate_hz = 50,
      window: rawWindow,
      reported_by = null,
    } = req.body || {};

    let { latitude, longitude, speed_kmh } = req.body || {};

    if (!Array.isArray(rawWindow) || rawWindow.length === 0) {
      return res.status(400).json({ error: "Sensor window array is required" });
    }

    // Pair with browser/mobile GPS if hardware omitted coordinates
    let gpsSourceUsed = "packet";
    if (typeof latitude !== "number" || typeof longitude !== "number") {
      const paired = getDeviceGps(device_token);
      if (!paired) {
        return res.status(422).json({
          error:
            "Missing GPS coordinates and no active paired browser/mobile GPS found for device_token",
          device_token,
        });
      }
      latitude = paired.latitude;
      longitude = paired.longitude;
      if (typeof speed_kmh !== "number") speed_kmh = paired.speed_kmh;
      gpsSourceUsed = "paired_device_gps";
    }

    speed_kmh = typeof speed_kmh === "number" ? speed_kmh : 0;

    // Broadcast live waveform to dashboard (Firmware Generator live preview)
    broadcast("telemetry_waveform", {
      device_token: device_token || source,
      source,
      speed_kmh,
      latitude,
      longitude,
      gps_source_used: gpsSourceUsed,
      window: rawWindow.slice(-100),
    });

    // Send window to Python ML microservice
    const prediction = await predictWindow(rawWindow, speed_kmh, sample_rate_hz);

    let potholeAction = "none";
    let potholeRecord = null;
    const nearby = await store.findNearbyPothole(latitude, longitude, config.clusterRadiusMeters);

    if (prediction.is_pothole) {
      if (nearby) {
        // Cluster/deduplicate within 10m: boost confidence & reset smooth_pass_count
        const nextConfirm = (nearby.confirm_count || 1) + 1;
        const boostedConf = Math.min(
          0.99,
          Math.max(nearby.confidence_score || 0.5, prediction.confidence) + 0.04
        );
        potholeRecord = await store.updatePothole(nearby.id, {
          confirm_count: nextConfirm,
          confidence_score: Number(boostedConf.toFixed(4)),
          smooth_pass_count: 0,
          last_verified_at: new Date().toISOString(),
        });
        potholeAction = "clustered_confirmed";
        broadcast("pothole_updated", potholeRecord);
      } else {
        potholeRecord = await store.createPothole({
          latitude,
          longitude,
          severity: prediction.severity || "medium",
          confidence_score: prediction.confidence || 0.75,
          source,
          reported_by,
        });
        potholeAction = "created";
        broadcast("pothole_created", potholeRecord);
      }
    } else if (
      nearby &&
      speed_kmh > 15 &&
      (prediction.label === "normal_road" || prediction.label === "normal")
    ) {
      // Self-Healing Map: smooth pass over an existing pothole at >15 km/h
      const nextSmooth = (nearby.smooth_pass_count || 0) + 1;
      const shouldRepair = nextSmooth >= config.autoRepairSmoothPasses;
      potholeRecord = await store.updatePothole(nearby.id, {
        smooth_pass_count: nextSmooth,
        status: shouldRepair ? "repaired" : "active",
        last_verified_at: new Date().toISOString(),
      });
      potholeAction = shouldRepair ? "auto_repaired" : "smooth_pass_recorded";
      broadcast(shouldRepair ? "pothole_repaired" : "pothole_updated", potholeRecord);
    }

    // Store sample for active learning
    const sample = await store.insertSensorSample({
      pothole_id: potholeRecord ? potholeRecord.id : nearby ? nearby.id : null,
      device_type: device_type || source,
      speed_kmh,
      raw_window_json: rawWindow,
      extracted_features: prediction.features || {},
      predicted_label: prediction.label,
    });

    return res.json({
      prediction,
      action: potholeAction,
      gps_source_used: gpsSourceUsed,
      pothole: potholeRecord,
      sample_id: sample.id,
    });
  } catch (err) {
    console.error("[telemetry/ingest]", err);
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
});

/**
 * Lightweight smooth-pass heartbeat endpoint for mobile/web clients driving past
 * a known pothole smoothly at >15 km/h (powers self-healing auto-removal).
 */
router.post("/smooth-pass", async (req, res) => {
  try {
    const { pothole_id, latitude, longitude, speed_kmh = 0 } = req.body || {};
    if (Number(speed_kmh) <= 15) {
      return res.json({ status: "ignored", reason: "speed <= 15 km/h" });
    }

    let target = null;
    if (pothole_id) {
      target = await store.getPotholeById(pothole_id);
    } else if (typeof latitude === "number" && typeof longitude === "number") {
      target = await store.findNearbyPothole(latitude, longitude, config.clusterRadiusMeters);
    }

    if (!target || target.status !== "active") {
      return res.json({ status: "ignored", reason: "no active nearby pothole" });
    }

    const nextSmooth = (target.smooth_pass_count || 0) + 1;
    const shouldRepair = nextSmooth >= config.autoRepairSmoothPasses;
    const updated = await store.updatePothole(target.id, {
      smooth_pass_count: nextSmooth,
      status: shouldRepair ? "repaired" : "active",
      last_verified_at: new Date().toISOString(),
    });

    broadcast(shouldRepair ? "pothole_repaired" : "pothole_updated", updated);
    return res.json({
      status: shouldRepair ? "auto_repaired" : "recorded",
      pothole: updated,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
