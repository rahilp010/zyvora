export const axisIds = ['X', 'Y', 'Z'] as const;
export const allSupportedAxisIds = ['X', 'Y', 'Z', 'A'] as const;
export type AxisId = string;
export type AxisUnit = 'mm' | 'deg';

export type ControllerAdapterId =
  | 'simulation'
  | 'ethercat'
  | 'modbus-tcp'
  | 'serial-grbl'
  | 'canopen'
  | 'vendor-ethernet';

export type OperatingMode = 'production' | 'simulation';

export type HardwareCategory =
  | 'controller'
  | 'servo'
  | 'spindle'
  | 'camera'
  | 'safety'
  | 'sensor';

export type HardwareTransportType =
  | 'simulation'
  | 'ethercat'
  | 'modbus-tcp'
  | 'serial'
  | 'canopen'
  | 'ethernet'
  | 'usb'
  | 'hardwired';

export type HardwareConnectionStatus =
  | 'online'
  | 'simulated'
  | 'standby'
  | 'offline'
  | 'fault'
  | 'locked'
  | 'disabled'
  | 'unknown';

export interface HardwareDevice {
  id: string;
  name: string;
  category: HardwareCategory;
  vendorModel: string;
  transport: HardwareTransportType;
  port: string;
  baudOrRate: string;
  unitOrNodeId: string;
  firmwareOrRev: string;
  adapterId: ControllerAdapterId | null;
  axisId: AxisId | null;
  enabled: boolean;
  isSimulated: boolean;
  isPrimaryController: boolean;
  lastProbeOk: boolean | null;
  lastProbeMessage: string | null;
  lastLatencyMs: number | null;
  lastCheckedAt: string | null;
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface NewHardwareDeviceInput {
  name: string;
  category: HardwareCategory;
  vendorModel: string;
  transport: HardwareTransportType;
  port: string;
  baudOrRate: string;
  unitOrNodeId: string;
  firmwareOrRev: string;
  adapterId?: ControllerAdapterId | null;
  axisId?: AxisId | null;
  enabled: boolean;
  isSimulated: boolean;
  notes: string;
}

export interface UpdateHardwareDeviceInput extends NewHardwareDeviceInput {
  id: string;
}

export interface HostSerialPortInfo {
  port: string;
  label: string;
  source: 'windows-registry' | 'posix-dev';
}

export interface HostNetworkInterfaceInfo {
  name: string;
  address: string;
  family: 'IPv4' | 'IPv6';
  mac: string;
  internal: boolean;
}

export interface HostPortScanResult {
  scannedAt: string;
  platform: string;
  serialPorts: HostSerialPortInfo[];
  networkInterfaces: HostNetworkInterfaceInfo[];
  note: string;
}

export interface HardwareProbeResult {
  deviceId: string;
  ok: boolean;
  status: HardwareConnectionStatus;
  latencyMs: number;
  message: string;
  checkedAt: string;
}

export type MachineState =
  | 'OFFLINE'
  | 'CONNECTING'
  | 'CONNECTED_NOT_REFERENCED'
  | 'REFERENCING'
  | 'READY'
  | 'RUNNING'
  | 'HOLDING'
  | 'HELD'
  | 'STOPPING'
  | 'FAULT'
  | 'SAFETY_STOP'
  | 'COMMUNICATION_LOST';

export type UserRole =
  | 'Viewer'
  | 'Operator'
  | 'Setup technician'
  | 'Maintenance'
  | 'Process engineer'
  | 'Approver'
  | 'Administrator';

export interface AxisConfiguration {
  axis: AxisId;
  unit: AxisUnit;
  enabled: boolean;
  travelMin: number;
  travelMax: number;
  maxVelocity: number;
  maxAcceleration: number;
  followingErrorLimit: number;
  backlashCompMm: number;
  encoderType: 'Linear scale' | 'Servo rotary encoder' | 'Closed-loop stepper';
  encoderResolutionUm: number;
  calibrationVersion: string;
}

export interface AxisStatus {
  axis: AxisId;
  unit: AxisUnit;
  commandedPosition: number | null;
  actualPosition: number | null;
  workOffset: number;
  workPosition: number | null;
  followingError: number | null;
  velocity: number | null;
  encoderCounts: number | null;
  homed: boolean;
  servoEnabled: boolean;
  positiveLimit: boolean;
  negativeLimit: boolean;
  travelMin: number;
  travelMax: number;
  backlashCompMm: number;
  statusQuality: 'valid' | 'stale' | 'unknown';
  timestamp: string;
}

export interface SpindleStatus {
  requestedRpm: number;
  measuredRpm: number;
  direction: 'CW' | 'CCW';
  running: boolean;
  loadPercent: number;
  toolId: string;
  toolType: 'Diamond blade' | 'Scaife wheel' | 'Bruting wheel' | 'None (Test rig)';
  overloadTripped: boolean;
  lockedByTestRig: boolean;
  timestamp: string;
}

export interface SensorTelemetry {
  spindleTempC: number;
  driveTempC: number;
  ambientTempC: number;
  vibrationMmS: number;
  polishingPressureN: number;
  targetPressureN: number;
  coolantFlowLpm: number;
  timestamp: string;
}

export interface SafetySystemStatus {
  overallStatus: 'unknown' | 'healthy_simulated' | 'tripped_simulated';
  independentFromOs: true;
  estopHealthy: boolean | null;
  guardDoorClosed: boolean | null;
  stoActive: boolean | null;
  overloadHealthy: boolean | null;
  limitChainHealthy: boolean | null;
  standardRefs: string[];
  activeTripReason: string | null;
  note: string;
}

export interface ControllerCapabilities {
  adapterId: ControllerAdapterId;
  transport: string;
  coordinatedMultiAxis: boolean;
  distributedClock: boolean;
  supportedAxes: AxisId[];
  spindleControl: boolean;
  forceFeedback: boolean;
  maxCommandRateHz: number;
  productionApproved: boolean;
}

export interface ControllerConfig {
  adapterId: ControllerAdapterId;
  endpoint: string;
  baudRate?: number;
  unitId?: number;
  cycleTimeMs: number;
  testRigMode: boolean;
  rotaryAxisEnabled: boolean;
}

export interface ProtocolMessageTrace {
  id: string;
  seq: number;
  direction: 'TX' | 'RX';
  adapterId: ControllerAdapterId;
  transport: string;
  summary: string;
  frameHexOrText: string;
  latencyMs: number;
  ok: boolean;
  timestamp: string;
}

export interface MachineStatus {
  state: MachineState;
  connected: boolean;
  simulation: boolean;
  operatingMode: OperatingMode;
  adapterId: ControllerAdapterId;
  endpoint: string;
  transport: string;
  controllerName: string;
  firmwareVersion: string;
  safetyStatus: 'unknown' | 'healthy_simulated' | 'tripped_simulated';
  mode: 'simulation' | 'test_rig' | 'hardware_read_only';
  testRigMode: boolean;
  rotaryAxisEnabled: boolean;
  heartbeatAgeMs: number;
  heartbeatHealthy: boolean;
  activeProgramId: string | null;
  activeRunId: string | null;
  activeOperation: 'Idle' | 'Manual' | 'Cutting' | 'Polishing';
  programProgress: number;
  timestamp: string;
}

export type JobStatus = 'Queued' | 'In progress' | 'On hold' | 'Complete';

export interface Job {
  id: string;
  jobNumber: string;
  customerReference: string;
  diamondId: string | null;
  recipeId: string | null;
  shape: string;
  operation: 'Cutting' | 'Polishing' | 'Inspection';
  status: JobStatus;
  priority: 'Normal' | 'High';
  assignedOperator: string;
  progress: number;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface FacetParameter {
  id: string;
  name: string;
  tier: 'Table' | 'Crown' | 'Girdle' | 'Pavilion' | 'Culet';
  azimuthDeg: number;
  elevationDeg: number;
  rotaryIndexDeg: number;
  targetDepthMm: number;
  feedRateMmMin: number;
  spindleRpm: number;
  polishingPressureN: number;
  polishingDwellSec: number;
}

export interface DiamondDimensions {
  diameterMm: number;
  lengthMm: number;
  widthMm: number;
  totalDepthMm: number;
  tablePercent: number;
  crownAngleDeg: number;
  crownHeightPercent: number;
  pavilionAngleDeg: number;
  pavilionDepthPercent: number;
  girdleThicknessPercent: number;
  culetPercent: number;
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
  approvedBy: string | null;
  approvedAt: string | null;
  dimensions: DiamondDimensions;
  facets: FacetParameter[];
  createdAt: string;
}

export interface ProcessRecipe {
  id: string;
  name: string;
  operationType: 'Cutting' | 'Polishing';
  shapeFamily: string;
  revision: number;
  spindleRpm: number;
  feedRateMmMin: number;
  targetPressureN: number;
  oscillationHz: number;
  dwellSeconds: number;
  scaifeOrToolSpec: string;
  maxTempC: number;
  maxVibrationMmS: number;
  approvalStatus: 'Draft' | 'In review' | 'Approved';
  authoredBy: string;
  approvedBy: string | null;
  approvedAt: string | null;
  createdAt: string;
}

export interface ProgramWaypoint {
  step: number;
  command: 'G00' | 'G01' | 'FACET' | 'POLISH';
  label: string;
  x: number;
  y: number;
  z: number;
  a: number;
  feedRateMmMin: number;
  spindleRpm: number;
  pressureN: number;
}

export interface MachineProgram {
  id: string;
  name: string;
  jobId: string | null;
  diamondId: string | null;
  recipeId: string | null;
  operationType: 'Cutting' | 'Polishing';
  programRevision: number;
  programHash: string;
  calibrationVersion: string;
  validationStatus: 'Valid' | 'Warning' | 'Invalid';
  validationNotes: string[];
  approvalStatus: 'Draft' | 'Approved';
  approvedBy: string | null;
  approvedAt: string | null;
  waypoints: ProgramWaypoint[];
  createdAt: string;
}

export interface ExecutionRun {
  id: string;
  jobId: string | null;
  programId: string | null;
  recipeId: string | null;
  operationType: 'Cutting' | 'Polishing';
  mode: 'Simulation' | 'Test rig';
  status: 'Running' | 'Held' | 'Completed' | 'Aborted' | 'Faulted';
  operator: string;
  progress: number;
  maxFollowingErrorMm: number;
  peakTempC: number;
  peakVibrationMmS: number;
  startedAt: string;
  endedAt: string | null;
  summaryNote: string;
}

export type EventCategory =
  | 'Communication'
  | 'Controller'
  | 'Servo'
  | 'Following error'
  | 'Limit'
  | 'Spindle'
  | 'Sensor'
  | 'Vision'
  | 'Process'
  | 'Database'
  | 'Safety';

export interface MachineEvent {
  id: string;
  eventCode: string;
  severity: 'Info' | 'Warning' | 'Critical';
  category: EventCategory;
  source: string;
  message: string;
  recommendedAction: string;
  machineStateAtEvent: string;
  timestamp: string;
  acknowledgedAt: string | null;
  acknowledgedBy: string | null;
}

export interface CalibrationTestPoint {
  targetPosition: number;
  forwardActual: number;
  reverseActual: number;
  encoderCounts: number;
  errorUm: number;
  backlashUm: number;
}

export interface CalibrationRecord {
  id: string;
  axisName: string;
  calibrationRevision: string;
  method: string;
  instrumentReference: string;
  performedBy: string;
  status: 'Current' | 'Due soon' | 'Overdue';
  performedAt: string;
  dueAt: string;
  note: string;
  targetToleranceUm: number;
  maxErrorUm: number | null;
  repeatabilityUm: number | null;
  backlashMeasuredUm: number | null;
  backlashCompMm: number;
  encoderVerified: boolean;
  ambientTempC: number | null;
  passed: boolean;
  points: CalibrationTestPoint[];
}

export interface CameraCalibration {
  id: string;
  version: string;
  cameraName: string;
  lensSpec: string;
  calibrationTarget: string;
  pixelToMmScale: number;
  distortionK1: number;
  originOffsetXMm: number;
  originOffsetYMm: number;
  rotationDeg: number;
  repeatabilityUm: number;
  calibratedBy: string;
  performedAt: string;
  dueAt: string;
}

export interface VisionInspection {
  id: string;
  jobId: string | null;
  diamondId: string | null;
  inspectionType: 'Alignment' | 'Optical measurement' | 'Before capture' | 'After capture';
  cameraCalibrationVersion: string;
  offsetXMm: number;
  offsetYMm: number;
  orientationDeg: number;
  measuredDiameterMm: number;
  measuredTablePercent: number;
  confidenceScore: number;
  alignmentApplied: boolean;
  imagePath: string | null;
  imageDataUrl?: string;
  result: 'Pass' | 'Review' | 'Fail';
  inspectedBy: string;
  notes: string;
  createdAt: string;
}

export interface MachineDiscoveryProfile {
  buildType: 'New diamond-cutting machine' | 'Existing machine retrofit';
  machineModel: string;
  diamondType: 'Natural diamond' | 'Lab-grown diamond' | 'Both natural and lab-grown';
  cuttingProcesses: string[];
  rotaryAxisEnabled: boolean;
  hardwareSummary: string;
  automationLevel: 'Fully automatic cutting & polishing' | 'Operator-assisted automation';
  positioningTargetUm: number;
  operatingMode: OperatingMode;
  controllerAdapter: ControllerAdapterId;
  controllerEndpoint: string;
  realControllerAdapter: Exclude<ControllerAdapterId, 'simulation'>;
  realControllerEndpoint: string;
  activeOperator: string;
  activeRole: UserRole;
  testRigMode: boolean;
  updatedAt: string;
}

export interface SafetyChecklistItem {
  id: string;
  standard: string;
  title: string;
  requirement: string;
  verifiedByEngineering: boolean;
  notes: string;
}

export interface RoadmapStageStatus {
  stage: number;
  title: string;
  description: string;
  status: 'Complete in simulation' | 'Ready for hardware rig' | 'Pending physical commissioning';
}

export interface TelemetrySample {
  timestamp: string;
  spindleRpm: number;
  pressureN: number;
  tempC: number;
  vibrationMmS: number;
  maxFollowingErrorUm: number;
}

export interface DashboardSnapshot {
  machine: MachineStatus;
  capabilities: ControllerCapabilities;
  axes: AxisStatus[];
  axisConfigs: AxisConfiguration[];
  spindle: SpindleStatus;
  sensors: SensorTelemetry;
  safety: SafetySystemStatus;
  telemetryHistory: TelemetrySample[];
  protocolTrace: ProtocolMessageTrace[];
  jobs: Job[];
  diamonds: DiamondRecord[];
  recipes: ProcessRecipe[];
  programs: MachineProgram[];
  executionRuns: ExecutionRun[];
  events: MachineEvent[];
  calibrations: CalibrationRecord[];
  cameraCalibration: CameraCalibration;
  inspections: VisionInspection[];
  hardwareDevices: HardwareDevice[];
  profile: MachineDiscoveryProfile;
  safetyChecklist: SafetyChecklistItem[];
  roadmap: RoadmapStageStatus[];
}

export interface NewJobInput {
  jobNumber: string;
  customerReference: string;
  diamondId?: string | null;
  recipeId?: string | null;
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
  dimensions?: Partial<DiamondDimensions>;
  facets?: FacetParameter[];
}

export interface UpdateDiamondGeometryInput {
  id: string;
  dimensions: DiamondDimensions;
  facets: FacetParameter[];
  notes?: string;
}

export interface NewRecipeInput {
  name: string;
  operationType: 'Cutting' | 'Polishing';
  shapeFamily: string;
  spindleRpm: number;
  feedRateMmMin: number;
  targetPressureN: number;
  oscillationHz: number;
  dwellSeconds: number;
  scaifeOrToolSpec: string;
  maxTempC: number;
  maxVibrationMmS: number;
  authoredBy: string;
}

export interface GenerateProgramInput {
  name: string;
  jobId: string | null;
  diamondId: string | null;
  recipeId: string | null;
  operationType: 'Cutting' | 'Polishing';
}

export interface NewCalibrationInput {
  axisName: string;
  method: string;
  instrumentReference: string;
  performedBy: string;
  dueAt: string;
  note: string;
  targetToleranceUm?: number;
  ambientTempC?: number | null;
  encoderVerified?: boolean;
  backlashCompMm?: number;
  points?: CalibrationTestPoint[];
}

export interface NewInspectionInput {
  jobId: string | null;
  diamondId: string | null;
  inspectionType: VisionInspection['inspectionType'];
  offsetXMm: number;
  offsetYMm: number;
  orientationDeg: number;
  measuredDiameterMm: number;
  measuredTablePercent: number;
  confidenceScore: number;
  alignmentApplied: boolean;
  imageDataUrl?: string;
  result: VisionInspection['result'];
  inspectedBy: string;
  notes: string;
}

export interface NewCameraCalibrationInput {
  cameraName: string;
  lensSpec: string;
  calibrationTarget: string;
  pixelToMmScale: number;
  distortionK1: number;
  originOffsetXMm: number;
  originOffsetYMm: number;
  rotationDeg: number;
  repeatabilityUm: number;
  calibratedBy: string;
  dueAt: string;
}

export type FaultScenarioId =
  | 'ESTOP_TRIP'
  | 'DOOR_OPEN'
  | 'FOLLOWING_ERROR'
  | 'LIMIT_TRIP'
  | 'COMM_LOSS'
  | 'SPINDLE_OVERLOAD';

export type PdfReportKind = 'production' | 'job' | 'calibration';

export interface MachineApi {
  getSnapshot(): Promise<DashboardSnapshot>;
  switchOperatingMode(mode: OperatingMode): Promise<MachineStatus>;
  connectSimulation(config?: Partial<ControllerConfig>): Promise<MachineStatus>;
  disconnectSimulation(): Promise<MachineStatus>;
  pingController(): Promise<{ ok: boolean; latencyMs: number; seq: number; message: string }>;
  homeAxis(axis: AxisId): Promise<AxisStatus>;
  homeAllAxes(): Promise<AxisStatus[]>;
  setWorkZero(axis: AxisId): Promise<AxisStatus>;
  clearWorkZero(axis: AxisId): Promise<AxisStatus>;
  jogAxis(request: {
    axis: AxisId;
    direction: -1 | 1;
    distance: number;
    speedMmS?: number;
  }): Promise<AxisStatus>;
  stopAxis(axis: AxisId): Promise<AxisStatus>;
  controlledStop(): Promise<MachineStatus>;
  startSpindle(request: { targetRpm: number; direction: 'CW' | 'CCW' }): Promise<SpindleStatus>;
  stopSpindle(): Promise<SpindleStatus>;
  setPolishingPressure(targetNewtons: number): Promise<SensorTelemetry>;
  injectFaultScenario(scenario: FaultScenarioId): Promise<MachineStatus>;
  recoverFault(checklistConfirmed: boolean): Promise<MachineStatus>;
  applyVisionAlignment(request: { offsetXMm: number; offsetYMm: number; offsetADeg?: number }): Promise<AxisStatus[]>;

  createJob(input: NewJobInput): Promise<Job>;
  updateJobStatus(id: string, status: JobStatus): Promise<Job>;
  deleteJob(id: string): Promise<void>;

  createDiamond(input: NewDiamondInput): Promise<DiamondRecord>;
  updateDiamondGeometry(input: UpdateDiamondGeometryInput): Promise<DiamondRecord>;
  transitionDiamondApproval(id: string, status: DiamondRecord['approvalStatus'], actor: string): Promise<DiamondRecord>;

  createRecipe(input: NewRecipeInput): Promise<ProcessRecipe>;
  approveRecipe(id: string, approver: string): Promise<ProcessRecipe>;
  generateProgram(input: GenerateProgramInput): Promise<MachineProgram>;
  approveProgram(id: string, approver: string): Promise<MachineProgram>;
  startProgramExecution(programId: string): Promise<ExecutionRun>;
  holdExecution(): Promise<MachineStatus>;
  resumeExecution(): Promise<MachineStatus>;
  abortExecution(): Promise<MachineStatus>;

  acknowledgeEvent(id: string): Promise<MachineEvent>;
  createCalibration(input: NewCalibrationInput): Promise<CalibrationRecord>;
  runAxisAccuracyCheck(axis: AxisId): Promise<CalibrationTestPoint[]>;
  saveAxisConfiguration(config: AxisConfiguration): Promise<AxisConfiguration>;

  saveVisionInspection(input: NewInspectionInput): Promise<VisionInspection>;
  saveCameraCalibration(input: NewCameraCalibrationInput): Promise<CameraCalibration>;

  updateDiscoveryProfile(profile: Partial<MachineDiscoveryProfile>): Promise<MachineDiscoveryProfile>;
  updateSafetyChecklistItem(id: string, verifiedByEngineering: boolean, notes: string): Promise<SafetyChecklistItem[]>;

  scanHostPorts(): Promise<HostPortScanResult>;
  createHardwareDevice(input: NewHardwareDeviceInput): Promise<HardwareDevice>;
  updateHardwareDevice(input: UpdateHardwareDeviceInput): Promise<HardwareDevice>;
  deleteHardwareDevice(id: string): Promise<void>;
  probeHardwareDevice(id: string): Promise<HardwareProbeResult>;
  activateControllerDevice(id: string): Promise<MachineDiscoveryProfile>;

  exportReport(): Promise<string>;
  exportPdfReport(request: { kind: PdfReportKind; id?: string }): Promise<string>;
  runIntegrityCheck(): Promise<{ ok: boolean; details: string }>;
  backupWorkspace(): Promise<string>;
  restoreWorkspace(): Promise<string>;
  clearSampleData(): Promise<string>;
}

declare global {
  interface Window {
    zyvora: MachineApi;
  }
}
