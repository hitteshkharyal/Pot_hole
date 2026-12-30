export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:5000"
).replace(/\/+$/, "");

export const WS_URL =
  import.meta.env.VITE_WS_URL ||
  `${API_BASE_URL.replace(/^http/, "ws")}/ws`;

const TOKEN_KEY = "patharaksha_auth_token";

export function getAuthToken() {
  try {
    return localStorage.getItem(TOKEN_KEY) || "";
  } catch {
    return "";
  }
}

export function setAuthToken(token) {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });
  if (!res.ok) {
    let errText = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      errText = data.detail || data.error || errText;
    } catch {
      errText = (await res.text()) || errText;
    }
    throw new Error(errText);
  }
  return res.json();
}

export const api = {
  // Auth
  signup: (email, password, name = "") =>
    request("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
    }),
  login: (email, password) =>
    request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => request("/api/auth/me"),
  changePassword: (current_password, new_password) =>
    request("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Core
  health: () => request("/api/health"),
  getPotholes: (status = "active") => request(`/api/potholes?status=${encodeURIComponent(status)}`),
  getPotholesAhead: (lat, lng, radius = 80) =>
    request(`/api/potholes/ahead?lat=${lat}&lng=${lng}&radius=${radius}`),
  createManualPothole: (latitude, longitude, severity = "medium") =>
    request("/api/potholes/manual", {
      method: "POST",
      body: JSON.stringify({ latitude, longitude, severity }),
    }),
  reportPotholeStatus: (id, reason, note = "") =>
    request(`/api/potholes/${id}/report-status`, {
      method: "POST",
      body: JSON.stringify({ reason, note }),
    }),
  pushDeviceGps: (payload) =>
    request("/api/telemetry/device-gps", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  getAdminRequests: (status = "all") =>
    request(`/api/admin/requests?status=${encodeURIComponent(status)}`),
  reviewAdminRequest: (id, action, admin_note = "") =>
    request(`/api/admin/requests/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ action, admin_note }),
    }),
  getMlStatus: () => request("/api/admin/ml-status"),
  retrainMl: () => request("/api/admin/retrain", { method: "POST" }),
  deletePothole: (id) => request(`/api/admin/potholes/${id}`, { method: "DELETE" }),
  restorePothole: (id) => request(`/api/admin/potholes/${id}/restore`, { method: "PATCH" }),
  getPinout: (board, gpsSource) =>
    request(`/api/firmware/pinout?board=${board}&gps_source=${gpsSource}`),
  getConnectedDevices: () => request("/api/firmware/devices"),
  generateFirmwareJson: (payload) =>
    request("/api/firmware/generate", {
      method: "POST",
      body: JSON.stringify({ ...payload, format: "json" }),
    }),
  async downloadFirmware(payload) {
    const res = await fetch(`${API_BASE_URL}/api/firmware/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, format: "download" }),
    });
    if (!res.ok) throw new Error("Failed to generate firmware");
    const disposition = res.headers.get("Content-Disposition") || "";
    const match = disposition.match(/filename="([^"]+)"/);
    const filename = match ? match[1] : `pothole_${payload.board}.ino`;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    return filename;
  },
};
