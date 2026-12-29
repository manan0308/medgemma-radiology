"""Check the built viewer with synthetic local files and optional public research scans."""
import functools
import json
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


def check_layout(page):
    assert page.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
    small = page.evaluate("""[...document.querySelectorAll('button, .link-views, input[type=range], a')]
        .map(el => [el.textContent, el.offsetWidth, el.offsetHeight])
        .filter(([label, w, h]) => w && h && (w < 44 || h < 44))""")
    assert not small, small


def verify(browser, url, directory, width, height):
    errors = []
    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=width <= 768, is_mobile=width <= 768)
    page.set_default_timeout(5000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.on('request', lambda r: errors.append('Unexpected request') if not r.url.startswith(url) else None)
    page.goto(url)
    page.get_by_text('Compare your studies').wait_for()
    allowed = {url + 'library/' + file.name for file in (ROOT / 'frontend/dist/library').glob('*.png')}
    downloads = []
    def check_request(request):
        if request.url not in allowed or request.method != 'GET' or request.post_data is not None:
            errors.append('Unexpected request after load')
        downloads.append(request.url)
    page.on('request', check_request)
    assert page.locator('canvas').count() == 0
    check_layout(page)
    if base := os.environ.get('SCREENSHOT_DIR'):
        page.screenshot(path=str(Path(base) / f'medgemma-reader-{width}.png'), full_page=True)
    first = page.get_by_label('Earlier image', exact=True)
    second = page.get_by_label('Later image', exact=True)
    first.set_input_files(directory / 'test.png')
    page.get_by_text('PNG · 16 × 16 px').wait_for()
    second.set_input_files(directory / 'test.jpg')
    page.get_by_text('JPEG · 33 × 10 px').wait_for()
    check_layout(page)
    assert page.locator('canvas').count() == 2
    if width <= 690:
        left, right = [el.bounding_box() for el in page.locator('.pan').all()]
        assert left['y'] == right['y'] and left['x'] < right['x']
        page.get_by_role('button', name='Stacked').tap()
        left, right = [el.bounding_box() for el in page.locator('.pan').all()]
        assert left['x'] == right['x'] and left['y'] < right['y']
        check_layout(page)
        page.get_by_role('button', name='Side by side').tap()
    page.get_by_label('Link views').check()
    preview = page.locator('.pan').first
    preview.press('+')
    preview.press('ArrowLeft')
    assert page.locator('canvas').last.evaluate('(el) => el.style.transform.includes("-5%")')
    preview.press('0')
    assert page.get_by_text('100%', exact=True).count() >= 2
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
    check_layout(page)
    page.get_by_label('Earlier report', exact=True).fill('x' * 1000)
    page.get_by_role('button', name='Compare wording').click()
    check_layout(page)
    page.get_by_role('button', name='Clear all').click()
    assert page.locator('canvas').count() == 0
    assert all(field.input_value() == '' for field in page.locator('textarea').all())
    assert page.evaluate('!localStorage.length && !sessionStorage.length')
    assert not downloads, 'Unexpected request while reading local files'
    catalog = ROOT / 'frontend/dist/library/catalog.json'
    if catalog.exists():
        records = json.loads(catalog.read_text())
        assert [r['modality'] for r in records].count('CT') == 3
        assert [r['modality'] for r in records].count('MRI') == 5
        allowed.update(url + 'library/' + entry['key'] + '.nii.gz' for entry in records)
        page.get_by_role('button', name='Images', exact=True).click()
        page.get_by_role('button', name='Open CT', exact=True).click()
        page.get_by_text('CT · Abdomen · spleen set', exact=False).first.wait_for()
        page.get_by_role('button', name='Clear all').click()
        page.get_by_role('button', name='Open paired MRI').click()
        page.get_by_text('Two views of the same', exact=False).wait_for()
        check_layout(page)
        if width <= 768:
            preview = page.locator('.pan').first.bounding_box()
            assert 0 <= preview['y'] < height, preview
        assert page.get_by_label('Slice', exact=True).count() == 2
        page.get_by_label('Slice', exact=True).first.fill('5')
        assert page.get_by_label('Slice', exact=True).last.input_value() == '5'
        page.get_by_label('Slice', exact=True).last.fill('11')
        assert page.get_by_label('Slice', exact=True).first.input_value() == '11'
        if base:
            page.screenshot(path=str(Path(base) / f'medgemma-pair-{width}.png'), full_page=True)
        for index, item in enumerate(records):
            position = index % 2
            slot = 'AB'[position]
            page.get_by_role('button', name='Browse scans').click()
            page.locator('dialog[open]').wait_for()
            check_layout(page)
            assert page.locator('dialog').evaluate('(el) => el.scrollWidth <= el.clientWidth')
            if index == 0 and base:
                page.screenshot(path=str(Path(base) / f'medgemma-gallery-{width}.png'))
            name = item['modality'] + ' ' + item['name'] + ' in panel ' + slot
            page.get_by_role('button', name=name, exact=True).click()
            article = page.locator('.pair .study').nth(position)
            article.get_by_text(item['modality'] + ' · ' + item['name'], exact=False).wait_for()
            slider = article.get_by_label('Slice', exact=True)
            assert int(slider.get_attribute('max')) == item['slices']
            frame = article.locator('canvas')
            assert frame.evaluate('(c) => c.getContext("2d").getImageData(0,0,c.width,c.height).data.some((x,i) => i%4===0 && x>10)')
            original = frame.evaluate('(c) => c.toDataURL()')
            goal = '3' if slider.input_value() == '2' else '2'
            slider.fill(goal)
            assert slider.input_value() == goal
            page.wait_for_function('([i, original]) => document.getElementById("frame-" + i).toDataURL() !== original',
                                   arg=[position, original])
            check_layout(page)
        page.get_by_role('button', name='Clear all').click()
        assert page.locator('canvas').count() == 0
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
                for width, height in [(1312, 850), (768, 1024), (667, 375), (390, 844), (320, 568)]:
                    verify(browser, url, target, width, height)
                browser.close()
            server.shutdown()


if __name__ == '__main__':
    main()
