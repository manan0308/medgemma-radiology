"""Prepare the licensed reader library using verified byte ranges from the original archives.

Use from the repository root with numpy, nibabel and Pillow installed. Pass --cache PATH to
retain verified upstream files for rebuilds. No archive is extracted on disk.
"""
import argparse
import gzip
import hashlib
import json
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile
import zlib

import nibabel as nib
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'frontend/library-public/library'
ZENODO = 'https://zenodo.org/records/7262581/files/amos22.zip'
MONAI = 'https://msd-for-monai.s3-us-west-2.amazonaws.com/'

# Original filename, starting ZIP local header offset, compressed length and
# SHA-256 of the inner source .nii.gz, from the pinned archive's ZIP64 directory.
AMOS = [
    ('imagesTr/amos_0088.nii.gz', 7355465883, 14685721, '6948c143220d7abdb876d22cd5b47349e1edbbcbba04ee953271f04fc6662ac7'),
    ('imagesTr/amos_0156.nii.gz', 1925498859, 15099474, 'bbf356bdf4af888070f32e3f3ecce3ffaef7486cc7ad008df455dfbfc46d8746'),
    ('imagesTr/amos_0540.nii.gz', 4759082060, 2878968, 'b6b1e22fff196859934ad12d50691b10706c2df80184113a6162ef45df551e6b'),
    ('imagesVa/amos_0573.nii.gz', 21570828311, 3332090, '44dcc100476afb866555e818c974dce8d712b2e4883ddf1b0b6b205f4a4585fe'),
]

# The Decathlon TAR byte ranges are the exact stored members, excluding headers.
MSD = [
    ('Task09_Spleen', 'spleen_15.nii.gz', 14336, 10482126, 'a3cd64aba6371acc20f0bf45bd3dfe2d983de2d6761266347935354c630e861a'),
    ('Task02_Heart', 'la_007.nii.gz', 6144, 15474653, '4ab0c2f2e1697b77a390660b4f647f4cc3b40a02532b55ce355f3736f911eff2'),
    ('Task05_Prostate', 'prostate_16.nii.gz', 7680, 7212595, 'f6acdbd656333636a30dcfa0a2ad3cdd6c629ed26e8d45712623a89a87788c20'),
]

# The two channels of prostate_16 are related. All other rows are independent studies.
CATALOG = [
    ('ct-abdomen-a', 'CT', 'Abdomen 1', 'AMOS', 'amos_0088.nii.gz', None),
    ('ct-abdomen-b', 'CT', 'Abdomen 2', 'AMOS', 'amos_0156.nii.gz', None),
    ('ct-spleen', 'CT', 'Abdomen · spleen set', 'MSD', 'spleen_15.nii.gz', None),
    ('mr-abdomen-a', 'MRI', 'Abdomen 1', 'AMOS', 'amos_0540.nii.gz', None),
    ('mr-abdomen-b', 'MRI', 'Abdomen 2', 'AMOS', 'amos_0573.nii.gz', None),
    ('mr-heart', 'MRI', 'Heart', 'MSD', 'la_007.nii.gz', None),
    ('mr-prostate-t2', 'MRI', 'Prostate · T2', 'MSD', 'prostate_16.nii.gz', 0),
    ('mr-prostate-adc', 'MRI', 'Prostate · ADC', 'MSD', 'prostate_16.nii.gz', 1),
]


def fetch(url, start, end):
    # Never fall back to a multi-gigabyte full archive if Range is unsupported.
    length = end - start + 1
    data = subprocess.check_output([
        'curl', '--fail', '--silent', '--show-error', '--location', '--proto', '=https',
        '--retry', '2', '--max-time', '180', '--max-filesize', str(length),
        '--range', f'{start}-{end}', url,
    ])
    if len(data) != length:
        raise ValueError('The server returned an unexpected byte count.')
    return data


def obtain(cache, filename, expected, download):
    path = cache / filename
    data = path.read_bytes() if path.exists() else download()
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f'Source checksum mismatch for {filename}')
    if not path.exists():
        path.write_bytes(data)


def amos_member(member, start, length):
    data = fetch(ZENODO, start, start + length + 511)
    name_size, extra_size = struct.unpack_from('<HH', data, 26)
    if data[:4] != b'PK\x03\x04' or data[30:30 + name_size].decode() != 'amos22/' + member:
        raise ValueError('The upstream ZIP index changed.')
    pos = 30 + name_size + extra_size
    return zlib.decompress(data[pos:pos + length], -15)


def prepare(path, key, modality, channel):
    # Standardize display order and remove all original header text, coordinates,
    # extensions and time dimensions. Keep every slice and the numeric spacing.
    image = nib.as_closest_canonical(nib.load(path))
    values = image.get_fdata(dtype=np.float32)[::-1, ::-1]
    if channel is not None:
        values = values[..., channel]
    x, y, z = map(float, image.header.get_zooms()[:3])
    if modality == 'CT':
        w, h, slices = values.shape
        values = values.reshape(w // 2, 2, h // 2, 2, slices).mean(axis=(1, 3))
        x, y = 2 * x, 2 * y
        low, high = -180, 300
    else:
        low, high = np.percentile(values, (0.1, 99.9))
    if not np.isfinite(values).all() or high <= low:
        raise ValueError(f'Unexpected intensity range in {key}')
    display = np.rint(np.clip((values - low) * (255 / (high - low)), 0, 255)).astype('uint8')
    volume = nib.Nifti1Image(display, np.diag([-x, -y, z, 1.0]))
    volume.header.set_xyzt_units('mm')
    result = gzip.compress(volume.to_bytes(), compresslevel=7, mtime=0)
    check = nib.Nifti1Image.from_bytes(gzip.decompress(result))
    if check.header.extensions or any(bytes(check.header[f]).strip(b'\0') for f in
                                      ('descrip', 'aux_file', 'intent_name', 'db_name', 'data_type')):
        raise ValueError('Unexpected descriptive metadata')
    if not np.array_equal(np.asarray(check.dataobj), display):
        raise ValueError('NIfTI round trip failed.')
    (OUTPUT / (key + '.nii.gz')).write_bytes(result)
    # The gallery preview uses the exact middle frame displayed by the browser.
    Image.fromarray(display[:, :, display.shape[2] // 2].T).save(OUTPUT / (key + '.png'))
    print(f'{key:<20} {display.shape!s:<20} {len(result):>10,} bytes')
    return dict(slices=display.shape[2], bytes=len(result))


def build(cache):
    cache.mkdir(parents=True, exist_ok=True)
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for member, start, length, expected in AMOS:
        obtain(cache, Path(member).name, expected, lambda: amos_member(member, start, length))
    for task, name, start, end, expected in MSD:
        obtain(cache, name, expected, lambda: fetch(MONAI + task + '.tar', start, end))
    catalog = []
    for key, modality, name, source, file, channel in CATALOG:
        metadata = prepare(cache / file, key, modality, channel)
        catalog.append(dict(key=key, modality=modality, name=name, source=source, **metadata))
    shutil.copyfile(ROOT / 'STUDIES.txt', OUTPUT / 'LICENSE.txt')
    (OUTPUT / 'catalog.json').write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + '\n')


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path)
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as tmp:
        build(args.cache or Path(tmp))
