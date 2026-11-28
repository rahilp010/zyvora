import type {
  AxisConfiguration,
  AxisId,
  AxisStatus,
  CalibrationTestPoint,
  ControllerAdapterId,
  ControllerCapabilities,
  ControllerConfig,
  FaultScenarioId,
  MachineProgram,
  MachineState,
  MachineStatus,
  SafetySystemStatus,
  SensorTelemetry,
  SpindleStatus,
} from '../../../shared/contracts';

export interface JogRequest {
  requestId?: string;
  axis: AxisId;
  direction: -1 | 1;
  distance: number;
  speedMmS?: number;
}

export interface ConnectionResult {
  connected: boolean;
  controllerName: string;
  firmwareVersion: string;
  transport: string;
  message?: string;
}

export interface CommandResult {
  ok: boolean;
  commandId: string;
  message: string;
  timestamp: string;
}

export interface HeartbeatResult {
  ok: boolean;
  latencyMs: number;
  seq: number;
  message: string;
  timestamp: string;
}

export interface ProgramValidationResult {
  valid: boolean;
  status: 'Valid' | 'Warning' | 'Invalid';
  notes: string[];
  programHash: string;
}

export type ControllerEvent =
  | { type: 'connection.changed'; connected: boolean; adapterId: ControllerAdapterId; timestamp: string }
  | { type: 'machine.status'; status: MachineStatus; timestamp: string }
  | { type: 'axis.status'; axis: AxisStatus; timestamp: string }
  | { type: 'spindle.status'; spindle: SpindleStatus; timestamp: string }
  | { type: 'sensors.telemetry'; sensors: SensorTelemetry; timestamp: string }
  | {
      type: 'alarm.raised';
      eventCode: string;
      severity: 'Info' | 'Warning' | 'Critical';
      category:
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
      source: string;
      message: string;
      recommendedAction: string;
      machineState: MachineState;
      timestamp: string;
    }
  | { type: 'program.progress'; programId: string; progress: number; step: number; timestamp: string }
  | { type: 'program.completed'; programId: string; result: string; timestamp: string }
  | { type: 'protocol.trace'; direction: 'TX' | 'RX'; summary: string; frameHexOrText: string; latencyMs: number; ok: boolean; timestamp: string };

export interface MotionController {
  readonly adapterId: ControllerAdapterId;

  connect(config?: Partial<ControllerConfig>): Promise<ConnectionResult> | ConnectionResult;
  disconnect(): Promise<void> | Promise<MachineStatus> | MachineStatus | void;
  pingHeartbeat(): Promise<HeartbeatResult>;

  getCapabilities(): ControllerCapabilities;
  getMachineStatus(): MachineStatus;
  getAxes(): AxisStatus[];
  getAxisStatus(axis: AxisId): AxisStatus;
  getAxisConfigurations(): AxisConfiguration[];
  setAxisConfiguration(config: AxisConfiguration): AxisConfiguration;
  setTestRigMode(enabled: boolean): MachineStatus;
  setRotaryAxisEnabled(enabled: boolean): MachineStatus;

  getSpindleStatus(): SpindleStatus;
  getSensorTelemetry(): SensorTelemetry;
  getSafetyStatus(): SafetySystemStatus;

  homeAxis(axis: AxisId): Promise<AxisStatus>;
  homeAll(): Promise<AxisStatus[]>;
  setWorkZero(axis: AxisId, offset?: number): Promise<AxisStatus>;
  clearWorkZero(axis: AxisId): Promise<AxisStatus>;

  jog(request: JogRequest): Promise<AxisStatus> | AxisStatus;
  stopAxis(axis: AxisId): Promise<AxisStatus> | AxisStatus;
  controlledStop(): Promise<MachineStatus>;

  startSpindle(targetRpm: number, direction: 'CW' | 'CCW'): Promise<SpindleStatus>;
  stopSpindle(): Promise<SpindleStatus>;
  setPolishingPressure(targetNewtons: number): Promise<SensorTelemetry>;

  validateProgram(program: MachineProgram): Promise<ProgramValidationResult>;
  loadProgram(program: MachineProgram): Promise<CommandResult>;
  startProgram(programId: string): Promise<CommandResult>;
  holdProgram(): Promise<CommandResult>;
  resumeProgram(): Promise<CommandResult>;
  abortProgram(): Promise<CommandResult>;

  injectFaultScenario(scenario: FaultScenarioId): Promise<MachineStatus>;
  recoverFault(checklistConfirmed: boolean): Promise<MachineStatus>;
  runAxisAccuracyCheck(axis: AxisId): Promise<CalibrationTestPoint[]>;

  subscribe(listener: (event: ControllerEvent) => void): () => void;
}
