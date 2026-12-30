import { API_BASE_URL } from "../config";

async function req(path, options = {}) {
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status}: ${text}`);
  }
  return res.json();
}

export const mobileApi = {
  getPotholes: () => req("/api/potholes?status=active"),
  ingestWindow: (payload) =>
    req("/api/telemetry/ingest", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  sendSmoothPass: (payload) =>
    req("/api/telemetry/smooth-pass", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  markManualPothole: (latitude, longitude, severity = "medium") =>
    req("/api/potholes/manual", {
      method: "POST",
      body: JSON.stringify({ latitude, longitude, severity }),
    }),
  reportStatus: (potholeId, reason) =>
    req(`/api/potholes/${potholeId}/report-status`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),
};
