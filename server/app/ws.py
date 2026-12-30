from __future__ import annotations

import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import WebSocket


class ConnectionManager:
    """Manages WebSocket clients and caches paired browser/mobile GPS per device_token."""

    def __init__(self) -> None:
        self.active_connections: List[WebSocket] = []
        self.device_gps_cache: Dict[str, Dict[str, Any]] = {}

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.append(websocket)
        await websocket.send_json(
            {
                "type": "connected",
                "message": "Connected to PathaRaksha AI FastAPI live telemetry stream",
                "timestamp": datetime.now(timezone.utc).isoformat(),
            }
        )

    def disconnect(self, websocket: WebSocket) -> None:
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    def update_device_gps(self, device_token: str, coords: Dict[str, Any]) -> None:
        if not device_token:
            return
        self.device_gps_cache[device_token] = {
            **coords,
            "updated_at": time.time(),
        }

    def get_device_gps(
        self, device_token: Optional[str], max_age_seconds: float = 60.0
    ) -> Optional[Dict[str, Any]]:
        if not device_token:
            return None
        entry = self.device_gps_cache.get(device_token)
        if not entry:
            return None
        if (time.time() - entry["updated_at"]) > max_age_seconds:
            return None
        return entry

    def list_connected_devices(self) -> List[Dict[str, Any]]:
        now = time.time()
        return [
            {
                "device_token": token,
                "latitude": data["latitude"],
                "longitude": data["longitude"],
                "speed_kmh": data.get("speed_kmh", 0),
                "age_seconds": round(now - data["updated_at"]),
                "active": (now - data["updated_at"]) < 60.0,
            }
            for token, data in self.device_gps_cache.items()
        ]

    async def broadcast(self, event_type: str, payload: Any) -> None:
        message = {
            "type": event_type,
            "payload": payload,
            "timestamp": datetime.now(timezone.utc).isoformat(),
        }
        stale: List[WebSocket] = []
        for ws in list(self.active_connections):
            try:
                await ws.send_json(message)
            except Exception:
                stale.append(ws)
        for ws in stale:
            self.disconnect(ws)


ws_manager = ConnectionManager()
