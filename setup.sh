#!/usr/bin/env bash
# Local development only. No model download, cloud login or remote deployment.
set -euo pipefail
cd "$(dirname "$0")"

command -v npm >/dev/null || { echo "Install Node.js and npm first."; exit 1; }
if command -v uv >/dev/null; then
    if [ ! -d .venv ]; then uv venv --python "${PYTHON:-3.13}" .venv; fi
    uv pip install --python .venv/bin/python -r backend/requirements.txt
else
    python_bin="${PYTHON:-python3}"
    "$python_bin" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 11) else "Python 3.11+ required")'
    "$python_bin" -m venv .venv
    .venv/bin/python -m pip install -r backend/requirements.txt
fi
(cd frontend && npm ci)
if [ ! -f backend/.env ]; then cp backend/.env.example backend/.env; fi
if [ ! -f frontend/.env.local ]; then cp frontend/.env.example frontend/.env.local; fi

echo "Start these in separate terminals from the repository root"
echo "  (cd backend && ../.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8001)"
echo "  (cd frontend && npm run dev)"
echo "Open http://127.0.0.1:5173"
