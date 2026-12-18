import { open, mkdir, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { loadImage } from '@napi-rs/canvas';
import Grid from '../src/grid.js';
import Art from '../src/art.js';
import World from '../src/world.js';
import LightingBake from '../src/lighting.js';
import GamePackage from '../src/game-package.js';
import writeFolder from '../src/folder.cjs';

export const examples = { desert: '赤砂峡谷', islands: '松风群岛' };
const prefix = 'data:image/png;base64,';
const maxProject = 96 * 1024 * 1024;
const maxPng = 5 * 1024 * 1024;
const maxAtlas = 20 * 1024 * 1024;
const jsonBytes = (value) => Buffer.from(JSON.stringify(value));
const encode = (bytes) => prefix + bytes.toString('base64');
function decode(url, limit = maxPng) {
  const data = url.slice(prefix.length);
  if (
    data.length > Math.ceil(limit / 3) * 4 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(data) ||
    data.length % 4 === 1
  )
    throw Error('图片 Base64 无效或文件过大');
  return Buffer.from(data, 'base64');
}

async function read(path, extension, max) {
  if (extname(path).toLowerCase() !== extension) throw Error('请选择 ' + extension + ' 文件');
  const file = await open(path, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size > max) throw Error('需要普通文件，上限 ' + max / 1048576 + ' MiB');
    return await file.readFile();
  } finally {
    await file.close();
  }
}

async function png(bytes, atlas, size) {
  if (
    bytes.length > (atlas ? maxAtlas : maxPng) ||
    bytes.length < 24 ||
    bytes.readUInt32BE() !== 0x89504e47 ||
    bytes.readUInt32BE(4) !== 0x0d0a1a0a ||
    bytes.readUInt32BE(12) !== 0x49484452
  )
    throw Error('PNG 文件无效或过大');
  const w = bytes.readUInt32BE(16),
    h = bytes.readUInt32BE(20);
  if (atlas) Grid.tilePixels(w, h, size);
  else if (w < 1 || h < 1 || w > 512 || h > 512) throw Error('装饰 PNG 每边应为 1–512 像素');
  const image = await loadImage(bytes);
  if (image.width !== w || image.height !== h) throw Error('PNG 解码失败');
  return image;
}

function builtins(assets) {
  return assets.map(({ id, name, image }) => ({
    id,
    name,
    png: image.toDataURL(),
    settings: World.defaults,
  }));
}

export async function create({ name, width, height, atlasPath, brushName, includeBuiltins, size: logical, filter = 'nearest', lighting }) {
  const bytes = await read(atlasPath, '.png', maxAtlas);
  const tilePixels = (await png(bytes, true)).width / 4;
  const size = Grid.logicalSize(width, height, tilePixels, logical);
  return {
    format: 'DualGridTiles',
    version: 2,
    name,
    width,
    height,
    size,
    lighting,
    decor: true,
    brushes: [
      {
        name: brushName,
        tilePixels,
        filter,
        diameter: 1,
        visible: true,
        data: Grid.matrix(width + 1, height + 1),
        atlas: encode(bytes),
      },
    ],
    layers: [World.layer('装饰 1')],
    assets: includeBuiltins ? builtins(Art.library()) : [],
  };
}

export async function projectOf({ example, path, project }) {
  if ([example, path, project].filter((v) => v !== undefined).length !== 1)
    throw Error('请提供 example、path 或 project 其中一项');
  const text =
    project ??
    (
      await read(
        path ?? fileURLToPath(new URL('../examples/' + example + '.json', import.meta.url)),
        '.json',
        maxProject,
      )
    ).toString('utf8');
  if (Buffer.byteLength(text) > maxProject) throw Error('工程超过 96 MiB');
  const p = JSON.parse(text.replace(/^\uFEFF/, ''));
  World.validate(p);
  if (p.version === 2) return p;
  const assets = Art.library();
  return {
    format: p.format,
    version: 2,
    name: p.name,
    width: p.width,
    height: p.height,
    size: p.size,
    decor: p.decor,
    brushes: [{ name: '地形 1', visible: true, diameter: 1, atlas: p.atlas, data: p.data }],
    assets: builtins(assets),
    layers: [World.layer('装饰 1', p.decor ? Art.populate(p.data, p.size, assets) : [])],
  };
}

export async function validate(p) {
  World.validate(p);
  if (jsonBytes(p).length > maxProject) throw Error('工程超过 96 MiB');
  const atlases = [],
    images = new Map();
  for (const b of p.brushes) atlases.push(await png(decode(b.atlas, maxAtlas), true, b.tilePixels ?? p.size));
  let budget = World.limits.assetPixels;
  for (const a of p.assets) {
    const image = await png(decode(a.png), false);
    budget -= image.width * image.height;
    if (budget < 0) throw Error('装饰素材像素总数超过上限');
    images.set(a.id, image);
  }
  return { atlases, images };
}

function at(list, i) {
  if (!Number.isInteger(i) || i < 0 || i >= list.length) throw Error('索引超出范围 ' + i);
  return list[i];
}

export function info(p, { grid, layer, offset = 0, limit = 100 } = {}) {
  const { name, width, height, size, decor } = p;
  const result = {
    name,
    width,
    height,
    size,
    decor,
    lighting: LightingBake.settings(p),
    brushes: p.brushes.map(({ name, visible, diameter, tilePixels, filter }, index) => ({
      index, name, visible, diameter, tilePixels: tilePixels ?? size, filter: filter ?? 'nearest',
    })),
    assets: p.assets.map(({ id, name }) => ({ id, name })),
    layers: p.layers.map(({ name, visible, locked, items, plane }, index) => ({
      plane,
      index,
      name,
      visible,
      locked,
      count: items.length,
    })),
  };
  if (grid !== undefined) {
    if (p.elevation) result.elevation = p.elevation;
    result.data = at(p.brushes, grid).data;
    result.tiles = Grid.indices(result.data);
  }
  if (layer !== undefined)
    result.items = at(p.layers, layer)
      .items.slice(offset, offset + limit)
      .map((item, i) => ({ ...item, index: i + offset }));
  return result;
}

export async function edit(p, operations) {
  const checkImages = () => {
    const bytes =
      p.brushes.reduce((n, b) => n + b.atlas.length, 0) + p.assets.reduce((n, a) => n + a.png.length, 0);
    if (bytes > maxProject) throw Error('工程超过 96 MiB');
  };
  const point = (x, y) => {
    if (x > p.width || y > p.height) throw Error('数据点超出地图范围');
  };
  for (const op of operations) {
    const { type, x, y, x2, y2, value } = op;
    if (type === 'lighting') {
      const { type: _, ...changes } = op;
      p.lighting = { ...p.lighting, ...changes };
      LightingBake.settings(p);
    } else if (type === 'elevation') {
      point(x, y);
      point(x2 ?? x, y2 ?? y);
      p.elevation ??= Grid.matrix(p.width + 1, p.height + 1);
      Grid.box(p.elevation, x, y, x2 ?? x, y2 ?? y, value);
    } else if (['point', 'line', 'rectangle', 'fill', 'tile'].includes(type)) {
      const data = at(p.brushes, op.brush ?? 0).data;
      point(x, y);
      if (type === 'tile') {
        if (x >= p.width || y >= p.height) throw Error('瓦片超出地图范围');
        Grid.setMask(data, x, y, op.id);
      } else if (type === 'point') data[y][x] = value;
      else if (type === 'fill') Grid.flood(data, x, y, value);
      else {
        point(x2, y2);
        if (type === 'rectangle') Grid.box(data, x, y, x2, y2, value);
        else
          Grid.line(x, y, x2, y2, (i, j) => {
            data[j][i] = value;
          });
      }
    } else if (type === 'rename') p.name = op.name;
    else if (type === 'decor') p.decor = op.visible;
    else if (type === 'addBrush' || type === 'replaceAtlas') {
      if (type === 'addBrush' && p.brushes.length >= World.limits.brushes) throw Error('笔刷过多');
      const bytes = await read(op.path, '.png', maxAtlas);
      const tilePixels = (await png(bytes, true)).width / 4;
      if (type === 'addBrush')
        p.brushes.push({
          name: op.name,
          tilePixels,
          filter: op.filter ?? 'nearest',
          visible: true,
          diameter: 1,
          atlas: encode(bytes),
          data: Grid.matrix(p.width + 1, p.height + 1),
        });
      else {
        const b = at(p.brushes, op.brush);
        Object.assign(b, { atlas: encode(bytes), tilePixels, filter: op.filter ?? b.filter ?? 'nearest' });
      }
      checkImages();
    } else if (type === 'addAsset') {
      if (p.assets.length >= World.limits.assets || p.assets.some((a) => a.id === op.id))
        throw Error('装饰素材过多或 ID 重复');
      const bytes = await read(op.path, '.png', maxPng);
      await png(bytes, false);
      p.assets.push({ id: op.id, name: op.name, png: encode(bytes), settings: World.defaults });
      checkImages();
    } else if (type === 'removeAsset') {
      const index = p.assets.findIndex((a) => a.id === op.id);
      if (index < 0 || p.layers.some((l) => l.items.some((it) => it.assetId === op.id)))
        throw Error('素材不存在或仍被使用');
      p.assets.splice(index, 1);
    } else if (type === 'addLayer') {
      if (p.layers.length >= World.limits.layers) throw Error('装饰层过多');
      const next = World.layer(op.name);
      if (op.plane) next.plane = op.plane;
      p.layers.push(next);
    } else if (type === 'brush' || type === 'layer') {
      const list = type === 'brush' ? p.brushes : p.layers;
      const entry = at(list, op.index);
      if (op.remove) {
        if (list.length === 1 || entry.locked) throw Error('无法移除最后一层或锁定层');
        list.splice(op.index, 1);
      } else {
        if (entry.locked && op.plane !== undefined) throw Error('请先解锁装饰层');
        for (const key of ['name', 'visible', 'locked', 'diameter', 'plane', 'filter'])
          if (op[key] !== undefined) entry[key] = op[key];
        if (op.to !== undefined) {
          at(list, op.to);
          list.splice(op.index, 1);
          list.splice(op.to, 0, entry);
        }
      }
    } else {
      const layer = at(p.layers, op.layer ?? 0);
      if (layer.locked) throw Error('请先解锁装饰层');
      if (type === 'place') {
        const item = { assetId: op.assetId, x, y, scale: op.scale ?? 1, flip: op.flip ?? false };
        for (const key of ['foot', 'fade', 'occlusion']) if (op[key] !== undefined) item[key] = op[key];
        layer.items.push(item);
      } else if (type === 'updateItem' || type === 'removeItem') {
        const item = at(layer.items, op.index);
        if (type === 'removeItem') layer.items.splice(op.index, 1);
        else for (const k of ['x', 'y', 'scale', 'flip', 'assetId', 'foot', 'fade', 'occlusion']) if (op[k] !== undefined) item[k] = op[k];
      } else throw Error('未知操作 ' + type);
    }
  }
  return p;
}

export function render(p, { atlases, images }, maxSide = 4096) {
  const s = p.size,
    canvas = Art.buf(p.width * s, p.height * s),
    g = Art.ctx(canvas);
  let base = true;
  p.brushes.forEach((b, i) => {
    if (!b.visible) return;
    const pixels = atlases[i].width / 4;
    const tiles = Art.split(atlases[i], pixels);
    g.imageSmoothingEnabled = b.filter === 'linear';
    for (let y = 0; y < p.height; y++)
      for (let x = 0; x < p.width; x++) {
        const id = Grid.mask(b.data, x, y);
        if (base || id) g.drawImage(tiles[id], x * s, y * s, s, s);
      }
    base = false;
  });
  g.imageSmoothingEnabled = false;
  if (p.decor)
    for (const { item } of World.ordered(p.layers, images)) World.drawItem(g, item, images.get(item.assetId));
  const ratio = maxSide / Math.max(canvas.width, canvas.height);
  if (ratio >= 1) return canvas.toBuffer('image/png');
  const out = Art.buf(
    Math.max(1, Math.round(canvas.width * ratio)),
    Math.max(1, Math.round(canvas.height * ratio)),
  );
  Art.ctx(out).drawImage(canvas, 0, 0, out.width, out.height);
  return out.toBuffer('image/png');
}

export const formats = {
  project: '.json',
  folder: 'directory',
  package: '.zip',
  ao: '.png',
  shadow: '.png',
  map: '.png',
  atlas: '.png',
  decor: '.json',
  tiles: '.csv',
  data: '.csv',
};
export async function output(p, images, { format = 'project', brush = 0, outputPath }) {
  let bytes;
  if (format === 'folder') {
    if (!outputPath) throw Error('导出地图文件夹需要指定 outputPath');
    return writeFolder(outputPath, await GamePackage.entries(p, images.images));
  }
  if (format === 'project') bytes = jsonBytes(p);
  else if (format === 'package') {
    const blob = await GamePackage.build(p, images.images);
    bytes = Buffer.from(await blob.arrayBuffer());
  }
  else if (format === 'ao' || format === 'shadow')
    bytes = LightingBake.bake(p, images.images)[format].toBuffer('image/png');
  else if (format === 'map') bytes = render(p, images);
  else if (format === 'decor') {
    const { name, size, width, height, decor, assets, layers } = p;
    bytes = jsonBytes({
      format: 'DualGridDecorations',
      elevation: p.elevation,
      version: 1,
      name,
      size,
      width,
      height,
      decor,
      assets,
      layers,
    });
  } else {
    const b = at(p.brushes, brush);
    if (format === 'atlas') bytes = decode(b.atlas, maxAtlas);
    else
      bytes = Buffer.from(
        (format === 'tiles' ? Grid.indices(b.data) : b.data).map((row) => row.join(',')).join('\n') + '\n',
      );
  }
  const result = { format, bytes: bytes.length };
  if (outputPath !== undefined) {
    if (extname(outputPath).toLowerCase() !== formats[format])
      throw Error('目标扩展名应为 ' + formats[format]);
    const dest = resolve(outputPath);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, bytes, { flag: 'wx' });
    return { ...result, path: dest };
  }
  if (bytes.length > 1024 * 1024) throw Error('返回内容超过 1 MiB，请指定 outputPath');
  if (format === 'project') return { ...result, project: bytes.toString() };
  if (['tiles', 'data', 'decor'].includes(format)) return { ...result, text: bytes.toString() };
  return { ...result, base64: bytes.toString('base64') };
}

export function link(p, target = 'desktop') {
  const base = target === 'desktop' ? 'dualgridtiles://app/' : new URL('../index.html', import.meta.url).href;
  const data = deflateRawSync(jsonBytes(p)).toString('base64url');
  if (data.length > 1500000) throw Error('地图太大，请导出工程 JSON 后打开');
  const url = base + '#map=' + data;
  return {
    url,
    warning: url.length > 30000 ? '链接较长，建议使用客户端文件菜单粘贴完整链接或打开工程 JSON。' : undefined,
  };
}
