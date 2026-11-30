import { app, BrowserWindow, dialog, Menu } from 'electron';
import { join } from 'node:path';
import { AppDatabase } from './database';
import { HardwareGateway } from './hardware/services/HardwareGateway';
import { registerIpcHandlers } from './ipc';

let database: AppDatabase;
const gateway = new HardwareGateway();

process.on('uncaughtException', (error) => {
  console.error('[ZYVORA main uncaughtException]', error);
});

process.on('unhandledRejection', (reason) => {
  console.error('[ZYVORA main unhandledRejection]', reason);
});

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

app.whenReady()
  .then(async () => {
    Menu.setApplicationMenu(null);
    database = new AppDatabase(join(app.getPath('userData'), 'zyvora.sqlite'));

    const profile = database.getDiscoveryProfile();
    await gateway.selectAdapter(profile.controllerAdapter, profile.controllerEndpoint);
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

    if (profile.operatingMode === 'production') {
      void (async () => {
        try {
          await gateway.connect({
            adapterId: profile.realControllerAdapter,
            endpoint: profile.realControllerEndpoint,
            rotaryAxisEnabled: profile.rotaryAxisEnabled,
            testRigMode: profile.testRigMode,
          });
          database.recordHardwareProbe(
            'hw-controller-primary',
            true,
            `Auto-connected to ${profile.realControllerAdapter} @ ${profile.realControllerEndpoint}`,
            0,
            new Date().toISOString(),
          );
        } catch (reason) {
          const message = reason instanceof Error ? reason.message : 'Controller did not respond on startup.';
          try {
            database.recordHardwareProbe('hw-controller-primary', false, message, 0, new Date().toISOString());
          } catch {
            // ignore if db closed on quick exit
          }
        }
      })();
    }
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  })
  .catch((error) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[ZYVORA startup error]', error);
    dialog.showErrorBox('ZYVORA Startup Error', `Failed to initialize the local machine workspace:\n\n${message}`);
    app.quit();
  });

app.on('before-quit', () => {
  void gateway.disconnect();
  if (database) database.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
