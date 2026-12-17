'use strict';

// Offline ZIP32 writer. PNGs are already compressed, so store their bytes unchanged.
const GamePackage = (() => {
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

  function build(project) {
    const files = new Map();
    // Never use user-provided names as paths. Duplicate names and non-ASCII IDs are legal.
    function image(folder, index, url) {
      const prefix = 'data:image/png;base64,';
      if (!url.startsWith(prefix)) throw Error('无法生成 PNG 图片');
      const path = folder + '/' + String(index + 1).padStart(3, '0') + '.png';
      const raw = atob(url.slice(prefix.length));
      const bytes = new Uint8Array(raw.length);
      for (let i = 0; i < bytes.length; i++) bytes[i] = raw.charCodeAt(i);
      files.set(path, bytes);
      return path;
    }
    const { name, width, height, size, decor, brushes, assets, layers } = project;
    const manifest = {
      format: 'DualGridMap',
      version: 1,
      name,
      width,
      height,
      size,
      decor,
      brushes: brushes.map(({ name, visible, data, atlas }, i) => ({
        name,
        visible,
        data,
        atlas: image('tilesets', i, atlas),
      })),
      assets: assets.map(({ id, name, png }, i) => ({
        id,
        name,
        png: image('decorations', i, png),
      })),
      layers: layers.map(({ name, visible, items }) => ({ name, visible, items })),
    };
    files.set('map.json', encoder.encode(JSON.stringify(manifest)));
    return zip(files);
  }
  return { build };
})();
if (typeof module !== 'undefined') module.exports = GamePackage;
