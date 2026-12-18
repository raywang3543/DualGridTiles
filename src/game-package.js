'use strict';

// A folder and a ZIP share the same manifest, lossless images and lighting bake.
const GamePackage = (() => {
  const lightingBake = typeof module === 'undefined' ? LightingBake : require('./lighting.js');
  const encoder = new TextEncoder();
  const table = Uint32Array.from({ length: 256 }, (_, n) => {
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
    return n;
  });

  function zip(files) {
    const local = [],
      central = [];
    let offset = 0,
      directorySize = 0;
    for (const [path, bytes] of files) {
      const name = encoder.encode(path);
      let crc = 0xffffffff;
      for (const byte of bytes) crc = table[(crc ^ byte) & 255] ^ (crc >>> 8);
      const header = new DataView(new ArrayBuffer(30));
      header.setUint32(0, 0x04034b50, true);
      header.setUint16(4, 20, true);
      header.setUint16(6, 0x800, true); // UTF-8
      header.setUint16(12, 33, true); // 1980-01-01
      header.setUint32(14, ~crc, true);
      header.setUint32(18, bytes.length, true);
      header.setUint32(22, bytes.length, true);
      header.setUint16(26, name.length, true);
      local.push(header, name, bytes);

      const entry = new DataView(new ArrayBuffer(46));
      entry.setUint32(0, 0x02014b50, true);
      entry.setUint16(4, 20, true);
      new Uint8Array(entry.buffer, 6, 26).set(new Uint8Array(header.buffer, 4));
      entry.setUint32(42, offset, true);
      central.push(entry, name);
      directorySize += entry.byteLength + name.length;
      offset += header.byteLength + name.length + bytes.length;
    }
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, files.size, true);
    end.setUint16(10, files.size, true);
    end.setUint32(12, directorySize, true);
    end.setUint32(16, offset, true);
    return new Blob([...local, ...central, end], { type: 'application/zip' });
  }

  // Keep compression off the UI thread. Use the same bundled codecs on disk,
  // over HTTP, in Electron and in MCP. Commit results in source order.
  async function compress(jobs, progress) {
    const node = typeof module !== 'undefined';
    const url = node ? require.resolve('./codecs.js') : URL.createObjectURL(
      new Blob(['(', dualGridCodecWorker.toString(), ')(self)'], { type: 'text/javascript' }),
    );
    const workers = [];
    let next = 0, completed = 0;
    function run() {
      return new Promise((resolve, reject) => {
        const worker = node ? new (require('node:worker_threads').Worker)(url) : new Worker(url);
        workers.push(worker);
        let job;
        function send() {
          if (next >= jobs.length) return resolve();
          job = jobs[next++];
          worker.postMessage(job.bytes, [job.bytes.buffer]);
        }
        function receive({ error, ext, bytes }) {
          if (error) return reject(Error(job.stem + ' · ' + error));
          job.ext = ext;
          job.bytes = bytes;
          completed++;
          progress?.(completed, jobs.length);
          send();
        }
        if (node) {
          worker.on('message', receive);
          worker.on('error', reject);
          worker.on('exit', () => reject(Error('压缩线程意外退出')));
        } else {
          worker.onmessage = e => receive(e.data);
          worker.onerror = e => reject(Error(e.message || '无法加载无损压缩器'));
        }
        send();
      });
    }
    try {
      progress?.(0, jobs.length);
      // Keep peak memory bounded when baking large lighting masks.
      const large = jobs.some(({ bytes }) => {
        const header = new DataView(bytes.buffer);
        return header.getUint32(16) * header.getUint32(20) > 8 * 1024 * 1024;
      });
      const limit = large ? 1 : 3;
      await Promise.all(Array.from({ length: Math.min(limit, jobs.length) }, run));
    } finally {
      for (const worker of workers) worker.terminate();
      if (!node) URL.revokeObjectURL(url);
    }
  }

  async function entries(project, images, progress) {
    const jobs = [];
    function queue(target, field, stem, url) {
      const prefix = 'data:image/png;base64,';
      if (!url.startsWith(prefix)) throw Error('无法生成 PNG 图片');
      const raw = atob(url.slice(prefix.length));
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
      if (bytes.length < 33) throw Error('PNG 文件不完整');
      jobs.push({ target, field, stem, bytes });
    }
    const { name, width, height, size, decor, brushes, assets, layers } = project;
    const masks = lightingBake.bake(project, images);
    const manifest = {
      format: 'DualGridMap',
      version: 1,
      name, width, height, size, decor,
      elevation: project.elevation,
      brushes: brushes.map(({ name, visible, data, tilePixels, filter }) =>
        ({ name, visible, data, tilePixels, filter })),
      assets: assets.map(({ id, name }) => ({ id, name })),
      layers: layers.map(({ name, visible, items, plane }) => ({ name, visible, items, plane })),
      lighting: { ...masks.settings },
    };
    // Keep the v1 decoration field name "png" as the image path. The file
    // extension describes its encoding. Never use user-supplied IDs as paths.
    const index = i => String(i + 1).padStart(3, '0');
    brushes.forEach((b, i) => queue(manifest.brushes[i], 'atlas', 'tilesets/' + index(i), b.atlas));
    assets.forEach((a, i) => queue(manifest.assets[i], 'png', 'decorations/' + index(i), a.png));
    for (const key of ['ao', 'shadow'])
      queue(manifest.lighting, key, 'lighting/' + key, masks[key].toDataURL('image/png'));

    await compress(jobs, progress);
    const files = new Map();
    for (const { target, field, stem, bytes, ext } of jobs) {
      const path = stem + '.' + ext;
      target[field] = path;
      files.set(path, bytes);
    }
    files.set('map.json', encoder.encode(JSON.stringify(manifest)));
    return files;
  }
  const build = async (project, images, progress) => zip(await entries(project, images, progress));
  return { entries, build };
})();
if (typeof module !== 'undefined') module.exports = GamePackage;
