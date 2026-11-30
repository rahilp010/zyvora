import { contextBridge, ipcRenderer } from 'electron';
import type { MachineApi } from '../shared/contracts';

async function invoke<T>(channel: string, ...args: unknown[]): Promise<T> {
  const result = await ipcRenderer.invoke(channel, ...args);
  if (result && typeof result === 'object' && '__zyvoraIpcError' in result) {
    throw new Error(String((result as { __zyvoraIpcError: unknown }).__zyvoraIpcError));
  }
  return result as T;
}

const api: MachineApi = {
  getSnapshot: () => invoke('app:snapshot'),
  switchOperatingMode: (mode) => invoke('machine:switch-mode', mode),
  connectSimulation: (config) => invoke('machine:connect-simulation', config),
  disconnectSimulation: () => invoke('machine:disconnect-simulation'),
  pingController: () => invoke('machine:ping'),
  homeAxis: (axis) => invoke('machine:home-axis', axis),
  homeAllAxes: () => invoke('machine:home-all'),
  setWorkZero: (axis) => invoke('machine:set-work-zero', axis),
  clearWorkZero: (axis) => invoke('machine:clear-work-zero', axis),
  jogAxis: (request) => invoke('machine:jog-axis', request),
  stopAxis: (axis) => invoke('machine:stop-axis', axis),
  controlledStop: () => invoke('machine:controlled-stop'),
  startSpindle: (request) => invoke('machine:start-spindle', request),
  stopSpindle: () => invoke('machine:stop-spindle'),
  setPolishingPressure: (targetNewtons) => invoke('machine:set-pressure', targetNewtons),
  injectFaultScenario: (scenario) => invoke('machine:inject-fault', scenario),
  recoverFault: (checklistConfirmed) => invoke('machine:recover-fault', checklistConfirmed),
  applyVisionAlignment: (request) => invoke('machine:apply-vision-alignment', request),

  createJob: (input) => invoke('jobs:create', input),
  updateJobStatus: (id, status) => invoke('jobs:update-status', { id, status }),
  deleteJob: (id) => invoke('jobs:delete', id),

  createDiamond: (input) => invoke('diamonds:create', input),
  updateDiamondGeometry: (input) => invoke('diamonds:update-geometry', input),
  transitionDiamondApproval: (id, status, actor) =>
    invoke('diamonds:transition-approval', { id, status, actor }),

  createRecipe: (input) => invoke('recipes:create', input),
  approveRecipe: (id, approver) => invoke('recipes:approve', { id, approver }),
  generateProgram: (input) => invoke('programs:generate', input),
  approveProgram: (id, approver) => invoke('programs:approve', { id, approver }),
  startProgramExecution: (programId) => invoke('programs:start', programId),
  holdExecution: () => invoke('programs:hold'),
  resumeExecution: () => invoke('programs:resume'),
  abortExecution: () => invoke('programs:abort'),

  acknowledgeEvent: (id) => invoke('events:acknowledge', id),
  createCalibration: (input) => invoke('calibrations:create', input),
  runAxisAccuracyCheck: (axis) => invoke('calibrations:accuracy-check', axis),
  saveAxisConfiguration: (config) => invoke('settings:save-axis-config', config),

  saveVisionInspection: (input) => invoke('vision:save-inspection', input),
  saveCameraCalibration: (input) => invoke('vision:save-camera-calibration', input),

  updateDiscoveryProfile: (profile) => invoke('settings:update-profile', profile),
  updateSafetyChecklistItem: (id, verifiedByEngineering, notes) =>
    invoke('settings:update-safety-checklist', { id, verifiedByEngineering, notes }),

  scanHostPorts: () => invoke('hardware:scan-ports'),
  createHardwareDevice: (input) => invoke('hardware:create', input),
  updateHardwareDevice: (input) => invoke('hardware:update', input),
  deleteHardwareDevice: (id) => invoke('hardware:delete', id),
  probeHardwareDevice: (id) => invoke('hardware:probe', id),
  activateControllerDevice: (id) => invoke('hardware:activate-controller', id),

  exportReport: () => invoke('reports:export'),
  exportPdfReport: (request) => invoke('reports:export-pdf', request),
  runIntegrityCheck: () => invoke('database:integrity-check'),
  backupWorkspace: () => invoke('database:backup'),
  restoreWorkspace: () => invoke('database:restore'),
  clearSampleData: () => invoke('database:clear-sample-data'),
};

contextBridge.exposeInMainWorld('zyvora', api);
