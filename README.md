# MedGamma Radiology

Open two CT or MRI images for personal review and compare the wording in two reports. The standard reader runs in your browser. You supply the images and text. The site has no image upload API, accounts, tracking scripts or AI inference.

This is a viewing aid for personal use. It cannot diagnose a condition or guide treatment. Ask a qualified clinician to interpret your studies.

## Using the reader

1. In **Images**, choose one earlier and one later file. Zoom in, drag to pan, adjust brightness or contrast, or invert a view. **Link views** applies the earlier image’s display settings to both panels. The frame controls remain independent.
2. In **Reports**, paste the earlier and later text or open UTF-8 text files. **Compare wording** marks removed and added words. The comparison operates on text only. A wording change alone cannot establish a medical change.
3. **Swap studies** and **Swap reports** reverse their respective panels. **Clear all** closes both images and clears both reports. Switching between tabs preserves work while the page is open.

The static build keeps data in memory. No file contents or report text go into browser storage. Use a trusted browser and device. Be mindful of extensions, screenshots, shared computers and identifiers embedded in images.

### Supported input

| Input | Limits and display behavior |
| --- | --- |
| PNG or JPEG | A single image per panel, up to 32 MiB per file |
| DICOM | Part 10, little-endian, uncompressed, 8-bit or 16-bit monochrome. The reader supports multiple frames in one file. It uses pixel rescaling and the first window setting when available. |
| NIfTI | Scalar 2D or 3D `.nii` or `.nii.gz`, up to 64 MiB expanded. Select a slice along the third stored dimension. |
| Text | Plain UTF-8, up to 24,000 characters per report. Open a `.txt` file up to 96 KiB or paste text copied from a PDF. |

All image files have a 32 MiB limit. Each frame is limited to 12 megapixels and 8,192 pixels per edge, with at most 4,096 frames. Grayscale data without a supported window uses the selected frame's intensity range. The reader displays pixel order without anatomical reorientation, image registration, physical scale correction or alignment. It does not combine a folder of DICOM slices into a volume.

## Run locally or host the reader

Use Node.js 20.19 or 22.12+ and npm. From the repository root run

```sh
cd frontend
npm ci
npm run build
npm run preview
```

Open [the local reader](http://127.0.0.1:4173/). For a VPS, publish **only the contents of `frontend/dist/`** to a static HTTPS directory ending with a slash, such as `/ai-tinkering/radiology/`. Vite emits relative asset URLs. The public build excludes private inference code and the previous dataset assets. Its content security policy disallows outgoing network connections from the app. Keep analytics, proxy script injection and external assets off this route.

To work on the reader use `npm run dev`. The entry point is `frontend/src/reader/Reader.jsx`.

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

Private analysis sends one PNG preview of the selected frame from each open image through FastAPI to the configured model service. Filenames, report text, display filters and other slices stay in the browser. Pixels can still contain identifiers. The browser requests deletion of temporary previews after analysis. Interrupted requests can leave files in `backend/uploads/`. Review and clear that directory as needed. Keep this backend on loopback since it has no local user authentication. Model output is unverified.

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

The browser tests use generated pixels and text under the production subpath at desktop and mobile widths. They check file decoding, linked controls, report comparison, clearing data and absence of network requests after load. The backend checks use local test doubles. They do not download model weights, start a GPU or send patient data.
