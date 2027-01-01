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
    assert page.evaluate('document.querySelector(".mg-top").scrollWidth <= window.innerWidth')
    if not page.evaluate('matchMedia("(pointer:coarse)").matches'):
        return
    small = page.evaluate("""[...document.querySelectorAll('button,.link-views,input[type=range],a')]
        .map(el => [el.textContent, el.offsetWidth, el.offsetHeight])
        .filter(([label, w, h]) => w && h && (w < 44 || h < 44))""")
    assert not small, small


def verify(browser, url, directory, width, height):
    errors = []
    page = browser.new_page(viewport={'width': width, 'height': height}, has_touch=width <= 768, is_mobile=width <= 768)
    page.set_default_timeout(5000)
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
    page.on('request', lambda r: errors.append('Unexpected request') if not r.url.startswith(url) or r.method != 'GET' else None)
    page.goto(url, wait_until='networkidle')
    page.add_style_tag(content=':root{--ma-bar:53px}body{padding-top:53px}')

    def button(name):
        return page.get_by_role('button', name=name, exact=True)

    def sidebar(opened=True):
        toggle = page.locator('.mg-show-controls')
        if toggle.is_visible() and (toggle.get_attribute('aria-expanded') == 'true') != opened:
            toggle.click()

    def clear():
        sidebar()
        button('Clear session').click()
        page.get_by_text('No scan loaded').wait_for()
        assert page.locator('canvas').count() == 0

    def screenshot(name):
        if base := os.environ.get('SCREENSHOT_DIR'):
            page.screenshot(path=str(Path(base) / f'medgamma-{name}-{width}.png'), full_page=True)

    catalog = ROOT / 'frontend/dist/library/catalog.json'
    if catalog.exists():
        page.get_by_text('T2 and ADC from the same public MRI.', exact=False).wait_for()
        screenshot('pair')
        pair = page.locator('.pair .pan')
        left, right = [el.bounding_box() for el in pair.all()]
        assert left['y'] == right['y'] and left['x'] < right['x']
        if height >= 540:
            assert 0 < left['y'] < height
        check_layout(page)
        sliders = page.get_by_label('Slice', exact=True)
        assert sliders.count() == 2
        sliders.first.fill('5')
        assert sliders.last.input_value() == '5'
        sliders.last.fill('11')
        assert sliders.first.input_value() == '11'
        button('Workspace').click()
        sliders.first.fill('15')
        button('Compare').click()
        assert sliders.first.input_value() == sliders.last.input_value() == '15'
        clear()

    page.get_by_text('No scan loaded').wait_for()
    screenshot('reader')
    downloads = []
    allowed = {url + 'library/' + file.name for file in (ROOT / 'frontend/dist/library').glob('*.png')}

    def observe(request):
        if not request.url.startswith('blob:'):
            if request.url not in allowed or request.method != 'GET' or request.post_data is not None:
                errors.append('Unexpected request after load: ' + request.url)
            downloads.append(request.url)

    page.on('request', observe)
    source = page.get_by_label('Open scans', exact=True)
    source.set_input_files(directory / 'test.png')
    page.get_by_text('PNG · 16 × 16', exact=True).wait_for()
    button('Notes').click()
    page.get_by_label('Study notes').fill('A private note')
    button('Report').click()
    page.get_by_label('Study report').fill('Report 15')
    sidebar()
    page.get_by_role('button', name='Patient context', exact=False).click()
    page.get_by_label('Chief complaint').fill('Private context')
    check_layout(page)
    sidebar(False)
    button('Export').click()
    assert 'A private note' in page.locator('.export-sheet').inner_text()
    assert 'Private context' not in page.locator('.export-sheet').inner_text()
    page.locator('.export-options').get_by_label('Patient context').check()
    assert 'Private context' in page.locator('.export-sheet').inner_text()
    check_layout(page)
    button('Workspace').click()
    with page.expect_download() as info:
        button('Preview PNG').click()
    assert info.value.suggested_filename.endswith('.png')
    source.set_input_files(directory / 'test.jpg')
    page.get_by_text('JPEG · 33 × 10').wait_for()
    check_layout(page)
    assert page.locator('.pair canvas').count() == 2
    if button('Stacked').is_visible():
        left, right = [el.bounding_box() for el in page.locator('.pan').all()]
        assert left['y'] == right['y'] and left['x'] < right['x']
        button('Stacked').click()
        left, right = [el.bounding_box() for el in page.locator('.pan').all()]
        assert left['x'] == right['x'] and left['y'] < right['y']
        check_layout(page)
        button('Side by side').click()
    page.get_by_label('Link views').check()
    preview = page.locator('.pan').first
    preview.press('+')
    preview.press('ArrowLeft')
    frames = page.locator('.pair canvas')
    assert frames.last.evaluate('(el) => el.style.transform.includes("-5%")')
    preview.press('0')
    assert page.get_by_text('100%', exact=True).count() >= 2
    page.get_by_label('Zoom in', exact=True).first.click()
    assert page.get_by_text('125%', exact=True).count() == 2
    sidebar()
    page.get_by_label('Brightness', exact=True).fill('140')
    assert frames.last.evaluate('(el)=>el.style.filter.includes("140%")')
    button('Invert').click()
    assert frames.last.evaluate('(el)=>el.style.filter.includes("invert(1)")')
    sidebar(False)
    button('Swap studies').click()
    assert frames.first.evaluate('(el) => el.width') == 33
    sidebar()
    button('Reset view').click()
    assert frames.first.evaluate('(el)=>el.style.filter.includes("100%")')
    sidebar(False)
    button('Pick B').click()
    source.set_input_files(directory / 'test.dcm')
    page.get_by_text('DICOM · 16 × 16').wait_for()
    assert frames.last.evaluate('(el)=>el.getContext("2d").getImageData(15,15,1,1).data[0]') == 255
    for name in ['test.nii', 'test.nii.gz']:
        button('Pick A').click()
        source.set_input_files(directory / name)
        page.locator('.pair').get_by_text('GEN · ' + name, exact=True).wait_for()
        page.get_by_label('Slice', exact=True).first.fill('1')
        button('Close ' + name).click()
    source.set_input_files({'name': 'bad.png', 'mimeType': 'image/png', 'buffer': b'bad data'})
    page.get_by_role('alert').wait_for()
    assert page.locator('.pair canvas').count() == 2
    button('Dismiss').click()
    button('History').click()
    assert 'test.png' in page.locator('main').inner_text()
    button('Clear').click()
    page.get_by_text('No recent scans.').wait_for()
    button('Tweaks').click()
    page.locator('.mg-tweaks').get_by_text('Dark', exact=True).click()
    assert 'dark' in (page.locator('html').get_attribute('class') or '')
    check_layout(page)
    button('Reset').click()
    button('Close tweaks').click()
    button('Reports').click()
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
    clear()
    assert all(field.input_value() == '' for field in page.locator('textarea').all())
    assert page.evaluate('!localStorage.length && !sessionStorage.length')
    assert not downloads, 'Unexpected request while reading local files: ' + str(downloads)
    if catalog.exists():
        records = json.loads(catalog.read_text())
        assert [r['modality'] for r in records].count('CT') == 3
        assert [r['modality'] for r in records].count('MRI') == 5
        allowed.update(url + 'library/' + entry['key'] + '.nii.gz' for entry in records)
        sidebar()
        page.get_by_role('button', name='Open CT').click()
        page.locator(".mg-single").get_by_text('CT · Abdomen · spleen set', exact=False).wait_for()
        sidebar()
        page.get_by_role('button', name='Open paired MRI').click()
        page.get_by_text('T2 and ADC from the same public MRI.', exact=False).wait_for()
        for index, item in enumerate(records):
            position = index % 2
            button('Pick ' + 'AB'[position]).click()
            sidebar()
            button('Browse scans').click()
            page.locator('dialog[open]').wait_for()
            check_layout(page)
            assert page.locator('dialog').evaluate('(el) => el.scrollWidth <= el.clientWidth')
            if index == 0:
                screenshot('gallery')
            name = item['modality'] + ' · ' + item['name']
            page.locator('dialog').get_by_text(name, exact=True).click()
            article = page.locator('.pair article').nth(position)
            article.get_by_text(name, exact=True).wait_for()
            slider = article.get_by_label('Slice', exact=True)
            assert int(slider.get_attribute('max')) == item['slices']
            frame = article.locator('canvas')
            page.wait_for_function("""([i, name]) => {
                const c = document.querySelectorAll('.pair canvas')[i];
                return c.getAttribute('aria-label').startsWith(name) &&
                     c.getContext('2d').getImageData(0,0,c.width,c.height).data.some((x,j) => j%4===0 && x>10);
            }""", arg=[position, item['name']])
            original = frame.evaluate('(c) => c.toDataURL()')
            goal = '3' if slider.input_value() == '2' else '2'
            slider.fill(goal)
            assert slider.input_value() == goal
            page.wait_for_function('([i, original]) => document.querySelectorAll(".pair canvas")[i].toDataURL() !== original',
                                   arg=[position, original])
            check_layout(page)
        clear()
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
