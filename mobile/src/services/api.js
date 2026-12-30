import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE_URL } from "../config";

const TOKEN_KEY = "patharaksha_mobile_token";
let memoryToken = "";

export async function loadAuthToken() {
  try {
    const t = await AsyncStorage.getItem(TOKEN_KEY);
    memoryToken = t || "";
    return memoryToken;
  } catch {
    return "";
  }
}

export async function saveAuthToken(token) {
  memoryToken = token || "";
  try {
    if (token) await AsyncStorage.setItem(TOKEN_KEY, token);
    else await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

async function req(path, options = {}) {
  const token = memoryToken;
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let message = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      message = data.detail || data.error || message;
    } catch {
      const text = await res.text();
      if (text) message = text;
    }
    throw new Error(message);
  }
  return res.json();
}

export const mobileApi = {
  // Auth
  signup: (email, password, name = "") =>
    req("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ email, password, name }),
    }),
  login: (email, password) =>
    req("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  me: () => req("/api/auth/me"),
  changePassword: (current_password, new_password) =>
    req("/api/auth/change-password", {
      method: "POST",
      body: JSON.stringify({ current_password, new_password }),
    }),

  // Core driving & built-in phone IMU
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

  // Admin & ML Health
  getAdminRequests: (status = "all") =>
    req(`/api/admin/requests?status=${encodeURIComponent(status)}`),
  reviewAdminRequest: (id, action, admin_note = "") =>
    req(`/api/admin/requests/${id}`, {
      method: "PATCH",
      body: JSON.stringify({ action, admin_note }),
    }),
  getMlStatus: () => req("/api/admin/ml-status"),
  retrainMl: () => req("/api/admin/retrain", { method: "POST" }),
};
