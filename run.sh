#!/usr/bin/env bash
# SignifyFace -- One-click launcher (Mac / Linux)
set -e
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo ""
echo "==========================================="
echo "  SignifyFace -- Starting Application"
echo "==========================================="

# Find Python
PY=""
for cmd in python3 python3.11 python3.10 python3.9 python; do
  if command -v "$cmd" &>/dev/null; then PY="$cmd"; break; fi
done
if [ -z "$PY" ]; then echo "ERROR: Python not found. Install from https://python.org"; exit 1; fi
echo "  Python: $($PY --version)"

# Virtualenv
if [ ! -d "venv" ]; then
  echo "  Creating virtualenv..."
  $PY -m venv venv
fi
source venv/bin/activate 2>/dev/null || true
echo "  Venv: active"

# Dependencies
$PY -c "import flask,cv2,sklearn,numpy,skimage" 2>/dev/null || {
  echo "  Installing dependencies..."
  pip install -q -r requirements.txt
}
echo "  Packages: OK"

# Kill old processes
for port in 5000 5001 5002 3000; do
  lsof -ti:"$port" 2>/dev/null | xargs kill -9 2>/dev/null || true
done

# Start backend
echo "  Starting backend..."
$PY app.py > /tmp/signifyface_backend.log 2>&1 &
BACKEND_PID=$!

# Wait for backend
echo -n "  Waiting for API..."
BACKEND_PORT=""
for i in $(seq 1 15); do
  sleep 1; echo -n "."
  for port in 5000 5001 5002 5003; do
    if curl -s "http://localhost:$port/api/health" >/dev/null 2>&1; then
      BACKEND_PORT=$port; break 2
    fi
  done
done
echo ""

if [ -z "$BACKEND_PORT" ]; then
  echo "  ERROR: Backend failed. Log:"; cat /tmp/signifyface_backend.log; exit 1
fi
echo "  API: http://localhost:$BACKEND_PORT"

# Start frontend
echo "  Starting frontend..."
cd frontend && $PY -m http.server 3000 > /tmp/signifyface_frontend.log 2>&1 &
FRONTEND_PID=$!; cd ..
sleep 1

# Open browser
command -v open    &>/dev/null && open    "http://localhost:3000" 2>/dev/null &
command -v xdg-open &>/dev/null && xdg-open "http://localhost:3000" 2>/dev/null &

echo ""
echo "==========================================="
echo "  SignifyFace is RUNNING"
echo "  Open: http://localhost:3000"
echo "  Press Ctrl+C to stop"
echo "==========================================="
echo ""

trap "kill $BACKEND_PID $FRONTEND_PID 2>/dev/null; echo 'Stopped.'; exit 0" INT TERM
wait $BACKEND_PID
