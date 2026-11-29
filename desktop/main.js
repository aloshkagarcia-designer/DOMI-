// DOMI — app de escritorio (Mac y Windows)
const { app, BrowserWindow, shell, Menu, Notification, Tray, ipcMain, nativeImage } = require('electron');
const path = require('path');
const fs = require('fs');

const isMac = process.platform === 'darwin';
const startHidden = process.argv.includes('--hidden');
let win = null, tray = null, quitting = false;

// ---------- Recordatorios ----------
// La app manda la lista de avisos; aquí se programan y se guardan en disco
// para volver a programarlos al iniciar sesión, aunque la ventana no se abra.
const store = () => path.join(app.getPath('userData'), 'recordatorios.json');
let reminders = { list: [], background: false, shown: {} };
const timers = new Map();
const loadReminders = () => { try { reminders = { ...reminders, ...JSON.parse(fs.readFileSync(store(), 'utf8')) }; } catch (e) { /* primera vez */ } };
const saveReminders = () => { try { fs.writeFileSync(store(), JSON.stringify(reminders)); } catch (e) { /* sin disco */ } };
const iconPath = path.join(__dirname, '..', 'www', 'icons', 'icon-192.png');
const showNote = (title, body, id) => {
  if (!Notification.isSupported()) return;
  const n = new Notification({ title, body, icon: iconPath, silent: false });
  n.on('click', () => showWindow());
  n.show();
  if (id) { reminders.shown[id] = Date.now(); saveReminders(); }
};
const schedule = () => {
  timers.forEach(t => clearTimeout(t)); timers.clear();
  const now = Date.now();
  for (const r of reminders.list) {
    if (reminders.shown[r.id]) continue;
    const wait = r.at - now;
    // Si la computadora estaba apagada a la hora del aviso, se muestra al encender (hasta 12 h tarde)
    if (wait <= 0) { if (wait > -12 * 3600e3) showNote(r.title, r.body, r.id); continue; }
    if (wait < 2 ** 31 - 1) timers.set(r.id, setTimeout(() => showNote(r.title, r.body, r.id), wait));
  }
  // Limpia avisos viejos
  const keep = new Set(reminders.list.map(r => String(r.id)));
  for (const k of Object.keys(reminders.shown)) if (!keep.has(k)) delete reminders.shown[k];
};
const applyBackground = () => {
  // Segundo plano: ícono junto al reloj y DOMI abre al iniciar sesión, sin ventana
  try { app.setLoginItemSettings({ openAtLogin: !!reminders.background, openAsHidden: true, args: ['--hidden'] }); } catch (e) { /* sin permiso */ }
  if (reminders.background && !tray) {
    tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: isMac ? 18 : 16, height: isMac ? 18 : 16 }));
    tray.setToolTip('DOMI · recordatorios activos');
    tray.setContextMenu(Menu.buildFromTemplate([{ label: 'Abrir DOMI', click: () => showWindow() }, { type: 'separator' }, { label: 'Salir de DOMI', click: () => { quitting = true; app.quit(); } }]));
    tray.on('click', () => showWindow());
  } else if (!reminders.background && tray) { tray.destroy(); tray = null; }
};
ipcMain.on('domi:reminders', (_e, list, opts) => {
  reminders.list = Array.isArray(list) ? list.slice(0, 120).map(r => ({ id: String(r.id), at: +r.at, title: String(r.title).slice(0, 120), body: String(r.body).slice(0, 240) })) : [];
  reminders.background = !!(opts && opts.background);
  saveReminders(); schedule(); applyBackground();
});
ipcMain.on('domi:notify', (_e, n) => showNote(String(n.title).slice(0, 120), String(n.body).slice(0, 240)));
function showWindow() {
  if (!win || win.isDestroyed()) createWindow(true);
  else { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}

function createWindow(forceShow) {
  win = new BrowserWindow({
    width: 1280,
    height: 840,
    minWidth: 380,
    minHeight: 600,
    title: 'DOMI',
    backgroundColor: '#050505',
    show: false,
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 18, y: 18 },
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });

  win.loadFile(path.join(__dirname, '..', 'www', 'index.html'));
  win.once('ready-to-show', () => { if (forceShow || !startHidden) win.show(); });
  // Con recordatorios en segundo plano, cerrar la ventana solo la oculta
  win.on('close', e => { if (reminders.background && !quitting && !isMac) { e.preventDefault(); win.hide(); } });

  // Los enlaces externos se abren en el navegador, nunca dentro de la app
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('file://')) { e.preventDefault(); if (/^(https?|mailto):/i.test(url)) shell.openExternal(url); }
  });
}

// Menú mínimo en español (Mac necesita uno para copiar/pegar)
const template = [
  ...(isMac ? [{ label: 'DOMI', submenu: [
    { role: 'about', label: 'Acerca de DOMI' }, { type: 'separator' },
    { role: 'hide', label: 'Ocultar DOMI' }, { role: 'hideOthers', label: 'Ocultar otros' }, { type: 'separator' },
    { role: 'quit', label: 'Salir de DOMI' }
  ] }] : []),
  { label: 'Edición', submenu: [
    { role: 'undo', label: 'Deshacer' }, { role: 'redo', label: 'Rehacer' }, { type: 'separator' },
    { role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Pegar' }, { role: 'selectAll', label: 'Seleccionar todo' }
  ] },
  { label: 'Ver', submenu: [
    { role: 'reload', label: 'Recargar' }, { type: 'separator' },
    { role: 'resetZoom', label: 'Tamaño real' }, { role: 'zoomIn', label: 'Acercar' }, { role: 'zoomOut', label: 'Alejar' }, { type: 'separator' },
    { role: 'togglefullscreen', label: 'Pantalla completa' }
  ] },
  { label: 'Ventana', submenu: [{ role: 'minimize', label: 'Minimizar' }, { role: 'close', label: 'Cerrar' }] }
];

app.setName('DOMI');
if (process.platform === 'win32') app.setAppUserModelId('app.domi.finanzas');
// Una sola instancia: abrir DOMI de nuevo trae la ventana existente
if (!app.requestSingleInstanceLock()) app.quit();
else app.on('second-instance', () => showWindow());
app.on('before-quit', () => { quitting = true; });
app.whenReady().then(() => {
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
  loadReminders(); schedule(); applyBackground();
  createWindow();
  app.on('activate', () => showWindow());
});
app.on('window-all-closed', () => { if (!isMac && !reminders.background) app.quit(); });
