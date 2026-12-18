'use strict';

// Pure data operations shared by the map and the pixel editor.
const Grid = (() => {
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const matrix = (width, height, value = 0) => Array.from({ length: height }, () => Array(width).fill(value));

  function empty(name = '未命名地图', width = 22, height = 13) {
    checkMapSize(width, height);
    return { name, data: matrix(width + 1, height + 1), tiles: null, size: null, decor: false };
  }

  function mask(data, x, y) {
    return data[y][x] | (data[y][x + 1] << 1) | (data[y + 1][x] << 2) | (data[y + 1][x + 1] << 3);
  }

  function setMask(data, x, y, id) {
    for (let i = 0; i < 4; i++) data[y + (i >> 1)][x + (i & 1)] = (id >> i) & 1;
  }

  function indices(data) {
    return data.slice(1).map((row, y) => row.slice(1).map((_, x) => mask(data, x, y)));
  }

  function line(x, y, endX, endY, draw) {
    const count = Math.max(1, Math.abs(endX - x), Math.abs(endY - y));
    for (let i = 0; i <= count; i++) {
      draw(Math.round(x + ((endX - x) * i) / count), Math.round(y + ((endY - y) * i) / count));
    }
  }

  function box(data, x, y, endX, endY, value) {
    const left = Math.max(0, Math.min(x, endX));
    const right = Math.min(data[0].length - 1, Math.max(x, endX));
    const top = Math.max(0, Math.min(y, endY));
    const bottom = Math.min(data.length - 1, Math.max(y, endY));
    for (let row = top; row <= bottom; row++) data[row].fill(value, left, right + 1);
  }

  // Mark on insertion, so each cell is enqueued at most once.
  function flood(data, x, y, value) {
    const target = data[y][x];
    if (target === value) return;
    const queue = [];
    function add(i, j) {
      if (data[j]?.[i] !== target) return;
      data[j][i] = value;
      queue.push(i, j);
    }
    add(x, y);
    while (queue.length) {
      const j = queue.pop(),
        i = queue.pop();
      add(i - 1, j);
      add(i + 1, j);
      add(i, j - 1);
      add(i, j + 1);
    }
  }

  function checkMapSize(width, height) {
    if (![width, height].every((n) => Number.isInteger(n) && n >= 1 && n <= 128))
      throw Error('地图宽高应为 1 到 128 的整数');
  }

  function dimensions(width, height, size) {
    checkMapSize(width, height);
    if (!Number.isInteger(size) || size < 8 || size > 128) throw Error('逻辑格边长应为 8 到 128 像素');
    if (Math.max(width, height) * size > 4096) throw Error('逻辑地图每边最多 4096，请缩小地图或逻辑格');
  }

  // Atlas texels are independent of the map coordinate system.
  function tilePixels(width, height, expected) {
    const side = width / 4;
    if (width !== height || !Number.isInteger(side) || side < 8 || side > 512)
      throw Error('请使用 4 × 4 PNG 图集，每块边长为 8–512 像素');
    if (expected !== undefined && expected !== side) throw Error('图集与笔刷的贴图分辨率不符');
    return side;
  }

  function logicalSize(width, height, pixels, requested) {
    const size = requested ?? Math.min(pixels, 128, Math.floor(4096 / Math.max(width, height)));
    dimensions(width, height, size);
    return size;
  }

  function validate(p) {
    if (p?.format !== 'DualGridTiles' || p.version !== 1) throw Error('请选择 DualGridTiles v1 工程');
    dimensions(p.width, p.height, p.size);
    if (
      typeof p.name !== 'string' ||
      !p.name.trim() ||
      p.name.length > 60 ||
      typeof p.decor !== 'boolean' ||
      !Array.isArray(p.data) ||
      p.data.length !== p.height + 1 ||
      !p.data.every(
        (row) => Array.isArray(row) && row.length === p.width + 1 && row.every((v) => v === 0 || v === 1),
      ) ||
      typeof p.atlas !== 'string' ||
      !p.atlas.startsWith('data:image/png;base64,')
    )
      throw Error('工程名称、数据网格或 PNG 图集无效');
  }

  return { clamp, matrix, empty, mask, setMask, indices, line, box, flood, dimensions, tilePixels, logicalSize, validate };
})();

if (typeof module !== 'undefined') module.exports = Grid;
