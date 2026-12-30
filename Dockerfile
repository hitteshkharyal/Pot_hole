# ==============================================================================
# Unified Single-Service Dockerfile for Render (Node.js Backend + Python ML)
# ==============================================================================
# Runs FastAPI ML service internally on 127.0.0.1:8000 and exposes the
# Node.js Express + WebSocket API publicly on Render's $PORT (default 5000).

FROM python:3.11-slim

# Install system deps + Node.js 22 LTS + curl for health wait
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    ca-certificates \
    gnupg \
    libgomp1 \
    && mkdir -p /etc/apt/keyrings \
    && curl -fsSL https://deb.nodesource.com/gpgkey/nodesource-repo.gpg.key \
       | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg \
    && echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" \
       > /etc/apt/sources.list.d/nodesource.list \
    && apt-get update && apt-get install -y --no-install-recommends nodejs \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# 1. Install Python ML dependencies
COPY ml-service/requirements.txt ./ml-service/requirements.txt
RUN pip install --no-cache-dir -r ./ml-service/requirements.txt

# 2. Install Node.js backend dependencies
COPY backend/package*.json ./backend/
RUN cd backend && npm ci --omit=dev || npm install --omit=dev

# 3. Copy source code for both services
COPY ml-service/ ./ml-service/
COPY backend/ ./backend/
COPY start.sh ./start.sh

# Ensure line endings are LF and start.sh is executable
RUN sed -i 's/\r$//' /app/start.sh && chmod +x /app/start.sh

# Ensure model.joblib exists inside the image (works out-of-the-box on first boot)
RUN cd /app/ml-service && if [ ! -f model.joblib ]; then python bootstrap_model.py; fi

# Render injects PORT dynamically; ML stays internal on 127.0.0.1:8000
ENV NODE_ENV=production
ENV PORT=5000
ENV ML_SERVICE_URL=http://127.0.0.1:8000

EXPOSE 5000

CMD ["/app/start.sh"]
