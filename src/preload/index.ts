import { contextBridge, ipcRenderer } from 'electron';
import type { MachineApi } from '../shared/contracts';

const api: MachineApi = {
  getSnapshot: () => ipcRenderer.invoke('app:snapshot'),
  connectSimulation: () => ipcRenderer.invoke('machine:connect-simulation'),
  disconnectSimulation: () => ipcRenderer.invoke('machine:disconnect-simulation'),
  homeAxis: (axis) => ipcRenderer.invoke('machine:home-axis', axis),
  jogAxis: (request) => ipcRenderer.invoke('machine:jog-axis', request),
  stopAxis: (axis) => ipcRenderer.invoke('machine:stop-axis', axis),
  createJob: (input) => ipcRenderer.invoke('jobs:create', input),
  updateJobStatus: (id, status) => ipcRenderer.invoke('jobs:update-status', { id, status }),
  deleteJob: (id) => ipcRenderer.invoke('jobs:delete', id),
  createDiamond: (input) => ipcRenderer.invoke('diamonds:create', input),
  acknowledgeEvent: (id) => ipcRenderer.invoke('events:acknowledge', id),
  createCalibration: (input) => ipcRenderer.invoke('calibrations:create', input),
  exportReport: () => ipcRenderer.invoke('reports:export'),
};

contextBridge.exposeInMainWorld('zyvora', api);
