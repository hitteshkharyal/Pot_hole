const express = require("express");
const store = require("../services/potholeStore");
const { triggerRetrain, getModelStatus } = require("../mlClient");
const { broadcast } = require("../ws");

const router = express.Router();

// GET /api/admin/requests?status=pending|approved|rejected|all
router.get("/requests", async (req, res) => {
  try {
    const status = req.query.status || "all";
    const requests = await store.listRemovalRequests({ status });
    return res.json({ count: requests.length, requests });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// PATCH /api/admin/requests/:id
router.patch("/requests/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const { action, admin_note = "" } = req.body || {};
    if (!["approved", "rejected"].includes(action)) {
      return res.status(400).json({ error: "action must be 'approved' or 'rejected'" });
    }

    const updatedReq = await store.updateRemovalRequest(id, {
      status: action,
      admin_note,
    });
    if (!updatedReq) {
      return res.status(404).json({ error: "Removal request not found" });
    }

    let updatedPothole = null;
    if (action === "approved") {
      const nextStatus = updatedReq.reason === "filled" ? "repaired" : "fake";
      updatedPothole = await store.updatePothole(updatedReq.pothole_id, {
        status: nextStatus,
      });
      if (updatedReq.reason === "fake") {
        await store.markSamplesVerifiedByPothole(updatedReq.pothole_id, "fake");
      }
      broadcast("pothole_removed", updatedPothole);
    } else if (action === "rejected") {
      updatedPothole = await store.updatePothole(updatedReq.pothole_id, {
        status: "active",
      });
      broadcast("pothole_updated", updatedPothole);
    }

    broadcast("removal_request_updated", updatedReq);
    return res.json({ request: updatedReq, pothole: updatedPothole });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// GET /api/admin/ml-status
router.get("/ml-status", async (_req, res) => {
  try {
    const [mlStatus, feedback] = await Promise.all([
      getModelStatus(),
      store.getFeedbackStats(),
    ]);
    return res.json({
      ...mlStatus,
      feedback,
      storage_mode: store.useSupabase ? "supabase_postgis" : "in_memory_demo",
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// POST /api/admin/retrain
router.post("/retrain", async (_req, res) => {
  try {
    const inlineSamples = store.useSupabase ? null : store.getInlineVerifiedSamples();
    const result = await triggerRetrain(inlineSamples);
    store.resetPendingRetrainCounter();
    broadcast("ml_retrained", result);
    return res.json(result);
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// DELETE /api/admin/potholes/:id
router.delete("/potholes/:id", async (req, res) => {
  try {
    const ok = await store.deletePothole(req.params.id);
    if (!ok) return res.status(404).json({ error: "Pothole not found" });
    broadcast("pothole_removed", { id: req.params.id });
    return res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

// PATCH /api/admin/potholes/:id/restore
router.patch("/potholes/:id/restore", async (req, res) => {
  try {
    const updated = await store.updatePothole(req.params.id, {
      status: "active",
      smooth_pass_count: 0,
      fake_votes: 0,
    });
    if (!updated) return res.status(404).json({ error: "Pothole not found" });
    broadcast("pothole_created", updated);
    return res.json({ pothole: updated });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
});

module.exports = router;
