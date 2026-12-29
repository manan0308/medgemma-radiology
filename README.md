# MedGamma Radiology

I built this while my dad was ill. I wanted to look at his scans side by side and check which words had changed between reports.

[Open the reader](https://www.mananagarwal.in/ai-tinkering/radiology/) to explore public CT and MRI volumes or use your own files. The public reader has no upload endpoint, accounts, tracking scripts or model inference.

This is a viewing aid for personal use. It cannot diagnose a condition or guide treatment. Ask a qualified clinician to interpret your studies.

## Using the reader

1. In **Images**, choose one earlier and one later file. Zoom in, drag to pan, adjust brightness or contrast, or invert a view. **Link views** applies the earlier image’s display settings to both panels. The frame controls stay independent for personal files.
2. In **Reports**, paste the earlier and later text or open UTF-8 text files. **Compare wording** marks removed and added words. The comparison operates on text only. A wording change alone cannot establish a medical change.
3. **Swap studies** and **Swap reports** reverse their respective panels. **Clear all** closes both images and clears both reports. Switching between tabs preserves work while the page is open.

The static build keeps your personal data in memory. Your file contents and report text never go into browser storage or network requests. Use a trusted browser and device. Be mindful of extensions, screenshots, shared computers and identifiers embedded in images.

### Public scan library

Choose **Browse scans** to open a study in A or B. **Open CT** starts with an abdominal CT. **Open paired MRI** opens a T2 image and an ADC map from one prostate exam with synchronized slice controls. The other studies are independent. They cannot demonstrate changes over time in one person.

- [AMOS](https://doi.org/10.5281/zenodo.7262581) by Yuanfeng Ji and colleagues supplies two abdominal CT and two abdominal MRI volumes under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [paper](https://arxiv.org/abs/2206.08023) describes how the authors de-identified their data.
- [Medical Segmentation Decathlon](https://registry.opendata.aws/msd/) by [Simpson and colleagues](https://doi.org/10.48550/arXiv.1902.09063) supplies one abdominal CT, one cardiac MRI and two views of a prostate MRI. Its adapted scans and previews retain the [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) license.

The reader downloads only the public volumes you select. These copies use fresh headers and eight-bit display values, with lower in-plane resolution for CT. All source slices are retained. See [STUDIES.txt](STUDIES.txt) for provenance, file names, contributing institutions and changes.

### Supported input

| Input | Limits and display behavior |
| --- | --- |
| PNG or JPEG | A single image per panel, up to 32 MiB per file |
| DICOM | Part 10, little-endian, uncompressed, 8-bit or 16-bit monochrome. The reader supports multiple frames in one file. It uses pixel rescaling and the first window setting when available. |
| NIfTI | Scalar 2D or 3D `.nii` or `.nii.gz`, up to 64 MiB expanded. Select a slice along the third stored dimension. |
| Text | Plain UTF-8, up to 24,000 characters per report. Open a `.txt` file up to 96 KiB or paste text copied from a PDF. |

All image files have a 32 MiB limit. Each frame is limited to 12 megapixels and 8,192 pixels per edge, with at most 4,096 frames. Grayscale data without a supported window uses the selected frame's intensity range. The reader displays pixel order without anatomical reorientation, image registration, physical scale correction or alignment. It does not combine a folder of DICOM slices into a volume.

## Run locally or host the reader

Use Node.js 20.19 or 22.12+ and npm. To include the public scan library, run these commands first from the project root with Python 3.11+, curl, NumPy, nibabel and Pillow. The setup script installs the Python dependencies and does not require model credentials.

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

Open [the local reader](http://127.0.0.1:4173/). For a VPS, publish **only the contents of `frontend/dist/`** to a static HTTPS directory ending with a slash, such as `/ai-tinkering/radiology/`. Vite emits relative asset URLs. Include the generated `library/` directory, its `LICENSE.txt` and its static `.nii.gz` files when publishing with the library. The public build excludes private inference code and limits file requests to the same origin. Keep analytics, proxy script injection and external assets off this route.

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

The browser tests check file decoding, linked controls, report comparison, clearing data and absence of network requests while reading local files. With the library built, the checks also exercise all eight public volumes, linked MRI slices and same-origin GET requests on desktop and mobile. The backend checks use local test doubles. They do not download model weights, start a GPU or send patient data.
