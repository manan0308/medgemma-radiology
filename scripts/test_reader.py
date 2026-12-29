"""Browser checks for the production build. Only generated pixels and text enter the page."""
import functools
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def generate_data(target):
    script = """
from pathlib import Path
import sys, gzip
from PIL import Image
from test_smoke import synthetic_inputs
out = Path(sys.argv[1])
for _, (name, data, _) in synthetic_inputs():
    (out/name).write_bytes(data)
    if name.endswith('.gz'):
        (out/'test.nii').write_bytes(gzip.decompress(data))
Image.new("RGB", (33, 10), "orange").save(out/'test.jpg')
"""
    subprocess.run([ROOT / '.venv/bin/python', '-c', script, target], cwd=ROOT / 'backend', check=True)


def verify(browser, url, directory, width):
    errors = []
    page = browser.new_page(viewport={'width': width, 'height': 850})
    page.set_default_timeout(5000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.on('request', lambda r: errors.append('Unexpected request') if not r.url.startswith(url) else None)
    page.goto(url)
    page.get_by_text('Compare your studies').wait_for()
    page.on('request', lambda request: errors.append('Network activity after load'))
    assert page.locator('canvas').count() == 0
    assert page.evaluate('document.body.scrollWidth <= window.innerWidth')
    if base := os.environ.get('SCREENSHOT_DIR'):
        page.screenshot(path=str(Path(base) / f'medgemma-reader-{width}.png'), full_page=True)
    first = page.get_by_label('Earlier image', exact=True)
    second = page.get_by_label('Later image', exact=True)
    first.set_input_files(directory / 'test.png')
    page.get_by_text('PNG · 16 × 16 px').wait_for()
    second.set_input_files(directory / 'test.jpg')
    page.get_by_text('JPEG · 33 × 10 px').wait_for()
    assert page.evaluate('document.body.scrollWidth <= window.innerWidth')
    assert page.locator('canvas').count() == 2
    page.get_by_label('Link views').check()
    page.get_by_label('Zoom in', exact=True).first.click()
    assert page.get_by_text('125%', exact=True).count() == 2
    page.get_by_label('Brightness', exact=True).first.fill('140')
    assert page.locator('canvas').last.evaluate('(el)=>el.style.filter.includes("140%")')
    page.get_by_role('button', name='Swap studies').click()
    assert page.locator('#frame-0').evaluate('(el) => el.width') == 33
    page.get_by_role('button', name='Reset view').first.click()
    assert page.locator('canvas').first.evaluate('(el)=>el.style.filter.includes("100%")')
    first.set_input_files(directory / 'test.dcm')
    page.get_by_text('DICOM · 16 × 16 px').wait_for()
    assert page.locator('#frame-0').evaluate('(el)=>el.getContext("2d").getImageData(15,15,1,1).data[0]') == 255
    for name in ['test.nii', 'test.nii.gz']:
        second.set_input_files(directory / name)
        page.get_by_label('Slice', exact=True).wait_for()
        page.get_by_label('Slice', exact=True).fill('1')
        page.get_by_role('button', name='Clear later study').click()
    first.set_input_files({'name': 'bad.png', 'mimeType': 'image/png', 'buffer': b'bad data'})
    page.get_by_role('alert').wait_for()
    assert page.locator('canvas').count() == 1
    page.get_by_role('button', name='Reports', exact=True).click()
    page.get_by_label('Earlier report', exact=True).fill('Value 20 and <b>markup</b>')
    page.get_by_label('Later text file').set_input_files({
        'name': 'changed.txt', 'mimeType': 'text/plain', 'buffer': b'Value 25 and <b>markup</b>'})
    page.get_by_role('button', name='Compare wording').click()
    page.get_by_text('Wording changes').wait_for()
    assert page.locator('.diff ins').inner_text() == '25'
    assert page.locator('.diff del').inner_text() == '20'
    assert page.locator('.diff b').count() == 0
    page.get_by_role('button', name='Swap reports').click()
    page.get_by_role('button', name='Compare wording').click()
    assert page.locator('.diff ins').inner_text() == '20'
    assert page.evaluate('document.body.scrollWidth <= window.innerWidth')
    page.get_by_role('button', name='Clear all').click()
    assert page.locator('canvas').count() == 0
    assert all(field.input_value() == '' for field in page.locator('textarea').all())
    assert page.evaluate('!localStorage.length && !sessionStorage.length')
    assert not errors, errors
    print(f'Passed {width}px')
    page.close()


def main():
    with tempfile.TemporaryDirectory() as tmp:
        target = Path(tmp)
        generate_data(target)
        route = 'ai-tinkering/radiology/'
        shutil.copytree(ROOT / 'frontend/dist', target / 'public' / route)
        handler = functools.partial(QuietHandler, directory=target / 'public')
        with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            url = f'http://127.0.0.1:{server.server_port}/{route}'
            with sync_playwright() as driver:
                browser = driver.chromium.launch()
                for width in [1312, 736, 375, 320]:
                    verify(browser, url, target, width)
                browser.close()
            server.shutdown()


if __name__ == '__main__':
    main()
