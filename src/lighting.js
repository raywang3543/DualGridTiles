'use strict';

// Shared by the browser, desktop client and the Node exporter. All distances
// in the bake are measured in projected pixels, independent of atlas density.
const LightingBake = (() => {
  const art = typeof module === 'undefined' ? Art : require('./art.js');
  const clamp = (v, hi = 1) => Math.max(0, Math.min(v, hi));
  const defaults = Object.freeze({ angle: 33, length: .82, aoStrength: .34, shadowStrength: .36, inset: 0 });

  function settings(p) {
    const w = p.width * p.size, h = p.height * p.size, options = p.lighting;
    if (options !== undefined && (!options || typeof options !== 'object' || Array.isArray(options)))
      throw Error('光照参数无效');
    const s = { ...defaults, width: w, height: h };
    for (const key of Object.keys(options ?? {})) {
      if (!Object.hasOwn(s, key) || !Number.isFinite(options[key])) throw Error('光照参数无效 · ' + key);
      s[key] = options[key];
    }
    if (![s.width, s.height].every(v => Number.isInteger(v) && v >= 1 && v <= 4096) ||
        s.inset < 0 || s.inset * 2 >= Math.min(w, h) || s.angle < 0 || s.angle > 360 ||
        s.length < 0 || s.length > 4 || s.aoStrength < 0 || s.aoStrength > 1 ||
        s.shadowStrength < 0 || s.shadowStrength > 1)
      throw Error('请检查光照贴图尺寸、裁边和光照参数');
    return s;
  }

  // Same bilinear foot height as DualGridAsset.elevationAt.
  function heightAt(p, x, y) {
    if (!p.elevation) return 0;
    const u = clamp(x / p.size, p.width), v = clamp(y / p.size, p.height);
    const i = Math.min(Math.floor(u), p.width - 1), j = Math.min(Math.floor(v), p.height - 1);
    const a = p.elevation[j], b = p.elevation[j + 1], tx = u - i, ty = v - j;
    return (a[i] * (1 - tx) + a[i + 1] * tx) * (1 - ty) +
           (b[i] * (1 - tx) + b[i + 1] * tx) * ty;
  }

  // Estimate sky blockers from alpha, not from the RGB values of the artwork.
  // Sparse foliage blocks less sky than a solid rock of the same dimensions.
  function profile(image) {
    const { width: w, height: h } = image;
    const ctx = art.ctx(art.buf(w, h));
    ctx.drawImage(image, 0, 0);
    const rgba = ctx.getImageData(0, 0, w, h).data;
    const columns = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      let mass = 0, top = h;
      for (let y = 0; y < h; y++) {
        const alpha = rgba[4 * (y * w + x) + 3] / 255;
        if (alpha > .12 && y < top) top = y;
        mass += alpha;
      }
      columns[x] = (1 - top / h) * Math.sqrt(mass / Math.max(1, h - top));
    }
    return columns;
  }

  // Project the sprite silhouette about its ground contact. A transverse
  // component keeps a horizontal shadow from collapsing to a single line.
  function cast(ctx, image, x, y, w, h, foot, flip, dx, dy, length) {
    ctx.save();
    ctx.translate(x, y);
    ctx.transform(.85 + .15 * Math.abs(dy), -.32 * dx * (dy < 0 ? -1 : 1), -dx * length, -dy * length, 0, 0);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(image, -w / 2, -h * foot, w, h);
    ctx.restore();
  }

  function footprint(field, columns, x, y, w, h, flip) {
    const { cols, rows, step, blockers } = field;
    const radius = Math.max(step, Math.min(w * .15, h * .25));
    const left = Math.max(0, Math.floor((x - w / 2) / step));
    const right = Math.min(cols, Math.ceil((x + w / 2) / step));
    for (let col = left; col < right; col++) {
      const u = clamp(.5 + ((col + .5) * step - x) / w);
      const i = Math.min(columns.length - 1, Math.floor((flip ? 1 - u : u) * columns.length));
      const peak = columns[i] * h;
      if (!peak) continue;
      const top = Math.max(0, Math.floor((y - radius) / step));
      const bottom = Math.min(rows, Math.ceil((y + radius) / step));
      for (let row = top; row < bottom; row++) {
        const d = ((row + .5) * step - y) / radius;
        const k = row * cols + col;
        blockers[k] = Math.max(blockers[k], peak * Math.max(0, 1 - d * d));
      }
    }
  }

  // Diffuse occlusion samples the horizon in opposite pairs. A planar slope
  // cancels out, while a hollow, a tree root or a narrow pass darkens.
  function horizons(field, radius, cos, sin, s) {
    const { cols, rows, step, terrain, blockers } = field;
    const ao = art.buf(cols, rows), shadow = art.buf(cols, rows);
    const a = art.ctx(ao), b = art.ctx(shadow);
    const ambient = a.createImageData(cols, rows), direct = b.createImageData(cols, rows);
    function ray(dx, dy, limit) {
      const samples = [];
      for (let r = 1; r <= limit / step; r = Math.ceil(r * 1.65)) {
        const x = Math.round(dx * r), y = Math.round(dy * r);
        const distance = Math.hypot(x, y) * step;
        samples.push({ x, y, offset: y * cols + x, distance, weight: 1 / (1 + distance / radius) });
      }
      return samples;
    }
    const axes = Array.from({ length: 6 }, (_, i) => ray(Math.cos(i * Math.PI / 6), Math.sin(i * Math.PI / 6), radius));
    const sun = ray(-cos, -sin, Math.max(radius, 256 * s.length));
    for (let y = 0, k = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++, k++) {
        const z = terrain[k];
        let total = 0;
        for (const axis of axes) {
          let pos = -1, neg = -1;
          for (const tap of axis) {
            for (let sign = -1; sign <= 1; sign += 2) {
              const u = x + sign * tap.x, v = y + sign * tap.y;
              if (u < 0 || u >= cols || v < 0 || v >= rows) continue;
              const j = k + sign * tap.offset;
              const dz = terrain[j] + blockers[j] - z;
              const slope = dz / Math.hypot(dz, tap.distance);
              const sky = slope > 0 ? slope * tap.weight : slope;
              if (sign > 0) pos = Math.max(pos, sky);
              else neg = Math.max(neg, sky);
            }
          }
          total += Math.max(0, (pos === -1 ? 0 : pos) + (neg === -1 ? 0 : neg));
        }
        const contact = blockers[k] / (blockers[k] + step * 2);
        ambient.data[4 * k + 3] = Math.round(255 * s.aoStrength * clamp(total / axes.length * .78 + contact * .25));

        // Terrain self-shadow towards the sun, separate from sprite silhouettes.
        let darkness = 0;
        if (s.length > 0) for (const tap of sun) {
          if (x + tap.x < 0 || x + tap.x >= cols || y + tap.y < 0 || y + tap.y >= rows) break;
          const excess = (terrain[k + tap.offset] - z) * s.length - tap.distance;
          darkness = Math.max(darkness, clamp(excess / (step * 2 + tap.distance * .15)));
          if (darkness === 1) break;
        }
        direct.data[4 * k + 3] = Math.round(255 * darkness);
      }
    }
    soften(ambient);
    a.putImageData(ambient, 0, 0);
    b.putImageData(direct, 0, 0);
    return { ao, shadow };
  }

  // Separable 1-2-1 kernel. Work in alpha so desktop and browser use
  // the same penumbra and do not depend on support for canvas filters.
  function soften({ width, height, data }) {
    const plane = new Uint8Array(width * height);
    for (let y = 0, k = 0; y < height; y++) {
      for (let x = 0; x < width; x++, k++) {
        const a = k * 4 + 3;
        plane[k] = (data[x ? a - 4 : a] + data[a] * 2 + data[x + 1 < width ? a + 4 : a] + 2) >> 2;
      }
    }
    for (let y = 0, k = 0; y < height; y++) {
      for (let x = 0; x < width; x++, k++) {
        data[k * 4 + 3] = (plane[y ? k - width : k] + plane[k] * 2 +
          plane[y + 1 < height ? k + width : k] + 2) >> 2;
      }
    }
  }

  function bake(p, images) {
    const s = settings(p), { width, height, inset } = s;
    const sx = width / (p.width * p.size - 2 * inset), sy = height / (p.height * p.size - 2 * inset);
    const angle = s.angle * Math.PI / 180, cos = Math.cos(angle), sin = Math.sin(angle);
    const step = Math.max(1, Math.ceil(Math.max(width, height) / 1024));
    const cols = Math.ceil(width / step), rows = Math.ceil(height / step);
    const terrain = new Float32Array(cols * rows), blockers = new Float32Array(cols * rows);
    const field = { step, cols, rows, terrain, blockers };
    if (p.elevation) for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        // Invert the projected y coordinate before reading the slope.
        const x = (i + .5) * step / sx + inset, y = (j + .5) * step / sy + inset;
        let z = 0;
        for (let n = 0; n < 5; n++) z = heightAt(p, x, y + z);
        terrain[j * cols + i] = z * sy;
      }
    }
    const profiles = new Map();
    const shadow = art.buf(width, height), ink = art.ctx(shadow);
    ink.imageSmoothingEnabled = true;
    if (p.decor) for (const layer of p.layers) {
      if (!layer.visible || !['depth', 'foreground'].includes(layer.plane)) continue;
      for (const item of layer.items) {
        const image = images.get(item.assetId);
        if (!image) throw Error('找不到投影素材 · ' + item.assetId);
        const foot = item.foot ?? 1;
        const w = image.width * item.scale * sx, h = image.height * item.scale * sy;
        const base = item.y + (foot - .5) * image.height * item.scale;
        const x = (item.x - inset) * sx, y = (base - heightAt(p, item.x, base) - inset) * sy;
        if (!profiles.has(image)) profiles.set(image, profile(image));
        footprint(field, profiles.get(image), x, y, w, h, item.flip);
        if (s.length && s.shadowStrength) {
          cast(ink, image, x, y, w, h, foot, item.flip, cos, sin, s.length);
        }
      }
    }
    const ao = art.buf(width, height), ambient = art.ctx(ao);
    if (!profiles.size && !terrain.some(z => z !== terrain[0])) return { ao, shadow, settings: s };
    const radius = clamp(p.size * Math.sqrt(sx * sy) * 1.25, 128);
    const low = horizons(field, Math.max(step * 4, radius), cos, sin, s);
    ambient.imageSmoothingEnabled = true;
    ambient.drawImage(low.ao, 0, 0, cols * step, rows * step);
    ink.drawImage(low.shadow, 0, 0, cols * step, rows * step);
    const silhouette = ink.getImageData(0, 0, width, height);
    soften(silhouette);
    ink.putImageData(silhouette, 0, 0);
    // Modulate after compositing so overlapping canopies cannot turn opaque.
    ink.globalCompositeOperation = 'source-in';
    ink.fillStyle = 'rgba(0,0,0,' + s.shadowStrength + ')';
    ink.fillRect(0, 0, width, height);
    return { ao, shadow, settings: s };
  }
  return { settings, bake };
})();
if (typeof module !== 'undefined') module.exports = LightingBake;
