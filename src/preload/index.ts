import { contextBridge, ipcRenderer } from 'electron';
import type { MachineApi } from '../shared/contracts';

const api: MachineApi = {
  getSnapshot: () => ipcRenderer.invoke('app:snapshot'),
  switchOperatingMode: (mode) => ipcRenderer.invoke('machine:switch-mode', mode),
  connectSimulation: (config) => ipcRenderer.invoke('machine:connect-simulation', config),
  disconnectSimulation: () => ipcRenderer.invoke('machine:disconnect-simulation'),
  pingController: () => ipcRenderer.invoke('machine:ping'),
  homeAxis: (axis) => ipcRenderer.invoke('machine:home-axis', axis),
  homeAllAxes: () => ipcRenderer.invoke('machine:home-all'),
  setWorkZero: (axis) => ipcRenderer.invoke('machine:set-work-zero', axis),
  clearWorkZero: (axis) => ipcRenderer.invoke('machine:clear-work-zero', axis),
  jogAxis: (request) => ipcRenderer.invoke('machine:jog-axis', request),
  stopAxis: (axis) => ipcRenderer.invoke('machine:stop-axis', axis),
  controlledStop: () => ipcRenderer.invoke('machine:controlled-stop'),
  startSpindle: (request) => ipcRenderer.invoke('machine:start-spindle', request),
  stopSpindle: () => ipcRenderer.invoke('machine:stop-spindle'),
  setPolishingPressure: (targetNewtons) => ipcRenderer.invoke('machine:set-pressure', targetNewtons),
  injectFaultScenario: (scenario) => ipcRenderer.invoke('machine:inject-fault', scenario),
  recoverFault: (checklistConfirmed) => ipcRenderer.invoke('machine:recover-fault', checklistConfirmed),
  applyVisionAlignment: (request) => ipcRenderer.invoke('machine:apply-vision-alignment', request),

  createJob: (input) => ipcRenderer.invoke('jobs:create', input),
  updateJobStatus: (id, status) => ipcRenderer.invoke('jobs:update-status', { id, status }),
  deleteJob: (id) => ipcRenderer.invoke('jobs:delete', id),

  createDiamond: (input) => ipcRenderer.invoke('diamonds:create', input),
  updateDiamondGeometry: (input) => ipcRenderer.invoke('diamonds:update-geometry', input),
  transitionDiamondApproval: (id, status, actor) =>
    ipcRenderer.invoke('diamonds:transition-approval', { id, status, actor }),

  createRecipe: (input) => ipcRenderer.invoke('recipes:create', input),
  approveRecipe: (id, approver) => ipcRenderer.invoke('recipes:approve', { id, approver }),
  generateProgram: (input) => ipcRenderer.invoke('programs:generate', input),
  approveProgram: (id, approver) => ipcRenderer.invoke('programs:approve', { id, approver }),
  startProgramExecution: (programId) => ipcRenderer.invoke('programs:start', programId),
  holdExecution: () => ipcRenderer.invoke('programs:hold'),
  resumeExecution: () => ipcRenderer.invoke('programs:resume'),
  abortExecution: () => ipcRenderer.invoke('programs:abort'),

  acknowledgeEvent: (id) => ipcRenderer.invoke('events:acknowledge', id),
  createCalibration: (input) => ipcRenderer.invoke('calibrations:create', input),
  runAxisAccuracyCheck: (axis) => ipcRenderer.invoke('calibrations:accuracy-check', axis),
  saveAxisConfiguration: (config) => ipcRenderer.invoke('settings:save-axis-config', config),

  saveVisionInspection: (input) => ipcRenderer.invoke('vision:save-inspection', input),
  saveCameraCalibration: (input) => ipcRenderer.invoke('vision:save-camera-calibration', input),

  updateDiscoveryProfile: (profile) => ipcRenderer.invoke('settings:update-profile', profile),
  updateSafetyChecklistItem: (id, verifiedByEngineering, notes) =>
    ipcRenderer.invoke('settings:update-safety-checklist', { id, verifiedByEngineering, notes }),

  scanHostPorts: () => ipcRenderer.invoke('hardware:scan-ports'),
  createHardwareDevice: (input) => ipcRenderer.invoke('hardware:create', input),
  updateHardwareDevice: (input) => ipcRenderer.invoke('hardware:update', input),
  deleteHardwareDevice: (id) => ipcRenderer.invoke('hardware:delete', id),
  probeHardwareDevice: (id) => ipcRenderer.invoke('hardware:probe', id),
  activateControllerDevice: (id) => ipcRenderer.invoke('hardware:activate-controller', id),

  exportReport: () => ipcRenderer.invoke('reports:export'),
  exportPdfReport: (request) => ipcRenderer.invoke('reports:export-pdf', request),
  runIntegrityCheck: () => ipcRenderer.invoke('database:integrity-check'),
  backupWorkspace: () => ipcRenderer.invoke('database:backup'),
  restoreWorkspace: () => ipcRenderer.invoke('database:restore'),
  clearSampleData: () => ipcRenderer.invoke('database:clear-sample-data'),
};

contextBridge.exposeInMainWorld('zyvora', api);
