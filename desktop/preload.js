// Puente mínimo entre la app (www) y el escritorio: solo recordatorios.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('domiDesktop', {
  // list: [{ id, at (ms), title, body }] · opts: { background: boolean }
  setReminders: (list, opts) => ipcRenderer.send('domi:reminders', list, opts),
  notify: (title, body) => ipcRenderer.send('domi:notify', { title, body })
});
