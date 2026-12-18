'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Grid = require('../src/grid.js');

test('16 masks round-trip, with TL/TR/BL/BR weights 1/2/4/8', () => {
  for (let i = 0; i < 16; i++) {
    const rows = Grid.matrix(2, 2);
    Grid.setMask(rows, 0, 0, i);
    assert.deepEqual(
      rows.flat(),
      [1, 2, 4, 8].map((w) => Number(Boolean(i & w))),
    );
    assert.deepEqual(Grid.indices(rows), [[i]]);
  }
});

test('a shared point updates exactly four tiles and a corner updates one', () => {
  const rows = Grid.matrix(4, 4);
  rows[1][1] = 1;
  assert.deepEqual(Grid.indices(rows), [
    [8, 4, 0],
    [2, 1, 0],
    [0, 0, 0],
  ]);
  rows[3][3] = 1;
  assert.deepEqual(Grid.indices(rows), [
    [8, 4, 0],
    [2, 1, 0],
    [0, 0, 8],
  ]);
});

test('empty projects have no atlas or active points and never share state', () => {
  const p = Grid.empty();
  assert.equal(p.tiles, null);
  assert.equal(p.size, null);
  assert.equal(p.decor, false);
  assert.equal(p.data.length, 14);
  assert.ok(p.data.every((row) => row.length === 23 && row.every((v) => v === 0)));
  p.data[0][0] = 1;
  assert.equal(Grid.empty().data[0][0], 0);
});

test('new maps validate dimensions before an imported PNG determines tile size', () => {
  const p = Grid.empty('新地图', 128, 1);
  assert.equal(p.name, '新地图');
  assert.equal(p.data.length, 2);
  assert.equal(p.data[0].length, 129);
  assert.throws(() => Grid.empty('越界', 129, 1));
  assert.throws(() => Grid.empty('越界', 1, 0));
  assert.throws(() => Grid.dimensions(128, 1, 64));
});

test('sparse drag samples leave no holes in either direction', () => {
  for (const [a, b] of [
    [0, 12],
    [12, 0],
  ]) {
    const points = [];
    Grid.line(a, 3, b, 9, (x, y) => points.push([x, y]));
    assert.equal(points.length, 13);
    assert.deepEqual(points[0], [a, 3]);
    assert.deepEqual(points.at(-1), [b, 9]);
    for (let i = 1; i < points.length; i++)
      for (const axis of [0, 1]) {
        assert.ok(Math.abs(points[i][axis] - points[i - 1][axis]) <= 1);
      }
  }
});

test('rectangle clips to map boundaries with reversed coordinates', () => {
  const rows = Grid.matrix(4, 3);
  Grid.box(rows, 1, 1, -2, -2, 1);
  Grid.box(rows, 3, 2, 6, 6, 1);
  assert.deepEqual(rows, [
    [1, 1, 0, 0],
    [1, 1, 0, 0],
    [0, 0, 0, 1],
  ]);
});

test('bucket is four-connected and handles transparent and opaque colors', () => {
  const rows = [
    [0, 1, 0],
    [1, 0, 0],
    [1, 1, 0],
  ];
  Grid.flood(rows, 1, 1, 0xffffffff);
  assert.deepEqual(rows, [
    [0, 1, 0xffffffff],
    [1, 0xffffffff, 0xffffffff],
    [1, 1, 0xffffffff],
  ]);
  Grid.flood(rows, 0, 0, 0);
  assert.equal(rows[0][0], 0);
  const large = Grid.matrix(129, 129);
  Grid.flood(large, 128, 128, 1);
  assert.ok(large.every((row) => row.every(Boolean)));
});

test('reject mismatched rows, invalid bits and excessive image sizes before decoding', () => {
  const p = {
    format: 'DualGridTiles',
    version: 1,
    name: 'Test',
    size: 16,
    width: 1,
    height: 1,
    decor: false,
    data: [
      [1, 0],
      [0, 1],
    ],
    atlas: 'data:image/png;base64,AAAA',
  };
  Grid.validate(p);
  for (const change of [
    { version: 2 },
    { width: 2 },
    {
      data: [
        [1, 0],
        [0, 2],
      ],
    },
    { size: 7 },
    { height: -1 },
    { name: ' ' },
    { atlas: 'https://example.org' },
  ]) {
    assert.throws(() => Grid.validate({ ...p, ...change }));
  }
  Grid.dimensions(128, 128, 32);
  assert.throws(() => Grid.dimensions(128, 128, 33));
  assert.throws(() => Grid.dimensions(1.5, 2, 16));
});

test('logical size is independent of the texture, including large maps', () => {
  for (const t of [12, 24, 48, 96, 192, 384, 512]) {
    assert.equal(Grid.tilePixels(t * 4, t * 4), t);
    assert.equal(Grid.logicalSize(48, 83, t, 48), 48);
  }
  assert.equal(Grid.logicalSize(48, 83, 192), 49);
  assert.throws(() => Grid.tilePixels(768, 768, 48));
  assert.throws(() => Grid.tilePixels(32, 64));
  assert.throws(() => Grid.tilePixels(2049, 2049));
  assert.throws(() => Grid.tilePixels(16, 16));
});
