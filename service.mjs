import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';

const host = '127.0.0.1';
const defaultPort = 7011;
const [arg, ...extra] = process.argv.slice(2);
if (arg === '-h' || arg === '--help') {
  console.log(`DualGridTiles  start-service [port]  (default: ${defaultPort})`);
  process.exit(0);
}
const port = Number(arg ?? defaultPort);
if (extra.length || (arg !== undefined && !/^[1-9]\d{0,4}$/.test(arg)) || port > 65535) {
  console.error('请提供一个 1 到 65535 之间的端口号。');
  process.exit(2);
}
if (Number(process.versions.node.split('.')[0]) < 24) {
  console.error('DualGridTiles 需要 Node.js 24 或更高版本。');
  process.exit(1);
}

const url = `http://${host}:${port}/`;
const allowedHosts = new Set([host, 'localhost'].map((name) => new URL(`http://${name}:${port}/`).host));
const server = createServer(async (req, res) => {
  if (!['GET', 'HEAD'].includes(req.method)) return res.writeHead(405, { Allow: 'GET, HEAD' }).end();
  if (!allowedHosts.has(req.headers.host)) return res.writeHead(403).end();

  // As in the desktop editor, never serve project files, MCP code or node_modules.
  const path = req.url.split('?')[0];
  const file = path === '/' ? 'index.html' : path.slice(1);
  if (file !== 'index.html' && !/^src\/[a-z-]+\.(js|css)$/.test(file)) return res.writeHead(404).end();
  const type = file.endsWith('.html') ? 'text/html' : file.endsWith('.css') ? 'text/css' : 'text/javascript';
  try {
    const bytes = await readFile(join(import.meta.dirname, file));
    res.writeHead(200, {
      'Content-Type': type + '; charset=utf-8',
      'Content-Length': bytes.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'X-SakuraGame-Tool': 'DualGridTiles',
    });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    res.writeHead(error.code === 'ENOENT' ? 404 : 500).end();
  }
});

server.on('error', async (error) => {
  if (error.code === 'EADDRINUSE') {
    const response = await fetch(url, {
      method: 'HEAD',
      redirect: 'manual',
      signal: AbortSignal.timeout(1500),
    }).catch(() => null);
    if (response?.ok && response.headers.get('X-SakuraGame-Tool') === 'DualGridTiles') {
      console.log('DualGridTiles 已在运行 ' + url);
      return;
    }
    console.error(`端口 ${port} 已被其他服务占用，请指定其他端口。`);
  } else {
    console.error('DualGridTiles 启动失败', error.message);
  }
  process.exitCode = 1;
});
server.listen(port, host, () => console.log('DualGridTiles ' + url));
