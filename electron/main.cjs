'use strict';
const { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, protocol, session } = require('electron');
const { readFile, writeFile } = require('node:fs/promises');
const { join } = require('node:path');
const writeFolder = require('../src/folder.cjs');

app.setName('DualGridTiles');
const scheme = 'dualgridtiles';
const home = scheme + '://app/';
const policy = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src blob:",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' blob: data:",
  "base-uri 'none'",
  "frame-ancestors 'none'",
  "form-action 'none'",
].join('; ');
protocol.registerSchemesAsPrivileged([
  { scheme, privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

// Only expose editor assets, never node_modules, local maps or arbitrary files.
async function serve(request) {
  const url = new URL(request.url);
  if (url.host !== 'app' || url.username || url.password || !['GET', 'HEAD'].includes(request.method))
    return new Response(null, { status: 403 });
  const path = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  if (path !== 'index.html' && !/^src\/[a-z-]+\.(js|css)$/.test(path))
    return new Response(null, { status: 404 });
  const type = path.endsWith('.html') ? 'text/html' : path.endsWith('.css') ? 'text/css' : 'text/javascript';
  try {
    const bytes = await readFile(join(__dirname, '..', path));
    return new Response(request.method === 'HEAD' ? null : bytes, {
      headers: {
        'Content-Type': type + '; charset=utf-8',
        'Content-Security-Policy': policy,
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

const isLink = (arg) =>
  typeof arg === 'string' &&
  arg.length <= 1500100 &&
  /^dualgridtiles:\/\/app\/#map=[a-zA-Z0-9_-]+$/.test(arg);
let win;
let pending = process.argv.find(isLink);
function show(link) {
  if (link) pending = link;
  if (!app.isReady()) return;
  if (!win) {
    win = new BrowserWindow({
      width: 1440,
      height: 900,
      minWidth: 940,
      minHeight: 650,
      title: 'DualGridTiles',
      backgroundColor: '#141519',
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        preload: join(__dirname, 'preload.cjs'),
      },
    });
    win.on('closed', () => {
      win = undefined;
    });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event) => event.preventDefault());
    win.webContents.on('will-prevent-unload', (event) => {
      const answer = dialog.showMessageBoxSync(win, {
        type: 'warning',
        message: '当前地图有未保存的修改。',
        buttons: ['继续编辑', '放弃修改'],
        cancelId: 0,
        defaultId: 0,
      });
      if (answer === 1) event.preventDefault();
    });
  }
  const target = pending || (!win.webContents.getURL() && home);
  pending = undefined;
  if (target)
    void win.loadURL(target).catch((e) => {
      if (e.code !== 'ERR_ABORTED') console.error(e);
    });
  if (win.isMinimized()) win.restore();
  win.focus();
}

function menu() {
  const mac = process.platform === 'darwin';
  return Menu.buildFromTemplate([
    ...(mac ? [{ role: 'appMenu' }] : []),
    {
      label: '文件',
      submenu: [
        {
          label: '打开工程…',
          accelerator: 'CmdOrCtrl+O',
          click: () => win?.webContents.executeJavaScript("document.getElementById('open').click()", true),
        },
        {
          label: '打开剪贴板中的地图链接',
          click: () => {
            const link = clipboard.readText().trim();
            if (isLink(link)) show(link);
            else dialog.showErrorBox('地图链接无效', '请复制 dualgridtiles://app/#map= 开头的完整链接。');
          },
        },
        { type: 'separator' },
        { role: mac ? 'close' : 'quit' },
      ],
    },
    { label: '编辑', submenu: [{ role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] },
    {
      label: '显示',
      submenu: [{ role: 'reload' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools' }],
    },
    { role: 'windowMenu', label: '窗口' },
  ]);
}

// Only the OS save dialog can select a destination. A cancelled save stays dirty.
async function saveProject(event, text) {
  if (
    event.sender !== win?.webContents ||
    event.senderFrame !== win.webContents.mainFrame ||
    typeof text !== 'string' ||
    Buffer.byteLength(text) > 96 * 1024 * 1024
  )
    throw Error('工程无效');
  const project = JSON.parse(text);
  if (project.format !== 'DualGridTiles' || project.version !== 2) throw Error('工程格式错误');
  const name = project.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_');
  const result = await dialog.showSaveDialog(win, {
    title: '保存工程',
    defaultPath: name + '.json',
    filters: [{ name: 'DualGridTiles', extensions: ['json'] }],
  });
  if (result.canceled) return false;
  if (!/\.json$/i.test(result.filePath)) throw Error('请选择 .json 文件');
  await writeFile(result.filePath, text, 'utf8');
  return true;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_, argv) => show(argv.find(isLink)));
  app.on('activate', () => show());
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  app
    .whenReady()
    .then(() => {
      protocol.handle(scheme, serve);
      ipcMain.handle('save-project', saveProject);
      ipcMain.handle('save-folder', async (event, entries) => {
        if (event.sender !== win?.webContents || event.senderFrame !== win.webContents.mainFrame)
          throw Error('导出来源无效');
        const result = await dialog.showOpenDialog(win, {
          title: '选择或新建一个空的地图文件夹', buttonLabel: '导出到此文件夹',
          properties: ['openDirectory', 'createDirectory'],
        });
        if (result.canceled || !result.filePaths.length) return false;
        await writeFolder(result.filePaths[0], entries);
        return true;
      });
      session.defaultSession.setPermissionCheckHandler(() => false);
      session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => done(false));
      Menu.setApplicationMenu(menu());
      show();
    })
    .catch((e) => {
      console.error(e);
      app.exit(1);
    });
}
