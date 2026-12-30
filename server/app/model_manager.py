"""
Model lifecycle manager: loads/saves model.joblib, performs predictions,
hot-reloads after retraining, and integrates active-learning feedback from Supabase.
"""
from __future__ import annotations

import json
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import train_test_split

from app.config import (
    LABEL_MAP,
    METRICS_PATH,
    MIN_SPEED_KMH,
    MODEL_PATH,
    SAMPLE_RATE_HZ,
    SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_URL,
)
from app.features import (
    FEATURE_NAMES,
    estimate_severity,
    extract_features,
    features_to_vector,
    physics_prefilter,
)
from app.synthetic_data import generate_dataset


class ModelManager:
    def __init__(self, model_path: Path = MODEL_PATH, metrics_path: Path = METRICS_PATH):
        self.model_path = Path(model_path)
        self.metrics_path = Path(metrics_path)
        self._lock = threading.RLock()
        self.model: Optional[RandomForestClassifier] = None
        self.metrics: Dict[str, Any] = {}
        self.load_or_bootstrap()

    def load_or_bootstrap(self) -> None:
        with self._lock:
            if self.model_path.exists():
                try:
                    payload = joblib.load(self.model_path)
                    self.model = payload["model"] if isinstance(payload, dict) else payload
                    if self.metrics_path.exists():
                        self.metrics = json.loads(self.metrics_path.read_text(encoding="utf-8"))
                    return
                except Exception as exc:
                    print(
                        f"[model_manager] Failed to load {self.model_path} "
                        f"(likely scikit-learn version mismatch): {exc}. "
                        "Re-bootstrapping model cleanly with current environment..."
                    )
            self.train_and_save(extra_samples=[])

    def train_and_save(
        self,
        extra_samples: Optional[List[Dict[str, Any]]] = None,
        samples_per_class: int = 250,
        seed: int = 42,
    ) -> Dict[str, Any]:
        extra_samples = extra_samples or []
        windows, speeds, labels = generate_dataset(samples_per_class=samples_per_class, seed=seed)

        X_rows: List[np.ndarray] = []
        y_rows: List[str] = []
        sample_weights: List[float] = []

        for w, s, lbl in zip(windows, speeds, labels):
            feats = extract_features(w, s, fs=SAMPLE_RATE_HZ)
            X_rows.append(features_to_vector(feats))
            y_rows.append(lbl)
            sample_weights.append(1.0)

        # Merge user-verified feedback samples with higher sample weight (active learning)
        user_feedback_count = 0
        fake_feedback_count = 0
        for row in extra_samples:
            raw_lbl = str(row.get("user_verified_label") or "").lower().strip()
            mapped_lbl = LABEL_MAP.get(raw_lbl)
            if not mapped_lbl:
                continue

            feats = row.get("extracted_features")
            if not feats or not isinstance(feats, dict):
                raw_win = row.get("raw_window_json")
                if not raw_win:
                    continue
                if isinstance(raw_win, str):
                    raw_win = json.loads(raw_win)
                spd = float(row.get("speed_kmh", 25.0))
                feats = extract_features(raw_win, spd, fs=SAMPLE_RATE_HZ)

            X_rows.append(features_to_vector(feats))
            y_rows.append(mapped_lbl)
            # Weight user-corrected samples significantly higher
            weight = 5.0 if mapped_lbl == "device_handling_noise" else 3.5
            sample_weights.append(weight)
            user_feedback_count += 1
            if raw_lbl == "fake":
                fake_feedback_count += 1

        X = np.vstack(X_rows)
        y = np.array(y_rows)
        w = np.array(sample_weights, dtype=np.float64)

        X_train, X_test, y_train, y_test, w_train, _ = train_test_split(
            X, y, w, test_size=0.2, random_state=seed, stratify=y
        )

        clf = RandomForestClassifier(
            n_estimators=180,
            max_depth=16,
            min_samples_leaf=2,
            class_weight="balanced",
            random_state=seed,
            n_jobs=-1,
        )
        clf.fit(X_train, y_train, sample_weight=w_train)

        y_pred = clf.predict(X_test)
        acc = float(accuracy_score(y_test, y_pred))
        f1_macro = float(f1_score(y_test, y_pred, average="macro"))
        f1_weighted = float(f1_score(y_test, y_pred, average="weighted"))

        metrics = {
            "accuracy": round(acc, 4),
            "f1_macro": round(f1_macro, 4),
            "f1_weighted": round(f1_weighted, 4),
            "total_training_samples": int(len(X)),
            "synthetic_samples": int(len(windows)),
            "user_feedback_samples": int(user_feedback_count),
            "fake_feedback_samples": int(fake_feedback_count),
            "classes": sorted(list(set(y_rows))),
            "feature_count": len(FEATURE_NAMES),
            "last_trained_at": datetime.now(timezone.utc).isoformat(),
            "model_type": "RandomForestClassifier",
        }

        payload = {
            "model": clf,
            "feature_names": FEATURE_NAMES,
            "metrics": metrics,
        }

        with self._lock:
            self.model_path.parent.mkdir(parents=True, exist_ok=True)
            joblib.dump(payload, self.model_path)
            self.metrics_path.write_text(json.dumps(metrics, indent=2), encoding="utf-8")
            # Hot-reload in memory
            self.model = clf
            self.metrics = metrics

        return metrics

    def predict(
        self,
        window: List[Dict[str, float]],
        speed_kmh: float,
        sample_rate_hz: float = SAMPLE_RATE_HZ,
    ) -> Dict[str, Any]:
        passed, reason = physics_prefilter(window, speed_kmh, min_speed_kmh=MIN_SPEED_KMH)
        if not passed:
            return {
                "is_pothole": False,
                "label": "device_handling_noise",
                "confidence": 0.99,
                "severity": "low",
                "prefilter_passed": False,
                "prefilter_reason": reason,
                "features": {},
            }

        features = extract_features(window, speed_kmh, fs=sample_rate_hz)
        vec = features_to_vector(features).reshape(1, -1)

        with self._lock:
            if self.model is None:
                self.load_or_bootstrap()
            probs = self.model.predict_proba(vec)[0]
            classes = list(self.model.classes_)

        best_idx = int(np.argmax(probs))
        label = str(classes[best_idx])
        confidence = float(probs[best_idx])
        is_pothole = label == "pothole" and confidence >= 0.50
        severity = estimate_severity(features) if is_pothole else "low"

        prob_map = {str(c): round(float(p), 4) for c, p in zip(classes, probs)}

        return {
            "is_pothole": is_pothole,
            "label": label,
            "confidence": round(confidence, 4),
            "severity": severity,
            "prefilter_passed": True,
            "prefilter_reason": "passed",
            "probabilities": prob_map,
            "features": features,
        }

    def retrain_from_supabase(
        self,
        inline_samples: Optional[List[Dict[str, Any]]] = None,
    ) -> Dict[str, Any]:
        """
        Pulls all user-verified sensor_samples from Supabase (if configured),
        optionally merges inline_samples passed by the backend (for demo/fallback mode),
        retrains & hot-reloads the model, and marks fetched Supabase samples as used_for_training=true.
        """
        verified_rows: List[Dict[str, Any]] = []
        supabase_ids: List[str] = []
        sb_client = None

        if (
            SUPABASE_URL
            and SUPABASE_SERVICE_ROLE_KEY
            and "your-project-ref" not in SUPABASE_URL
            and "••" not in SUPABASE_SERVICE_ROLE_KEY
        ):
            try:
                from supabase import create_client

                sb_client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
                resp = (
                    sb_client.table("sensor_samples")
                    .select("id,speed_kmh,raw_window_json,extracted_features,user_verified_label")
                    .not_.is_("user_verified_label", "null")
                    .execute()
                )
                for row in resp.data or []:
                    verified_rows.append(row)
                    if row.get("id"):
                        supabase_ids.append(row["id"])
            except Exception as exc:
                print(f"[retrain] Supabase fetch warning: {exc}")

        if inline_samples:
            verified_rows.extend(inline_samples)

        metrics = self.train_and_save(extra_samples=verified_rows)

        marked_count = 0
        if sb_client is not None and supabase_ids:
            try:
                sb_client.table("sensor_samples").update({"used_for_training": True}).in_(
                    "id", supabase_ids
                ).execute()
                marked_count = len(supabase_ids)
            except Exception as exc:
                print(f"[retrain] Failed marking samples as used_for_training: {exc}")

        return {
            "status": "retrained",
            "marked_used_count": marked_count,
            "verified_samples_included": len(verified_rows),
            "metrics": metrics,
        }

    def get_status(self) -> Dict[str, Any]:
        with self._lock:
            return {
                "loaded": self.model is not None,
                "model_path": str(self.model_path),
                "min_speed_kmh": MIN_SPEED_KMH,
                "sample_rate_hz": SAMPLE_RATE_HZ,
                "metrics": self.metrics,
            }
