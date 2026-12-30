import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

PORT = int(os.getenv("PORT", "8000"))
HOST = os.getenv("HOST", "0.0.0.0")
MODEL_PATH = Path(os.getenv("MODEL_PATH", str(BASE_DIR / "model.joblib")))
METRICS_PATH = Path(os.getenv("METRICS_PATH", str(BASE_DIR / "model_metrics.json")))
SUPABASE_URL = os.getenv("SUPABASE_URL", "")
SUPABASE_SERVICE_ROLE_KEY = (
    os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_SECRET_KEY") or ""
)
MIN_SPEED_KMH = float(os.getenv("MIN_SPEED_KMH", "10.0"))
SAMPLE_RATE_HZ = float(os.getenv("SAMPLE_RATE_HZ", "50.0"))

LABEL_MAP = {
    "pothole": "pothole",
    "speed_bump": "speed_bump",
    "normal_road": "normal_road",
    "device_handling_noise": "device_handling_noise",
    # Aliases from DB / user feedback
    "normal": "normal_road",
    "noise": "device_handling_noise",
    "fake": "device_handling_noise",
}

DB_LABEL_MAP = {
    "pothole": "pothole",
    "speed_bump": "speed_bump",
    "normal_road": "normal",
    "device_handling_noise": "noise",
}
