import { app, BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { join } from 'node:path';
import { z } from 'zod';
import { AppDatabase } from './database';
import { MockMotionController } from './mock-controller';
import type { DashboardSnapshot } from '../shared/contracts';

let database: AppDatabase;
const controller = new MockMotionController();
const axisSchema = z.string().regex(/^[A-Z]$/, 'Axis identifier is invalid.');
const jobSchema = z.object({
  jobNumber: z.string().trim().min(1).max(40),
  customerReference: z.string().trim().max(120),
  shape: z.string().trim().min(1).max(60),
  operation: z.enum(['Cutting', 'Polishing', 'Inspection']),
  priority: z.enum(['Normal', 'High']),
  assignedOperator: z.string().trim().min(1).max(80),
});
const diamondSchema = z.object({
  internalReference: z.string().trim().min(1).max(40),
  shape: z.string().trim().min(1).max(60),
  materialType: z.string().trim().min(1).max(80),
  carat: z.number().positive().max(100).nullable(),
  notes: z.string().trim().max(1000),
});
const calibrationSchema = z.object({
  axisName: axisSchema,
  method: z.string().trim().min(1).max(120),
  instrumentReference: z.string().trim().min(1).max(120),
  performedBy: z.string().trim().min(1).max(80),
  dueAt: z.string().datetime(),
  note: z.string().trim().max(1000),
});

function getSnapshot(): DashboardSnapshot {
  return { machine: controller.getStatus(), axes: controller.getAxes(), ...database.getSnapshot() };
}

function assertTrustedSender(event: IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) throw new Error('IPC is restricted to the application main frame.');
  const url = new URL(frame.url);
  const isDevelopment = process.env.ELECTRON_RENDERER_URL && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'file:' && !isDevelopment) throw new Error('IPC request came from an untrusted origin.');
}

function registerHandler(channel: string, handler: (_event: IpcMainInvokeEvent, input?: unknown) => unknown) {
  ipcMain.handle(channel, (event, input) => {
    assertTrustedSender(event);
    return handler(event, input);
  });
}

function registerIpcHandlers() {
  registerHandler('app:snapshot', () => getSnapshot());
  registerHandler('machine:connect-simulation', () => controller.connect());
  registerHandler('machine:disconnect-simulation', () => controller.disconnect());
  registerHandler('machine:home-axis', async (_event, input) => controller.homeAxis(axisSchema.parse(input)));
  registerHandler('machine:jog-axis', (_event, input) => {
    const request = z.object({
      axis: axisSchema,
      direction: z.union([z.literal(-1), z.literal(1)]),
      distance: z.number().finite().positive().max(5),
    }).parse(input);
    return controller.jog(request.axis, request.direction, request.distance);
  });
  registerHandler('machine:stop-axis', (_event, input) => controller.stopAxis(axisSchema.parse(input)));
  registerHandler('jobs:create', (_event, input) => database.createJob(jobSchema.parse(input)));
  registerHandler('jobs:update-status', (_event, input) => {
    const request = z.object({
      id: z.string().uuid(),
      status: z.enum(['Queued', 'In progress', 'On hold', 'Complete']),
    }).parse(input);
    return database.updateJobStatus(request.id, request.status);
  });
  registerHandler('jobs:delete', (_event, input) => database.deleteJob(z.string().uuid().parse(input)));
  registerHandler('diamonds:create', (_event, input) => database.createDiamond(diamondSchema.parse(input)));
  registerHandler('events:acknowledge', (_event, input) => database.acknowledgeEvent(z.string().uuid().parse(input)));
  registerHandler('calibrations:create', (_event, input) => database.createCalibration(calibrationSchema.parse(input)));
  registerHandler('reports:export', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Export ZYVORA activity report',
      defaultPath: `zyvora-report-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON report', extensions: ['json'] }],
    });
    if (canceled || !filePath) return 'Report export cancelled.';
    const { writeFile } = await import('node:fs/promises');
    await writeFile(filePath, JSON.stringify(database.getReportData(), null, 2), { encoding: 'utf8' });
    return `Report saved to ${filePath}`;
  });
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 960,
    minWidth: 1050,
    minHeight: 720,
    backgroundColor: '#f4f6f9',
    title: 'ZYVORA | Machine Control',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
    },
  });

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

app.whenReady().then(() => {
  database = new AppDatabase(join(app.getPath('userData'), 'zyvora.sqlite'));
  registerIpcHandlers();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  controller.disconnect();
  if (database) database.close();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
