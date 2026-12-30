const express = require("express");
const config = require("../config");
const store = require("../services/potholeStore");
const { triggerRetrain } = require("../mlClient");
const { broadcast } = require("../ws");

const router = express.Router();

// GET /api/potholes?status=active|all|repaired|fake|pending_review
router.get("/", async (req, res) => {
  try {
    const status = req.query.status || "active";
    const potholes = await store.listPotholes({ status });
    return res.json({ count: potholes.length, potholes });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/potholes/ahead?lat=..&lng=..&radius=80
router.get("/ahead", async (req, res) => {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    const radius = Number(req.query.radius || 80);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return res.status(400).json({ error: "lat and lng query params are required" });
    }
    const potholes = await store.getPotholesAhead(lat, lng, radius);
    return res.json({ count: potholes.length, radius_meters: radius, potholes });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/potholes/manual
router.post("/manual", async (req, res) => {
  try {
    const { latitude, longitude, severity = "medium", reported_by = null } = req.body || {};
    if (typeof latitude !== "number" || typeof longitude !== "number") {
      return res.status(400).json({ error: "latitude and longitude must be numbers" });
    }

    const nearby = await store.findNearbyPothole(latitude, longitude, config.clusterRadiusMeters);
    if (nearby) {
      const updated = await store.updatePothole(nearby.id, {
        confirm_count: (nearby.confirm_count || 1) + 1,
        confidence_score: Math.min(0.99, (nearby.confidence_score || 0.7) + 0.05),
        smooth_pass_count: 0,
        last_verified_at: new Date().toISOString(),
      });
      broadcast("pothole_updated", updated);
      return res.json({ action: "clustered_confirmed", pothole: updated });
    }

    const created = await store.createPothole({
      latitude,
      longitude,
      severity: ["low", "medium", "high"].includes(severity) ? severity : "medium",
      confidence_score: 0.9,
      source: "manual_pin",
      reported_by,
    });
    broadcast("pothole_created", created);
    return res.status(201).json({ action: "created", pothole: created });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/potholes/:id/report-status
// Supports status/reason: "filled" | "fake" | "duplicate"
router.post("/:id/report-status", async (req, res) => {
  try {
    const { id } = req.params;
    const { reason = "fake", note = "", requested_by = null } = req.body || {};
    if (!["filled", "fake", "duplicate"].includes(reason)) {
      return res.status(400).json({ error: "reason must be 'filled', 'fake', or 'duplicate'" });
    }

    const pothole = await store.getPotholeById(id);
    if (!pothole) {
      return res.status(404).json({ error: "Pothole not found" });
    }

    let updatedPothole = pothole;
    let autoRetrained = false;
    let retrainResult = null;
    let removedImmediately = false;

    if (reason === "fake") {
      const nextFakeVotes = (pothole.fake_votes || 0) + 1;
      removedImmediately = nextFakeVotes >= config.autoRemoveFakeVotes;
      updatedPothole = await store.updatePothole(id, {
        fake_votes: nextFakeVotes,
        status: removedImmediately ? "fake" : pothole.status,
      });

      // Mark linked sensor_samples as fake for active learning
      await store.markSamplesVerifiedByPothole(id, "fake");

      // Check auto-retrain threshold
      const pendingCount = await store.getPendingFeedbackCount();
      if (pendingCount >= config.retrainThreshold) {
        try {
          retrainResult = await triggerRetrain(store.useSupabase ? null : store.getInlineVerifiedSamples());
          store.resetPendingRetrainCounter();
          autoRetrained = true;
          broadcast("ml_retrained", retrainResult);
        } catch (mlErr) {
          console.warn("[report-status] Auto-retrain skipped:", mlErr.message);
        }
      }
    } else if (reason === "filled") {
      updatedPothole = await store.updatePothole(id, {
        status: "pending_review",
      });
    }

    const request = await store.createRemovalRequest({
      pothole_id: id,
      requested_by,
      reason,
      admin_note: note || `User reported pothole as ${reason}`,
    });

    broadcast(removedImmediately ? "pothole_removed" : "pothole_updated", updatedPothole);
    broadcast("removal_request_created", request);

    return res.json({
      pothole: updatedPothole,
      removal_request: request,
      removed_immediately: removedImmediately,
      auto_retrained: autoRetrained,
      retrain_result: retrainResult,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
