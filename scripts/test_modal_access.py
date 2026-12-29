"""Run the Modal ASGI routes in process. This does not deploy or contact a GPU."""
import os
from pathlib import Path
import runpy
import unittest
from unittest.mock import patch

import httpx

app = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'modal/modal_app.py'))['web_app']


class AccessTests(unittest.IsolatedAsyncioTestCase):
    async def test_no_key_rejects_requests(self):
        with patch.dict(os.environ, MODAL_ENDPOINT_TOKEN=''):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://local.test') as client:
                self.assertEqual((await client.get('/health')).status_code, 401)
                for route in ['/analyze', '/compare']:
                    self.assertEqual((await client.post(route, json={})).status_code, 401)

    async def test_health_requires_authorization(self):
        with patch.dict(os.environ, MODAL_ENDPOINT_TOKEN='test-only'):
            async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='http://local.test') as client:
                self.assertEqual((await client.get('/health')).status_code, 401)
                response = await client.get('/health', headers={'Authorization': 'Bearer test-only'})
                self.assertEqual(response.json(), {'status': 'ready'})


if __name__ == '__main__':
    unittest.main()
