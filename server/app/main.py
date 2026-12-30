"""
Unified PathaRaksha AI Server — FastAPI + WebSocket + ML Classifier + Firmware Generator.
Runs as ONE single Python service (ideal for Render Free Tier).
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import Depends, FastAPI, Header, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field

from app.auth import auth_store, decode_token

from app.config import (
    AUTO_REMOVE_FAKE_VOTES,
    AUTO_REPAIR_SMOOTH_PASSES,
    CLUSTER_RADIUS_METERS,
    CORS_ALLOW_ALL,
    CORS_ORIGINS,
    RETRAIN_THRESHOLD,
    SAMPLE_RATE_HZ,
)
from app.firmware_generator import generate_firmware, get_pinout_info
from app.model_manager import ModelManager
from app.pothole_store import store
from app.ws import ws_manager

app = FastAPI(
    title="PathaRaksha AI Unified API",
    description="Single-service FastAPI backend combining Pothole REST API, WebSocket hub, ESP32/NodeMCU firmware generator, and ML classifier.",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"] if CORS_ALLOW_ALL else CORS_ORIGINS,
    allow_credentials=not CORS_ALLOW_ALL,
    allow_methods=["*"],
    allow_headers=["*"],
)

model_manager = ModelManager()


# ==============================================================================
# Request Models
# ==============================================================================
class SensorPoint(BaseModel):
    ax: float = 0.0
    ay: float = 0.0
    az: float = 9.81
    gx: float = 0.0
    gy: float = 0.0
    gz: float = 0.0


class PredictRequest(BaseModel):
    window: List[SensorPoint]
    speed_kmh: float = Field(..., ge=0.0)
    sample_rate_hz: float = Field(default=SAMPLE_RATE_HZ, gt=1.0, le=500.0)


class RetrainRequest(BaseModel):
    inline_samples: Optional[List[Dict[str, Any]]] = None


class DeviceGpsRequest(BaseModel):
    device_token: str
    latitude: float
    longitude: float
    speed_kmh: float = 0.0
    heading: Optional[float] = None


class IngestRequest(BaseModel):
    device_token: Optional[str] = None
    source: str = "mobile_mpu"
    device_type: Optional[str] = None
    sample_rate_hz: float = SAMPLE_RATE_HZ
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    speed_kmh: Optional[float] = None
    reported_by: Optional[str] = None
    window: List[SensorPoint]


class SmoothPassRequest(BaseModel):
    pothole_id: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    speed_kmh: float = 0.0


class ManualPotholeRequest(BaseModel):
    latitude: float
    longitude: float
    severity: str = "medium"
    reported_by: Optional[str] = None


class ReportStatusRequest(BaseModel):
    reason: str = "fake"
    note: str = ""
    requested_by: Optional[str] = None


class AdminReviewRequest(BaseModel):
    action: str
    admin_note: str = ""


class FirmwareGenerateRequest(BaseModel):
    board: str = "esp32"
    wifi_ssid: str = "YOUR_WIFI_SSID"
    wifi_password: str = "YOUR_WIFI_PASSWORD"
    gps_source: str = "device_browser_gps"
    api_base_url: str = "http://192.168.1.100:5000"
    device_token: str = "pothole-device-001"
    format: str = "download"  # 'download' | 'json'


class SignupRequest(BaseModel):
    email: str
    password: str
    name: str = ""


class LoginRequest(BaseModel):
    email: str
    password: str


class ChangePasswordRequest(BaseModel):
    current_password: str
    new_password: str


def _get_current_user(authorization: Optional[str] = Header(default=None)) -> Dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Authentication required")
    token = authorization.split(" ", 1)[1].strip()
    payload = decode_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired token")
    user = auth_store.get_user_by_id(payload["sub"])
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    return user


# ==============================================================================
# Auth Routes (/api/auth/*)
# ==============================================================================
@app.post("/api/auth/signup", status_code=201)
def auth_signup(req: SignupRequest) -> Dict[str, Any]:
    try:
        return auth_store.register(email=req.email, password=req.password, name=req.name)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/api/auth/login")
def auth_login(req: LoginRequest) -> Dict[str, Any]:
    try:
        return auth_store.login(email=req.email, password=req.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc)) from exc


@app.get("/api/auth/me")
def auth_me(user: Dict[str, Any] = Depends(_get_current_user)) -> Dict[str, Any]:
    return {"user": user}


@app.post("/api/auth/change-password")
def auth_change_password(
    req: ChangePasswordRequest,
    user: Dict[str, Any] = Depends(_get_current_user),
) -> Dict[str, Any]:
    try:
        return auth_store.change_password(
            user_id=user["id"],
            current_password=req.current_password,
            new_password=req.new_password,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


# ==============================================================================
# Health & Direct ML Routes
# ==============================================================================
@app.get("/health")
@app.get("/api/health")
def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "patharaksha-unified-fastapi",
        "storage_mode": store.storage_mode,
        "ml_service_reachable": model_manager.model is not None,
        "model_loaded": model_manager.model is not None,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }


@app.get("/model/status")
def model_status() -> Dict[str, Any]:
    return model_manager.get_status()


@app.post("/predict")
def predict(req: PredictRequest) -> Dict[str, Any]:
    try:
        raw_window = [p.model_dump() for p in req.window]
        return model_manager.predict(
            window=raw_window,
            speed_kmh=req.speed_kmh,
            sample_rate_hz=req.sample_rate_hz,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@app.post("/retrain")
def retrain(req: Optional[RetrainRequest] = None) -> Dict[str, Any]:
    inline = req.inline_samples if req else None
    if inline is None and not store.use_supabase:
        inline = store.get_inline_verified_samples()
    res = model_manager.retrain_from_supabase(inline_samples=inline)
    store.reset_pending_retrain_counter()
    return res


# ==============================================================================
# WebSocket Hub (/ws)
# ==============================================================================
@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await ws_manager.connect(websocket)
    try:
        while True:
            msg = await websocket.receive_json()
            if msg.get("type") == "register_gps" and msg.get("device_token"):
                lat = msg.get("latitude")
                lng = msg.get("longitude")
                if isinstance(lat, (int, float)) and isinstance(lng, (int, float)):
                    ws_manager.update_device_gps(
                        msg["device_token"],
                        {
                            "latitude": float(lat),
                            "longitude": float(lng),
                            "speed_kmh": float(msg.get("speed_kmh") or 0.0),
                            "heading": msg.get("heading"),
                        },
                    )
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)


# ==============================================================================
# Telemetry Routes (/api/telemetry/*)
# ==============================================================================
@app.post("/api/telemetry/device-gps")
async def update_device_gps(req: DeviceGpsRequest) -> Dict[str, Any]:
    ws_manager.update_device_gps(
        req.device_token,
        {
            "latitude": req.latitude,
            "longitude": req.longitude,
            "speed_kmh": req.speed_kmh,
            "heading": req.heading,
        },
    )
    await ws_manager.broadcast("device_gps", req.model_dump())
    return {"status": "ok", **req.model_dump()}


@app.post("/api/telemetry/ingest")
async def ingest_telemetry(req: IngestRequest) -> Dict[str, Any]:
    if not req.window:
        raise HTTPException(status_code=400, detail="Sensor window array is required")

    lat = req.latitude
    lng = req.longitude
    speed_kmh = req.speed_kmh
    gps_source_used = "packet"

    if lat is None or lng is None:
        paired = ws_manager.get_device_gps(req.device_token)
        if not paired:
            raise HTTPException(
                status_code=422,
                detail="Missing GPS coordinates and no active paired browser/mobile GPS found for device_token",
            )
        lat = paired["latitude"]
        lng = paired["longitude"]
        if speed_kmh is None:
            speed_kmh = paired.get("speed_kmh", 0.0)
        gps_source_used = "paired_device_gps"

    speed_kmh = float(speed_kmh or 0.0)
    raw_window = [p.model_dump() for p in req.window]

    # Live waveform broadcast for Firmware Generator chart
    await ws_manager.broadcast(
        "telemetry_waveform",
        {
            "device_token": req.device_token or req.source,
            "source": req.source,
            "speed_kmh": speed_kmh,
            "latitude": lat,
            "longitude": lng,
            "gps_source_used": gps_source_used,
            "window": raw_window[-100:],
        },
    )

    # In-process ML classification (zero HTTP hop!)
    prediction = model_manager.predict(
        window=raw_window,
        speed_kmh=speed_kmh,
        sample_rate_hz=req.sample_rate_hz,
    )

    pothole_action = "none"
    pothole_record = None
    nearby = store.find_nearby_pothole(lat, lng, CLUSTER_RADIUS_METERS)

    if prediction["is_pothole"]:
        if nearby:
            next_confirm = int(nearby.get("confirm_count") or 1) + 1
            boosted = min(0.99, max(float(nearby.get("confidence_score") or 0.5), prediction["confidence"]) + 0.04)
            pothole_record = store.update_pothole(
                nearby["id"],
                {
                    "confirm_count": next_confirm,
                    "confidence_score": round(boosted, 4),
                    "smooth_pass_count": 0,
                    "last_verified_at": datetime.now(timezone.utc).isoformat(),
                },
            )
            pothole_action = "clustered_confirmed"
            await ws_manager.broadcast("pothole_updated", pothole_record)
        else:
            pothole_record = store.create_pothole(
                latitude=lat,
                longitude=lng,
                severity=prediction.get("severity", "medium"),
                confidence_score=prediction.get("confidence", 0.75),
                source=req.source,
                reported_by=req.reported_by,
            )
            pothole_action = "created"
            await ws_manager.broadcast("pothole_created", pothole_record)
    elif nearby and speed_kmh > 15.0 and prediction["label"] in ("normal_road", "normal"):
        next_smooth = int(nearby.get("smooth_pass_count") or 0) + 1
        should_repair = next_smooth >= AUTO_REPAIR_SMOOTH_PASSES
        pothole_record = store.update_pothole(
            nearby["id"],
            {
                "smooth_pass_count": next_smooth,
                "status": "repaired" if should_repair else "active",
                "last_verified_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        pothole_action = "auto_repaired" if should_repair else "smooth_pass_recorded"
        await ws_manager.broadcast(
            "pothole_repaired" if should_repair else "pothole_updated",
            pothole_record,
        )

    sample = store.insert_sensor_sample(
        pothole_id=pothole_record["id"] if pothole_record else (nearby["id"] if nearby else None),
        device_type=req.device_type or req.source,
        speed_kmh=speed_kmh,
        raw_window_json=raw_window,
        extracted_features=prediction.get("features") or {},
        predicted_label=prediction["label"],
    )

    return {
        "prediction": prediction,
        "action": pothole_action,
        "gps_source_used": gps_source_used,
        "pothole": pothole_record,
        "sample_id": sample["id"],
    }


@app.post("/api/telemetry/smooth-pass")
async def smooth_pass(req: SmoothPassRequest) -> Dict[str, Any]:
    if req.speed_kmh <= 15.0:
        return {"status": "ignored", "reason": "speed <= 15 km/h"}

    target = None
    if req.pothole_id:
        target = store.get_pothole_by_id(req.pothole_id)
    elif req.latitude is not None and req.longitude is not None:
        target = store.find_nearby_pothole(req.latitude, req.longitude, CLUSTER_RADIUS_METERS)

    if not target or target.get("status") != "active":
        return {"status": "ignored", "reason": "no active nearby pothole"}

    next_smooth = int(target.get("smooth_pass_count") or 0) + 1
    should_repair = next_smooth >= AUTO_REPAIR_SMOOTH_PASSES
    updated = store.update_pothole(
        target["id"],
        {
            "smooth_pass_count": next_smooth,
            "status": "repaired" if should_repair else "active",
            "last_verified_at": datetime.now(timezone.utc).isoformat(),
        },
    )
    await ws_manager.broadcast("pothole_repaired" if should_repair else "pothole_updated", updated)
    return {"status": "auto_repaired" if should_repair else "recorded", "pothole": updated}


# ==============================================================================
# Pothole Routes (/api/potholes/*)
# ==============================================================================
@app.get("/api/potholes")
def list_potholes(status: str = Query(default="active")) -> Dict[str, Any]:
    items = store.list_potholes(status=status)
    return {"count": len(items), "potholes": items}


@app.get("/api/potholes/ahead")
def get_potholes_ahead(
    lat: float = Query(...),
    lng: float = Query(...),
    radius: int = Query(default=80),
) -> Dict[str, Any]:
    items = store.get_potholes_ahead(lat, lng, radius)
    return {"count": len(items), "radius_meters": radius, "potholes": items}


@app.post("/api/potholes/manual", status_code=201)
async def create_manual_pothole(req: ManualPotholeRequest) -> Dict[str, Any]:
    nearby = store.find_nearby_pothole(req.latitude, req.longitude, CLUSTER_RADIUS_METERS)
    if nearby:
        updated = store.update_pothole(
            nearby["id"],
            {
                "confirm_count": int(nearby.get("confirm_count") or 1) + 1,
                "confidence_score": min(0.99, float(nearby.get("confidence_score") or 0.7) + 0.05),
                "smooth_pass_count": 0,
                "last_verified_at": datetime.now(timezone.utc).isoformat(),
            },
        )
        await ws_manager.broadcast("pothole_updated", updated)
        return {"action": "clustered_confirmed", "pothole": updated}

    created = store.create_pothole(
        latitude=req.latitude,
        longitude=req.longitude,
        severity=req.severity,
        confidence_score=0.9,
        source="manual_pin",
        reported_by=req.reported_by,
    )
    await ws_manager.broadcast("pothole_created", created)
    return {"action": "created", "pothole": created}


@app.post("/api/potholes/{pothole_id}/report-status")
async def report_pothole_status(pothole_id: str, req: ReportStatusRequest) -> Dict[str, Any]:
    if req.reason not in ("filled", "fake", "duplicate"):
        raise HTTPException(status_code=400, detail="reason must be 'filled', 'fake', or 'duplicate'")

    pothole = store.get_pothole_by_id(pothole_id)
    if not pothole:
        raise HTTPException(status_code=404, detail="Pothole not found")

    updated_pothole = pothole
    auto_retrained = False
    retrain_result = None
    removed_immediately = False

    if req.reason == "fake":
        next_fake_votes = int(pothole.get("fake_votes") or 0) + 1
        removed_immediately = next_fake_votes >= AUTO_REMOVE_FAKE_VOTES
        updated_pothole = store.update_pothole(
            pothole_id,
            {
                "fake_votes": next_fake_votes,
                "status": "fake" if removed_immediately else pothole["status"],
            },
        )
        store.mark_samples_verified_by_pothole(pothole_id, "fake")

        pending = store.get_pending_feedback_count()
        if pending >= RETRAIN_THRESHOLD:
            inline = None if store.use_supabase else store.get_inline_verified_samples()
            retrain_result = model_manager.retrain_from_supabase(inline_samples=inline)
            store.reset_pending_retrain_counter()
            auto_retrained = True
            await ws_manager.broadcast("ml_retrained", retrain_result)
    elif req.reason == "filled":
        updated_pothole = store.update_pothole(pothole_id, {"status": "pending_review"})

    removal_req = store.create_removal_request(
        pothole_id=pothole_id,
        reason=req.reason,
        requested_by=req.requested_by,
        admin_note=req.note or f"User reported pothole as {req.reason}",
    )

    await ws_manager.broadcast(
        "pothole_removed" if removed_immediately else "pothole_updated",
        updated_pothole,
    )
    await ws_manager.broadcast("removal_request_created", removal_req)

    return {
        "pothole": updated_pothole,
        "removal_request": removal_req,
        "removed_immediately": removed_immediately,
        "auto_retrained": auto_retrained,
        "retrain_result": retrain_result,
    }


# ==============================================================================
# Admin Routes (/api/admin/*)
# ==============================================================================
@app.get("/api/admin/requests")
def admin_list_requests(status: str = Query(default="all")) -> Dict[str, Any]:
    reqs = store.list_removal_requests(status=status)
    return {"count": len(reqs), "requests": reqs}


@app.patch("/api/admin/requests/{req_id}")
async def admin_review_request(req_id: str, req: AdminReviewRequest) -> Dict[str, Any]:
    if req.action not in ("approved", "rejected"):
        raise HTTPException(status_code=400, detail="action must be 'approved' or 'rejected'")

    updated_req = store.update_removal_request(
        req_id, {"status": req.action, "admin_note": req.admin_note}
    )
    if not updated_req:
        raise HTTPException(status_code=404, detail="Removal request not found")

    updated_pothole = None
    if req.action == "approved":
        next_status = "repaired" if updated_req["reason"] == "filled" else "fake"
        updated_pothole = store.update_pothole(updated_req["pothole_id"], {"status": next_status})
        if updated_req["reason"] == "fake":
            store.mark_samples_verified_by_pothole(updated_req["pothole_id"], "fake")
        await ws_manager.broadcast("pothole_removed", updated_pothole)
    else:
        updated_pothole = store.update_pothole(updated_req["pothole_id"], {"status": "active"})
        await ws_manager.broadcast("pothole_updated", updated_pothole)

    await ws_manager.broadcast("removal_request_updated", updated_req)
    return {"request": updated_req, "pothole": updated_pothole}


@app.get("/api/admin/ml-status")
def admin_ml_status() -> Dict[str, Any]:
    return {
        "reachable": model_manager.model is not None,
        **model_manager.get_status(),
        "feedback": store.get_feedback_stats(),
        "storage_mode": store.storage_mode,
    }


@app.post("/api/admin/retrain")
async def admin_retrain() -> Dict[str, Any]:
    inline = None if store.use_supabase else store.get_inline_verified_samples()
    result = model_manager.retrain_from_supabase(inline_samples=inline)
    store.reset_pending_retrain_counter()
    await ws_manager.broadcast("ml_retrained", result)
    return result


@app.delete("/api/admin/potholes/{pothole_id}")
async def admin_delete_pothole(pothole_id: str) -> Dict[str, Any]:
    if not store.delete_pothole(pothole_id):
        raise HTTPException(status_code=404, detail="Pothole not found")
    await ws_manager.broadcast("pothole_removed", {"id": pothole_id})
    return {"deleted": True, "id": pothole_id}


@app.patch("/api/admin/potholes/{pothole_id}/restore")
async def admin_restore_pothole(pothole_id: str) -> Dict[str, Any]:
    updated = store.update_pothole(
        pothole_id, {"status": "active", "smooth_pass_count": 0, "fake_votes": 0}
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Pothole not found")
    await ws_manager.broadcast("pothole_created", updated)
    return {"pothole": updated}


# ==============================================================================
# Firmware Generator Routes (/api/firmware/*)
# ==============================================================================
@app.post("/api/firmware/generate")
def firmware_generate(req: FirmwareGenerateRequest):
    if req.board not in ("esp32", "esp8266_nodemcu"):
        raise HTTPException(status_code=400, detail="board must be 'esp32' or 'esp8266_nodemcu'")
    if req.gps_source not in ("hardware_gps", "device_browser_gps"):
        raise HTTPException(status_code=400, detail="gps_source must be 'hardware_gps' or 'device_browser_gps'")

    result = generate_firmware(
        board=req.board,
        wifi_ssid=req.wifi_ssid,
        wifi_password=req.wifi_password,
        gps_source=req.gps_source,
        api_base_url=req.api_base_url,
        device_token=req.device_token,
    )
    if req.format == "json":
        return result

    return PlainTextResponse(
        content=result["code"],
        headers={"Content-Disposition": f'attachment; filename="{result["filename"]}"'},
    )


@app.get("/api/firmware/pinout")
def firmware_pinout(
    board: str = Query(default="esp32"),
    gps_source: str = Query(default="device_browser_gps"),
) -> Dict[str, Any]:
    b = "esp8266_nodemcu" if board == "esp8266_nodemcu" else "esp32"
    g = "hardware_gps" if gps_source == "hardware_gps" else "device_browser_gps"
    return get_pinout_info(b, g)


@app.get("/api/firmware/devices")
def firmware_devices() -> Dict[str, Any]:
    return {"devices": ws_manager.list_connected_devices()}
