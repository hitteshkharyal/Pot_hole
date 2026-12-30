from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from app.config import (
    CLUSTER_RADIUS_METERS,
    SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_URL,
    USE_SUPABASE,
)
from app.geo import bearing_degrees, haversine_meters


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _map_predicted_label_to_db(label: str) -> str:
    if label == "pothole":
        return "pothole"
    if label == "speed_bump":
        return "speed_bump"
    if label in ("normal_road", "normal"):
        return "normal"
    return "noise"


def _normalize_source(source: Optional[str]) -> str:
    s = str(source or "").lower()
    if s in ("mobile_mpu", "esp32", "nodemcu", "manual_pin"):
        return s
    if "esp32" in s:
        return "esp32"
    if "nodemcu" in s or "8266" in s:
        return "nodemcu"
    if "manual" in s:
        return "manual_pin"
    return "mobile_mpu"


class PotholeStore:
    """
    Unified data layer supporting Supabase PostgreSQL + PostGIS RPCs,
    with an automatic in-memory fallback when credentials aren't configured yet.
    """

    def __init__(self) -> None:
        self.use_supabase = USE_SUPABASE
        self.client = None
        if self.use_supabase:
            try:
                from supabase import create_client

                self.client = create_client(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY)
                # Probe tables on startup so missing schema.sql fails over cleanly instead of 500s
                self.client.table("potholes").select("id").limit(1).execute()
                print("[store] Connected to Supabase PostgreSQL + PostGIS.")
            except Exception as exc:
                print(
                    f"[store] Supabase unavailable or schema.sql not applied yet ({exc}). "
                    "Falling back to in_memory_demo mode."
                )
                self.client = None
                self.use_supabase = False

        now = datetime.now(timezone.utc)
        self._potholes: List[Dict[str, Any]] = [
            {
                "id": "11111111-1111-4111-8111-111111111101",
                "latitude": 28.6139,
                "longitude": 77.2090,
                "severity": "high",
                "confidence_score": 0.94,
                "status": "active",
                "source": "esp32",
                "confirm_count": 4,
                "smooth_pass_count": 0,
                "fake_votes": 0,
                "reported_by": None,
                "last_verified_at": now.isoformat(),
                "created_at": (now - timedelta(days=2)).isoformat(),
            },
            {
                "id": "11111111-1111-4111-8111-111111111102",
                "latitude": 28.6152,
                "longitude": 77.2112,
                "severity": "medium",
                "confidence_score": 0.86,
                "status": "active",
                "source": "mobile_mpu",
                "confirm_count": 2,
                "smooth_pass_count": 1,
                "fake_votes": 0,
                "reported_by": None,
                "last_verified_at": now.isoformat(),
                "created_at": (now - timedelta(days=1)).isoformat(),
            },
            {
                "id": "11111111-1111-4111-8111-111111111103",
                "latitude": 28.6126,
                "longitude": 77.2072,
                "severity": "low",
                "confidence_score": 0.72,
                "status": "active",
                "source": "nodemcu",
                "confirm_count": 1,
                "smooth_pass_count": 2,
                "fake_votes": 1,
                "reported_by": None,
                "last_verified_at": now.isoformat(),
                "created_at": (now - timedelta(hours=10)).isoformat(),
            },
        ]
        self._sensor_samples: List[Dict[str, Any]] = []
        self._removal_requests: List[Dict[str, Any]] = [
            {
                "id": "22222222-2222-4222-8222-222222222201",
                "pothole_id": "11111111-1111-4111-8111-111111111103",
                "requested_by": None,
                "reason": "fake",
                "status": "pending",
                "admin_note": "Possible expansion joint rather than pothole",
                "created_at": (now - timedelta(hours=2)).isoformat(),
            }
        ]
        self._new_feedback_since_retrain = 0

    @property
    def storage_mode(self) -> str:
        return "supabase_postgis" if self.use_supabase else "in_memory_demo"

    def list_potholes(self, status: str = "active") -> List[Dict[str, Any]]:
        if self.use_supabase and self.client is not None:
            q = (
                self.client.table("potholes")
                .select(
                    "id,latitude,longitude,severity,confidence_score,status,source,"
                    "confirm_count,smooth_pass_count,fake_votes,reported_by,last_verified_at,created_at"
                )
                .order("created_at", desc=True)
            )
            if status and status != "all":
                q = q.eq("status", status)
            return q.execute().data or []

        items = [p for p in self._potholes if (status in (None, "", "all") or p["status"] == status)]
        return sorted(items, key=lambda x: x["created_at"], reverse=True)

    def get_pothole_by_id(self, pothole_id: str) -> Optional[Dict[str, Any]]:
        if self.use_supabase and self.client is not None:
            resp = (
                self.client.table("potholes")
                .select(
                    "id,latitude,longitude,severity,confidence_score,status,source,"
                    "confirm_count,smooth_pass_count,fake_votes,reported_by,last_verified_at,created_at"
                )
                .eq("id", pothole_id)
                .limit(1)
                .execute()
            )
            return resp.data[0] if resp.data else None

        return next((p for p in self._potholes if p["id"] == pothole_id), None)

    def get_potholes_ahead(
        self, user_lat: float, user_lng: float, radius_meters: int = 80
    ) -> List[Dict[str, Any]]:
        if self.use_supabase and self.client is not None:
            resp = self.client.rpc(
                "get_potholes_ahead",
                {
                    "user_lat": float(user_lat),
                    "user_lng": float(user_lng),
                    "radius_meters": int(radius_meters),
                },
            ).execute()
            return resp.data or []

        results = []
        for p in self._potholes:
            if p["status"] != "active":
                continue
            dist = haversine_meters(user_lat, user_lng, p["latitude"], p["longitude"])
            if dist <= radius_meters:
                results.append(
                    {
                        **p,
                        "distance_meters": dist,
                        "bearing_degrees": bearing_degrees(
                            user_lat, user_lng, p["latitude"], p["longitude"]
                        ),
                    }
                )
        return sorted(results, key=lambda x: x["distance_meters"])

    def find_nearby_pothole(
        self, lat: float, lng: float, cluster_radius: int = CLUSTER_RADIUS_METERS
    ) -> Optional[Dict[str, Any]]:
        if self.use_supabase and self.client is not None:
            resp = self.client.rpc(
                "find_nearby_pothole",
                {
                    "lat": float(lat),
                    "lng": float(lng),
                    "cluster_radius": int(cluster_radius),
                },
            ).execute()
            return resp.data[0] if resp.data else None

        best = None
        for p in self._potholes:
            if p["status"] != "active":
                continue
            dist = haversine_meters(lat, lng, p["latitude"], p["longitude"])
            if dist <= cluster_radius and (best is None or dist < best["distance_meters"]):
                best = {**p, "distance_meters": dist}
        return best

    def create_pothole(
        self,
        latitude: float,
        longitude: float,
        severity: str = "medium",
        confidence_score: float = 0.8,
        source: str = "mobile_mpu",
        reported_by: Optional[str] = None,
    ) -> Dict[str, Any]:
        payload = {
            "latitude": float(latitude),
            "longitude": float(longitude),
            "severity": severity if severity in ("low", "medium", "high") else "medium",
            "confidence_score": max(0.0, min(1.0, float(confidence_score))),
            "status": "active",
            "source": _normalize_source(source),
            "confirm_count": 1,
            "smooth_pass_count": 0,
            "fake_votes": 0,
            "reported_by": reported_by,
            "last_verified_at": _now_iso(),
        }
        if self.use_supabase and self.client is not None:
            resp = self.client.table("potholes").insert(payload).execute()
            return resp.data[0]

        created = {"id": str(uuid.uuid4()), **payload, "created_at": _now_iso()}
        self._potholes.insert(0, created)
        return created

    def update_pothole(self, pothole_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if self.use_supabase and self.client is not None:
            resp = self.client.table("potholes").update(patch).eq("id", pothole_id).execute()
            return resp.data[0] if resp.data else None

        for idx, p in enumerate(self._potholes):
            if p["id"] == pothole_id:
                self._potholes[idx] = {**p, **patch}
                return self._potholes[idx]
        return None

    def delete_pothole(self, pothole_id: str) -> bool:
        if self.use_supabase and self.client is not None:
            self.client.table("potholes").delete().eq("id", pothole_id).execute()
            return True

        for idx, p in enumerate(self._potholes):
            if p["id"] == pothole_id:
                self._potholes.pop(idx)
                return True
        return False

    def insert_sensor_sample(
        self,
        pothole_id: Optional[str],
        device_type: str,
        speed_kmh: float,
        raw_window_json: List[Dict[str, Any]],
        extracted_features: Dict[str, Any],
        predicted_label: str,
        user_verified_label: Optional[str] = None,
    ) -> Dict[str, Any]:
        row = {
            "pothole_id": pothole_id,
            "device_type": device_type,
            "speed_kmh": float(speed_kmh or 0.0),
            "raw_window_json": raw_window_json,
            "extracted_features": extracted_features,
            "predicted_label": _map_predicted_label_to_db(predicted_label),
            "user_verified_label": user_verified_label,
            "used_for_training": False,
        }
        if self.use_supabase and self.client is not None:
            resp = self.client.table("sensor_samples").insert(row).execute()
            return resp.data[0]

        created = {"id": str(uuid.uuid4()), **row, "created_at": _now_iso()}
        self._sensor_samples.append(created)
        return created

    def mark_samples_verified_by_pothole(self, pothole_id: str, verified_label: str) -> int:
        if self.use_supabase and self.client is not None:
            resp = (
                self.client.table("sensor_samples")
                .update({"user_verified_label": verified_label, "used_for_training": False})
                .eq("pothole_id", pothole_id)
                .execute()
            )
            return len(resp.data or [])

        updated = 0
        for s in self._sensor_samples:
            if s.get("pothole_id") == pothole_id:
                s["user_verified_label"] = verified_label
                s["used_for_training"] = False
                updated += 1
        self._new_feedback_since_retrain += max(1, updated)
        return updated

    def get_pending_feedback_count(self) -> int:
        if self.use_supabase and self.client is not None:
            resp = (
                self.client.table("sensor_samples")
                .select("id", count="exact")
                .not_.is_("user_verified_label", "null")
                .eq("used_for_training", False)
                .execute()
            )
            return resp.count or 0
        return self._new_feedback_since_retrain

    def get_feedback_stats(self) -> Dict[str, int]:
        if self.use_supabase and self.client is not None:
            verified_total = (
                self.client.table("sensor_samples")
                .select("id", count="exact")
                .not_.is_("user_verified_label", "null")
                .execute()
                .count
                or 0
            )
            fake_total = (
                self.client.table("sensor_samples")
                .select("id", count="exact")
                .eq("user_verified_label", "fake")
                .execute()
                .count
                or 0
            )
            pending = (
                self.client.table("sensor_samples")
                .select("id", count="exact")
                .not_.is_("user_verified_label", "null")
                .eq("used_for_training", False)
                .execute()
                .count
                or 0
            )
            return {
                "total_verified_samples": verified_total,
                "fake_feedback_count": fake_total,
                "pending_retrain_samples": pending,
            }

        verified = [s for s in self._sensor_samples if s.get("user_verified_label")]
        return {
            "total_verified_samples": len(verified),
            "fake_feedback_count": sum(1 for s in verified if s.get("user_verified_label") == "fake"),
            "pending_retrain_samples": self._new_feedback_since_retrain,
        }

    def get_inline_verified_samples(self) -> List[Dict[str, Any]]:
        return [
            {
                "speed_kmh": s["speed_kmh"],
                "raw_window_json": s["raw_window_json"],
                "extracted_features": s["extracted_features"],
                "user_verified_label": s["user_verified_label"],
            }
            for s in self._sensor_samples
            if s.get("user_verified_label")
        ]

    def reset_pending_retrain_counter(self) -> None:
        self._new_feedback_since_retrain = 0
        for s in self._sensor_samples:
            if s.get("user_verified_label"):
                s["used_for_training"] = True

    def create_removal_request(
        self,
        pothole_id: str,
        reason: str = "fake",
        requested_by: Optional[str] = None,
        admin_note: Optional[str] = None,
    ) -> Dict[str, Any]:
        row = {
            "pothole_id": pothole_id,
            "requested_by": requested_by,
            "reason": reason,
            "status": "pending",
            "admin_note": admin_note,
        }
        if self.use_supabase and self.client is not None:
            resp = self.client.table("removal_requests").insert(row).execute()
            return resp.data[0]

        created = {"id": str(uuid.uuid4()), **row, "created_at": _now_iso()}
        self._removal_requests.insert(0, created)
        return created

    def list_removal_requests(self, status: str = "all") -> List[Dict[str, Any]]:
        if self.use_supabase and self.client is not None:
            q = (
                self.client.table("removal_requests")
                .select(
                    "id,pothole_id,requested_by,reason,status,admin_note,created_at,"
                    "potholes(id,latitude,longitude,severity,confidence_score,status,source,confirm_count,fake_votes)"
                )
                .order("created_at", desc=True)
            )
            if status and status != "all":
                q = q.eq("status", status)
            return q.execute().data or []

        items = [
            {
                **r,
                "potholes": next((p for p in self._potholes if p["id"] == r["pothole_id"]), None),
            }
            for r in self._removal_requests
            if (status in (None, "", "all") or r["status"] == status)
        ]
        return sorted(items, key=lambda x: x["created_at"], reverse=True)

    def update_removal_request(self, req_id: str, patch: Dict[str, Any]) -> Optional[Dict[str, Any]]:
        if self.use_supabase and self.client is not None:
            resp = self.client.table("removal_requests").update(patch).eq("id", req_id).execute()
            return resp.data[0] if resp.data else None

        for idx, r in enumerate(self._removal_requests):
            if r["id"] == req_id:
                self._removal_requests[idx] = {**r, **patch}
                return self._removal_requests[idx]
        return None


store = PotholeStore()
