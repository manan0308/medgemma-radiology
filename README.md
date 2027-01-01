# MedGamma Radiology

**[Open the CT and MRI reader](https://www.mananagarwal.in/ai-tinkering/radiology/)** · [AI Projects](https://www.mananagarwal.in/ai-tinkering/)

When my dad was ill, I wanted to put his scans side by side and find the words that changed between two reports. I built this browser tool to do both. You can start with eight public scans without opening a personal file or creating an account.

**For personal review only.** The reader cannot diagnose a condition or guide treatment. Ask a qualified clinician to interpret your studies.

## Try it

1. **Explore the paired MRI.** The hosted viewer opens two views from one public MRI exam. Moving either slice slider updates both. If data saving is enabled, select **Open paired MRI** to load the pair. On phones, use **Open scans & controls** to see the available files and settings.
2. **Open your own files.** Choose **Clear session**, then drop two files on **Local files** or click to browse. The first study goes in A and the second in B. Check their order and use **Swap studies** if needed. To replace one, choose **Pick A** or **Pick B** and select a series below the images.
3. **Look closer.** Use **+** to zoom and drag to pan. On a phone, choose **Stacked** for a larger image. **Link views** copies A’s display settings to B and keeps zoom, pan, brightness, contrast and inversion together. Personal files keep independent slice controls. With keyboard focus on the image, use **+** or **−** to zoom, the **arrow keys** to pan and **0** to fit.
4. **Compare wording.** In **Reports**, paste two reports or open plain text files. Choose **Compare wording** to see additions and removals. A wording change alone cannot establish a medical change.
5. **Keep your notes.** Select a study in **Workspace** to add notes, attach a report or save an unadjusted slice as a PNG. **Export** previews your selected study, lets you choose what to include, and offers a text copy or the browser’s print and PDF options. Review file names, text and images for identifying information first.

**History** lists scans opened in this tab. Clearing history leaves studies open. **Clear session** closes all studies and clears reports, notes and context. Reloading the page also discards your work.

## Privacy

The public reader processes personal files in this tab. It keeps file contents and report text out of network requests and browser storage. The public build has no model inference or upload endpoint. Use a trusted browser and device, especially if files contain identifiers. Be mindful of extensions, shared screens and screenshots.

On mananagarwal.in, if you opt in to site analytics, the site header counts visits and clicks on its own navigation. The site can send those counts when you return to a site page in the same tab within 30 minutes. It does not track actions inside the reader. A standalone build includes no analytics.

MedGamma is the viewer. MedGemma is an optional model for a separate, privately configured developer setup. Sending image previews to that service requires explicit consent and can incur charges.

## Public scan library

Choose **Browse scans** to open a study in A or B. **Open CT** starts with an abdominal CT. **Open paired MRI** opens a T2 image and an ADC map from one prostate exam with synchronized slice controls. The other studies are independent. They cannot demonstrate changes over time in one person.

- [AMOS](https://doi.org/10.5281/zenodo.7262581) by Yuanfeng Ji and colleagues supplies two abdominal CT and two abdominal MRI volumes under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The [paper](https://arxiv.org/abs/2206.08023) describes how the authors de-identified their data.
- [Medical Segmentation Decathlon](https://registry.opendata.aws/msd/) by [Simpson and colleagues](https://doi.org/10.48550/arXiv.1902.09063) supplies one abdominal CT, one cardiac MRI and two views of a prostate MRI. Its adapted scans and previews retain the [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) license.

The hosted reader starts with the paired public MRI (about 3.5 MB) unless the browser reports a data-saving preference. It fetches additional volumes when you select them. These copies use fresh headers and eight-bit display values, with lower in-plane resolution for CT. All source slices are retained. See [STUDIES.txt](STUDIES.txt) for provenance, file names, contributing institutions and changes.

## Supported input

| Input | Limits and display behavior |
| --- | --- |
| PNG or JPEG | A single image per panel, up to 32 MiB per file |
| DICOM | Part 10, little-endian, uncompressed, 8-bit or 16-bit monochrome. The reader supports multiple frames in one file. It uses pixel rescaling and the first window setting when available. |
| NIfTI | Scalar 2D or 3D `.nii` or `.nii.gz`, up to 64 MiB expanded. Select a slice along the third stored dimension. |
| Text | Plain UTF-8, up to 24,000 characters per report. Open a `.txt` file up to 96 KiB or paste text copied from a PDF. |

A session can hold up to 12 studies or 160 MiB of decoded study data. Each image file has a 32 MiB limit. Each frame is limited to 12 megapixels and 8,192 pixels per edge, with at most 4,096 frames. Grayscale data without a supported window uses the selected frame's intensity range. The reader displays pixel order without anatomical reorientation, image registration, physical scale correction or alignment. It does not combine a folder of DICOM slices into a volume.

## Run locally

For a reader that opens your own files, use Node.js 20.19+ on the 20.x line or 22.12+ with npm.

```sh
git clone https://github.com/manan0308/medgemma-radiology.git
cd medgemma-radiology/frontend
npm ci
npm run dev
```

Open [127.0.0.1:5173](http://127.0.0.1:5173/). Use `npm run build` and `npm run preview` in `frontend/` to check the production build at [127.0.0.1:4173](http://127.0.0.1:4173/).

The public library is generated separately to keep the repository small. To include it, run `./setup.sh` and `.venv/bin/python scripts/build_studies.py` from the repository root, then restart Vite or rebuild. See the [developer guide](docs/DEVELOPMENT.md) for prerequisites, static hosting, [browser and backend tests](docs/DEVELOPMENT.md#verification) and the [optional private integration](docs/DEVELOPMENT.md#optional-private-medgemma-integration).
