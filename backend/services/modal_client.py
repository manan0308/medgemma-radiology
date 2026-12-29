import base64
import os
from typing import Dict, Optional
from urllib.parse import urlsplit

import httpx

# Timeout for Modal requests (model inference can take a while)
MODAL_TIMEOUT = 300.0


def private_headers():
    token = os.environ.get("MODAL_ENDPOINT_TOKEN", "").strip()
    return {"Authorization": "Bearer " + token} if token else {}


def get_modal_route_url(route: str) -> Optional[str]:
    """Normalize Modal config to the concrete route."""
    modal_endpoint_url = os.getenv("MODAL_ENDPOINT_URL", "").strip()
    if not modal_endpoint_url or not private_headers():
        return None
    try:
        parsed = urlsplit(modal_endpoint_url)
        if parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password:
            return None
    except ValueError:
        return None
    route = route if route.startswith("/") else f"/{route}"
    modal_endpoint_url = modal_endpoint_url.rstrip("/")
    for suffix in ("/analyze", "/compare"):
        modal_endpoint_url = modal_endpoint_url.removesuffix(suffix)
    return f"{modal_endpoint_url.rstrip('/')}{route}"


def get_modal_analyze_url() -> Optional[str]:
    return get_modal_route_url("/analyze")


def get_modal_compare_url() -> Optional[str]:
    return get_modal_route_url("/compare")


async def _post_modal_json(route_url: str, payload: dict) -> Dict[str, Optional[str]]:
    async with httpx.AsyncClient(timeout=MODAL_TIMEOUT, follow_redirects=False) as client:
        response = await client.post(
            route_url,
            json=payload,
            headers={"Content-Type": "application/json", **private_headers()},
        )
        response.raise_for_status()

        content_type = response.headers.get("content-type", "")
        if "application/json" not in content_type.lower():
            raise ValueError("Expected a JSON response from Modal.")

        data = response.json()
        if not isinstance(data, dict):
            return {"error": "Invalid response from Modal."}
        if data.get("eli5") and not data.get("simple"):
            data["simple"] = data["eli5"]
        required = ("comparison",) if "prior_image_base64" in payload else {
            "both": ("technical", "simple"),
            "technical": ("technical",),
        }.get(payload["mode"], ("simple",))
        if not all(isinstance(data.get(key), str) and data[key].strip() for key in required):
            return {"error": "Modal returned an incomplete report."}
        return data


async def analyze_image(
    image_bytes: bytes,
    mode: str = "both",
    modality: str = "general",
    context: Optional[dict] = None,
    generate_heatmap: bool = False,
) -> Dict[str, Optional[str]]:
    """
    Send image to Modal for analysis

    Args:
        image_bytes: Preprocessed image as bytes
        mode: Analysis mode - "technical", "simple", or "both"

    Returns:
        Dict with "technical" and/or "simple" analysis results
    """
    modal_url = get_modal_analyze_url()
    if not modal_url:
        return {"error": "Inference is disabled. Configure the private inference service first."}

    # Encode image as base64
    image_base64 = base64.b64encode(image_bytes).decode("utf-8")

    # Prepare request payload
    payload = {
        "image_base64": image_base64,
        "mode": mode,
        "modality": modality,
        "context": context,
        "generate_heatmap": generate_heatmap,
    }

    try:
        return await _post_modal_json(modal_url, payload)
    except httpx.TimeoutException:
        return {
            "error": "Analysis timed out. Please try again."
        }
    except httpx.HTTPStatusError as e:
        return {
            "error": f"Modal service error: {e.response.status_code}"
        }
    except Exception as e:
        return {
            "error": f"Failed to connect to analysis service: {str(e)}"
        }


async def compare_images(
    current_image_bytes: bytes,
    prior_image_bytes: bytes,
    modality: str = "general",
    context: Optional[dict] = None,
) -> Dict[str, Optional[str]]:
    modal_url = get_modal_compare_url()
    if not modal_url:
        return {
            "error": "Comparison service is not configured. Configure the private inference service first."
        }

    payload = {
        "current_image_base64": base64.b64encode(current_image_bytes).decode("utf-8"),
        "prior_image_base64": base64.b64encode(prior_image_bytes).decode("utf-8"),
        "modality": modality,
        "context": context,
    }

    try:
        return await _post_modal_json(modal_url, payload)
    except httpx.TimeoutException:
        return {
            "error": "Comparison timed out. Please try again."
        }
    except httpx.HTTPStatusError as e:
        return {
            "error": f"Modal comparison service error: {e.response.status_code}"
        }
    except Exception as e:
        return {
            "error": f"Failed to connect to comparison service: {str(e)}"
        }


async def check_modal_health() -> bool:
    """Verify private API access without starting the GPU worker."""
    url = get_modal_route_url("/health")
    if not url:
        return False
    try:
        async with httpx.AsyncClient(timeout=10.0, follow_redirects=False) as client:
            response = await client.get(url, headers=private_headers())
            return response.is_success and response.json().get("status") == "ready"
    except (httpx.HTTPError, ValueError, AttributeError):
        return False
