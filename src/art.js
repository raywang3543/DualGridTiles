'use strict';
// Terrain field and pixel sprites adapted from the supplied Pixel Lab demo.
const Art = (() => {
  const grid = typeof module === 'undefined' ? Grid : require('./grid.js');
  const S = 20;
  function buf(w, h = w) {
    if (typeof module !== 'undefined') return require('@napi-rs/canvas').createCanvas(w, h);
    let a = document.createElement('canvas');
    a.width = w;
    a.height = h;
    return a;
  }
  function ctx(a) {
    const g = a.getContext('2d');
    g.imageSmoothingEnabled = false;
    return g;
  }
  function rect(g, c, x, y, w = 1, h = 1) {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  }
  function rand(x, y, k = 0) {
    let n = Math.imul(x + 381, 374761393) + Math.imul(y + 47, 668265263) + Math.imul(k + 138, 1274126177);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  }
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  function pixelArt(g, x, y, rows, colors) {
    rows.forEach((r, j) =>
      [...r].forEach((c, i) => {
        if (colors[c]) rect(g, colors[c], x + i, y + j);
      }),
    );
  }
  function field(m, x, y) {
    const r = S / 2,
      d = (a, b) => r - Math.hypot(a, b);
    switch (m) {
      case 0:
        return -S;
      case 15:
        return S;
      case 1:
        return d(x, y);
      case 2:
        return d(S - x, y);
      case 4:
        return d(x, S - y);
      case 8:
        return d(S - x, S - y);
      case 3:
        return r - y;
      case 5:
        return r - x;
      case 10:
        return x - r;
      case 12:
        return y - r;
      case 6:
        return Math.max(d(S - x, y), d(x, S - y));
      case 9:
        return Math.max(d(x, y), d(S - x, S - y));
      default:
        return -field(15 - m, x, y);
    }
  }
  function wave(g, x, y, kind = 0) {
    const c = ['#69d9e3', '#50c7d9', '#188fb0', '#80e2e5'][kind];
    rect(g, c, x, y, 3 + kind);
    rect(g, c, x + 3 + kind, y - 1, 2);
    if (kind != 2) rect(g, '#3bb6cf', x + 1, y + 1, 3);
    if (!kind) {
      rect(g, '#adf6f1', x + 2, y, 2);
      rect(g, c, x + 7, y, 2);
    }
  }
  function tuft(g, x, y, v) {
    const a = v ? '#58ae50' : '#70b94d',
      b = v ? '#b0e26b' : '#9cd95d';
    rect(g, a, x - 1, y, 3);
    rect(g, a, x - 2, y - 1);
    rect(g, a, x, y - 2, 1, 2);
    rect(g, a, x + 2, y - 1);
    rect(g, b, x - 1, y + 1, 2);
  }
  function wild(g, x, y, kind) {
    const c = ['#fff9d2', '#ffd357', '#fc8662'][kind];
    rect(g, '#43934b', x, y, 1, 3);
    rect(g, '#5dac47', x - 1, y + 2, 3);
    rect(g, c, x - 1, y - 1, 3);
    rect(g, c, x, y - 2, 1, 3);
    rect(g, kind === 1 ? '#ef802e' : '#ffbc40', x, y - 1);
  }
  function ellipse(g, c, x, y, rx, ry) {
    for (let j = -ry; j <= ry; j++) {
      const w = Math.round(rx * Math.sqrt(1 - (j / (ry + 0.2)) ** 2));
      rect(g, c, x - w, y + j, 2 * w + 1);
    }
  }
  function rock(g, x, y, small = false) {
    ellipse(g, '#467d535e', x, y, small ? 5 : 8, 2);
    pixelArt(
      g,
      x - (small ? 4 : 7),
      y - (small ? 5 : 9),
      small
        ? ['..dddd..', '.dwwwhd.', 'dwhhhhhd', 'dhhhsssd', 'dsssssdd', '.dddddd.']
        : [
            '.....ddddd....',
            '...ddwwwwwd...',
            '..dwwwhhhwhd..',
            '..dwhhhhhhhhd.',
            '.dwhhhhhhsshd.',
            '.dhhhhhsssssdd',
            'dwhhhssssssssd',
            'dhhsssssssssdd',
            '.ddsssssdddd..',
            '...ddddd......',
          ],
      { d: '#435764', w: '#e0e4cf', h: '#a9b9af', s: '#758c92' },
    );
  }
  function pineSprite(variant) {
    const sprite = buf(30, 46),
      g = ctx(sprite);
    const x = 15,
      y = 40;
    g.save();
    g.translate(x, y);

    ellipse(g, '#24644155', 2, -1, 12, 4);
    ellipse(g, '#28633d88', 1, -1, 7, 2);
    rect(g, '#354e37', -3, -12, 6, 13);
    rect(g, '#975439', -2, -9, 4, 9);
    rect(g, '#e69045', -2, -7, 2, 6);
    const pal = variant
      ? ['#17554a', '#207452', '#299759', '#4db557', '#87d152', '#c1e861']
      : ['#144d48', '#17694e', '#218652', '#33a553', '#66c855', '#a2df54'];
    for (let l = 0; l < 3; l++) {
      let r = [12, 10, 7][l],
        top = [-24, -31, -38][l],
        h = [19, 18, 17][l];
      for (let i = -r; i <= r; i++) {
        const f = Math.abs(i),
          k = rand(i, top, variant),
          b = top + h - Math.floor(f * 0.28) - Math.round(k * 3),
          t = top + Math.round(f * 1.06) + (Math.floor(f / 3) % 2);
        for (let j = t; j <= b; j++) {
          let v = (j - t) / (b - t + 1),
            noise = rand(i, j, l);
          let c =
            j === b || (j === t && l === 2) || f === r ? 0 : v > 0.79 ? 1 : v > 0.56 ? 2 : v > 0.29 ? 3 : 4;
          if (i > 0 && c > 0) c -= i > 4 ? 2 : 1;
          if (i < 0 && noise > 0.73 && c >= 3) c++;
          if (c === 3 && noise < 0.19) c = 2;
          rect(g, pal[clamp(c, 0, 5)], i, j);
        }
      }
    }
    rect(g, pal[4], -1, -37, 2, 4);
    rect(g, pal[5], -2, -34, 2, 2);
    return sprite;
  }

  function cottage(g, x, y) {
    ellipse(g, '#365e475e', x + 1, y, 19, 4);
    const ink = '#593339',
      wood = '#aa5930',
      light = '#ffca71';
    const bar = (c, a, b, w = 1, h = 1) => rect(g, c, x + a, y + b, w, h);
    bar(ink, -14, -20, 29, 21);
    bar('#c87c48', -13, -18, 27, 17);
    bar('#ffdf91', -12, -13, 18, 11);
    bar('#8d4835', 7, -14, 6, 12);
    for (let i = 0; i < 4; i++) bar('#df8d4a', 8, -12 + i * 3, 5);
    bar(ink, 6, -32, 6, 12);
    bar('#b56842', 7, -31, 4, 10);
    bar('#efa861', 7, -31, 2, 8);
    bar(ink, 5, -33, 8, 3);
    bar('#ffc57c', 6, -32, 6);
    for (let i = 0; i <= 16; i++) {
      const dx = Math.round(i * 0.65);
      bar(ink, -5 - dx, -29 + i, 13 + dx * 2);
      bar('#b8322d', -4 - dx, -29 + i, 11 + dx * 2);
      bar(i % 4 === 3 ? '#c63929' : '#ed5028', -4 + dx, -29 + i, 11);
      bar('#ff8b35', -4 + dx, -29 + i, 2);
      if (i % 4 === 0) bar('#ffae41', -3 + dx, -29 + i, 8);
      if (i > 3) bar('#ffd57a', -2 - dx, -29 + i, dx * 2 - 3);
      bar('#ff9b35', -4 - dx, -29 + i, 2);
      bar(ink, -5 + dx, -29 + i, 1, 2);
    }
    bar(ink, -5, -30, 13);
    bar(ink, -15, -12, 33, 2);
    bar(ink, -6, -20, 5, 5);
    bar('#67cfde', -5, -19, 3, 3);
    bar('#fff2bb', -5, -19, 1, 2);
    bar(wood, -13, -14, 19, 2);
    bar(wood, -6, -11, 7, 11);
    bar(ink, -5, -10, 5, 10);
    bar('#963e27', -4, -9, 3, 8);
    bar(light, -2, -5);
    for (const a of [-12, 1]) {
      bar(ink, a, -10, 5, 6);
      bar('#46a4b3', a + 1, -9, 3, 4);
      bar('#befff4', a + 1, -9, 1, 3);
      bar(wood, a - 1, -5, 7);
      bar(light, a, -4, 5);
    }
    bar('#98603d', -7, 0, 9, 2);
    bar('#ffc26a', -6, 0, 7);
    bar('#ce8346', -8, 2, 11, 2);
    bar('#ffe38e', -7, 2, 9);
  }

  function boat(g, x, y) {
    ellipse(g, '#10769b', x, y, 13, 2);
    const bar = (c, a, b, w = 1, h = 1) => rect(g, c, x + a, y + b, w, h);
    bar('#633442', -2, -24, 2, 22);
    bar('#f24532', -1, -24, 7, 3);
    bar('#ff8e4a', -1, -24, 8);
    for (let i = 0; i < 16; i++) {
      const w = Math.floor(i * 0.62) + 1;
      bar('#ffe4a1', -2 - w, -21 + i, w);
      bar('#fff9d7', -2 - w, -21 + i, Math.max(1, w - 2));
      if (i > 3) bar(i > 12 ? '#f66b39' : '#fff2be', 1, -21 + i, w - 2);
    }
    for (let i = 0; i < 5; i++)
      bar(i === 1 ? '#ffb64f' : i === 2 ? '#b55530' : '#593339', i - 12, -5 + i, 25 - i * 2);
    bar('#aeffef', -15, 0, 7);
    bar('#9bf5f6', 7, 1, 6);
    bar('#5ad4e3', -6, 3, 13);
  }

  // Only place decorations where the ground underneath matches their footprint.
  // Anchors are expressed in 20 px design units, independent of atlas resolution.
  const forest = [
    [91, 62, 0.86],
    [112, 63, 1.1, 1],
    [135, 53, 0.78],
    [75, 80, 0.82, 1],
    [94, 87, 1.12],
    [188, 60, 0.81, 1],
    [204, 78, 1.12],
    [222, 86, 0.79, 1],
    [322, 77, 0.82, 1],
    [336, 68, 1.02],
    [380, 78, 0.86],
    [391, 91, 0.66, 1],
    [367, 103, 0.72, 1],
    [84, 166, 0.78, 1],
    [68, 182, 1.08],
    [101, 183, 1.14, 1],
    [116, 195, 0.76],
    [178, 146, 0.82],
    [198, 157, 1.1, 1],
    [213, 163, 0.69],
    [327, 208, 0.84, 1],
    [343, 209, 1.14],
    [366, 213, 0.75, 1],
  ];
  const stones = [
    [53, 86],
    [65, 89, 1],
    [92, 106, 1],
    [148, 42],
    [161, 43, 1],
    [212, 111],
    [224, 113, 1],
    [130, 157],
    [142, 159, 1],
    [77, 199, 1],
    [151, 128, 1],
    [254, 167, 1],
    [306, 81, 1],
    [377, 115, 1],
    [382, 197],
    [393, 199, 1],
    [311, 206, 1],
  ];

  // Every library entry is also a normal PNG when the project is saved.
  function library() {
    function sprite(id, name, w, h, fn, ...args) {
      const image = buf(w, h);
      fn(ctx(image), Math.floor(w / 2), h - 5, ...args);
      return { id, name, image };
    }
    return [
      { id: 'pine', name: '青松', image: pineSprite(0) },
      { id: 'fir', name: '翠杉', image: pineSprite(1) },
      sprite('rock', '岩石', 18, 15, rock),
      sprite('pebble', '小石', 12, 11, rock, true),
      sprite('cottage', '小屋', 40, 40, cottage),
      sprite('boat', '帆船', 30, 31, boat),
      sprite('grass', '草丛', 7, 9, tuft, true),
      sprite('white', '白花', 5, 8, wild, 0),
      sprite('gold', '黄花', 5, 8, wild, 1),
      sprite('red', '红花', 5, 8, wild, 2),
      sprite('wave', '水波', 11, 7, (g) => wave(g, 1, 3)),
      sprite('reef', '礁石', 20, 16, (g, x, y) => {
        ellipse(g, '#177d9a', x, y, 9, 2);
        rock(g, x, y);
        rect(g, '#a7f3ec', x - 5, y, 9);
        rect(g, '#65d6dd', x + 5, y - 1, 3);
      }),
    ];
  }

  // Generate independent instances once. Editing terrain never moves placed objects.
  function populate(data, size, assets) {
    const W = (data[0].length - 1) * S,
      H = (data.length - 1) * S;
    const byId = new Map(assets.map((a) => [a.id, a]));
    const result = [];
    function place(assetId, x, y, factor = 1) {
      const asset = byId.get(assetId);
      if (!asset || x < 0 || y < 0 || x >= W || y >= H) return;
      const scale = (factor * size) / S;
      const offset = assetId === 'wave' ? 0 : asset.image.height / 2 - 5;
      result.push({
        assetId,
        x: Math.round((x * size) / S),
        y: Math.max(0, Math.round((y * size) / S - offset * scale)),
        scale,
        flip: false,
      });
    }
    function depth(x, y) {
      if (x < 0 || x >= W || y < 0 || y >= H) return -Infinity;
      return field(grid.mask(data, Math.floor(x / S), Math.floor(y / S)), x % S, y % S);
    }
    const flowers = ['white', 'gold', 'red'];
    for (let j = 0; j * 9 < H; j++)
      for (let i = 0; i * 14 < W; i++) {
        const x = Math.floor((i + rand(i, j) * 0.75) * 14),
          y = Math.floor((j + rand(j, i) * 0.8) * 9);
        if (depth(x, y) < -7 && depth(x + 9, y) < -7 && rand(i, j, 2) < 0.46) place('wave', x, y);
        if (depth(x, y) > 4) {
          if (rand(i, j, 7) < 0.65) place('grass', x, y);
          if (rand(i, j, 8) < 0.19) {
            place(flowers[i % 3], x, y);
            if (depth(x + 5, y - 3) > 3) place(flowers[j % 3], x + 5, y - 3);
          }
        }
      }
    const items = [
      ...forest.map(([x, y, s, v]) => [v ? 'fir' : 'pine', x, y, s]),
      ...stones.map(([x, y, small]) => [small ? 'pebble' : 'rock', x, y]),
      ['cottage', 353, 90],
      ['cottage', 154, 150],
    ];
    for (let y = 35; y < H; y += 34)
      for (let x = 21; x < W; x += 32) {
        if ((x < 420 && y < 250) || rand(x, y) < 0.52) continue;
        items.push([x % 3 ? 'fir' : 'pine', x, y, 0.7 + rand(x, y, 2) * 0.45]);
      }
    for (const [id, x, y, s] of items.sort((a, b) => a[2] - b[2])) {
      const r = id === 'cottage' ? 15 : 5;
      if (depth(x, y) > 5 && depth(x - r, y) > 3 && depth(x + r, y) > 3) place(id, x, y, s);
    }
    for (const [x, y] of [
      [32, 136],
      [23, 139],
      [273, 59],
      [282, 61],
      [260, 218],
      [251, 221],
      [414, 144],
      [189, 204],
      [141, 246],
    ]) {
      if (depth(x, y) < -12) place('reef', x, y);
    }
    if (W >= 360 && H >= 164 && depth(318, 150) < -14 && depth(343, 150) < -14) place('boat', 331, 151);
    return result;
  }

  function sheet(tiles) {
    const s = tiles[0].width,
      a = buf(s * 4);
    tiles.forEach((tile, i) => ctx(a).drawImage(tile, (i % 4) * s, (i >> 2) * s));
    return a;
  }

  function split(image, size) {
    return Array.from({ length: 16 }, (_, i) => {
      const a = buf(size);
      ctx(a).drawImage(image, (i % 4) * size, (i >> 2) * size, size, size, 0, 0, size, size);
      return a;
    });
  }

  return { buf, ctx, library, populate, sheet, split };
})();
if (typeof module !== 'undefined') module.exports = Art;
