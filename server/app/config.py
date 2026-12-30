import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

PORT = int(os.getenv("PORT", "5000"))
HOST = os.getenv("HOST", "0.0.0.0")
CORS_ORIGIN = os.getenv("CORS_ORIGIN", "*").strip()
CORS_ORIGINS = [
    origin.strip().rstrip("/")
    for origin in CORS_ORIGIN.split(",")
    if origin.strip()
] or ["*"]
CORS_ALLOW_ALL = "*" in CORS_ORIGINS

MODEL_PATH = Path(os.getenv("MODEL_PATH", str(BASE_DIR / "model.joblib")))
METRICS_PATH = Path(os.getenv("METRICS_PATH", str(BASE_DIR / "model_metrics.json")))

SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_PUBLISHABLE_KEY = (
    os.getenv("SUPABASE_PUBLISHABLE_KEY") or os.getenv("SUPABASE_ANON_KEY") or ""
)
SUPABASE_SERVICE_ROLE_KEY = (
    os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_SECRET_KEY") or ""
)
SUPABASE_JWKS_URL = os.getenv("SUPABASE_JWKS_URL", "")


def _is_placeholder(val: str) -> bool:
    return (
        not val
        or "your-project-ref" in val
        or "your-supabase" in val
        or "••" in val
    )


USE_SUPABASE = bool(
    not _is_placeholder(SUPABASE_URL) and not _is_placeholder(SUPABASE_SERVICE_ROLE_KEY)
)

MIN_SPEED_KMH = float(os.getenv("MIN_SPEED_KMH", "10.0"))
SAMPLE_RATE_HZ = float(os.getenv("SAMPLE_RATE_HZ", "50.0"))
CLUSTER_RADIUS_METERS = int(os.getenv("CLUSTER_RADIUS_METERS", "10"))
AUTO_REPAIR_SMOOTH_PASSES = int(os.getenv("AUTO_REPAIR_SMOOTH_PASSES", "5"))
AUTO_REMOVE_FAKE_VOTES = int(os.getenv("AUTO_REMOVE_FAKE_VOTES", "3"))
RETRAIN_THRESHOLD = int(os.getenv("RETRAIN_THRESHOLD", "5"))

LABEL_MAP = {
    "pothole": "pothole",
    "speed_bump": "speed_bump",
    "normal_road": "normal_road",
    "device_handling_noise": "device_handling_noise",
    "normal": "normal_road",
    "noise": "device_handling_noise",
    "fake": "device_handling_noise",
}
