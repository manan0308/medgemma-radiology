import dicom from 'dicom-parser';
import * as nifti from 'nifti-reader-js';

const MIB = 1024 * 1024;
const MAX_PIXELS = 12_000_000;
const MAX_BYTES = 32 * MIB;
const MAX_EXPANDED = 64 * MIB;
export const IMAGE_TYPES = '.dcm,.dicom,.nii,.nii.gz,.png,.jpg,.jpeg';
export const TEXT_LIMIT = 24000;

function check(valid, message) {
  if (!valid) throw new RangeError(message);
}

function dimensions(width, height, frames = 1) {
  check([width, height, frames].every(n => Number.isSafeInteger(n) && n > 0),
    'Missing or invalid image dimensions.');
  check(width * height <= MAX_PIXELS && width <= 8192 && height <= 8192 && frames <= 4096,
    'Use a smaller file. Each frame can have up to 12 megapixels and 8,192 pixels per edge.');
}

// Avoid decoding a large raster into memory before checking its declared size.
function rasterSize(data) {
  if (data.byteLength >= 24 && data.getUint32(0) === 0x89504e47 &&
      data.getUint32(4) === 0x0d0a1a0a && data.getUint32(12) === 0x49484452) {
    return [data.getUint32(16), data.getUint32(20), 'image/png'];
  }
  if (data.byteLength > 12 && data.getUint16(0) === 0xffd8) {
    let at = 2;
    while (at + 9 < data.byteLength && data.getUint8(at) === 0xff) {
      at++;
      while (at + 9 < data.byteLength && data.getUint8(at) === 0xff) at++;
      const code = data.getUint8(at++);
      if ([0xc0, 0xc1, 0xc2].includes(code)) {
        return [data.getUint16(at + 5), data.getUint16(at + 3), 'image/jpeg'];
      }
      const length = data.getUint16(at);
      if (length < 2) break;
      at += length;
    }
  }
  throw new RangeError('Choose a valid PNG, JPEG, DICOM or NIfTI image.');
}

async function unpack(file) {
  check(typeof DecompressionStream !== 'undefined', 'Open an uncompressed .nii file in this browser.');
  const reader = file.stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      length += value.byteLength;
      check(length <= MAX_EXPANDED, 'The expanded NIfTI file exceeds 64 MiB.');
      chunks.push(value);
    }
    return await new Blob(chunks).arrayBuffer();
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function dicomStudy(buffer) {
  const bytes = new Uint8Array(buffer);
  const syntax = dicom.readPart10Header(bytes).string('x00020010');
  check(['1.2.840.10008.1.2', '1.2.840.10008.1.2.1'].includes(syntax),
    'Choose an uncompressed little-endian DICOM file or export a PNG.');
  const ds = dicom.parseDicom(bytes, { untilTag: 'x7fe00010' });
  const width = ds.uint16('x00280011');
  const height = ds.uint16('x00280010');
  const frames = ds.intString('x00280008') ?? 1;
  dimensions(width, height, frames);
  const photo = ds.string('x00280004');
  const bits = ds.uint16('x00280100');
  const stored = ds.uint16('x00280101') ?? bits;
  const high = ds.uint16('x00280102') ?? stored - 1;
  const signed = ds.uint16('x00280103') === 1;
  const pixel = ds.elements.x7fe00010;
  check(pixel && ds.uint16('x00280002') === 1 && ['MONOCHROME1', 'MONOCHROME2'].includes(photo)
      && [8, 16].includes(bits) && stored > 0 && stored <= bits && high === stored - 1,
    'Only uncompressed 8-bit or 16-bit grayscale DICOM images are supported.');
  const bytesPerPixel = bits / 8;
  const length = width * height * frames * bytesPerPixel;
  check(pixel.length >= length && pixel.dataOffset + length <= buffer.byteLength,
    'The DICOM image is incomplete.');
  const view = new DataView(buffer, pixel.dataOffset, length);
  const slope = ds.floatString('x00281053') ?? 1;
  const intercept = ds.floatString('x00281052') ?? 0;
  const windowWidth = ds.floatString('x00281051', 0);
  const center = ds.floatString('x00281050', 0);
  const limits = windowWidth > 1 && Number.isFinite(center)
    ? [center - windowWidth / 2, center + windowWidth / 2 - 1] : null;
  return {
    width, height, frames, kind: 'DICOM', negate: photo === 'MONOCHROME1', limits,
    read(i) {
      const raw = bits === 8 ? view.getUint8(i) : view.getUint16(i * 2, true);
      const value = signed ? (raw << (32 - stored)) >> (32 - stored) : raw & ((1 << stored) - 1);
      return value * slope + intercept;
    },
  };
}

function niftiStudy(buffer) {
  check(nifti.isNIFTI(buffer), 'This file has no readable NIfTI header.');
  const header = nifti.readHeader(buffer);
  const [n, width, height, depth] = header.dims;
  check(n >= 2 && n <= 7 && header.dims.slice(4, n + 1).every(v => v === 1),
    'Choose a 2D or 3D NIfTI file. Time series are unsupported.');
  const frames = n === 2 ? 1 : depth;
  dimensions(width, height, frames);
  const formats = {
    2: ['getUint8', 1], 4: ['getInt16', 2], 8: ['getInt32', 4], 16: ['getFloat32', 4],
    64: ['getFloat64', 8], 256: ['getInt8', 1], 512: ['getUint16', 2], 768: ['getUint32', 4],
  };
  const format = formats[header.datatypeCode];
  check(format, 'Choose a scalar grayscale NIfTI volume.');
  const [method, size] = format;
  const start = header.vox_offset;
  const length = width * height * frames * size;
  check(Number.isSafeInteger(start) && start >= 352 && start + length <= buffer.byteLength,
    'The NIfTI volume is incomplete.');
  const view = new DataView(buffer, start, length);
  return {
    width, height, frames, kind: 'NIfTI',
    read(i) {
      const raw = view[method](i * size, header.littleEndian);
      return header.scl_slope ? raw * header.scl_slope + header.scl_inter : raw;
    },
  };
}

export async function openStudy(file) {
  check(file.size && file.size <= MAX_BYTES, 'Select a nonempty image up to 32 MiB.');
  try {
    const buffer = /\.nii\.gz$/i.test(file.name) ? await unpack(file) : await file.arrayBuffer();
    if (/\.nii(\.gz)?$/i.test(file.name)) return { ...niftiStudy(buffer), bytes: buffer.byteLength };
    if (/\.(dcm|dicom)$/i.test(file.name) ||
        (buffer.byteLength >= 132 && new DataView(buffer).getUint32(128) === 0x4449434d)) {
      return { ...dicomStudy(buffer), bytes: buffer.byteLength };
    }
    const [width, height, type] = rasterSize(new DataView(buffer));
    dimensions(width, height);
    const image = await createImageBitmap(new Blob([buffer], { type }));
    return { width: image.width, height: image.height, frames: 1, bytes: image.width * image.height * 4, image, kind: type === 'image/png' ? 'PNG' : 'JPEG' };
  } catch (error) {
    if (error instanceof RangeError && !/offset|DataView|length|ArrayBuffer/i.test(error.message)) throw error;
    throw new Error('This file could not be read. Check the format or try a PNG export.');
  }
}

export function drawFrame(canvas, study, frame) {
  const { width, height, image, read, limits, negate } = study;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (image) {
    ctx.drawImage(image, 0, 0);
    return;
  }
  const pixels = width * height;
  const offset = frame * pixels;
  let [low, high] = limits || [Infinity, -Infinity];
  if (!limits) {
    for (let i = 0; i < pixels; i++) {
      const value = read(offset + i);
      if (!Number.isFinite(value)) continue;
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
  }
  const rgba = ctx.createImageData(width, height);
  const scale = high > low ? 255 / (high - low) : 0;
  for (let i = 0; i < pixels; i++) {
    const value = (read(offset + i) - low) * scale;
    const intensity = negate ? 255 - value : value;
    rgba.data.fill(intensity, i * 4, i * 4 + 3);
    rgba.data[4 * i + 3] = 255;
  }
  ctx.putImageData(rgba, 0, 0);
}

export async function openText(file) {
  check(file.size <= 96 * 1024 && /\.txt$/i.test(file.name), 'Choose a plain UTF-8 .txt file up to 96 KiB.');
  const text = await file.text();
  check(text.trim() && !text.includes('\0') && !text.includes('\uFFFD') && text.length <= TEXT_LIMIT,
    'Use plain UTF-8 text with 1 to 24,000 characters.');
  return text;
}
