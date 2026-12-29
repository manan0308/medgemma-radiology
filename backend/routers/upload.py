from fastapi import APIRouter, UploadFile, File, HTTPException, Request
from fastapi.responses import FileResponse
from typing import List
import os
import uuid
from datetime import datetime
import aiofiles
import io
from PIL import Image

from models.schemas import UploadResponse, FileInfo
from services.dicom_handler import is_dicom_file, process_dicom
from services.nifti_handler import process_nifti

router = APIRouter()

UPLOAD_DIR = os.getenv("UPLOAD_DIR", "./uploads")
ALLOWED_EXTENSIONS = {".dcm", ".png", ".jpg", ".jpeg", ".nii", ".nii.gz"}
MAX_FILE_SIZE = int(os.getenv("MAX_FILE_SIZE_MB", "100")) * 1024 * 1024  # 100MB default


def get_file_extension(filename: str) -> str:
    """Get file extension, handling .nii.gz specially"""
    if filename.lower().endswith(".nii.gz"):
        return ".nii.gz"
    return os.path.splitext(filename)[1].lower()


def validate_file(filename: str, size: int) -> None:
    """Validate file extension and size"""
    ext = get_file_extension(filename)
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"File type not allowed. Supported types: {', '.join(sorted(ALLOWED_EXTENSIONS))}"
        )
    if size > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=400,
            detail=f"File too large. Maximum size: {MAX_FILE_SIZE // (1024*1024)}MB"
        )


@router.post("/upload", response_model=UploadResponse)
async def upload_files(request: Request, files: List[UploadFile] = File(...)):
    """
    Upload one or more medical image files

    Supports: .dcm (DICOM), .png, .jpg, .jpeg, .nii, .nii.gz
    """
    if not files:
        raise HTTPException(status_code=400, detail="No files provided")

    uploaded_files = []
    errors = []

    for file in files:
        try:
            content = await file.read(MAX_FILE_SIZE + 1)
            file_size = len(content)
            validate_file(file.filename, file_size)

            file_id = str(uuid.uuid4())
            ext = get_file_extension(file.filename)
            content_type = file.content_type or "application/octet-stream"
            if ext == ".dcm" or is_dicom_file(content):
                png_bytes, _, metadata = process_dicom(content)
                metadata["source_format"] = "dicom"
                content_type = "application/dicom"
            elif ext in {".nii", ".nii.gz"}:
                png_bytes, _, metadata = process_nifti(content, file.filename)
            else:
                # Validate and re-encode to omit EXIF, text chunks and other metadata.
                with Image.open(io.BytesIO(content), formats=["PNG", "JPEG"]) as image:
                    output = io.BytesIO()
                    preview = image.convert("RGB")
                    preview.info.clear()
                    preview.save(output, format="PNG")
                    png_bytes = output.getvalue()
                metadata = {"source_format": ext.lstrip(".")}

            # Analysis uses only the preview. Do not retain source files or volumes.
            preview_path = os.path.join(UPLOAD_DIR, f"{file_id}.png")
            async with aiofiles.open(preview_path, "wb") as handle:
                await handle.write(png_bytes)

            file_info = FileInfo(
                id=file_id,
                filename=file.filename,
                content_type=content_type,
                size=file_size,
                upload_time=datetime.now(),
                preview_url=str(request.url_for("get_image", file_id=file_id)),
                metadata=metadata,
            )
            uploaded_files.append(file_info)

        except HTTPException as e:
            errors.append(f"{file.filename}: {e.detail}")
        except Exception as e:
            errors.append(f"{file.filename}: {str(e)}")

    if not uploaded_files and errors:
        raise HTTPException(
            status_code=400,
            detail=f"Failed to upload files: {'; '.join(errors)}"
        )

    message = f"Successfully uploaded {len(uploaded_files)} file(s)"
    if errors:
        message += f". Errors: {'; '.join(errors)}"

    return UploadResponse(
        success=True,
        files=uploaded_files,
        message=message
    )


@router.get("/images/{file_id}")
async def get_image(file_id: uuid.UUID):
    """Get uploaded image by ID"""
    for ext in [".png", ".jpg", ".jpeg"]:
        file_path = os.path.join(UPLOAD_DIR, f"{file_id}{ext}")
        if os.path.exists(file_path):
            return FileResponse(file_path, headers={"Cache-Control": "no-store"})

    raise HTTPException(status_code=404, detail="Image not found")


@router.delete("/images/{file_id}")
async def delete_image(file_id: uuid.UUID):
    """Delete uploaded image"""
    deleted = False
    for ext in [".png", ".jpg", ".jpeg", ".dcm", ".nii", ".nii.gz"]:
        file_path = os.path.join(UPLOAD_DIR, f"{file_id}{ext}")
        if os.path.exists(file_path):
            os.remove(file_path)
            deleted = True

    if not deleted:
        raise HTTPException(status_code=404, detail="Image not found")

    return {"success": True, "message": "Image deleted"}
