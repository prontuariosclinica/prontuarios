// Programa instalado do Sistema de Prontuários (Windows e Mac).
// Abre o sistema publicado na internet e oferece impressão direta e salvamento de arquivos.
// As telas ficam no servidor: cada atualização publicada chega sozinha a todas as máquinas.
const { app, BrowserWindow, ipcMain, dialog, shell, Menu, session } = require('electron');
const path = require('path');
const fs = require('fs');

const CFG = JSON.parse(fs.readFileSync(path.join(__dirname, 'app.json'), 'utf8'));
const URL_APP = CFG.url;
const ORIGEM = new URL(URL_APP).origin;
let win = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
}

function origemPermitida(url) {
  try { const u = new URL(url); return u.origin === ORIGEM || u.protocol === 'file:'; } catch (e) { return false; }
}
function remetenteOk(evento) {
  const f = evento.senderFrame;
  return !!f && origemPermitida(f.url);
}

function carregar() {
  win.loadURL(URL_APP, { extraHeaders: 'pragma: no-cache\n' });
}

function criarJanela() {
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 600,
    title: 'Prontuários', backgroundColor: '#ffffff', show: false,
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.maximize();

  Menu.setApplicationMenu(process.platform === 'darwin'
    ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { label: 'Exibir', submenu: [{ role: 'reload', label: 'Recarregar' }, { role: 'togglefullscreen' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }] }, { role: 'windowMenu' }])
    : null);

  // links externos abrem no navegador do computador
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!origemPermitida(url)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); }
  });
  // sem internet: mostra a tela de reconexão
  win.webContents.on('did-fail-load', (e, codigo, desc, url, principal) => {
    if (principal && codigo !== -3) win.loadFile(path.join(__dirname, 'offline.html'));
  });
  // F5 / Ctrl+R recarrega (Windows)
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r'))) { e.preventDefault(); carregar(); }
  });
  carregar();
}

// ---------- canais com as telas ----------
ipcMain.on('info', (e) => { e.returnValue = { versao: app.getVersion(), origem: ORIGEM }; });

ipcMain.handle('recarregar', (e) => { if (remetenteOk(e)) carregar(); });

ipcMain.handle('impressoras', async (e) => {
  if (!remetenteOk(e)) return [];
  return e.sender.getPrintersAsync();
});

ipcMain.handle('imprimir', (e, opcoes) => new Promise((resolve) => {
  if (!remetenteOk(e)) return resolve({ ok: false, erro: 'origem' });
  const o = opcoes || {};
  e.sender.print({
    silent: !!o.silencioso,
    printBackground: true,
    deviceName: o.impressora || undefined,
    pageSize: 'A4',
    color: true,
  }, (ok, motivo) => resolve({ ok, erro: ok ? null : (motivo || 'falha') }));
}));

ipcMain.handle('salvar-arquivo', async (e, nome, bytes) => {
  if (!remetenteOk(e)) return false;
  const seguro = String(nome || 'arquivo').replace(/[\\/:*?"<>|]+/g, '-').slice(0, 180);
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(app.getPath('downloads'), seguro) });
  if (r.canceled || !r.filePath) return false;
  await fs.promises.writeFile(r.filePath, Buffer.from(bytes));
  return true;
});

app.whenReady().then(async () => {
  await session.defaultSession.clearCache(); // sempre abre a versão mais nova das telas
  criarJanela();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) criarJanela(); });
});

app.on('window-all-closed', () => { app.quit(); });
