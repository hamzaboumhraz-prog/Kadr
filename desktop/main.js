/* كادر — desktop shell (Windows). Serves the web app from a private scheme so storage persists,
   saves files through the system dialog, and opens .kadr files given on the command line or by double-click. */
const { app, BrowserWindow, protocol, net, shell, ipcMain, dialog } = require('electron');
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');

const ROOT = path.join(__dirname, 'app');
protocol.registerSchemesAsPrivileged([{ scheme: 'kadr', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }]);

let win = null, pending = [];
const fileArgs = argv => argv.slice(1).filter(a => /\.(kadr|json|glb)$/i.test(a) && fs.existsSync(a));

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (e, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } fileArgs(argv).forEach(openFile); });
  app.whenReady().then(() => {
    protocol.handle('kadr', req => {
      let p = decodeURIComponent(new URL(req.url).pathname); if (p === '/' || !p) p = '/index.html';
      const f = path.normalize(path.join(ROOT, p));
      if (!f.startsWith(ROOT)) return new Response('forbidden', { status: 403 });
      return net.fetch(pathToFileURL(f).toString());
    });
    pending = fileArgs(process.argv);
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}

function createWindow() {
  win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600, backgroundColor: '#14100e', title: 'كادر',
    icon: path.join(ROOT, 'icons', 'icon-512.png'), autoHideMenuBar: true, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, spellcheck: false }
  });
  win.removeMenu();
  win.once('ready-to-show', () => { win.maximize(); win.show(); });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('before-input-event', (e, i) => {
    if (i.type !== 'keyDown') return;
    if (i.key === 'F11') { win.setFullScreen(!win.isFullScreen()); e.preventDefault(); }
    if (i.key === 'F12' || (i.control && i.shift && i.key.toLowerCase() === 'i')) { win.webContents.toggleDevTools(); e.preventDefault(); }
  });
  win.webContents.on('did-finish-load', () => { const list = pending; pending = []; setTimeout(() => list.forEach(openFile), 900); });
  win.loadURL('kadr://app/index.html');
}

function openFile(f) {
  if (!win) { pending.push(f); return; }
  try {
    const name = path.basename(f);
    if (/\.glb$/i.test(f)) { const b = fs.readFileSync(f); win.webContents.send('kadr-open-glb', { name, data: b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }); return; }
    win.webContents.send('kadr-open', { name, text: fs.readFileSync(f, 'utf8') });
  } catch (e) { dialog.showErrorBox('كادر', 'تعذّر فتح الملف:\n' + f); }
}

/* save with the system dialog; remembers the last folder (default: Documents\Kadr) */
let lastDir = null;
ipcMain.handle('kadr-save', async (e, { name, data }) => {
  if (!lastDir) { lastDir = path.join(app.getPath('documents'), 'Kadr'); try { fs.mkdirSync(lastDir, { recursive: true }); } catch (_) { } }
  const ext = (path.extname(name) || '').slice(1);
  const r = await dialog.showSaveDialog(win, { title: 'حفظ', defaultPath: path.join(lastDir, name), filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }, { name: 'All files', extensions: ['*'] }] : [] });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, Buffer.from(data)); lastDir = path.dirname(r.filePath);
  return r.filePath;
});
ipcMain.handle('kadr-reveal', (e, p) => { if (p && fs.existsSync(p)) shell.showItemInFolder(p); });
