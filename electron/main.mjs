/**
 * Desktop shell for the offline edition: starts the local server, shows the
 * window, provides backup (daily by itself, and on request), restore and
 * owner-code recovery, and puts the show and the presenter's window on their screens.
 */
import { app, BrowserWindow, Menu, dialog, ipcMain, powerMonitor, screen, session, shell, utilityProcess } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { KEEP, isDue, isInside, isQuiet, readSettings, whenText, writeSettings } from './autoBackup.mjs';
import { deskBounds, placeScreens } from './screens.mjs';
import { moveWhenFree } from './moveWhenFree.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// In the home folder, outside OneDrive's usual folders: a syncing tool must not
// touch a live database.
const DATA_DIR = process.env.INKD_DATA_DIR || path.join(app.getPath('home'), 'inKD Data');
const MODEL_DIR = app.isPackaged ? path.join(process.resourcesPath, 'models') : path.join(ROOT, 'models');
const RESTORABLE = ['db', 'files', 'secret.key'];

fs.mkdirSync(path.join(DATA_DIR, 'logs'), { recursive: true });
app.setPath('userData', path.join(DATA_DIR, 'window'));

let win = null;
let server = null;
let origin = '';
let quitting = false;
let nextId = 1;
const pending = new Map();

// --- Local server -----------------------------------------------------------

function startServer() {
  return new Promise((resolve, reject) => {
    const log = fs.createWriteStream(path.join(DATA_DIR, 'logs', 'server.log'), { flags: 'w' });
    const child = utilityProcess.fork(path.join(ROOT, 'dist-server', 'server.mjs'), [], {
      serviceName: 'inKD local server',
      stdio: 'pipe',
      env: { ...process.env, NODE_ENV: 'production', INKD_DATA_DIR: DATA_DIR, INKD_MODEL_DIR: MODEL_DIR },
    });
    child.stdout.pipe(log, { end: false });
    child.stderr.pipe(log, { end: false });
    child.on('message', (m) => {
      if (m.type === 'ready') resolve(m.port);
      else if (m.type === 'fatal') reject(new Error(m.message));
      else if (pending.has(m.replyTo)) {
        const p = pending.get(m.replyTo);
        pending.delete(m.replyTo);
        if (m.error) p.reject(new Error(m.error));
        else p.resolve(m.result);
      }
    });
    child.on('exit', (code) => {
      const wasCurrent = server === child;
      if (wasCurrent) server = null;
      reject(new Error(`The local server stopped (code ${code}).`));
      for (const p of pending.values()) p.reject(new Error('The local server stopped.'));
      pending.clear();
      if (wasCurrent && !quitting && origin) {
        dialog.showErrorBox('inKD stopped unexpectedly', `Please start inKD again.\n\nDetails: ${path.join(DATA_DIR, 'logs', 'server.log')}`);
        app.quit();
      }
    });
    server = child;
  });
}

function ask(message) {
  return new Promise((resolve, reject) => {
    if (!server) return reject(new Error('The local server is not running.'));
    const id = nextId++;
    pending.set(id, { resolve, reject });
    server.postMessage({ ...message, id });
  });
}

function stopServer() {
  return new Promise((resolve) => {
    const child = server;
    if (!child) return resolve();
    const timer = setTimeout(() => child.kill(), 10_000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.postMessage({ type: 'stop' });
  });
}

// --- Menu actions -----------------------------------------------------------

const showError = (title, err) => dialog.showMessageBox(win, { type: 'error', title, message: title, detail: err.message });

async function backUp() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Choose where to save the backup (for example a USB drive)',
    properties: ['openDirectory', 'createDirectory'],
  });
  if (canceled) return;
  win.setProgressBar(2);
  try {
    const dest = await ask({ type: 'backup', folder: filePaths[0] });
    const { response } = await dialog.showMessageBox(win, {
      type: 'info',
      message: 'Backup finished',
      detail: `Saved to:\n${dest}\n\nThe backup contains all courses, media and accounts, so keep it private.`,
      buttons: ['OK', 'Show folder'],
    });
    if (response === 1) shell.showItemInFolder(dest);
  } catch (err) {
    showError('Backup failed', err);
  } finally {
    win.setProgressBar(-1);
  }
}

// --- Automatic backup -------------------------------------------------------

const AUTO_FILE = path.join(DATA_DIR, 'window', 'auto-backup.json');
let auto = readSettings(AUTO_FILE, DATA_DIR);
let presenting = false;
let backingUp = false;
let dueSince = 0;
let toldProblem = false;

function keepAuto(changes) {
  auto = { ...auto, ...changes };
  try { writeSettings(AUTO_FILE, auto); } catch { /* the disk is full: tried again with the next change */ }
  buildMenu();
}

async function autoBackup() {
  if (backingUp || !server) return;
  backingUp = true;
  buildMenu();
  try {
    await ask({ type: 'auto-backup', folder: auto.folder, keep: KEEP });
    backingUp = false;
    toldProblem = false;
    keepAuto({ lastAt: new Date().toISOString(), failedAt: null, problem: null });
    return true;
  } catch (err) {
    backingUp = false;
    if (quitting) return false;
    keepAuto({ failedAt: new Date().toISOString(), problem: err.message });
    return false;
  }
}

/** Said once per start, and never while an audience is watching. */
async function tellProblem() {
  if (!auto.problem || toldProblem || presenting || !win) return;
  toldProblem = true;
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    message: 'The automatic backup did not work',
    detail: `${auto.problem}\n\nFolder: ${auto.folder}\nLast good backup: ${whenText(auto.lastAt)}\n\ninKD tries again in an hour. Your library itself is not affected.`,
    buttons: ['OK', 'Choose another folder…'],
    cancelId: 0,
  });
  if (response === 1) chooseAutoFolder();
}

async function watchBackup() {
  const now = new Date();
  if (!isDue(auto, now)) { dueSince = 0; await tellProblem(); return; }
  dueSince ||= Date.now();
  if (!isQuiet({ presenting, idleSeconds: powerMonitor.getSystemIdleTime(), waitedMs: Date.now() - dueSince })) return;
  await autoBackup();
  await tellProblem();
}

async function backUpNow() {
  toldProblem = false;
  if (await autoBackup()) await dialog.showMessageBox(win, { type: 'info', message: 'Backup finished', detail: `Saved in:\n${auto.folder}` });
  else await tellProblem();
}

async function chooseAutoFolder() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Choose where the daily backups are kept (another drive is safest)',
    defaultPath: fs.existsSync(auto.folder) ? auto.folder : undefined,
    properties: ['openDirectory', 'createDirectory'],
  });
  if (canceled) return;
  if (isInside(filePaths[0], DATA_DIR)) {
    showError('Choose another folder', new Error('A backup inside the data folder would be lost together with it.'));
    return;
  }
  toldProblem = false;
  // The new place has no copy yet, so one is due.
  keepAuto({ folder: filePaths[0], lastAt: null, failedAt: null, problem: null });
}

async function restore() {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Choose an "inKD backup" or "inKD automatic backup" folder',
    defaultPath: fs.existsSync(auto.folder) ? auto.folder : undefined,
    properties: ['openDirectory'],
  });
  if (canceled) return;
  const source = filePaths[0];
  if (!fs.existsSync(path.join(source, 'db', 'PG_VERSION')) || !fs.existsSync(path.join(source, 'secret.key'))) {
    showError('Not an inKD backup', new Error('Choose a folder whose name starts with "inKD backup" or "inKD automatic backup".'));
    return;
  }
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    message: 'Replace everything in inKD with this backup?',
    detail: `${source}\n\nYour current data is kept in a "Before restore" folder inside:\n${DATA_DIR}\n\ninKD will restart.`,
    buttons: ['Cancel', 'Restore backup'],
    defaultId: 0,
    cancelId: 0,
  });
  if (response !== 1) return;

  quitting = true;
  const aside = path.join(DATA_DIR, `Before restore ${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`);
  const moved = [];
  try {
    await stopServer();
    fs.mkdirSync(aside);
    for (const name of RESTORABLE) {
      if (!fs.existsSync(path.join(DATA_DIR, name))) continue;
      await moveWhenFree(path.join(DATA_DIR, name), path.join(aside, name));
      moved.push(name);
    }
    for (const name of RESTORABLE) {
      if (fs.existsSync(path.join(source, name))) {
        await fs.promises.cp(path.join(source, name), path.join(DATA_DIR, name), { recursive: true });
      }
    }
  } catch (err) {
    // Put the original data back exactly as it was.
    try {
      for (const name of moved) {
        fs.rmSync(path.join(DATA_DIR, name), { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
        await moveWhenFree(path.join(aside, name), path.join(DATA_DIR, name));
      }
      if (fs.existsSync(aside)) fs.rmdirSync(aside);
      await showError('Restore failed. Your data was not changed.', err);
    } catch {
      await showError('Restore stopped halfway', new Error(`Your data is safe in:\n${aside}\n\nMove what is in there back to:\n${DATA_DIR}\n\n${err.message}`));
      app.exit(1);
      return;
    }
  }
  app.relaunch();
  app.exit(0);
}

async function resetOwnerCode() {
  const { response } = await dialog.showMessageBox(win, {
    type: 'warning',
    message: 'Reset the owner access code?',
    detail: 'A new code replaces the current one and signs the owner out.',
    buttons: ['Cancel', 'Reset code'],
    defaultId: 0,
    cancelId: 0,
  });
  if (response !== 1) return;
  try {
    const result = await ask({ type: 'reset-owner-code' });
    if (!result) throw new Error('No owner account has been created yet.');
    await dialog.showMessageBox(win, {
      type: 'info',
      message: 'New owner access code',
      detail: `Email: ${result.email}\nAccess code: ${result.accessCode}\n\nWrite it down now. You can change it in Settings after signing in.`,
    });
  } catch (err) {
    showError('The code could not be reset', err);
  }
}

function buildMenu() {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: '&File',
        submenu: [
          { label: 'Back up all data…', click: backUp },
          {
            label: 'Automatic backup',
            submenu: [
              { label: backingUp ? 'Backing up now…' : auto.problem ? `Last attempt failed. Last good one: ${whenText(auto.lastAt)}` : `Last one: ${whenText(auto.lastAt)}`, enabled: false },
              { type: 'separator' },
              { label: 'Every day', type: 'checkbox', checked: auto.on, click: (item) => keepAuto({ on: item.checked }) },
              { label: 'Back up now', enabled: !backingUp, click: backUpNow },
              { type: 'separator' },
              { label: 'Choose where…', click: chooseAutoFolder },
              { label: 'Open the backups', click: () => { fs.mkdirSync(auto.folder, { recursive: true }); shell.openPath(auto.folder); } },
            ],
          },
          { label: 'Restore from backup…', click: restore },
          { type: 'separator' },
          { label: 'Open data folder', click: () => shell.openPath(DATA_DIR) },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'editMenu' },
      {
        label: '&View',
        submenu: [
          { role: 'reload' },
          { type: 'separator' },
          { role: 'resetZoom' },
          { role: 'zoomIn' },
          { role: 'zoomOut' },
          { type: 'separator' },
          { role: 'togglefullscreen' },
          { role: 'toggleDevTools' },
        ],
      },
    ]),
  );
}

/** "Today" in the menu becomes "yesterday". */
let menuDay = new Date().getDate();
function buildMenuAtMidnight() {
  if (new Date().getDate() === menuDay) return;
  menuDay = new Date().getDate();
  buildMenu();
}

// --- Window -----------------------------------------------------------------

const isLocal = (url) => {
  try {
    return new URL(url).origin === origin;
  } catch {
    return false;
  }
};

const webPreferences = {
  contextIsolation: true,
  sandbox: true,
  nodeIntegration: false,
  preload: path.join(ROOT, 'electron', 'preload.cjs'),
  plugins: true, // built-in PDF viewer
  spellcheck: false, // would download dictionaries from the internet
  autoplayPolicy: 'no-user-gesture-required', // slide and podcast auto-advance
};

// --- The show and the presenter's own window --------------------------------

const PRESENTER = 'inkd-presenter';
let desk = null; // the presenter's window
let before = null; // where the main window was
let turn = 0;

const screenInfo = () => {
  const count = screen.getAllDisplays().length;
  return { count, spread: !!before };
};
const tellScreens = () => { if (win && !win.isDestroyed()) win.webContents.send('screens:changed', screenInfo()); };

/** The show fills the audience's screen; the presenter's window comes to the other one. */
function spread() {
  const pair = placeScreens(screen.getAllDisplays(), screen.getPrimaryDisplay().id, turn);
  if (!win || !desk || desk.isDestroyed()) return;
  if (!pair) { gather(); return; }
  before ??= { bounds: win.getNormalBounds(), maximized: win.isMaximized(), full: win.isFullScreen() };
  if (win.isMinimized()) win.restore();
  win.setFullScreen(false);
  if (win.isMaximized()) win.unmaximize();
  win.setBounds(pair.show.bounds);
  win.setFullScreen(true);
  if (desk.isMaximized()) desk.unmaximize();
  // Twice: the first move may still use the scale of the screen it came from.
  desk.setBounds(deskBounds(pair.presenter.workArea));
  desk.setBounds(deskBounds(pair.presenter.workArea));
  desk.focus();
}

/** Everything back to how it was. */
function gather() {
  if (!before || !win || win.isDestroyed()) { before = null; return; }
  const was = before;
  before = null;
  win.setFullScreen(false);
  win.setBounds(was.bounds);
  if (was.maximized) win.maximize();
  if (was.full) win.setFullScreen(true);
}

function deskOpened(child) {
  desk = child;
  child.setMenuBarVisibility(false);
  child.once('closed', () => {
    if (desk !== child) return;
    desk = null;
    turn = 0;
    gather();
    tellScreens();
  });
  spread();
  tellScreens();
}

const fromApp = (e) => isLocal(e.senderFrame?.url ?? '') && BrowserWindow.fromWebContents(e.sender) === win;

function watchScreens() {
  ipcMain.handle('screens', (e) => (fromApp(e) ? screenInfo() : null));
  ipcMain.handle('screens:swap', (e) => {
    if (!fromApp(e)) return null;
    turn += 1;
    spread();
    return screenInfo();
  });
  // The page lays its sheets out for paper; the window only turns them into a file.
  ipcMain.handle('pdf', async (e, options) => {
    if (!fromApp(e)) return null;
    return e.sender.printToPDF({ landscape: options?.landscape === true, pageSize: 'A4', printBackground: true, preferCSSPageSize: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } });
  });
  ipcMain.on('presenting', (e, on) => { if (fromApp(e)) presenting = on === true; });
  // The projector is often connected after the talk was opened, or falls out in the middle of it.
  const changed = () => { turn = 0; if (desk) spread(); tellScreens(); };
  screen.on('display-added', changed);
  screen.on('display-removed', changed);
}

/** Links the user added open in their own browser, never inside the app. */
app.on('web-contents-created', (_e, contents) => {
  contents.on('did-create-window', (child, { frameName }) => { if (frameName === PRESENTER) deskOpened(child); });
  // A page that was loaded anew presents nothing any more.
  contents.on('did-start-navigation', (d) => { if (d.isMainFrame && !d.isSameDocument && contents === win?.webContents) presenting = false; });
  contents.setWindowOpenHandler(({ url, frameName }) => {
    if (frameName === PRESENTER && isLocal(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: { ...deskBounds(screen.getDisplayMatching(win.getBounds()).workArea), minWidth: 900, minHeight: 600, title: 'inKD presenter screen', backgroundColor: '#0a0f1c', autoHideMenuBar: true, icon: path.join(ROOT, 'build', 'icon.ico'), webPreferences },
      };
    }
    if (isLocal(url) || url.startsWith(`blob:${origin}/`)) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, webPreferences } };
    }
    if (/^(https?|mailto):/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Without this the window would silently refuse to close while the app is
  // warning about a change that could not be stored.
  contents.on('will-prevent-unload', (event) => {
    const choice = dialog.showMessageBoxSync(BrowserWindow.fromWebContents(contents) ?? undefined, {
      type: 'warning',
      buttons: ['Stay', 'Leave anyway'],
      defaultId: 0,
      cancelId: 0,
      message: 'Some changes were not saved',
      detail: 'The red "not saved" notice at the top lists them. Leave anyway?',
    });
    if (choice === 1) event.preventDefault();
  });
  contents.on('will-navigate', (event, url) => {
    if (isLocal(url) || url.startsWith(`blob:${origin}/`)) return;
    event.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });
});

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    show: false,
    title: 'inKD',
    backgroundColor: '#0b1416',
    icon: path.join(ROOT, 'build', 'icon.ico'),
    webPreferences,
  });
  win.once('ready-to-show', () => {
    win.maximize();
    win.show();
  });
  win.on('closed', () => {
    if (desk && !desk.isDestroyed()) desk.close();
    win = null;
  });
  win.loadURL(origin);
}

const ALLOWED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write', 'clipboard-read', 'pointerLock']);

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
    if (argv.includes('--reset-owner-code')) resetOwnerCode();
  });

  app.whenReady().then(async () => {
    try {
      const port = await startServer();
      origin = `http://127.0.0.1:${port}`;
    } catch (err) {
      quitting = true;
      dialog.showErrorBox('inKD could not start', `${err.message}\n\nDetails: ${path.join(DATA_DIR, 'logs', 'server.log')}`);
      app.exit(1);
      return;
    }
    // The microphone, for recording a page; never the camera.
    const justSound = (permission, d) => permission === 'media' && Array.isArray(d?.mediaTypes) && d.mediaTypes.length > 0 && d.mediaTypes.every((t) => t === 'audio');
    session.defaultSession.setPermissionRequestHandler((contents, permission, cb, details) =>
      cb(isLocal(contents.getURL()) && (ALLOWED_PERMISSIONS.has(permission) || justSound(permission, details))),
    );
    buildMenu();
    watchScreens();
    createWindow();
    // Not in the first minutes: opening the app comes first.
    setTimeout(watchBackup, 120_000);
    setInterval(watchBackup, 60_000);
    setInterval(buildMenuAtMidnight, 600_000);
    if (process.argv.includes('--reset-owner-code')) win.once('show', resetOwnerCode);
  });

  app.on('window-all-closed', () => app.quit());

  // Close the database cleanly before the process ends.
  app.on('before-quit', (event) => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    stopServer().then(() => app.exit(0));
  });
}
