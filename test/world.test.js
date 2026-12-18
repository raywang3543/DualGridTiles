'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const World = require('../src/world.js');

const png = 'data:image/png;base64,AAAA';
const item = { assetId: 'stone', x: 10, y: 8, flip: false, scale: 1 };
function project() {
  return {
    format: 'DualGridTiles',
    version: 2,
    name: '示例',
    size: 20,
    width: 1,
    height: 1,
    decor: true,
    brushes: [
      {
        name: '路',
        visible: true,
        diameter: 2,
        atlas: png,
        data: [
          [1, 0],
          [0, 1],
        ],
      },
    ],
    assets: [{ id: 'stone', name: '石头', png, settings: { ...World.defaults } }],
    layers: [World.layer('前景', [{ ...item }])],
  };
}

test('version 1 remains readable and version 2 validates each terrain and asset', () => {
  const p = project();
  World.validate(p);
  World.validate({ ...p, ...p.brushes[0], version: 1 });
  for (const change of [
    (p) => p.brushes[0].data[0].push(0),
    (p) => (p.brushes[0].diameter = 0),
    (p) => (p.brushes = []),
    (p) => p.assets.push(p.assets[0]),
    (p) => (p.layers[0].items[0].assetId = 'missing'),
    (p) => (p.layers[0].items[0].scale = Infinity),
    (p) => (p.layers[0].items[0].x = -1),
    (p) => (p.assets[0].settings.density = 0),
    (p) => (p.layers[0].locked = 'false'),
    (p) => (p.assets[0].png = 'https://example.org'),
  ]) {
    const bad = project();
    change(bad);
    assert.throws(() => World.validate(bad));
  }
});

test('layer changes preserve undo snapshots, including hidden terrain', () => {
  const a = World.terrain('A', [], [[1]]),
    b = World.terrain('B', [], [[0]]);
  const old = [a, b];
  const hidden = World.replace(old, 0, { ...a, visible: false });
  assert.deepEqual(World.stack(hidden), [b]);
  assert.deepEqual(World.move(old, 1, 0), [b, a]);
  assert.deepEqual(World.stack(old), [a, b]);
  assert.equal(a.visible, true);
});

test('alpha hit test picks the uppermost opaque pixel with flip and scale', () => {
  const image = (alpha) => ({
    width: 2,
    height: 1,
    getContext: () => ({ getImageData: () => ({ data: alpha.flatMap((a) => [0, 0, 0, a]) }) }),
  });
  const images = new Map([
    ['stone', image([255, 255])],
    ['plant', image([255, 0])],
  ]);
  const list = [item, { ...item, scale: 2, assetId: 'plant' }];
  assert.equal(World.hit(list, images, { x: 10, y: 8 }), 0);
  assert.equal(World.hit(list, images, { x: 9, y: 8 }), 1);
  list[1].flip = true;
  assert.equal(World.hit(list, images, { x: 10, y: 8 }), 1);
  assert.equal(World.hit(list, images, { x: 100, y: 8 }), -1);
});

test('scatter respects density and circular footprint including pixel rounding', () => {
  const points = World.scatter({ x: 20, y: 30 }, 16, 9, () => 0.8);
  assert.equal(points.length, 9);
  for (const p of points) assert.ok(Math.hypot(p.x - 20, p.y - 30) <= 17);
});

test('standalone decoration export preserves placement, settings, ordering and lock state', () => {
  const p = project();
  p.assets[0].image = { toDataURL: () => png };
  p.layers.push({ ...World.layer('隐藏'), visible: false, locked: true });
  const exported = World.serialize(p, true);
  assert.equal(exported.format, 'DualGridDecorations');
  assert.deepEqual(exported.layers, p.layers);
  assert.equal(exported.assets[0].png, png);
  assert.equal(exported.assets[0].settings.radius, 35);
  assert.equal(exported.brushes, undefined);
});

test('depth joins layers by foot, keeps ties stable, and ignores hidden layers', () => {
  const images = new Map([['stone', { width: 10, height: 20 }]]);
  const p = project();
  p.elevation = [[-12, 16], [0, 0]];
  p.layers = [
    { ...World.layer('top', [item]), plane: 'foreground' },
    { ...World.layer('a', [{ ...item, foot: .9, fade: .45, occlusion: [.2,0,.8,1] }]), plane: 'depth' },
    World.layer('base', [item]),
    { ...World.layer('b', [{ ...item, foot: .5 }, { ...item, foot: .9 }]), plane: 'depth' },
    { ...World.layer('hidden', [item]), visible: false },
  ];
  World.validate(p);
  assert.deepEqual(World.ordered(p.layers, images).map(e => e.l), [2,3,1,3,0]);
  for (const bad of [{ foot: -1 }, { fade: 2 }, { occlusion: [.8,0,.2,1] }]) {
    const copy = structuredClone(p);
    Object.assign(copy.layers[1].items[0], bad);
    assert.throws(() => World.validate(copy));
  }
  p.elevation[0].pop();
  assert.throws(() => World.validate(p));
});
