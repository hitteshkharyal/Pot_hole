"""
Synthetic 2-second @ 50Hz waveform generator for bootstrapping the ML model.
Generates four physically realistic classes:
  - pothole: sharp downward drop followed by abrupt upward rebound + damped oscillation
  - speed_bump: slower, wider upward-then-downward symmetrical wave
  - normal_road: low-amplitude road micro-texture vibration
  - device_handling_noise: chaotic phone/sensor handling, hard braking, or tapping
"""
from __future__ import annotations

from typing import Dict, List, Tuple
import numpy as np


def _random_tilt_matrix(rng: np.random.Generator) -> np.ndarray:
    """Generates a small random mounting rotation so the model is orientation-invariant."""
    angles = rng.uniform(-0.35, 0.35, size=3)
    cx, cy, cz = np.cos(angles)
    sx, sy, sz = np.sin(angles)
    rx = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    ry = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    rz = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return rz @ ry @ rx


def _pack_window(
    ax: np.ndarray,
    ay: np.ndarray,
    az: np.ndarray,
    gx: np.ndarray,
    gy: np.ndarray,
    gz: np.ndarray,
    rng: np.random.Generator,
) -> List[Dict[str, float]]:
    rot = _random_tilt_matrix(rng)
    acc = (rot @ np.vstack([ax, ay, az])).T
    gyr = (rot @ np.vstack([gx, gy, gz])).T
    return [
        {
            "ax": float(acc[i, 0]),
            "ay": float(acc[i, 1]),
            "az": float(acc[i, 2]),
            "gx": float(gyr[i, 0]),
            "gy": float(gyr[i, 1]),
            "gz": float(gyr[i, 2]),
        }
        for i in range(len(ax))
    ]


def generate_pothole_window(rng: np.random.Generator, fs: float = 50.0, duration_s: float = 2.0) -> Tuple[List[Dict[str, float]], float]:
    n = int(fs * duration_s)
    t = np.linspace(0, duration_s, n, endpoint=False)
    speed = float(rng.uniform(18.0, 85.0))
    t0 = rng.uniform(0.55, 1.35)
    depth_amp = rng.uniform(5.5, 16.5) * np.sqrt(speed / 45.0)
    rebound_amp = depth_amp * rng.uniform(0.85, 1.35)
    width_drop = rng.uniform(0.035, 0.075)
    width_reb = rng.uniform(0.03, 0.065)
    gap = rng.uniform(0.06, 0.13)

    # Sharp downward impulse into pothole, then abrupt upward rebound
    drop = -depth_amp * np.exp(-0.5 * ((t - t0) / width_drop) ** 2)
    rebound = rebound_amp * np.exp(-0.5 * ((t - (t0 + gap)) / width_reb) ** 2)
    ringing = np.where(t > t0 + gap, 0.25 * depth_amp * np.exp(-10.0 * (t - (t0 + gap))) * np.sin(2 * np.pi * 7.5 * (t - t0)), 0.0)

    az = 9.81 + drop + rebound + ringing + rng.normal(0, 0.35, n)
    ax = rng.normal(0, 0.45, n) + 0.18 * (drop + rebound) * rng.uniform(0.5, 1.0)
    ay = rng.normal(0, 0.40, n)

    # Brief pitch kick from wheel drop
    gx = 0.08 * depth_amp * np.exp(-0.5 * ((t - (t0 + gap * 0.5)) / 0.06) ** 2) + rng.normal(0, 0.08, n)
    gy = rng.normal(0, 0.07, n)
    gz = rng.normal(0, 0.04, n)
    return _pack_window(ax, ay, az, gx, gy, gz, rng), speed


def generate_speed_bump_window(rng: np.random.Generator, fs: float = 50.0, duration_s: float = 2.0) -> Tuple[List[Dict[str, float]], float]:
    n = int(fs * duration_s)
    t = np.linspace(0, duration_s, n, endpoint=False)
    speed = float(rng.uniform(12.0, 50.0))
    t0 = rng.uniform(0.6, 1.2)
    amp = rng.uniform(3.5, 9.0)
    width = rng.uniform(0.11, 0.22)
    gap = rng.uniform(0.18, 0.36)

    # Smooth upward rise then downward dip
    rise = amp * np.exp(-0.5 * ((t - t0) / width) ** 2)
    dip = -amp * rng.uniform(0.7, 1.0) * np.exp(-0.5 * ((t - (t0 + gap)) / width) ** 2)

    az = 9.81 + rise + dip + rng.normal(0, 0.25, n)
    ax = rng.normal(0, 0.30, n) + 0.10 * rise
    ay = rng.normal(0, 0.25, n)

    gx = 0.06 * amp * np.exp(-0.5 * ((t - t0) / (width * 1.1)) ** 2) + rng.normal(0, 0.06, n)
    gy = rng.normal(0, 0.05, n)
    gz = rng.normal(0, 0.03, n)
    return _pack_window(ax, ay, az, gx, gy, gz, rng), speed


def generate_normal_road_window(rng: np.random.Generator, fs: float = 50.0, duration_s: float = 2.0) -> Tuple[List[Dict[str, float]], float]:
    n = int(fs * duration_s)
    t = np.linspace(0, duration_s, n, endpoint=False)
    speed = float(rng.uniform(12.0, 100.0))
    vib = rng.uniform(0.15, 0.85)
    az = 9.81 + vib * np.sin(2 * np.pi * rng.uniform(3.0, 9.0) * t) * 0.4 + rng.normal(0, vib, n)
    ax = rng.normal(0, vib * 0.6, n)
    ay = rng.normal(0, vib * 0.5, n)
    gx = rng.normal(0, 0.06, n)
    gy = rng.normal(0, 0.05, n)
    gz = rng.normal(0, 0.04, n)
    return _pack_window(ax, ay, az, gx, gy, gz, rng), speed


def generate_noise_window(rng: np.random.Generator, fs: float = 50.0, duration_s: float = 2.0) -> Tuple[List[Dict[str, float]], float]:
    """
    Simulates hard braking (longitudinal X deceleration without sharp vertical impulse),
    phone handling / rotation, or random vibration noise.
    """
    n = int(fs * duration_s)
    t = np.linspace(0, duration_s, n, endpoint=False)
    speed = float(rng.uniform(11.0, 75.0))
    mode = rng.choice(["braking", "handling", "swerve"])

    if mode == "braking":
        t0 = rng.uniform(0.5, 1.3)
        brake = -rng.uniform(5.5, 11.0) * np.exp(-0.5 * ((t - t0) / 0.25) ** 2)
        ax = brake + rng.normal(0, 0.4, n)
        ay = rng.normal(0, 0.4, n)
        az = 9.81 + rng.normal(0, 0.6, n)
        gx = rng.normal(0, 0.12, n)
        gy = rng.normal(0, 0.10, n)
        gz = rng.normal(0, 0.06, n)
    elif mode == "swerve":
        t0 = rng.uniform(0.5, 1.3)
        lat = rng.choice([-1.0, 1.0]) * rng.uniform(5.0, 9.5) * np.exp(-0.5 * ((t - t0) / 0.28) ** 2)
        ax = rng.normal(0, 0.4, n)
        ay = lat + rng.normal(0, 0.5, n)
        az = 9.81 + rng.normal(0, 0.65, n)
        gx = rng.normal(0, 0.10, n)
        gy = rng.normal(0, 0.15, n)
        gz = rng.uniform(0.8, 2.2) * np.exp(-0.5 * ((t - t0) / 0.25) ** 2) + rng.normal(0, 0.08, n)
    else:
        # Chaotic phone handling / tapping / drop-like rotation
        freq = rng.uniform(1.5, 5.0)
        az = 9.81 + rng.uniform(2.0, 6.0) * np.sin(2 * np.pi * freq * t + rng.uniform(0, np.pi)) + rng.normal(0, 1.2, n)
        ax = rng.uniform(2.0, 6.5) * np.cos(2 * np.pi * freq * 1.1 * t) + rng.normal(0, 1.1, n)
        ay = rng.uniform(2.0, 6.5) * np.sin(2 * np.pi * freq * 0.9 * t) + rng.normal(0, 1.1, n)
        gx = rng.uniform(1.8, 4.5) * np.sin(2 * np.pi * freq * t) + rng.normal(0, 0.4, n)
        gy = rng.uniform(1.5, 4.2) * np.cos(2 * np.pi * freq * t) + rng.normal(0, 0.4, n)
        gz = rng.uniform(1.2, 3.8) * np.sin(2 * np.pi * freq * 1.2 * t) + rng.normal(0, 0.3, n)

    return _pack_window(ax, ay, az, gx, gy, gz, rng), speed


def generate_dataset(samples_per_class: int = 250, seed: int = 42):
    rng = np.random.default_rng(seed)
    windows: List[List[Dict[str, float]]] = []
    speeds: List[float] = []
    labels: List[str] = []

    generators = {
        "pothole": generate_pothole_window,
        "speed_bump": generate_speed_bump_window,
        "normal_road": generate_normal_road_window,
        "device_handling_noise": generate_noise_window,
    }

    for label, gen in generators.items():
        for _ in range(samples_per_class):
            w, s = gen(rng)
            windows.append(w)
            speeds.append(s)
            labels.append(label)

    return windows, speeds, labels
