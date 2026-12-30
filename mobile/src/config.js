export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_BASE_URL || "https://pot-hole-zka0.onrender.com"
).replace(/\/+$/, "");

export const SAMPLE_INTERVAL_MS = 20; // 50Hz
export const WINDOW_SIZE = 100; // 2 seconds @ 50Hz
export const MIN_DETECTION_SPEED_KMH = 10;
export const SMOOTH_PASS_SPEED_KMH = 15;
export const Z_SPIKE_THRESHOLD = 3.8; // m/s^2 dynamic delta from 1G
export const ALERT_RADIUS_METERS = 80;
export const HEADING_CONE_HALF_ANGLE = 45;
