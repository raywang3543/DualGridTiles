'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadImage } = require('@napi-rs/canvas');
const { crc32 } = require('node:zlib');
const GamePackage = require('../src/game-package.js');

// Read the central directory independently of the editor and verify every entry.
async function unpack(project) {
  const images = new Map(await Promise.all(project.assets.map(async a =>
    [a.id, await loadImage(Buffer.from(a.png.split(',')[1], 'base64'))])));
  const blob = await GamePackage.build(project, images);
  assert.equal(blob.type, 'application/zip');
  const zip = Buffer.from(await blob.arrayBuffer());
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  let at = zip.readUInt32LE(end + 16);
  assert.equal(at + zip.readUInt32LE(end + 12), end);
  const files = new Map();
  for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
    assert.equal(zip.readUInt32LE(at), 0x02014b50);
    const local = zip.readUInt32LE(at + 42);
    assert.equal(zip.readUInt32LE(local), 0x04034b50);
    const n = zip.readUInt16LE(at + 28),
      size = zip.readUInt32LE(at + 24);
    const name = zip.toString('utf8', at + 46, at + 46 + n);
    assert.equal(name, zip.toString('utf8', local + 30, local + 30 + n));
    const data = zip.subarray(local + 30 + n, local + 30 + n + size);
    assert.equal(zip.readUInt32LE(at + 16), crc32(data));
    assert.ok(!files.has(name));
    files.set(name, data);
    at += 46 + n;
  }
  assert.equal(at, end);
  return { zip, files, map: JSON.parse(files.get('map.json')) };
}

// Compare straight RGBA. A canvas round-trip rounds low-alpha RGB differently
// for PNG and WebP even when the stored samples are identical.
const rawDecoders = (async () => {
  const { readFile } = require('node:fs/promises');
  const png = await import('@jsquash/png/decode.js');
  const webp = await import('@jsquash/webp/decode.js');
  await png.init(await readFile(require.resolve('@jsquash/png/codec/pkg/squoosh_png_bg.wasm')));
  await webp.init({ wasmBinary: await readFile(require.resolve('@jsquash/webp/codec/dec/webp_dec.wasm')) });
  return { png, webp };
})();
async function pixels(bytes) {
  const decoders = await rawDecoders;
  const decoder = bytes.toString('ascii', 8, 12) === 'WEBP' ? decoders.webp : decoders.png;
  const image = await decoder.default(Uint8Array.from(bytes));
  return [image.width, image.height, image.data];
}

for (const name of ['desert', 'islands']) {
  test(name + ' exports a deterministic map with independently compressed images', async () => {
    const p = require('../examples/' + name + '.json');
    const { zip, files, map } = await unpack(p);
    assert.ok(zip.equals((await unpack(p)).zip));
    for (const key of ['ao', 'shadow']) {
      assert.match(map.lighting[key], /^lighting\/(?:ao|shadow)\.(?:png|webp)$/);
      const mask = await loadImage(files.get(map.lighting[key]));
      assert.equal(mask.width, p.width * p.size);
      assert.equal(mask.height, p.height * p.size);
    }
    assert.equal(map.format, 'DualGridMap');
    assert.equal(map.version, 1);
    assert.equal(files.size, 3 + p.brushes.length + p.assets.length);
    assert.equal(map.name, p.name);
    assert.equal(map.decor, p.decor);
    assert.deepEqual(
      map.layers,
      p.layers.map(({ name, visible, items }) => ({ name, visible, items })),
    );
    assert.ok(!JSON.stringify(map).includes('base64,'));
    for (const [list, key] of [
      ['brushes', 'atlas'],
      ['assets', 'png'],
    ]) {
      for (const [i, item] of p[list].entries()) {
        const exported = map[list][i];
        assert.equal(exported.name, item.name);
        assert.deepEqual(exported.data, item.data);
        assert.equal(exported.id, item.id);
        assert.equal(exported.visible, item.visible);
        const source = Buffer.from(item[key].split(',')[1], 'base64');
        const result = files.get(exported[key]);
        assert.ok(result.length <= source.length);
        if (exported[key].endsWith('.webp')) assert.equal(result.toString('ascii', 12, 16), 'VP8L');
        assert.deepEqual(await pixels(result), await pixels(source));
      }
    }
  });
}

test('keeps RGB under zero alpha and preserves a 16-bit PNG alongside WebP', async () => {
  const p = structuredClone(require('../examples/desert.json'));
  // Constant RGB [122,47,216] with alpha values 0, 1, 255. No canvas conversion.
  const rgb = 'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAANklEQVR4nO3OMQ0AMAwEsS+i8gvSsGnDIouHk2506namM72NDwAAAAAAAAAAAAAAAAAAwDbgA2gYRIq25cq3AAAAAElFTkSuQmCC';
  const deep = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABEAYAAABPhRjKAAAAEUlEQVR4nGPgYqxgWMB4ggkAB0UB72adTIEAAAAASUVORK5CYII=';
  p.layers = [];
  p.assets = [rgb, deep].map((x, i) => ({ id: 'a' + i, name: 'sample', png: 'data:image/png;base64,' + x }));
  const before = structuredClone(p);
  const { files, map } = await unpack(p);
  assert.deepEqual(p, before);
  const [a, b] = map.assets.map(asset => asset.png);
  assert.equal(a, 'decorations/001.webp');
  assert.equal(b, 'decorations/002.png');
  const [width, height, rgba] = await pixels(files.get(a));
  assert.deepEqual([width, height], [32, 32]);
  assert.deepEqual([...rgba.slice(0, 12)], [122, 47, 216, 0, 122, 47, 216, 1, 122, 47, 216, 255]);
  assert.ok(files.get(b).equals(Buffer.from(deep, 'base64')));
});

test('hidden layers, duplicate names and unsafe IDs stay in metadata only', async () => {
  const p = structuredClone(require('../examples/desert.json'));
  p.decor = false;
  p.layers = [{ name: '隐藏', visible: false, locked: true, items: [] }];
  p.assets = [{ ...p.assets[0], id: '../bad', name: '../../bad' }];
  p.brushes.push({ ...p.brushes[0], visible: false });
  const before = structuredClone(p);
  const { files, map } = await unpack(p);
  assert.deepEqual(p, before);
  assert.deepEqual(
    [...files.keys()].map(path => path.replace(/\.(?:png|webp)$/, '')),
    ['tilesets/001', 'tilesets/002', 'decorations/001', 'lighting/ao', 'lighting/shadow', 'map.json'],
  );
  assert.equal(map.assets[0].id, '../bad');
  assert.equal(map.decor, false);
  assert.equal(map.brushes[1].visible, false);
  assert.equal(map.layers[0].visible, false);
  p.assets = [];
  assert.equal((await unpack(p)).files.size, 5);
});

test('height and depth metadata survive ZIP packaging', async () => {
  const p = structuredClone(require('../examples/desert.json'));
  p.elevation = Array.from({ length: p.height + 1 }, () => Array(p.width + 1).fill(7));
  p.layers[0].plane = 'depth';
  const item = { ...p.layers[0].items[0], foot: .86, fade: .4, occlusion: [0,0,1,.9] };
  p.layers[0].items = [item];
  const { map } = await unpack(p);
  assert.deepEqual(map.elevation,p.elevation);
  assert.equal(map.layers[0].plane,'depth');
  assert.deepEqual(map.layers[0].items,[item]);
});

test('moving a prop refreshes both masks without editing the original brush', async () => {
  const p = structuredClone(require('../examples/desert.json'));
  const item = { ...p.layers[0].items[0], x: 110, y: 100, foot: .85 };
  p.layers = [{ name: 'Canopy', plane: 'depth', visible: true, items: [item] }];
  const first = await unpack(p);
  item.x += 210;
  const moved = await unpack(p);
  for (const key of ['ao', 'shadow']) {
    const path = first.map.lighting[key];
    assert.ok(!first.files.get(path).equals(moved.files.get(moved.map.lighting[key])));
  }
  const atlas = first.map.brushes[0].atlas;
  assert.ok(first.files.get(atlas).equals(moved.files.get(atlas)));
});

test('ZIP preserves each brush resolution and sampling mode', async () => {
  const p = structuredClone(require('../examples/islands.json'));
  const original = p.size;
  p.size = 48;
  for (const [i, b] of p.brushes.entries()) {
    b.tilePixels = original;
    b.filter = i ? 'nearest' : 'linear';
  }
  const { map } = await unpack(p);
  assert.equal(map.size, 48);
  assert.equal(map.brushes[0].tilePixels, original);
  assert.equal(map.brushes[0].filter, 'linear');
  assert.equal(map.brushes[1].filter, 'nearest');
});
