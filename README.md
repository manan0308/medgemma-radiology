# MedGamma Radiology

A prototype for viewing a study, comparing two images and switching between a technical report and a plain-English explanation. Choose the **synthetic demo** for a public website or the **local app** for the upload and inference workflow.

This is an educational project. Do not use it for diagnosis or treatment. Use synthetic or de-identified examples only.

## Public demo

The browser draws a synthetic test object with a target of adjustable diameter. Slide the follow-up measurement above or below 20 mm, hide the measurement markers, or switch between report styles. The two reports use templates and arithmetic. No model runs and no files leave the browser.

With Node.js 20.19 or 22.12+ and npm installed, run these commands from the repository root.

```sh
cd frontend
npm ci
npm run build:demo
python3 -m http.server 4173 --bind 127.0.0.1 --directory dist-demo
```

Open [the local demo](http://127.0.0.1:4173/). For a static host or VPS, copy only the **contents of `frontend/dist-demo/`**. Serve the folder at a URL ending in a slash. Relative assets let the demo work under a subdirectory. The demo has a separate Vite entry point in `frontend/demo/` and excludes the upload client, server, dataset and sample images.

## Local app

The full app uses React, FastAPI and an optional MedGemma service on Modal. It includes a guided walkthrough drawn from the GliODIL dataset, prewritten example reports and additional sample packs. Append `?demo=1` to reload the walkthrough. For data provenance see [DATASETS.md](DATASETS.md).

Use Python 3.11 or newer, Node.js and npm. If available, the script uses uv with Python 3.13 for a fresh environment. Otherwise it uses Python’s venv and pip. The setup script creates a virtual environment, installs dependencies and copies missing environment templates. It leaves existing configuration intact. It does not deploy to Modal.

```sh
./setup.sh
# To choose a Python interpreter, use PYTHON=python3.13 ./setup.sh
```

Start the two processes from the repository root in separate terminals.

```sh
(cd backend && ../.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8001)
```

```sh
(cd frontend && npm run dev)
```

Open [the workstation](http://127.0.0.1:5173/). The frontend defaults to `http://127.0.0.1:8001` for FastAPI. If needed set `VITE_API_BASE_URL` in `frontend/.env.local` and `CORS_ALLOW_ORIGINS` in `backend/.env`. Never put service credentials in Vite variables.

### How data moves

- FastAPI accepts PNG, JPEG, single-frame DICOM and NIfTI inputs. It creates a PNG preview, keeps it under `backend/uploads/` by default and serves it by ID. The NIfTI converter selects **one slice**. The model receives a 2D preview even if the source is a volume.
- Removing an upload or choosing **Clear session** asks the backend to delete previews. Closing the tab does not delete them. Review the upload directory after a session. Previously saved originals from older versions may still be present.
- Leaving `MODAL_ENDPOINT_URL` empty enables local previews and the prewritten walkthrough. The inference routes return HTTP 503 in this mode. With an endpoint configured, analyzing a file sends its processed preview and supplied context to that endpoint. The optional edge map visualizes image contrast and does not establish where the model focused.
- Keep the workstation on loopback. It has no user authentication or access isolation. Removing metadata does not remove identifiers burned into pixels. The application cannot establish that an image is anonymous.

## Local checks

The backend tests create images in memory, use a temporary directory and replace the remote call with a test double. They check PNG, DICOM and NIfTI previews, deletion, invalid input, disabled inference and the request format. They neither fetch weights nor verify model output.

```sh
(cd backend && ../.venv/bin/python -m unittest -v test_smoke)
(cd frontend && npm run build && npm run build:demo)
```

For the static demo, verify that 26 mm shows a 30% increase from baseline, 14 mm shows a 30% decrease, and 20 mm shows no change. **Reset** restores 26 mm. Both report styles should agree.

## Optional model integration

The reference in [modal/modal_app.py](modal/modal_app.py) uses [google/medgemma-1.5-4b-it](https://huggingface.co/google/medgemma-1.5-4b-it). Hosting it requires authorized weight access, a Modal account and paid GPU resources. Configure the model token in Modal's secret store under `huggingface-secret` as `HF_TOKEN`. The reference service alone has no client authentication. Restrict access before deploying it.

Point `MODAL_ENDPOINT_URL` in `backend/.env` to your protected inference service's base URL and restart FastAPI. The service exposes `POST /analyze` and `POST /compare`. The [local status endpoint](http://127.0.0.1:8001/api/status) checks route reachability only. A working model requires a separate verification with an authorized test input.
