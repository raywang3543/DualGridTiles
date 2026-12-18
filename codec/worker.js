// All four codecs run in this worker, including when the editor is opened via file://.
// Decoding through a canvas would round RGB in translucent pixels.
import initPNG, { decode } from '@jsquash/png/codec/pkg/squoosh_png.js';
import pngWasm from '@jsquash/png/codec/pkg/squoosh_png_bg.wasm';
import initOxi, { optimise } from '@jsquash/oxipng/codec/pkg/squoosh_oxipng.js';
import oxiWasm from '@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm';
import encoder from '@jsquash/webp/codec/enc/webp_enc.js';
import encoderWasm from '@jsquash/webp/codec/enc/webp_enc.wasm';
import decoder from '@jsquash/webp/codec/dec/webp_dec.js';
import decoderWasm from '@jsquash/webp/codec/dec/webp_dec.wasm';
import { defaultOptions } from '@jsquash/webp/meta.js';

const webpOptions = { ...defaultOptions, lossless: 1, exact: 1, near_lossless: 100, quality: 90, method: 5 };
let codecs;
function init() {
  // A blob worker has no base URL. The bytes are inline and Emscripten
  // must not try to resolve a separate wasm file against import.meta.url.
  const embedded = { noInitialRun: true, locateFile: name => name };
  return Promise.all([
    encoder({ ...embedded, wasmBinary: encoderWasm }),
    decoder({ ...embedded, wasmBinary: decoderWasm }),
    initPNG(pngWasm), initOxi(oxiWasm),
  ]);
}

// WebP stores 8-bit pixels. Keep the original PNG for higher precision,
// animated images, orientation metadata and nonstandard colour management.
function canConvert(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 33 || view.getUint32(0) !== 0x89504e47 || view.getUint32(12) !== 0x49484452 ||
      bytes[24] > 8 || view.getUint32(16) > 4096 || view.getUint32(20) > 4096) return false;
  let srgb = false, colour = false;
  for (let i = 8; i + 12 <= bytes.length; i += view.getUint32(i) + 12) {
    const tag = String.fromCharCode(...bytes.subarray(i + 4, i + 8));
    if (['acTL', 'iCCP', 'cICP', 'eXIf'].includes(tag)) return false;
    if (tag === 'sRGB') srgb = true;
    if (tag === 'gAMA' || tag === 'cHRM') colour = true;
    if (tag === 'IDAT') return !colour || srgb;
  }
  return false;
}
function identical(a, b) {
  if (!b || a.width !== b.width || a.height !== b.height || a.data.length !== b.data.length) return false;
  for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) return false;
  return true;
}
async function compress(bytes) {
  let best = { ext: 'png', bytes };
  if (!canConvert(bytes)) return best;
  const [enc, dec] = await (codecs ??= init());
  const source = decode(bytes);
  if (!source) throw Error('PNG 解码失败');
  const png = optimise(bytes, 3, false, false);
  if (png.length < best.bytes.length && identical(source, decode(png))) best = { ext: 'png', bytes: png };
  const webp = enc.encode(source.data, source.width, source.height, webpOptions);
  if (webp && webp.length < best.bytes.length && identical(source, dec.decode(webp))) {
    best = { ext: 'webp', bytes: webp };
  }
  return best;
}

// The generated wrapper supplies a Web Worker or a node:worker_threads MessagePort.
port.onmessage = async ({ data }) => {
  try {
    const result = await compress(data);
    port.postMessage(result, [result.bytes.buffer]);
  } catch (error) {
    port.postMessage({ error: error.message || String(error) });
  }
};
