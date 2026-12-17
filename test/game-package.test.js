'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { crc32 } = require('node:zlib');
const GamePackage = require('../src/game-package.js');

// Read the central directory independently of the editor and verify every entry.
async function unpack(project) {
  const blob = GamePackage.build(project);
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

for (const name of ['desert', 'islands']) {
  test(name + ' exports the complete map with independent PNGs', async () => {
    const p = require('../examples/' + name + '.json');
    const { zip, files, map } = await unpack(p);
    assert.ok(zip.equals(fs.readFileSync(__dirname + '/../examples/' + name + '.zip')));
    assert.equal(map.format, 'DualGridMap');
    assert.equal(map.version, 1);
    assert.equal(files.size, 1 + p.brushes.length + p.assets.length);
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
      p[list].forEach((item, i) => {
        const exported = map[list][i];
        assert.equal(exported.name, item.name);
        assert.deepEqual(exported.data, item.data);
        assert.equal(exported.id, item.id);
        assert.equal(exported.visible, item.visible);
        assert.ok(files.get(exported[key]).equals(Buffer.from(item[key].split(',')[1], 'base64')));
      });
    }
  });
}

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
    [...files.keys()],
    ['tilesets/001.png', 'tilesets/002.png', 'decorations/001.png', 'map.json'],
  );
  assert.equal(map.assets[0].id, '../bad');
  assert.equal(map.decor, false);
  assert.equal(map.brushes[1].visible, false);
  assert.equal(map.layers[0].visible, false);
  p.assets = [];
  assert.equal((await unpack(p)).files.size, 3);
});
