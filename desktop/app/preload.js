'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const inv = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('api', {
  load: () => inv('state:load'),
  save: s => inv('state:save', s),
  saveQueue: q => inv('queue:save', q),
  loadQueue: () => inv('queue:load'),
  backups: () => inv('backup:list'),
  backup: reason => inv('backup:create', reason),
  restore: name => inv('backup:restore', name),
  exportBackup: () => inv('backup:export'),
  importBackup: () => inv('backup:import'),
  chooseSync: () => inv('sync:choose'),
  syncOff: () => inv('sync:off'),
  syncNow: () => inv('sync:now'),
  info: () => inv('info'),
  openData: () => inv('open:data'),
  openLogs: () => inv('open:logs'),
  openCameraPrivacy: () => inv('open:camera-privacy'),
  log: (level, msg) => inv('log', level, msg),
  saveFile: (name, text, filters) => inv('file:save', name, text, filters),
  saveFiles: files => inv('files:save', files),
  google: { signIn: (cfg, scope, hint) => inv('google:signIn', cfg, scope, hint), token: (cfg, scope, hint) => inv('google:token', cfg, scope, hint), signOut: cfg => inv('google:signOut', cfg), consume: () => inv('google:consume') },
  shareFiles: (files, mail) => inv('files:share', files, mail),
  openFile: filters => inv('file:open', filters),
  savePDF: (html, name) => inv('pdf:save', html, name),
  pdfBuffer: html => inv('pdf:buffer', html),
  print: html => inv('print', html),
  printers: () => inv('printers'),
  onExternal: fn => ipcRenderer.on('state-external', (e, s) => fn(s)),
  onMenu: fn => ipcRenderer.on('menu', (e, m) => fn(m))
});
