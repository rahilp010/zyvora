export const axisIds = ['X', 'Y', 'Z'] as const;
export type AxisId = string;
export type AxisUnit = 'mm' | 'deg';

export type MachineState =
  | 'OFFLINE'
  | 'CONNECTING'
  | 'CONNECTED_NOT_REFERENCED'
  | 'REFERENCING'
  | 'READY'
  | 'RUNNING'
  | 'HELD'
  | 'FAULT'
  | 'SAFETY_STOP'
  | 'COMMUNICATION_LOST';

export interface AxisStatus {
  axis: AxisId;
  unit: AxisUnit;
  commandedPosition: number | null;
  actualPosition: number | null;
  followingError: number | null;
  velocity: number | null;
  homed: boolean;
  servoEnabled: boolean;
  positiveLimit: boolean;
  negativeLimit: boolean;
  statusQuality: 'valid' | 'stale' | 'unknown';
  timestamp: string;
}

export interface MachineStatus {
  state: MachineState;
  connected: boolean;
  simulation: true;
  controllerName: string;
  firmwareVersion: string;
  safetyStatus: 'unknown';
  mode: 'simulation';
  timestamp: string;
}

export type JobStatus = 'Queued' | 'In progress' | 'On hold' | 'Complete';

export interface Job {
  id: string;
  jobNumber: string;
  customerReference: string;
  diamondId: string | null;
  shape: string;
  operation: 'Cutting' | 'Polishing' | 'Inspection';
  status: JobStatus;
  priority: 'Normal' | 'High';
  assignedOperator: string;
  progress: number;
  createdAt: string;
}

export interface DiamondRecord {
  id: string;
  internalReference: string;
  shape: string;
  materialType: string;
  carat: number | null;
  notes: string;
  revision: number;
  approvalStatus: 'Draft' | 'In review' | 'Approved';
  createdAt: string;
}

export interface MachineEvent {
  id: string;
  eventCode: string;
  severity: 'Info' | 'Warning' | 'Critical';
  source: string;
  message: string;
  timestamp: string;
  acknowledgedAt: string | null;
}

export interface CalibrationRecord {
  id: string;
  axisName: string;
  method: string;
  instrumentReference: string;
  performedBy: string;
  status: 'Current' | 'Due soon' | 'Overdue';
  performedAt: string;
  dueAt: string;
  note: string;
}

export interface DashboardSnapshot {
  machine: MachineStatus;
  axes: AxisStatus[];
  jobs: Job[];
  diamonds: DiamondRecord[];
  events: MachineEvent[];
  calibrations: CalibrationRecord[];
}

export interface NewJobInput {
  jobNumber: string;
  customerReference: string;
  shape: string;
  operation: Job['operation'];
  priority: Job['priority'];
  assignedOperator: string;
}

export interface NewDiamondInput {
  internalReference: string;
  shape: string;
  materialType: string;
  carat: number | null;
  notes: string;
}

export interface NewCalibrationInput {
  axisName: string;
  method: string;
  instrumentReference: string;
  performedBy: string;
  dueAt: string;
  note: string;
}

export interface MachineApi {
  getSnapshot(): Promise<DashboardSnapshot>;
  connectSimulation(): Promise<MachineStatus>;
  disconnectSimulation(): Promise<MachineStatus>;
  homeAxis(axis: AxisId): Promise<AxisStatus>;
  jogAxis(request: { axis: AxisId; direction: -1 | 1; distance: number }): Promise<AxisStatus>;
  stopAxis(axis: AxisId): Promise<AxisStatus>;
  createJob(input: NewJobInput): Promise<Job>;
  updateJobStatus(id: string, status: JobStatus): Promise<Job>;
  deleteJob(id: string): Promise<void>;
  createDiamond(input: NewDiamondInput): Promise<DiamondRecord>;
  acknowledgeEvent(id: string): Promise<MachineEvent>;
  createCalibration(input: NewCalibrationInput): Promise<CalibrationRecord>;
  exportReport(): Promise<string>;
}

declare global {
  interface Window {
    zyvora: MachineApi;
  }
}
