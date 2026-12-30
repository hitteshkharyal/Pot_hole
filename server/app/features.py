"""
Physics-based pre-filtering and feature extraction for 2-second @ 50Hz MPU windows.
All acceleration inputs are expected in m/s^2 (with gravity included or omitted;
our high-pass filter removes the 1G gravity component regardless of mounting angle).
Gyroscope inputs are expected in rad/s.
"""
from __future__ import annotations

from typing import Dict, List, Tuple
import numpy as np
from scipy.signal import butter, filtfilt

FEATURE_NAMES: List[str] = [
    "az_p2p",
    "az_rms",
    "az_std",
    "az_crest_factor",
    "az_min",
    "az_max",
    "az_down_then_up_score",
    "az_up_then_down_score",
    "az_jerk_max",
    "az_jerk_rms",
    "az_impulse_duration_ratio",
    "az_zero_crossings",
    "horiz_rms",
    "horiz_peak",
    "vert_to_horiz_ratio",
    "gyro_pitch_roll_peak",
    "gyro_rms",
    "gyro_to_vert_ratio",
    "speed_norm_impact",
    "speed_kmh",
]


def _normalize_samples(window: List[Dict[str, float]]) -> Tuple[np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray, np.ndarray]:
    if not window:
        raise ValueError("Sensor window is empty")
    ax = np.array([float(s.get("ax", 0.0)) for s in window], dtype=np.float64)
    ay = np.array([float(s.get("ay", 0.0)) for s in window], dtype=np.float64)
    az = np.array([float(s.get("az", 9.81)) for s in window], dtype=np.float64)
    gx = np.array([float(s.get("gx", 0.0)) for s in window], dtype=np.float64)
    gy = np.array([float(s.get("gy", 0.0)) for s in window], dtype=np.float64)
    gz = np.array([float(s.get("gz", 0.0)) for s in window], dtype=np.float64)
    return ax, ay, az, gx, gy, gz


def align_vertical_axis(ax: np.ndarray, ay: np.ndarray, az: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    """
    Estimates the gravity vector from the window mean so mounting angle doesn't matter.
    Returns:
      - vertical_dyn: linear acceleration projected along the estimated gravity axis
      - horiz_mag: magnitude of dynamic acceleration orthogonal to gravity
    """
    acc = np.column_stack([ax, ay, az])
    gravity_est = np.mean(acc, axis=0)
    g_norm = np.linalg.norm(gravity_est)
    if g_norm < 1.0:
        # Fallback if samples are already gravity-compensated
        g_hat = np.array([0.0, 0.0, 1.0], dtype=np.float64)
    else:
        g_hat = gravity_est / g_norm

    dyn = acc - gravity_est
    vertical_dyn = dyn @ g_hat
    horiz_vec = dyn - np.outer(vertical_dyn, g_hat)
    horiz_mag = np.linalg.norm(horiz_vec, axis=1)
    return vertical_dyn, horiz_mag


def high_pass_filter(signal: np.ndarray, fs: float = 50.0, cutoff_hz: float = 0.8) -> np.ndarray:
    """
    Zero-phase 2nd-order Butterworth high-pass filter to remove DC/gravity drift.
    Falls back to mean subtraction if the window is too short for filtfilt.
    """
    if signal.size < 16 or fs <= 2.0 * cutoff_hz:
        return signal - np.mean(signal)
    nyq = 0.5 * fs
    b, a = butter(N=2, Wn=cutoff_hz / nyq, btype="high", analog=False)
    try:
        return filtfilt(b, a, signal)
    except ValueError:
        return signal - np.mean(signal)


def physics_prefilter(window: List[Dict[str, float]], speed_kmh: float, min_speed_kmh: float = 10.0) -> Tuple[bool, str]:
    """
    Rejects obvious non-pothole events before invoking ML:
    - Speed < min_speed_kmh (walking, phone drops, door slams at standstill)
    - Extremely short window
    """
    if speed_kmh < min_speed_kmh:
        return False, f"Rejected by speed gate ({speed_kmh:.1f} km/h < {min_speed_kmh:.1f} km/h)"
    if len(window) < 12:
        return False, f"Rejected: insufficient samples ({len(window)} < 12)"
    return True, "passed"


def extract_features(
    window: List[Dict[str, float]],
    speed_kmh: float,
    fs: float = 50.0,
) -> Dict[str, float]:
    """
    Extracts domain-specific kinematic features from a 2s @ 50Hz sensor window
    to distinguish:
      - pothole: sharp downward-then-upward Z impulse, high jerk, moderate gyro
      - speed_bump: slower upward-then-downward symmetrical wave
      - normal_road: low energy across all axes
      - device_handling_noise: chaotic high gyro/horizontal motion relative to Z
    """
    ax, ay, az, gx, gy, gz = _normalize_samples(window)

    # Remove mounting orientation & gravity
    vert_raw, horiz_mag = align_vertical_axis(ax, ay, az)
    vert_hp = high_pass_filter(vert_raw, fs=fs, cutoff_hz=0.8)
    horiz_hp = np.abs(high_pass_filter(horiz_mag, fs=fs, cutoff_hz=0.5))

    dt = 1.0 / max(fs, 1.0)
    jerk = np.gradient(vert_hp, dt) if vert_hp.size > 1 else np.zeros_like(vert_hp)

    az_min = float(np.min(vert_hp))
    az_max = float(np.max(vert_hp))
    az_p2p = float(az_max - az_min)
    az_rms = float(np.sqrt(np.mean(vert_hp ** 2))) + 1e-6
    az_std = float(np.std(vert_hp))
    az_abs_max = float(np.max(np.abs(vert_hp)))
    az_crest_factor = float(az_abs_max / az_rms)

    idx_min = int(np.argmin(vert_hp))
    idx_max = int(np.argmax(vert_hp))
    # Sharp downward drop followed by upward rebound -> pothole signature
    az_down_then_up_score = float(az_p2p) if idx_min < idx_max else 0.0
    # Upward rise followed by downward dip -> speed bump signature
    az_up_then_down_score = float(az_p2p) if idx_max < idx_min else 0.0

    az_jerk_max = float(np.max(np.abs(jerk)))
    az_jerk_rms = float(np.sqrt(np.mean(jerk ** 2)))

    # Duration fraction above 40% of peak amplitude (potholes are spiky/short, bumps are wider)
    thresh = 0.4 * max(az_abs_max, 1e-3)
    az_impulse_duration_ratio = float(np.mean(np.abs(vert_hp) > thresh))

    # Zero-crossing rate on vertical signal (device handling noise oscillates erratically)
    signs = np.sign(vert_hp)
    signs[signs == 0] = 1
    az_zero_crossings = float(np.sum(np.diff(signs) != 0))

    horiz_rms = float(np.sqrt(np.mean(horiz_hp ** 2))) + 1e-6
    horiz_peak = float(np.max(horiz_hp))
    vert_to_horiz_ratio = float(az_abs_max / (horiz_peak + 0.5))

    # Gyroscope angular velocity features
    gyro_pitch_roll = np.sqrt(gx ** 2 + gy ** 2)
    gyro_total = np.sqrt(gx ** 2 + gy ** 2 + gz ** 2)
    gyro_pitch_roll_peak = float(np.max(gyro_pitch_roll))
    gyro_rms = float(np.sqrt(np.mean(gyro_total ** 2))) + 1e-6
    gyro_to_vert_ratio = float(gyro_pitch_roll_peak / (az_abs_max + 0.5))

    # Speed-normalized impact ratio
    safe_speed = max(float(speed_kmh), 5.0)
    speed_norm_impact = float(az_p2p / np.sqrt(safe_speed))

    return {
        "az_p2p": round(az_p2p, 4),
        "az_rms": round(az_rms, 4),
        "az_std": round(az_std, 4),
        "az_crest_factor": round(az_crest_factor, 4),
        "az_min": round(az_min, 4),
        "az_max": round(az_max, 4),
        "az_down_then_up_score": round(az_down_then_up_score, 4),
        "az_up_then_down_score": round(az_up_then_down_score, 4),
        "az_jerk_max": round(az_jerk_max, 4),
        "az_jerk_rms": round(az_jerk_rms, 4),
        "az_impulse_duration_ratio": round(az_impulse_duration_ratio, 4),
        "az_zero_crossings": round(az_zero_crossings, 4),
        "horiz_rms": round(horiz_rms, 4),
        "horiz_peak": round(horiz_peak, 4),
        "vert_to_horiz_ratio": round(vert_to_horiz_ratio, 4),
        "gyro_pitch_roll_peak": round(gyro_pitch_roll_peak, 4),
        "gyro_rms": round(gyro_rms, 4),
        "gyro_to_vert_ratio": round(gyro_to_vert_ratio, 4),
        "speed_norm_impact": round(speed_norm_impact, 4),
        "speed_kmh": round(float(speed_kmh), 2),
    }


def features_to_vector(features: Dict[str, float]) -> np.ndarray:
    return np.array([float(features.get(name, 0.0)) for name in FEATURE_NAMES], dtype=np.float64)


def estimate_severity(features: Dict[str, float]) -> str:
    """
    Maps vertical impact energy & jerk to human-readable severity level.
    """
    p2p = features.get("az_p2p", 0.0)
    jerk = features.get("az_jerk_max", 0.0)
    if p2p >= 14.0 or jerk >= 220.0:
        return "high"
    if p2p >= 8.0 or jerk >= 120.0:
        return "medium"
    return "low"
