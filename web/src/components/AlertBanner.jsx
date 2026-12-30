import React from "react";
import { AlertTriangle, CheckCircle2, Flag } from "lucide-react";

export default function AlertBanner({ pothole, onReportStatus }) {
  if (!pothole) return null;
  const dist = Math.round(pothole.distance || 0);
  const severityColors =
    pothole.severity === "high"
      ? "border-rose-500 bg-rose-600/95 text-white"
      : pothole.severity === "medium"
      ? "border-amber-400 bg-amber-500/95 text-slate-950"
      : "border-yellow-300 bg-yellow-400/95 text-slate-950";

  return (
    <div
      className={`alert-pulse fixed left-1/2 top-20 z-[1000] flex w-[92%] max-w-2xl -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-2xl border-2 px-5 py-3 shadow-2xl ${severityColors}`}
    >
      <div className="flex items-center gap-3">
        <AlertTriangle className="h-7 w-7 shrink-0" />
        <div>
          <p className="text-sm font-extrabold uppercase tracking-wide">
            Caution — Pothole {dist}m Ahead ({pothole.severity})
          </p>
          <p className="text-xs opacity-90">
            Confidence {Math.round((pothole.confidence_score || 0) * 100)}% • Confirmed{" "}
            {pothole.confirm_count || 1}× • Source: {pothole.source}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <button
          onClick={() => onReportStatus(pothole.id, "filled")}
          className="flex items-center gap-1 rounded-lg bg-slate-950/20 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-950/35"
        >
          <CheckCircle2 className="h-3.5 w-3.5" />
          Filled
        </button>
        <button
          onClick={() => onReportStatus(pothole.id, "fake")}
          className="flex items-center gap-1 rounded-lg bg-slate-950/20 px-2.5 py-1.5 text-xs font-semibold hover:bg-slate-950/35"
        >
          <Flag className="h-3.5 w-3.5" />
          Fake
        </button>
      </div>
    </div>
  );
}
