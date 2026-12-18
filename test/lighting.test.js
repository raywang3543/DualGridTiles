'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Art = require('../src/art.js');
const { bake, settings } = require('../src/lighting.js');

const sprite = Art.buf(14, 24);
Art.ctx(sprite).fillRect(1, 1, 9, 20);
const images = new Map([['oak', sprite]]);
function level() {
  const tree = { assetId: 'oak', x: 64, y: 55, foot: .875, scale: 1, flip: false };
  return {
    width: 8, height: 8, size: 16, decor: true, lighting: { angle: 0, length: 1 },
    layers: [{ plane: 'depth', visible: true, items: [tree] }],
  };
}
function stats(image) {
  const { width, height } = image;
  const data = Art.ctx(image).getImageData(0, 0, width, height).data;
  let x = 0, y = 0, sum = 0, peak = 0;
  for (let k = 0; k < width * height; k++) {
    const a = data[k * 4 + 3];
    sum += a;
    x += a * (k % width + .5);
    y += a * (Math.floor(k / width) + .5);
    peak = Math.max(peak, a);
  }
  return { x: x / sum, y: y / sum, sum, peak, at: (x,y) => data[(y * width + x) * 4 + 3] };
}
test('AO anchors to the foot while directional shade follows the angle and flip', () => {
  const p = level();
  const a = bake(p, images);
  assert.ok(stats(a.ao).at(64,64) > 25);
  assert.ok(stats(a.shadow).x > 69);
  p.lighting.angle = 180;
  const b = bake(p, images);
  assert.ok(stats(b.shadow).x < 59);
  assert.deepEqual(a.ao.toBuffer('image/png'), b.ao.toBuffer('image/png'));
  p.layers[0].items[0].flip = true;
  const flipped = bake(p, images);
  assert.ok(stats(flipped.shadow).x > stats(b.shadow).x);
  assert.ok(stats(flipped.ao).x > stats(b.ao).x);
});
test('both masks respect the height at the foot, crop and output resolution', () => {
  const p = level();
  p.lighting = { angle: 90, inset: 16, width: 144, height: 192 };
  const a = bake(p, images);
  p.elevation = Array.from({ length: 9 }, () => Array(9).fill(6));
  const b = bake(p, images);
  for (const k of ['ao','shadow']) {
    assert.equal(a[k].width, 144);
    assert.equal(a[k].height, 192);
    assert.ok(Math.abs(stats(a[k]).y - stats(b[k]).y - 12) < .1);
  }
});
test('hidden, ground and disabled decorations leave no residue; overlap is capped', () => {
  for (const change of [
    p => p.decor = false, p => p.layers[0].visible = false,
    p => p.layers[0].plane = 'ground',
    p => p.lighting = { aoStrength: 0, shadowStrength: 0 },
  ]) {
    const p = level();
    change(p);
    const { ao, shadow } = bake(p, images);
    assert.equal(stats(ao).sum + stats(shadow).sum, 0);
  }
  const p = level();
  p.layers[0].plane = 'foreground';
  p.layers[0].items.push({ ...p.layers[0].items[0] });
  const { ao, shadow } = bake(p, images);
  assert.ok(stats(ao).peak > 0 && stats(ao).peak <= 87);
  assert.ok(stats(shadow).peak > 0 && stats(shadow).peak <= 92);
});
test('relief alone casts a shadow and occludes a hollow', () => {
  const p = level();
  p.decor = false;
  p.elevation = Array.from({ length: 9 }, () => [0,0,0,28,0,28,0,0,0]);
  const { ao, shadow } = bake(p, images);
  assert.ok(stats(ao).at(64,64) > 0);
  assert.ok(stats(shadow).at(57,64) > 0);
  p.lighting.length = 0;
  assert.equal(stats(bake(p, images).shadow).sum, 0);
});
test('invalid mask bounds or strengths are rejected', () => {
  for (const lighting of [{width: 0}, {height: 4097}, {inset: 64}, {aoStrength: 1.1}, {length: -1}])
    assert.throws(() => settings({ ...level(), lighting }));
});
