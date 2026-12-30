# ==============================================================================
# PathaRaksha AI — Single Unified Python FastAPI + ML Service for Render
# ==============================================================================
FROM python:3.11-slim

# Needed for scikit-learn / numpy OpenMP runtime
RUN apt-get update && apt-get install -y --no-install-recommends libgomp1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY server/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

COPY server/ ./

# Ensure model.joblib exists out-of-the-box
RUN if [ ! -f model.joblib ]; then python bootstrap_model.py; fi

ENV PORT=5000
EXPOSE 5000

CMD ["sh", "-c", "uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-5000}"]
