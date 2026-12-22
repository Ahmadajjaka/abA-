const { app, BrowserWindow, shell, Menu, dialog } = require('electron');
const path = require('path');
const { pathToFileURL } = require('url');

const ICON_PATH = path.join(__dirname, 'assets', 'axion-erp.ico');
const INDEX_HTML_PATH = path.join(__dirname, '..', 'dist', 'index.html');
const INDEX_FILE_URL_LOWER = pathToFileURL(INDEX_HTML_PATH).toString().toLowerCase();

let mainWindow = null;

function isAllowedExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function createMainWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 860,
    minWidth: 1080,
    minHeight: 680,
    title: 'AXION ERP',
    backgroundColor: '#07091c',
    icon: ICON_PATH,
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      spellcheck: false,
    },
  });

  Menu.setApplicationMenu(null);

  const showOnce = () => {
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
    }
  };

  mainWindow.once('ready-to-show', showOnce);
  const fallbackTimer = setTimeout(showOnce, 2500);

  mainWindow.webContents.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL) => {
    if (errorCode === -3) {
      return;
    }
    dialog.showErrorBox(
      'AXION ERP',
      `Failed to load local UI (${errorCode}): ${errorDescription}\n${validatedURL || INDEX_HTML_PATH}`
    );
    showOnce();
  });

  // Route external links to the system browser and block unexpected popup windows.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Keep the app locked to its bundled local UI.
  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    if (targetUrl.toLowerCase().startsWith(INDEX_FILE_URL_LOWER)) {
      return;
    }
    event.preventDefault();
    if (isAllowedExternalUrl(targetUrl)) {
      void shell.openExternal(targetUrl);
    }
  });

  mainWindow.on('closed', () => {
    clearTimeout(fallbackTimer);
    mainWindow = null;
  });

  void mainWindow.loadFile(INDEX_HTML_PATH).catch((err) => {
    dialog.showErrorBox('AXION ERP', `Failed to open application file:\n${err && err.message ? err.message : String(err)}`);
    showOnce();
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    app.setAppUserModelId('com.axion.erp.desktop');
    createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
