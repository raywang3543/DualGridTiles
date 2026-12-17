import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import World from '../src/world.js';

const file = (name) => fileURLToPath(new URL('../examples/' + name, import.meta.url));
const client = new Client({ name: 'dualgrid-test', version: '1.0.0' });
let dir;
before(async () => {
  dir = await mkdtemp(join(tmpdir(), 'dualgrid-mcp-'));
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [fileURLToPath(new URL('./server.mjs', import.meta.url))],
      cwd: dir,
    }),
  );
});
after(async () => {
  await client.close();
  if (dir) await rm(dir, { recursive: true, force: true });
});
const call = (name, args = {}) => client.callTool({ name, arguments: args });
async function json(name, args) {
  const r = await call(name, args);
  assert.ok(!r.isError, r.content[0].text.slice(0, 300));
  return JSON.parse(r.content[0].text);
}
test('real stdio discovery exposes read and write annotations', async () => {
  const { tools } = await client.listTools();
  assert.equal(tools.length, 9);
  for (const t of tools) {
    assert.equal(
      t.annotations.readOnlyHint,
      !['apply_operations', 'create_project', 'export_map'].includes(t.name),
    );
    assert.equal(t.annotations.destructiveHint, false);
  }
  assert.ok((await json('list_operations')).operations.some((op) => op.type === 'line'));
  assert.equal((await json('get_example')).examples.desert, '赤砂峡谷');
});
test('load, inspect and validate examples from a different working directory', async () => {
  const { project } = await json('get_example', { id: 'islands' });
  const { info, valid } = await json('validate_project', { project });
  assert.equal(valid, true);
  assert.equal(info.brushes.length, 2);
  const result = await json('project_info', {
    path: file('desert.json'),
    grid: 0,
    layer: 1,
    offset: 1,
    limit: 2,
  });
  assert.equal(result.tiles.length, 13);
  assert.equal(result.data[0].length, 25);
  assert.equal(result.items[0].index, 1);
  assert.equal(result.items.length, 2);
  assert.equal((await call('project_info', { project, example: 'islands' })).isError, true);
});
test('create a project with a real atlas, then edit terrain points and masks', async () => {
  const { project } = await json('create_project', {
    atlasPath: file('desert.png'),
    name: '沙漠',
    width: 4,
    height: 3,
    includeBuiltins: false,
    operations: [{ type: 'point', x: 1, y: 1, value: 1 }],
  });
  const { tiles } = await json('project_info', { project, grid: 0 });
  assert.deepEqual(
    tiles.slice(0, 2).map((row) => row.slice(0, 2)),
    [
      [8, 4],
      [2, 1],
    ],
  );
  const dest = join(dir, '工程 1.json');
  const r = await json('apply_operations', {
    project,
    outputPath: dest,
    operations: [
      { type: 'rename', name: '红岩' },
      { type: 'fill', x: 0, y: 0, value: 1 },
      { type: 'rectangle', x: 1, y: 1, x2: 3, y2: 3, value: 0 },
      { type: 'line', x: 0, y: 0, x2: 3, y2: 3, value: 1 },
      { type: 'tile', x: 3, y: 2, id: 6 },
      { type: 'addBrush', path: file('islands.png'), name: '上层' },
      { type: 'brush', index: 1, to: 0, visible: false },
    ],
  });
  assert.equal(r.path, dest);
  assert.equal(r.info.name, '红岩');
  const map = await json('project_info', { path: dest, grid: 1 });
  assert.equal(map.tiles[2][3], 6);
  assert.equal(map.brushes[0].visible, false);
  assert.equal(map.data[2][2], 1);
  assert.equal(map.data[2][1], 0);
  World.validate(JSON.parse(await readFile(dest, 'utf8')));
  assert.equal(JSON.parse(project).name, '沙漠');
});
test('add, edit, lock and remove decorations without changing the original file', async () => {
  const path = file('desert.json'),
    orig = await readFile(path, 'utf8');
  const { project } = await json('apply_operations', {
    path,
    operations: [
      { type: 'addAsset', id: 'extra', name: '装饰', path: file('islands.png') },
      { type: 'addLayer', name: '景物' },
      { type: 'place', assetId: 'extra', layer: 2, x: 76, y: 40, scale: 0.25 },
      { type: 'updateItem', layer: 2, index: 0, flip: true, x: 70 },
      { type: 'layer', index: 2, locked: true },
    ],
  });
  const { items } = await json('project_info', { project, layer: 2 });
  assert.deepEqual(items, [{ assetId: 'extra', index: 0, x: 70, y: 40, scale: 0.25, flip: true }]);
  const remove = { type: 'removeItem', layer: 2, index: 0 };
  assert.equal((await call('apply_operations', { project, operations: [remove] })).isError, true);
  const r = await json('apply_operations', {
    project,
    operations: [{ type: 'layer', index: 2, locked: false }, remove, { type: 'removeAsset', id: 'extra' }],
  });
  assert.equal(r.info.layers[2].count, 0);
  assert.equal(await readFile(path, 'utf8'), orig);
});
test('PNG preview and all editor export formats', async () => {
  const example = 'desert';
  const r = await call('preview_map', { example, maxSide: 240 });
  assert.equal(r.content[1].type, 'image');
  const png = Buffer.from(r.content[1].data, 'base64');
  assert.equal(png.readUInt32BE(16), 240);
  assert.equal(png.readUInt32BE(20), 130);
  for (const format of ['map', 'atlas', 'decor', 'tiles', 'data', 'project']) {
    const out = await json('export_map', { example, format });
    if (format === 'map') assert.equal(Buffer.from(out.base64, 'base64').readUInt32BE(16), 480);
    if (format === 'atlas')
      assert.deepEqual(Buffer.from(out.base64, 'base64'), await readFile(file('desert.png')));
    if (format === 'decor') assert.equal(JSON.parse(out.text).format, 'DualGridDecorations');
    if (format === 'tiles' || format === 'data')
      assert.equal(out.text.trim().split('\n').length, format === 'tiles' ? 13 : 14);
    if (format === 'project') World.validate(JSON.parse(out.project));
  }
});
test('export byte-identical engine2d ZIPs and refuse overwrites', async () => {
  for (const example of ['islands', 'desert']) {
    const outputPath = join(dir, '游戏', example + '.zip');
    const args = { example, format: 'package', outputPath };
    await json('export_map', args);
    assert.ok((await readFile(outputPath)).equals(await readFile(file(example + '.zip'))));
    assert.equal((await call('export_map', args)).isError, true);
  }
});
test('desktop and browser links carry valid compressed projects', async () => {
  for (const target of ['desktop', 'browser']) {
    const { url } = await json('create_editor_link', { target, example: 'islands' });
    const link = new URL(url);
    assert.equal(link.protocol, target === 'desktop' ? 'dualgridtiles:' : 'file:');
    const p = JSON.parse(inflateRawSync(Buffer.from(link.hash.slice(5), 'base64url')));
    World.validate(p);
    assert.equal(p.name, '松风群岛');
  }
});
test('invalid coordinates, references, PNGs and file extensions never write a result', async () => {
  const example = 'desert';
  const p = JSON.parse((await json('get_example', { id: example })).project);
  p.brushes[0].atlas = 'data:image/png;base64,AAAA';
  assert.equal((await call('validate_project', { project: JSON.stringify(p) })).isError, true);
  for (const op of [
    { type: 'tile', x: 24, y: 0, id: 2 },
    { type: 'point', x: -1, y: 2, value: 0 },
    { type: 'place', assetId: 'bad', x: 2, y: 2 },
    { type: 'line', x: 0, y: 0, x2: 99999, y2: 1, value: 1 },
  ]) {
    assert.equal(
      (await call('apply_operations', { example, operations: [op], outputPath: join(dir, 'invalid.json') }))
        .isError,
      true,
    );
  }
  await assert.rejects(readFile(join(dir, 'invalid.json')), { code: 'ENOENT' });
  assert.equal(
    (await call('export_map', { example, format: 'map', outputPath: join(dir, 'map.js') })).isError,
    true,
  );
});
