import { app, BrowserWindow, Menu } from 'electron';
import { join } from 'node:path';
import { AppDatabase } from './database';
import { HardwareGateway } from './hardware/services/HardwareGateway';
import { registerIpcHandlers } from './ipc';

let database: AppDatabase;
const gateway = new HardwareGateway();

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1050,
    minHeight: 720,
    backgroundColor: '#f4f6f9',
    title: 'ZYVORA | Machine Control',
    icon: app.isPackaged
      ? join(__dirname, '../renderer/zyvora.ico')
      : join(app.getAppPath(), 'src/renderer/public/zyvora.ico'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });
  window.maximize();

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) event.preventDefault();
  });

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL);
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  database = new AppDatabase(join(app.getPath('userData'), 'zyvora.sqlite'));

  const profile = database.getDiscoveryProfile();
  await gateway.selectAdapter(profile.controllerAdapter);
  gateway.setTestRigMode(profile.testRigMode);
  gateway.setRotaryAxisEnabled(profile.rotaryAxisEnabled);
  database.getAxisConfigs().forEach((cfg) => {
    try {
      gateway.setAxisConfiguration(cfg);
    } catch {
      // ignore invalid legacy config
    }
  });

  registerIpcHandlers(database, gateway);
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  void gateway.disconnect();
  if (database) database.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
