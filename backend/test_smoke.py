"""In-process checks with generated pixels. No endpoints or model weights needed."""

import gzip
import io
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import AsyncMock, patch

import httpx
import nibabel as nib
import numpy as np
from PIL import Image
from pydicom.dataset import FileDataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, SecondaryCaptureImageStorage, generate_uid


def synthetic_inputs():
    pixels = np.arange(256, dtype=np.uint8).reshape(16, 16)
    png = io.BytesIO()
    Image.fromarray(pixels).save(png, format="PNG")

    meta = FileMetaDataset()
    meta.TransferSyntaxUID = ExplicitVRLittleEndian
    meta.MediaStorageSOPClassUID = SecondaryCaptureImageStorage
    meta.MediaStorageSOPInstanceUID = generate_uid()
    dcm = FileDataset(None, {}, file_meta=meta, preamble=bytes(128))
    dcm.PatientID = "SYNTHETIC"
    dcm.Rows, dcm.Columns = pixels.shape
    dcm.PhotometricInterpretation = "MONOCHROME2"
    dcm.SamplesPerPixel = 1
    dcm.BitsStored = dcm.BitsAllocated = 8
    dcm.HighBit = 7
    dcm.PixelRepresentation = 0
    dcm.PixelData = pixels.tobytes()
    dicom = io.BytesIO()
    dcm.save_as(dicom)

    nii = nib.Nifti1Image(np.stack([pixels, pixels]), np.eye(4)).to_bytes()
    return [
        ("files", ("test.png", png.getvalue(), "image/png")),
        ("files", ("test.dcm", dicom.getvalue(), "application/dicom")),
        ("files", ("test.nii.gz", gzip.compress(nii), "application/gzip")),
    ]


class SmokeTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.directory = self.enterContext(tempfile.TemporaryDirectory())
        self.enterContext(patch.dict(os.environ, MODAL_ENDPOINT_URL="", MODAL_ENDPOINT_TOKEN="", UPLOAD_DIR=self.directory))
        # Import after setting the isolated environment, before any local .env values can apply.
        from main import app
        self.enterContext(patch("routers.upload.UPLOAD_DIR", self.directory))
        self.enterContext(patch("routers.analyze.UPLOAD_DIR", self.directory))
        self.client = await self.enterAsyncContext(httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://local.test"
        ))

    async def test_preview_lifecycle(self):
        self.assertEqual((await self.client.get("/api/health")).json()["status"], "healthy")
        status = (await self.client.get("/api/status")).json()
        self.assertFalse(status["modal_configured"] or status["modal_reachable"])
        response = await self.client.post("/api/upload", files=synthetic_inputs())
        self.assertEqual(response.status_code, 200, response.text)
        self.assertNotIn("SYNTHETIC", response.text)
        files = response.json()["files"]
        self.assertEqual(len(files), 3, response.text)
        self.assertEqual(len(list(Path(self.directory).iterdir())), 3)
        for item in files:
            preview = await self.client.get(item["preview_url"])
            self.assertEqual(preview.status_code, 200)
            self.assertEqual(preview.headers["cache-control"], "no-store")
            with Image.open(io.BytesIO(preview.content)) as image:
                self.assertEqual(image.format, "PNG")
                image.verify()

        ids = [f["id"] for f in files]
        responses = [
            await self.client.post("/api/analyze", json={"file_ids": ids}),
            await self.client.post("/api/analyze/quick", params={"file_id": ids[0]}),
            await self.client.post("/api/compare", json={
                "current_file_id": ids[0], "prior_file_id": ids[1],
            }),
        ]
        for response in responses:
            self.assertEqual(response.status_code, 503)
            self.assertIn("Inference is disabled", response.json()["detail"])

        for item in files:
            self.assertEqual((await self.client.delete(item["preview_url"])).status_code, 200)
            self.assertEqual((await self.client.get(item["preview_url"])).status_code, 404)
        self.assertFalse(list(Path(self.directory).iterdir()))

    async def test_invalid_image(self):
        response = await self.client.post("/api/upload", files={"files": ("bad.jpg", b"invalid")})
        self.assertEqual(response.status_code, 400)
        self.assertFalse(list(Path(self.directory).iterdir()))

    async def test_service_requires_private_access(self):
        from services.modal_client import check_modal_health, get_modal_analyze_url
        with patch.dict(os.environ, MODAL_ENDPOINT_URL="https://example.invalid"):
            self.assertIsNone(get_modal_analyze_url())
        with patch.dict(os.environ, MODAL_ENDPOINT_URL="http://example.invalid", MODAL_ENDPOINT_TOKEN="test-only"):
            self.assertIsNone(get_modal_analyze_url())
        with patch.dict(os.environ, MODAL_ENDPOINT_URL="https://example.invalid", MODAL_ENDPOINT_TOKEN="test-only"), \
             patch("httpx.AsyncClient.get", new_callable=AsyncMock) as request:
            request.return_value = httpx.Response(200, json={"status": "ready"})
            self.assertTrue(await check_modal_health())
            request.assert_awaited_once_with(
                "https://example.invalid/health", headers={"Authorization": "Bearer test-only"}
            )

    async def test_modal_request_contract(self):
        response = await self.client.post("/api/upload", files=synthetic_inputs()[:2])
        ids = [f["id"] for f in response.json()["files"]]
        # Replace the HTTP boundary. These strings are transport markers, never diagnoses.
        with patch.dict(os.environ, MODAL_ENDPOINT_URL="https://example.invalid/analyze/", MODAL_ENDPOINT_TOKEN="test-only"), \
             patch("services.modal_client._post_modal_json", new_callable=AsyncMock) as post:
            post.return_value = {"technical": "test-A", "simple": "test-B"}
            result = await self.client.post("/api/analyze", json={"file_ids": [ids[0]]})
            self.assertTrue(result.json()["success"])
            self.assertEqual(result.json()["results"][0]["simple"], "test-B")
            self.assertEqual(post.await_args.args[0], "https://example.invalid/analyze")
            post.return_value = {"comparison": "test-C"}
            result = await self.client.post("/api/compare", json={
                "current_file_id": ids[0], "prior_file_id": ids[1],
            })
            self.assertEqual(result.json()["comparison"], "test-C")
            self.assertEqual(post.await_args.args[0], "https://example.invalid/compare")


if __name__ == "__main__":
    unittest.main()
