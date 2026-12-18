'use strict';
// Only canonical exporter paths can cross from Electron's renderer to disk.
// Create each subdirectory exclusively, and publish the manifest last.
const { mkdir, readdir, lstat, writeFile } = require('node:fs/promises');
const { resolve, dirname, join } = require('node:path');

module.exports = async function writeFolder(root, entries) {
  const files = new Map(entries), path = resolve(root);
  const manifest = files.get('map.json');
  if (!(manifest instanceof Uint8Array) || files.size > 163 || files.size !== (entries.length ?? entries.size))
    throw Error('地图资源不完整');
  let bytes = 0;
  for (const [file, data] of files) {
    if (typeof file !== 'string' || !(data instanceof Uint8Array) ||
        !/^(?:map\.json|(?:(?:tilesets|decorations)\/[0-9]{3}|lighting\/(?:ao|shadow))\.(?:png|webp))$/.test(file))
      throw Error('地图文件路径或内容无效');
    bytes += data.byteLength;
  }
  if (bytes > 256 * 1024 * 1024) throw Error('地图资源过大');
  const map = JSON.parse(new TextDecoder().decode(manifest));
  if (map.format !== 'DualGridMap' || !Array.isArray(map.brushes) || !Array.isArray(map.assets))
    throw Error('地图资源无效');
  const refs = [...map.brushes.map(b => b.atlas), ...map.assets.map(a => a.png),
    map.lighting?.ao, map.lighting?.shadow];
  if (refs.some(p => !files.has(p)) || new Set(refs).size !== files.size - 1 ||
      !/^lighting\/ao\.(png|webp)$/.test(map.lighting?.ao) ||
      !/^lighting\/shadow\.(png|webp)$/.test(map.lighting?.shadow))
    throw Error('地图引用与图片不一致');
  await mkdir(dirname(path), { recursive: true });
  try {
    await mkdir(path);
  } catch (err) {
    if (err.code !== 'EEXIST') throw err;
    if (!(await lstat(path)).isDirectory() || (await readdir(path)).some(f => f !== '.DS_Store'))
      throw Error('请新建或选择空文件夹，已有文件不会被覆盖');
  }
  const dirs = new Set();
  for (const [file, data] of files) {
    if (file === 'map.json') continue;
    const dir = dirname(file);
    if (!dirs.has(dir)) {
      await mkdir(join(path, dir));
      dirs.add(dir);
    }
    await writeFile(join(path, file), data, { flag: 'wx' });
  }
  await writeFile(join(path, 'map.json'), manifest, { flag: 'wx' });
  return { format: 'folder', path, files: files.size, bytes };
};
