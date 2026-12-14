const { app, BrowserWindow, Tray, Menu, ipcMain, dialog, shell, nativeImage, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const DEMO = process.env.WIDGET_DEMO === '1';
const SCREENSHOT = process.env.WIDGET_SCREENSHOT || '';

let win = null;
let tray = null;
let quitting = false;

const DEFAULT_CATEGORIES = ['工作', '遊戲', '文件', '媒體', '其他'];

function stateFile() {
  return path.join(app.getPath('userData'), 'widget-state.json');
}

function defaultState() {
  return {
    categories: DEFAULT_CATEGORIES.map((name, i) => ({ id: 'cat-' + (i + 1), name })),
    folders: [],
    activeCategoryId: 'cat-1',
    autoStart: false,
    bounds: null,
  };
}

function demoState() {
  const s = defaultState();
  s.folders = [
    { id: 'f1', name: '專案文件', path: 'C:\\Users\\user\\Documents\\專案文件', categoryId: 'cat-1' },
    { id: 'f2', name: '報表', path: 'C:\\Users\\user\\Documents\\報表', categoryId: 'cat-1' },
    { id: 'f3', name: '會議記錄', path: 'C:\\Users\\user\\Documents\\會議記錄', categoryId: 'cat-1' },
    { id: 'f4', name: '素材庫', path: 'D:\\素材庫', categoryId: 'cat-1' },
    { id: 'f5', name: '備份', path: 'D:\\備份', categoryId: 'cat-1' },
    { id: 'f6', name: '下載', path: 'C:\\Users\\user\\Downloads', categoryId: 'cat-1' },
  ];
  return s;
}

function loadState() {
  if (DEMO) return demoState();
  try {
    const raw = fs.readFileSync(stateFile(), 'utf8');
    const parsed = JSON.parse(raw);
    const base = defaultState();
    return {
      categories: Array.isArray(parsed.categories) && parsed.categories.length ? parsed.categories : base.categories,
      folders: Array.isArray(parsed.folders) ? parsed.folders : [],
      activeCategoryId: parsed.activeCategoryId || base.activeCategoryId,
      autoStart: !!parsed.autoStart,
      bounds: parsed.bounds || null,
    };
  } catch {
    return defaultState();
  }
}

let state = null;

function saveState() {
  if (DEMO) return;
  try {
    fs.mkdirSync(path.dirname(stateFile()), { recursive: true });
    fs.writeFileSync(stateFile(), JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('儲存狀態失敗', err);
  }
}

function applyAutoStart() {
  if (process.platform !== 'win32' && process.platform !== 'darwin') return;
  try {
    app.setLoginItemSettings({ openAtLogin: !!state.autoStart, args: ['--hidden'] });
  } catch (err) {
    console.error('設定開機啟動失敗', err);
  }
}

function iconPath() {
  return path.join(__dirname, '..', 'build', 'icon.png');
}

function createWindow() {
  const display = screen.getPrimaryDisplay();
  const work = display.workArea;
  const width = 384;
  const height = 540;
  const saved = state.bounds;
  const x = saved && Number.isFinite(saved.x) ? saved.x : work.x + work.width - width - 24;
  const y = saved && Number.isFinite(saved.y) ? saved.y : work.y + 24;

  win = new BrowserWindow({
    width: saved && saved.width ? saved.width : width,
    height: saved && saved.height ? saved.height : height,
    x, y,
    minWidth: 320,
    minHeight: 420,
    frame: false,
    transparent: true,
    resizable: true,
    skipTaskbar: true,
    alwaysOnTop: false,
    show: false,
    icon: iconPath(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, '..', 'src', 'index.html'));

  const startHidden = process.argv.includes('--hidden') && !SCREENSHOT;
  win.once('ready-to-show', () => {
    if (!startHidden) win.show();
    if (SCREENSHOT) {
      setTimeout(async () => {
        try {
          const image = await win.webContents.capturePage();
          fs.writeFileSync(SCREENSHOT, image.toPNG());
          console.log('screenshot saved:', SCREENSHOT);
        } catch (err) {
          console.error('截圖失敗', err);
        }
        quitting = true;
        app.quit();
      }, 1200);
    }
  });

  let saveTimer = null;
  const persistBounds = () => {
    if (!win || win.isDestroyed()) return;
    state.bounds = win.getBounds();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveState, 300);
  };
  win.on('moved', persistBounds);
  win.on('resized', persistBounds);

  win.on('close', (event) => {
    if (!quitting) {
      event.preventDefault();
      win.hide();
    }
  });
}

function toggleWindow() {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else { win.show(); win.focus(); }
}

function createTray() {
  const image = nativeImage.createFromPath(iconPath()).resize({ width: 32, height: 32 });
  tray = new Tray(image);
  tray.setToolTip('桌面資料夾分類器');
  const rebuildMenu = () => {
    const menu = Menu.buildFromTemplate([
      { label: win && win.isVisible() ? '隱藏小工具' : '顯示小工具', click: () => { toggleWindow(); rebuildMenu(); } },
      {
        label: '開機自動啟動',
        type: 'checkbox',
        checked: !!state.autoStart,
        click: (item) => {
          state.autoStart = item.checked;
          applyAutoStart();
          saveState();
          if (win && !win.isDestroyed()) win.webContents.send('state-changed', state);
        },
      },
      { type: 'separator' },
      { label: '結束', click: () => { quitting = true; app.quit(); } },
    ]);
    tray.setContextMenu(menu);
  };
  rebuildMenu();
  tray.on('click', () => { toggleWindow(); rebuildMenu(); });
}

app.whenReady().then(() => {
  state = loadState();
  applyAutoStart();
  createWindow();
  if (!SCREENSHOT) createTray();

  ipcMain.handle('state:get', () => state);
  ipcMain.handle('state:save', (_e, next) => {
    state = { ...state, ...next, bounds: state.bounds };
    saveState();
    return state;
  });
  ipcMain.handle('folder:pick', async () => {
    const result = await dialog.showOpenDialog(win, {
      title: '選擇要加入的資料夾',
      properties: ['openDirectory', 'multiSelections'],
    });
    if (result.canceled) return [];
    return result.filePaths;
  });
  ipcMain.handle('folder:open', async (_e, folderPath) => {
    const err = await shell.openPath(folderPath);
    return err || null;
  });
  ipcMain.handle('folder:show', (_e, folderPath) => {
    shell.showItemInFolder(folderPath);
    return null;
  });
  ipcMain.handle('autostart:set', (_e, enabled) => {
    state.autoStart = !!enabled;
    applyAutoStart();
    saveState();
    return state.autoStart;
  });
  ipcMain.handle('window:hide', () => { if (win) win.hide(); });
  ipcMain.handle('window:minimize-to-tray', () => { if (win) win.hide(); });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
    else if (win) { win.show(); win.focus(); }
  });
});

app.on('before-quit', () => { quitting = true; });
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin' && quitting) app.quit();
});
