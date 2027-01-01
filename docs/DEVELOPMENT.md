# Building and testing MedGamma Radiology

[Reader guide](../README.md) · [Open the public reader](https://www.mananagarwal.in/ai-tinkering/radiology/) · [Study credits](../STUDIES.txt)

The frontend works by itself. Python is needed for assembling the public library, running the full tests or starting the optional private backend. Run commands from the repository root unless indicated.

## Run locally or host the reader

Use Node.js 20.19+ on the 20.x line or 22.12+ and npm. To include the public scan library, run these commands first from the project root with Python 3.11+, curl, NumPy, nibabel and Pillow. The setup script installs the Python dependencies and does not require model credentials.

```sh
./setup.sh
.venv/bin/python scripts/build_studies.py
```

The builder fetches about 70 MB of specific byte ranges from the publishers, verifies each original with SHA-256 and builds the viewer files in `frontend/library-public/library/`. The original archives are never downloaded in full. Add `--cache PATH` to reuse verified sources. Generated assets are excluded from Git. Skipping this step builds a smaller reader for your own files only.

Build and preview the static reader from the repository root.

```sh
cd frontend
npm ci
npm run build
npm run preview
```

Open [the local reader](http://127.0.0.1:4173/). For a VPS, publish **only the contents of `frontend/dist/`** to a static HTTPS directory ending with a slash, such as `/ai-tinkering/radiology/`. Vite emits relative asset URLs. Include the generated `library/` directory, its `LICENSE.txt` and its static `.nii.gz` files when publishing with the library. The public build excludes private inference code and limits file requests to the same origin. Keep third-party analytics scripts, proxy script injection and external assets off this route. Exclude all reader actions and user inputs from any site navigation metrics.

Use `npm run dev` to work on the original MedGamma interface in `frontend/src/App.jsx` and `frontend/src/components/`. Its in-memory store uses the browser decoders from `src/reader/files.js` and trusted study catalog from `src/reader/Library.jsx`. Fonts are served locally. Keep `font-licenses.txt` with the static assets.

Only `npm run private` in the development server selects the separate `src/reader/Reader.jsx` interface. Static builds always use the local-only interface.

## Optional private MedGemma integration

MedGamma is the viewer. MedGemma is the optional model. **The public build cannot invoke it.** Private mode is for a trusted developer machine with explicitly configured infrastructure. Use only de-identified images you have permission to send to the selected provider.

### Prepare the local backend

Run `./setup.sh` from the repository root with Python 3.11+ available. It creates `.venv`, installs backend and frontend packages and creates `backend/.env` when absent. It uses uv if installed, otherwise venv and pip. It does not start or deploy a model.

To use an existing private endpoint, configure `MODAL_ENDPOINT_URL` with its HTTPS base URL and `MODAL_ENDPOINT_TOKEN` with its bearer token in `backend/.env`. Keep credentials out of browser variables, static files and version control. The endpoint must support the authenticated API in `modal/modal_app.py`.

### Host the optional model

The reference implementation needs authorized access to [google/medgemma-1.5-4b-it](https://huggingface.co/google/medgemma-1.5-4b-it) and a Modal account. GPU use can incur charges. In Modal’s secret store configure `huggingface-secret` with `HF_TOKEN` for the model worker and `medgamma-api` with a strong random `MODAL_ENDPOINT_TOKEN` for the API. Use the same API token on the local backend. After configuring Modal and reviewing the data handling requirements, deployment is a separate step.

```sh
source .venv/bin/activate
pip install -r modal/requirements.txt  # or uv pip install -r modal/requirements.txt
modal setup
modal deploy modal/modal_app.py
```

Use the deployed API base URL in the local environment file. An authenticated health response verifies API access only. It does not verify the weights or output.

### Start private mode

Start each process from the repository root in its own terminal.

```sh
(cd backend && ../.venv/bin/uvicorn main:app --host 127.0.0.1 --port 8001)
(cd frontend && npm run private)
```

Open [the loopback viewer](http://127.0.0.1:5173/). Review the selected frames, expand **Optional MedGemma analysis**, and authorize the request before choosing **Send for analysis**. Each request requires consent. With no configured service the app stops after the status check.

Private analysis is disabled while a public library study is open. When enabled, it sends one PNG preview of the selected frame from each open image through FastAPI to the configured model service. Filenames, report text, display filters and other slices stay in the browser. Pixels can still contain identifiers. The browser requests deletion of temporary previews after analysis. Interrupted requests can leave files in `backend/uploads/`. Review and clear that directory as needed. Keep this backend on loopback since it has no local user authentication. Model output is unverified.

## Verification

After `./setup.sh` and `npm run build` in `frontend/`, run the commands below from the repository root. Use `uv pip install` instead of `pip install` in an environment created by uv without pip.

```sh
source .venv/bin/activate
pip install playwright -r modal/requirements.txt
python -m playwright install chromium
python scripts/test_reader.py
(cd backend && python -m unittest -v test_smoke)
python scripts/test_modal_access.py -v
```

The Chromium tests cover widths from 320 to 1,312 pixels, phone layouts, touch target sizes, keyboard controls, file decoding, report comparison and clearing. They also check that reading local files makes no network requests. With the library built, the checks also exercise all eight public volumes, linked MRI slices and same-origin GET requests on desktop and mobile. The backend checks use local test doubles. They do not download model weights, start a GPU or send patient data.
