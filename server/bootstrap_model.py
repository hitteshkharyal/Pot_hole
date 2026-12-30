"""
Generates synthetic training waveforms for pothole, speed_bump, normal_road, and
device_handling_noise, trains the RandomForestClassifier, and saves model.joblib
so the ML service works out-of-the-box on first run.

Usage:
    python bootstrap_model.py
"""
from __future__ import annotations

import json
from app.model_manager import ModelManager


def main() -> None:
    print("Bootstrapping pothole classifier with synthetic 50Hz IMU dataset...")
    manager = ModelManager()
    metrics = manager.train_and_save(extra_samples=[], samples_per_class=250, seed=42)
    print(f"Saved model to: {manager.model_path}")
    print(json.dumps(metrics, indent=2))


if __name__ == "__main__":
    main()
