'use strict';

const World = (() => {
  const grid = typeof module === 'undefined' ? Grid : require('./grid.js');
  const lightingBake = typeof module === 'undefined' ? LightingBake : require('./lighting.js');
  const limits = { brushes: 32, atlasPixels: 33554432, assets: 128, layers: 64, items: 100000, assetPixels: 8388608 };
  const defaults = Object.freeze({ scale: 1, flip: false, radius: 35, density: 3, vary: true });
  const layer = (name, items = []) => ({ name, visible: true, locked: false, items });
  const terrain = (name, tiles, data) => ({ name, tiles, data, diameter: 1, visible: true, filter: 'nearest' });
  function replace(list, index, entry) {
    const result = list.slice();
    result[index] = entry;
    return result;
  }
  function move(list, index, target) {
    const result = list.slice();
    result.splice(target, 0, ...result.splice(index, 1));
    return result;
  }

  function validate(p) {
    if (p?.version === 1) {
      grid.validate(p);
      return;
    }
    const name = (s) => typeof s === 'string' && !!s.trim() && s.length <= 60;
    const png = (s) => typeof s === 'string' && s.startsWith('data:image/png;base64,');
    const list = (a, max) => Array.isArray(a) && a.length <= max;
    const flag = (v) => typeof v === 'boolean';
    if (
      p?.format !== 'DualGridTiles' ||
      p.version !== 2 ||
      !name(p.name) ||
      !flag(p.decor) ||
      !list(p.brushes, limits.brushes) ||
      !p.brushes.length ||
      !list(p.layers, limits.layers) ||
      !p.layers.length ||
      !list(p.assets, limits.assets)
    )
      throw Error('工程版本或图层结构无效');
    grid.dimensions(p.width, p.height, p.size);
    lightingBake.settings(p);
    if (p.elevation !== undefined && (!Array.isArray(p.elevation) || p.elevation.length !== p.height + 1 ||
        !p.elevation.every(row => Array.isArray(row) && row.length === p.width + 1 &&
          row.every(v => Number.isInteger(v) && Math.abs(v) <= 128)))) throw Error('高度网格无效');
    let remaining = limits.atlasPixels;
    for (const brush of p.brushes) {
      if (
        !brush ||
        !name(brush.name) ||
        !flag(brush.visible) ||
        !Number.isInteger(brush.diameter) ||
        brush.diameter < 1 ||
        brush.diameter > 31
      )
        throw Error('地形笔刷参数无效');
      const side = brush.tilePixels === undefined ? p.size : brush.tilePixels;
      if (!Number.isInteger(side) || side < 8 || side > 512 ||
          (brush.filter !== undefined && !['nearest', 'linear'].includes(brush.filter)))
        throw Error('地形笔刷分辨率或过滤方式无效');
      if ((remaining -= 16 * side * side) < 0) throw Error('地形图集像素总数超过上限');
      grid.validate({
        format: p.format,
        version: 1,
        width: p.width,
        height: p.height,
        size: p.size,
        name: brush.name,
        decor: false,
        data: brush.data,
        atlas: brush.atlas,
      });
    }
    const ids = new Set();
    for (const a of p.assets) {
      if (!a || !name(a.id) || !name(a.name) || !png(a.png) || ids.has(a.id))
        throw Error('装饰素材无效或编号重复');
      const cfg = a.settings ?? defaults;
      if (
        !flag(cfg.flip) ||
        !flag(cfg.vary) ||
        !Number.isFinite(cfg.scale) ||
        cfg.scale < 0.05 ||
        cfg.scale > 16 ||
        !Number.isInteger(cfg.radius) ||
        cfg.radius < 5 ||
        cfg.radius > 250 ||
        !Number.isInteger(cfg.density) ||
        cfg.density < 1 ||
        cfg.density > 12
      )
        throw Error('装饰笔刷参数无效');
      ids.add(a.id);
    }
    let count = 0;
    for (const l of p.layers) {
      if (!l || !name(l.name) || !flag(l.visible) || !flag(l.locked) || !list(l.items, limits.items - count))
        throw Error('装饰图层无效或对象过多');
      if (l.plane !== undefined && !['ground', 'depth', 'foreground'].includes(l.plane))
        throw Error('装饰层的深度模式无效');
      count += l.items.length;
      for (const item of l.items) {
        const unit = v => Number.isFinite(v) && v >= 0 && v <= 1;
        const rect = item?.occlusion;
        if (rect !== undefined && (!Array.isArray(rect) || rect.length !== 4 || !rect.every(unit) ||
            rect[0] >= rect[2] || rect[1] >= rect[3])) throw Error('遮挡范围无效');
        if (
          !item ||
          (item.foot !== undefined && !unit(item.foot)) ||
          (item.fade !== undefined && !unit(item.fade)) ||
          !ids.has(item.assetId) ||
          !Number.isFinite(item.x) ||
          !Number.isFinite(item.y) ||
          item.x < 0 ||
          item.y < 0 ||
          item.x > p.width * p.size ||
          item.y > p.height * p.size ||
          !Number.isFinite(item.scale) ||
          item.scale < 0.05 ||
          item.scale > 16 ||
          !flag(item.flip)
        )
          throw Error('装饰对象引用或变换无效');
      }
    }
  }

  function serialize(p, decorOnly = false) {
    const { name, size, assets, layers, decor, brushes } = p;
    const data = brushes[0].data;
    const out = {
      format: decorOnly ? 'DualGridDecorations' : 'DualGridTiles',
      version: decorOnly ? 1 : 2,
      name,
      width: data[0].length - 1,
      height: data.length - 1,
      size,
      elevation: p.elevation,
      lighting: decorOnly ? undefined : p.lighting,
      decor,
      assets: assets.map(({ id, name, image, settings }) => ({
        id,
        name,
        png: image.toDataURL(),
        settings: settings ?? defaults,
      })),
      layers,
    };
    if (!decorOnly)
      out.brushes = brushes.map(({ name, data, visible, diameter, tiles, filter }) => ({
        name,
        data,
        visible,
        diameter,
        tilePixels: tiles[0].width,
        filter: filter ?? 'nearest',
        atlas: Art.sheet(tiles).toDataURL(),
      }));
    return out;
  }

  // The lowest visible terrain supplies the background. All others skip empty cells.
  function stack(brushes) {
    return brushes.filter((b) => b.visible);
  }
  function bounds(item, image) {
    const w = Math.max(1, Math.round(image.width * item.scale));
    const h = Math.max(1, Math.round(image.height * item.scale));
    return { x: Math.round(item.x - w / 2), y: Math.round(item.y - h / 2), w, h };
  }
  // Ground and foreground preserve painter order. Dynamic layers share one depth axis.
  function ordered(layers, images) {
    const ground = [], depth = [], foreground = [];
    layers.forEach((layer, l) => {
      if (!layer.visible) return;
      layer.items.forEach((item, i) => {
        const entry = { item, l, i };
        if (layer.plane === 'depth') {
          const image = images.get(item.assetId);
          entry.y = item.y + ((item.foot ?? 1) - .5) * image.height * item.scale;
          depth.push(entry);
        } else (layer.plane === 'foreground' ? foreground : ground).push(entry);
      });
    });
    return ground.concat(depth.sort((a, b) => a.y - b.y), foreground);
  }
  function drawItem(g, item, image) {
    const { x, y, w, h } = bounds(item, image);
    // Match engine2d at exact nearest-neighbor ties between two source pixels.
    const bias = 0.001;
    const dx = w === image.width ? 0 : bias;
    const dy = h === image.height ? 0 : bias;
    if (!item.flip) {
      g.drawImage(image, x + dx, y + dy, w, h);
      return;
    }
    g.save();
    g.translate(x + w - dx, y + dy);
    g.scale(-1, 1);
    g.drawImage(image, 0, 0, w, h);
    g.restore();
  }
  // Select opaque pixels, allowing clicks through transparent sprite margins.
  const alpha = new WeakMap();
  function hit(items, images, p) {
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i],
        image = images.get(item.assetId);
      const { x, y, w, h } = bounds(item, image);
      if (p.x < x || p.y < y || p.x >= x + w || p.y >= y + h) continue;
      let pixels = alpha.get(image);
      if (!pixels) {
        pixels = image.getContext('2d').getImageData(0, 0, image.width, image.height).data;
        alpha.set(image, pixels);
      }
      const u = Math.floor(((p.x - x) * image.width) / w),
        v = Math.floor(((p.y - y) * image.height) / h);
      if (pixels[(v * image.width + (item.flip ? image.width - 1 - u : u)) * 4 + 3] > 12) return i;
    }
    return -1;
  }

  function scatter(p, radius, count, random = Math.random) {
    return Array.from({ length: count }, () => {
      const angle = random() * 2 * Math.PI,
        r = Math.sqrt(random()) * radius;
      return { x: Math.round(p.x + Math.cos(angle) * r), y: Math.round(p.y + Math.sin(angle) * r) };
    });
  }

  return {
    limits,
    defaults,
    layer,
    terrain,
    replace,
    move,
    validate,
    serialize,
    stack,
    bounds,
    ordered,
    drawItem,
    hit,
    scatter,
  };
})();
if (typeof module !== 'undefined') module.exports = World;
