from __future__ import annotations

from typing import Any, Dict, List, Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from app.config import SAMPLE_RATE_HZ
from app.model_manager import ModelManager

app = FastAPI(
    title="Pothole Detection ML Service",
    description="Physics-filtered MPU6050/Smartphone accelerometer+gyroscope classifier with active learning.",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

model_manager = ModelManager()


class SensorPoint(BaseModel):
    ax: float = 0.0
    ay: float = 0.0
    az: float = 9.81
    gx: float = 0.0
    gy: float = 0.0
    gz: float = 0.0


class PredictRequest(BaseModel):
    window: List[SensorPoint] = Field(..., description="2-second rolling window of IMU readings at ~50Hz")
    speed_kmh: float = Field(..., ge=0.0, description="Vehicle speed in km/h")
    sample_rate_hz: float = Field(default=SAMPLE_RATE_HZ, gt=1.0, le=500.0)


class RetrainRequest(BaseModel):
    inline_samples: Optional[List[Dict[str, Any]]] = Field(
        default=None,
        description="Optional verified samples provided directly by the Node backend when running without Supabase",
    )


@app.get("/health")
def health_check() -> Dict[str, Any]:
    return {"status": "ok", "service": "ml-service", "model_loaded": model_manager.model is not None}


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
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Prediction error: {exc}") from exc


@app.post("/retrain")
def retrain(req: Optional[RetrainRequest] = None) -> Dict[str, Any]:
    try:
        inline = req.inline_samples if req else None
        return model_manager.retrain_from_supabase(inline_samples=inline)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Retrain error: {exc}") from exc
