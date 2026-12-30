#!/usr/bin/env bash
set -euo pipefail

# Default ports (Render injects $PORT for the public web service)
export PORT="${PORT:-5000}"
export ML_PORT="${ML_PORT:-8000}"
export ML_SERVICE_URL="http://127.0.0.1:${ML_PORT}"

echo "=== Starting RoadGuard AI Unified Service ==="
echo "-> Internal Python ML Service on 127.0.0.1:${ML_PORT}"
echo "-> Public Node.js Backend + WS on 0.0.0.0:${PORT}"

# Start Python FastAPI ML microservice in the background (loopback only)
cd /app/ml-service
uvicorn app.main:app --host 127.0.0.1 --port "${ML_PORT}" &
ML_PID=$!

# Start graceful shutdown handler
cleanup() {
  echo "Shutting down unified service..."
  kill -TERM "${ML_PID}" 2>/dev/null || true
  if [ -n "${NODE_PID:-}" ]; then
    kill -TERM "${NODE_PID}" 2>/dev/null || true
  fi
  wait
}
trap cleanup SIGTERM SIGINT

# Wait for ML service health check before opening Node traffic
echo "Waiting for ML service to become ready..."
for i in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:${ML_PORT}/health" >/dev/null 2>&1; then
    echo "ML service is ready!"
    break
  fi
  if ! kill -0 "${ML_PID}" 2>/dev/null; then
    echo "ERROR: ML service exited unexpectedly during startup."
    exit 1
  fi
  sleep 1
done

# Start Node.js Express + WebSocket server
cd /app/backend
node src/index.js &
NODE_PID=$!

# Exit container if either process dies so Render auto-restarts it
wait -n "${ML_PID}" "${NODE_PID}"
EXIT_CODE=$?
echo "A child process exited with code ${EXIT_CODE}; stopping container."
cleanup
exit "${EXIT_CODE}"
