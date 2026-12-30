import React, { useEffect, useState } from "react";
import {
  Brain,
  Check,
  X,
  RefreshCw,
  Database,
  AlertOctagon,
  Sparkles,
} from "lucide-react";
import { api } from "../lib/api";

export default function AdminPage({ onDataChanged, toast }) {
  const [requests, setRequests] = useState([]);
  const [mlStatus, setMlStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [retraining, setRetraining] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [reqRes, mlRes] = await Promise.all([
        api.getAdminRequests("all"),
        api.getMlStatus(),
      ]);
      setRequests(reqRes.requests || []);
      setMlStatus(mlRes);
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleReview = async (id, action) => {
    try {
      await api.reviewAdminRequest(id, action, `Admin marked ${action}`);
      toast(`Request ${action}`, "success");
      await loadData();
      if (onDataChanged) onDataChanged();
    } catch (err) {
      toast(err.message, "error");
    }
  };

  const handleRetrain = async () => {
    setRetraining(true);
    try {
      const res = await api.retrainMl();
      toast(
        `ML model retrained! Accuracy: ${(res.metrics?.accuracy * 100).toFixed(1)}%`,
        "success"
      );
      await loadData();
    } catch (err) {
      toast(err.message, "error");
    } finally {
      setRetraining(false);
    }
  };

  const metrics = mlStatus?.metrics || {};
  const feedback = mlStatus?.feedback || {};

  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-white">Admin Moderation & ML Model Health</h2>
          <p className="text-sm text-slate-400">
            Review fake/filled removal requests and trigger active-learning model retraining.
          </p>
        </div>
        <button
          onClick={loadData}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* ML Model Health Card */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-500/15 text-amber-400">
              <Brain className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-base font-bold text-white">Active Learning Classifier Health</h3>
              <p className="flex items-center gap-2 text-xs text-slate-400">
                <Database className="h-3.5 w-3.5" />
                Storage: <span className="text-sky-300">{mlStatus?.storage_mode || "..."}</span>
                <span>•</span>
                ML Service:{" "}
                <span className={mlStatus?.reachable ? "text-emerald-400" : "text-rose-400"}>
                  {mlStatus?.reachable ? "Online" : "Offline"}
                </span>
              </p>
            </div>
          </div>

          <button
            onClick={handleRetrain}
            disabled={retraining || !mlStatus?.reachable}
            className="flex items-center gap-2 rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-bold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            <Sparkles className={`h-4 w-4 ${retraining ? "animate-spin" : ""}`} />
            {retraining ? "Retraining..." : "Retrain ML Model Now"}
          </button>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Last Accuracy</p>
            <p className="mt-1 text-2xl font-bold text-emerald-400">
              {metrics.accuracy != null ? `${(metrics.accuracy * 100).toFixed(1)}%` : "—"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">F1 Macro</p>
            <p className="mt-1 text-2xl font-bold text-sky-400">
              {metrics.f1_macro != null ? `${(metrics.f1_macro * 100).toFixed(1)}%` : "—"}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Verified Samples</p>
            <p className="mt-1 text-2xl font-bold text-white">
              {feedback.total_verified_samples ?? 0}
            </p>
          </div>
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5">
            <p className="text-[11px] uppercase tracking-wider text-slate-400">Fake Feedback Count</p>
            <p className="mt-1 text-2xl font-bold text-rose-400">
              {feedback.fake_feedback_count ?? 0}
            </p>
          </div>
        </div>
      </section>

      {/* Removal Request Queue */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
        <div className="mb-4 flex items-center gap-2">
          <AlertOctagon className="h-5 w-5 text-amber-400" />
          <h3 className="text-base font-bold text-white">
            User Removal & False-Positive Queue ({requests.length})
          </h3>
        </div>

        {requests.length === 0 ? (
          <p className="rounded-xl border border-slate-800 bg-slate-950/50 p-6 text-center text-sm text-slate-400">
            No removal requests yet. Everything looks clean!
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-4">Reason</th>
                  <th className="py-2.5 pr-4">Pothole</th>
                  <th className="py-2.5 pr-4">Note</th>
                  <th className="py-2.5 pr-4">Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {requests.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          r.reason === "fake"
                            ? "bg-rose-500/20 text-rose-300"
                            : r.reason === "filled"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-slate-700 text-slate-200"
                        }`}
                      >
                        {r.reason}
                      </span>
                    </td>
                    <td className="py-3 pr-4 font-mono text-[11px] text-slate-300">
                      {r.potholes
                        ? `${r.potholes.latitude.toFixed(4)}, ${r.potholes.longitude.toFixed(4)} (${r.potholes.severity})`
                        : r.pothole_id.slice(0, 8)}
                    </td>
                    <td className="py-3 pr-4 text-slate-300">{r.admin_note || "—"}</td>
                    <td className="py-3 pr-4">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          r.status === "pending"
                            ? "bg-amber-500/20 text-amber-300"
                            : r.status === "approved"
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-slate-700 text-slate-300"
                        }`}
                      >
                        {r.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      {r.status === "pending" ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => handleReview(r.id, "approved")}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1.5 font-semibold text-white hover:bg-emerald-500"
                          >
                            <Check className="h-3.5 w-3.5" />
                            Approve
                          </button>
                          <button
                            onClick={() => handleReview(r.id, "rejected")}
                            className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white hover:bg-rose-500"
                          >
                            <X className="h-3.5 w-3.5" />
                            Reject
                          </button>
                        </div>
                      ) : (
                        <span className="text-slate-500">Reviewed</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
