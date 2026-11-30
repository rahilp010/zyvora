import { randomUUID } from 'node:crypto';
import type {
  AxisConfiguration,
  AxisId,
  AxisStatus,
  CalibrationTestPoint,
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
import type {
  CommandResult,
  ConnectionResult,
  ControllerEvent,
  HeartbeatResult,
  JogRequest,
  MotionController,
  ProgramValidationResult,
} from '../contracts/MotionController';
import { MotionRequestValidator } from '../validation/MotionRequestValidator';

const round4 = (n: number) => Math.round(n * 10000) / 10000;
const round2 = (n: number) => Math.round(n * 100) / 100;
const nowIso = () => new Date().toISOString();

function createDefaultAxisConfigs(): AxisConfiguration[] {
  return [
    {
      axis: 'X',
      unit: 'mm',
      enabled: true,
      travelMin: -50,
      travelMax: 50,
      maxVelocity: 50,
      maxAcceleration: 250,
      followingErrorLimit: 0.015,
      backlashCompMm: 0.002,
      encoderType: 'Linear scale',
      encoderResolutionUm: 0.1,
      calibrationVersion: 'CAL-SIM-R1',
    },
    {
      axis: 'Y',
      unit: 'mm',
      enabled: true,
      travelMin: -50,
      travelMax: 50,
      maxVelocity: 50,
      maxAcceleration: 250,
      followingErrorLimit: 0.015,
      backlashCompMm: 0.002,
      encoderType: 'Linear scale',
      encoderResolutionUm: 0.1,
      calibrationVersion: 'CAL-SIM-R1',
    },
    {
      axis: 'Z',
      unit: 'mm',
      enabled: true,
      travelMin: -50,
      travelMax: 50,
      maxVelocity: 30,
      maxAcceleration: 150,
      followingErrorLimit: 0.015,
      backlashCompMm: 0.003,
      encoderType: 'Linear scale',
      encoderResolutionUm: 0.1,
      calibrationVersion: 'CAL-SIM-R1',
    },
    {
      axis: 'A',
      unit: 'deg',
      enabled: false,
      travelMin: -360,
      travelMax: 360,
      maxVelocity: 180,
      maxAcceleration: 600,
      followingErrorLimit: 0.05,
      backlashCompMm: 0.005,
      encoderType: 'Servo rotary encoder',
      encoderResolutionUm: 0.5,
      calibrationVersion: 'CAL-SIM-R1',
    },
  ];
}

export class MockMotionController implements MotionController {
  readonly adapterId = 'simulation' as const;

  private connected = false;
  private stateOverride: MachineState | null = null;
  private testRigMode = false;
  private rotaryAxisEnabled = false;
  private seq = 0;
  private lastHeartbeatMs = Date.now();
  private activeOperation: MachineStatus['activeOperation'] = 'Idle';
  private loadedProgram: MachineProgram | null = null;
  private activeRunId: string | null = null;
  private programStepIndex = 0;
  private programTimer: ReturnType<typeof setInterval> | null = null;
  private telemetryTimer: ReturnType<typeof setInterval> | null = null;

  private readonly validator = new MotionRequestValidator();
  private readonly listeners = new Set<(event: ControllerEvent) => void>();
  private readonly axisConfigs = new Map<AxisId, AxisConfiguration>(
    createDefaultAxisConfigs().map((cfg) => [cfg.axis, cfg]),
  );
  private readonly axes = new Map<AxisId, AxisStatus>(
    createDefaultAxisConfigs().map((cfg) => [
      cfg.axis,
      {
        axis: cfg.axis,
        unit: cfg.unit,
        commandedPosition: 0,
        actualPosition: 0,
        workOffset: 0,
        workPosition: 0,
        followingError: 0,
        velocity: 0,
        encoderCounts: 0,
        homed: false,
        servoEnabled: false,
        positiveLimit: false,
        negativeLimit: false,
        travelMin: cfg.travelMin,
        travelMax: cfg.travelMax,
        backlashCompMm: cfg.backlashCompMm,
        statusQuality: 'unknown',
        timestamp: nowIso(),
      },
    ]),
  );

  private spindle: SpindleStatus = {
    requestedRpm: 0,
    measuredRpm: 0,
    direction: 'CW',
    running: false,
    loadPercent: 0,
    toolId: 'TOOL-SC-400',
    toolType: 'Scaife wheel',
    overloadTripped: false,
    lockedByTestRig: false,
    timestamp: nowIso(),
  };

  private sensors: SensorTelemetry = {
    spindleTempC: 24.2,
    driveTempC: 28.5,
    ambientTempC: 21.8,
    vibrationMmS: 0.08,
    polishingPressureN: 0,
    targetPressureN: 0,
    coolantFlowLpm: 0,
    timestamp: nowIso(),
  };

  private safety: SafetySystemStatus = {
    overallStatus: 'unknown',
    independentFromOs: true,
    estopHealthy: null,
    guardDoorClosed: null,
    stoActive: null,
    overloadHealthy: null,
    limitChainHealthy: null,
    standardRefs: ['IEC 60204-1', 'ISO 13849-1', 'ISO 12100'],
    activeTripReason: null,
    note: 'Safety system is offline/unknown until controller reports hardware safety inputs. Physical E-stop, STO, and guard interlocks remain independent of Electron/Windows.',
  };

  getCapabilities(): ControllerCapabilities {
    const supportedAxes = [...this.axisConfigs.values()]
      .filter((cfg) => cfg.enabled)
      .map((cfg) => cfg.axis);
    return {
      adapterId: 'simulation',
      transport: 'In-process deterministic virtual controller',
      coordinatedMultiAxis: true,
      distributedClock: true,
      supportedAxes,
      spindleControl: !this.testRigMode,
      forceFeedback: true,
      maxCommandRateHz: 1000,
      productionApproved: false,
    };
  }

  getMachineStatus(): MachineStatus {
    return this.getStatus();
  }

  getStatus(): MachineStatus {
    const enabledAxes = this.getAxes();
    const allHomed = enabledAxes.length > 0 && enabledAxes.every((axis) => axis.homed);
    let derivedState: MachineState = !this.connected
      ? 'OFFLINE'
      : allHomed
        ? 'READY'
        : 'CONNECTED_NOT_REFERENCED';

    if (this.stateOverride) {
      derivedState = this.stateOverride;
    }

    const totalSteps = this.loadedProgram?.waypoints.length ?? 0;
    const progress =
      totalSteps > 0 ? Math.min(100, Math.round((this.programStepIndex / totalSteps) * 100)) : 0;

    return {
      state: derivedState,
      connected: this.connected,
      simulation: true,
      operatingMode: 'simulation',
      adapterId: 'simulation',
      endpoint: 'virtual://local-sim',
      transport: 'Virtual Simulation Bus',
      controllerName: 'ZYVORA Virtual Controller',
      firmwareVersion: 'SIM 2.0 (EtherCAT Model)',
      safetyStatus:
        !this.connected
          ? 'unknown'
          : this.safety.overallStatus === 'tripped_simulated'
            ? 'tripped_simulated'
            : 'healthy_simulated',
      mode: this.testRigMode ? 'test_rig' : 'simulation',
      testRigMode: this.testRigMode,
      rotaryAxisEnabled: this.rotaryAxisEnabled,
      heartbeatAgeMs: this.connected ? Math.max(1, Date.now() - this.lastHeartbeatMs) : 0,
      heartbeatHealthy: this.connected && derivedState !== 'COMMUNICATION_LOST',
      activeProgramId: this.loadedProgram?.id ?? null,
      activeRunId: this.activeRunId,
      activeOperation: this.activeOperation,
      programProgress: progress,
      timestamp: nowIso(),
    };
  }

  getAxes(): AxisStatus[] {
    return [...this.axes.values()]
      .filter((axis) => this.axisConfigs.get(axis.axis)?.enabled)
      .map((axis) => {
        const cfg = this.axisConfigs.get(axis.axis)!;
        const copy: AxisStatus = {
          ...axis,
          travelMin: cfg.travelMin,
          travelMax: cfg.travelMax,
          backlashCompMm: cfg.backlashCompMm,
          workPosition:
            axis.actualPosition === null ? null : round4(axis.actualPosition - axis.workOffset),
          statusQuality:
            !this.connected || this.stateOverride === 'COMMUNICATION_LOST'
              ? 'unknown'
              : axis.statusQuality,
        };
        return copy;
      });
  }

  getAxisStatus(axisId: AxisId): AxisStatus {
    const axis = this.requireAxis(axisId);
    const cfg = this.axisConfigs.get(axisId)!;
    return {
      ...axis,
      travelMin: cfg.travelMin,
      travelMax: cfg.travelMax,
      backlashCompMm: cfg.backlashCompMm,
      workPosition: axis.actualPosition === null ? null : round4(axis.actualPosition - axis.workOffset),
      statusQuality: !this.connected ? 'unknown' : axis.statusQuality,
    };
  }

  getAxisConfigurations(): AxisConfiguration[] {
    return [...this.axisConfigs.values()].map((c) => ({ ...c }));
  }

  setAxisConfiguration(config: AxisConfiguration): AxisConfiguration {
    const current = this.axisConfigs.get(config.axis);
    if (!current) throw new Error(`Unknown axis ${config.axis}.`);
    const next: AxisConfiguration = { ...config };
    this.axisConfigs.set(config.axis, next);
    if (config.axis === 'A') {
      this.rotaryAxisEnabled = next.enabled;
    }
    const axis = this.axes.get(config.axis);
    if (axis) {
      axis.travelMin = next.travelMin;
      axis.travelMax = next.travelMax;
      axis.backlashCompMm = next.backlashCompMm;
    }
    return { ...next };
  }

  setTestRigMode(enabled: boolean): MachineStatus {
    this.testRigMode = enabled;
    this.spindle.lockedByTestRig = enabled;
    this.spindle.toolType = enabled ? 'None (Test rig)' : 'Scaife wheel';
    if (enabled && this.spindle.running) {
      this.spindle.running = false;
      this.spindle.requestedRpm = 0;
      this.spindle.measuredRpm = 0;
      this.spindle.loadPercent = 0;
    }
    this.emit({ type: 'spindle.status', spindle: this.getSpindleStatus(), timestamp: nowIso() });
    return this.getStatus();
  }

  setRotaryAxisEnabled(enabled: boolean): MachineStatus {
    this.rotaryAxisEnabled = enabled;
    const cfgA = this.axisConfigs.get('A');
    if (cfgA) {
      cfgA.enabled = enabled;
    }
    return this.getStatus();
  }

  getSpindleStatus(): SpindleStatus {
    return { ...this.spindle };
  }

  getSensorTelemetry(): SensorTelemetry {
    return { ...this.sensors };
  }

  getSafetyStatus(): SafetySystemStatus {
    return { ...this.safety };
  }

  connect(config?: Partial<ControllerConfig>): MachineStatus {
    if (config?.testRigMode !== undefined) {
      this.setTestRigMode(config.testRigMode);
    }
    if (config?.rotaryAxisEnabled !== undefined) {
      this.setRotaryAxisEnabled(config.rotaryAxisEnabled);
    }
    this.connected = true;
    this.stateOverride = null;
    this.lastHeartbeatMs = Date.now();
    this.axes.forEach((axis) => {
      axis.statusQuality = 'valid';
      axis.timestamp = nowIso();
    });
    this.safety = {
      overallStatus: 'healthy_simulated',
      independentFromOs: true,
      estopHealthy: true,
      guardDoorClosed: true,
      stoActive: false,
      overloadHealthy: true,
      limitChainHealthy: true,
      standardRefs: ['IEC 60204-1', 'ISO 13849-1', 'ISO 12100'],
      activeTripReason: null,
      note: 'Simulated safety chain inputs reported healthy. Real equipment requires certified safety relay / PLC with STO independent of Electron.',
    };
    this.startTelemetryTicker();
    const status = this.getStatus();
    this.emitTrace('TX', 'CONNECT_SIM_BUS', '01 00 SYNC_INIT', 2);
    this.emitTrace('RX', 'CONN_ACK SIM 2.0', '01 80 READY_TO_HOME', 3);
    this.emit({ type: 'connection.changed', connected: true, adapterId: 'simulation', timestamp: nowIso() });
    this.emit({ type: 'machine.status', status, timestamp: nowIso() });
    return status;
  }

  disconnect(): MachineStatus {
    this.stopProgramTimer();
    this.stopTelemetryTicker();
    this.connected = false;
    this.stateOverride = null;
    this.activeOperation = 'Idle';
    this.activeRunId = null;
    this.spindle.running = false;
    this.spindle.requestedRpm = 0;
    this.spindle.measuredRpm = 0;
    this.spindle.loadPercent = 0;
    this.sensors.polishingPressureN = 0;
    this.sensors.targetPressureN = 0;
    this.sensors.coolantFlowLpm = 0;
    this.axes.forEach((axis) => {
      axis.servoEnabled = false;
      axis.velocity = 0;
      axis.statusQuality = 'unknown';
      axis.timestamp = nowIso();
    });
    this.safety = {
      overallStatus: 'unknown',
      independentFromOs: true,
      estopHealthy: null,
      guardDoorClosed: null,
      stoActive: null,
      overloadHealthy: null,
      limitChainHealthy: null,
      standardRefs: ['IEC 60204-1', 'ISO 13849-1', 'ISO 12100'],
      activeTripReason: null,
      note: 'Controller disconnected; physical safety inputs are unknown.',
    };
    const status = this.getStatus();
    this.emitTrace('TX', 'DISCONNECT_BUS', '02 00 RELEASE_SERVO', 1);
    this.emit({ type: 'connection.changed', connected: false, adapterId: 'simulation', timestamp: nowIso() });
    this.emit({ type: 'machine.status', status, timestamp: nowIso() });
    return status;
  }

  async pingHeartbeat(): Promise<HeartbeatResult> {
    this.seq += 1;
    if (!this.connected) {
      return {
        ok: false,
        latencyMs: 0,
        seq: this.seq,
        message: 'Controller offline.',
        timestamp: nowIso(),
      };
    }
    if (this.stateOverride === 'COMMUNICATION_LOST') {
      this.emitTrace('TX', `HEARTBEAT #${this.seq}`, '00 FF PING', 1200, false);
      return {
        ok: false,
        latencyMs: 1200,
        seq: this.seq,
        message: 'Watchdog timeout: no heartbeat response from controller.',
        timestamp: nowIso(),
      };
    }
    this.lastHeartbeatMs = Date.now();
    this.emitTrace('TX', `HEARTBEAT #${this.seq}`, '00 01 PING', 1);
    this.emitTrace('RX', `HEARTBEAT_ACK #${this.seq}`, '00 81 PONG_OK', 2);
    return {
      ok: true,
      latencyMs: 2,
      seq: this.seq,
      message: 'Heartbeat OK (simulated 2 ms roundtrip).',
      timestamp: nowIso(),
    };
  }

  async homeAxis(axisId: AxisId): Promise<AxisStatus> {
    this.requireConnected();
    if (this.stateOverride === 'SAFETY_STOP' || this.stateOverride === 'FAULT' || this.stateOverride === 'COMMUNICATION_LOST') {
      throw new Error(`Cannot home ${axisId} while machine is in ${this.stateOverride}.`);
    }
    const axis = this.requireAxis(axisId);
    const cfg = this.axisConfigs.get(axisId)!;
    this.stateOverride = 'REFERENCING';
    this.emit({ type: 'machine.status', status: this.getStatus(), timestamp: nowIso() });
    this.emitTrace('TX', `HOME_AXIS ${axisId}`, `10 01 HOME_${axisId}`, 2);

    await new Promise((resolve) => setTimeout(resolve, 250));

    axis.commandedPosition = 0;
    axis.actualPosition = 0;
    axis.workPosition = round4(0 - axis.workOffset);
    axis.followingError = 0;
    axis.velocity = 0;
    axis.encoderCounts = 0;
    axis.homed = true;
    axis.servoEnabled = true;
    axis.positiveLimit = false;
    axis.negativeLimit = false;
    axis.statusQuality = 'valid';
    axis.timestamp = nowIso();

    this.stateOverride = null;
    this.emitTrace('RX', `HOME_DONE ${axisId} (res ${cfg.encoderResolutionUm}µm)`, `10 81 REF_OK_${axisId}`, 4);
    const out = this.getAxisStatus(axisId);
    this.emit({ type: 'axis.status', axis: out, timestamp: nowIso() });
    this.emit({ type: 'machine.status', status: this.getStatus(), timestamp: nowIso() });
    return out;
  }

  async homeAll(): Promise<AxisStatus[]> {
    this.requireConnected();
    const enabledAxes = [...this.axisConfigs.values()].filter((c) => c.enabled).map((c) => c.axis);
    const results: AxisStatus[] = [];
    for (const axisId of enabledAxes) {
      results.push(await this.homeAxis(axisId));
    }
    return results;
  }

  async setWorkZero(axisId: AxisId, offset?: number): Promise<AxisStatus> {
    this.requireConnected();
    const axis = this.requireAxis(axisId);
    if (!axis.homed) throw new Error(`Reference ${axisId} axis before setting work zero.`);
    axis.workOffset = round4(offset ?? axis.actualPosition ?? 0);
    axis.workPosition = round4((axis.actualPosition ?? 0) - axis.workOffset);
    axis.timestamp = nowIso();
    this.emitTrace('TX', `SET_WCO ${axisId}=${axis.workOffset}`, `12 01 G92_${axisId}`, 2);
    const out = this.getAxisStatus(axisId);
    this.emit({ type: 'axis.status', axis: out, timestamp: nowIso() });
    return out;
  }

  async clearWorkZero(axisId: AxisId): Promise<AxisStatus> {
    this.requireConnected();
    const axis = this.requireAxis(axisId);
    axis.workOffset = 0;
    axis.workPosition = axis.actualPosition;
    axis.timestamp = nowIso();
    this.emitTrace('TX', `CLEAR_WCO ${axisId}`, `12 00 G92_RST_${axisId}`, 2);
    const out = this.getAxisStatus(axisId);
    this.emit({ type: 'axis.status', axis: out, timestamp: nowIso() });
    return out;
  }

  jog(axisId: AxisId, direction: -1 | 1, distance: number, speedMmS?: number): AxisStatus;
  jog(request: JogRequest): AxisStatus;
  jog(arg1: AxisId | JogRequest, direction?: -1 | 1, distance?: number, speedMmS?: number): AxisStatus {
    const request: JogRequest =
      typeof arg1 === 'string'
        ? { axis: arg1, direction: direction!, distance: distance!, speedMmS }
        : arg1;

    const axis = this.requireAxis(request.axis);
    const cfg = this.axisConfigs.get(request.axis);
    this.validator.validateJog(
      request,
      this.getStatus(),
      axis,
      cfg,
      this.getCapabilities(),
      this.getSafetyStatus(),
    );

    const nextPosition = round4((axis.actualPosition ?? 0) + request.direction * request.distance);
    axis.commandedPosition = nextPosition;
    axis.actualPosition = nextPosition;
    axis.workPosition = round4(nextPosition - axis.workOffset);
    axis.followingError = 0;
    axis.velocity = 0;
    axis.encoderCounts = Math.round((nextPosition * 1000) / (cfg?.encoderResolutionUm ?? 0.1));
    axis.servoEnabled = true;
    axis.positiveLimit = cfg ? nextPosition >= cfg.travelMax : false;
    axis.negativeLimit = cfg ? nextPosition <= cfg.travelMin : false;
    axis.statusQuality = 'valid';
    axis.timestamp = nowIso();

    this.emitTrace(
      'TX',
      `JOG ${request.axis} ${request.direction > 0 ? '+' : '-'}${request.distance}${axis.unit}`,
      `20 01 MOVE_${request.axis} -> ${nextPosition}`,
      3,
    );
    const out = this.getAxisStatus(request.axis);
    this.emit({ type: 'axis.status', axis: out, timestamp: nowIso() });
    return out;
  }

  stopAxis(axisId: AxisId): AxisStatus {
    this.requireConnected();
    const axis = this.requireAxis(axisId);
    axis.velocity = 0;
    axis.commandedPosition = axis.actualPosition;
    axis.followingError = 0;
    axis.timestamp = nowIso();
    this.emitTrace('TX', `STOP_AXIS ${axisId}`, `2F 01 STOP_${axisId}`, 1);
    const out = this.getAxisStatus(axisId);
    this.emit({ type: 'axis.status', axis: out, timestamp: nowIso() });
    return out;
  }

  async controlledStop(): Promise<MachineStatus> {
    this.requireConnected();
    this.stopProgramTimer();
    this.axes.forEach((axis) => {
      axis.velocity = 0;
      axis.commandedPosition = axis.actualPosition;
      axis.followingError = 0;
      axis.timestamp = nowIso();
    });
    this.spindle.running = false;
    this.spindle.requestedRpm = 0;
    this.spindle.measuredRpm = 0;
    this.spindle.loadPercent = 0;
    this.sensors.polishingPressureN = 0;
    this.sensors.targetPressureN = 0;
    this.activeOperation = 'Idle';
    this.stateOverride = null;
    this.emitTrace('TX', 'CONTROLLED_STOP_ALL', 'FF 02 CTRL_STOP', 2);
    const status = this.getStatus();
    this.emit({ type: 'spindle.status', spindle: this.getSpindleStatus(), timestamp: nowIso() });
    this.emit({ type: 'machine.status', status, timestamp: nowIso() });
    return status;
  }

  async startSpindle(targetRpm: number, direction: 'CW' | 'CCW'): Promise<SpindleStatus> {
    this.validator.validateSpindleCommand(targetRpm, this.getStatus(), this.safety);
    this.spindle = {
      ...this.spindle,
      requestedRpm: Math.round(targetRpm),
      measuredRpm: Math.round(targetRpm * 0.996),
      direction,
      running: true,
      loadPercent: round2(12 + (targetRpm / 24000) * 28),
      overloadTripped: false,
      lockedByTestRig: false,
      timestamp: nowIso(),
    };
    this.sensors.coolantFlowLpm = 1.8;
    this.sensors.vibrationMmS = round2(0.18 + (targetRpm / 24000) * 0.45);
    this.sensors.spindleTempC = round2(Math.min(48, this.sensors.spindleTempC + 2.4));
    this.emitTrace('TX', `SPINDLE_ON ${targetRpm} RPM ${direction}`, `30 01 SPINDLE_${targetRpm}`, 2);
    this.emit({ type: 'spindle.status', spindle: this.getSpindleStatus(), timestamp: nowIso() });
    this.emit({ type: 'sensors.telemetry', sensors: this.getSensorTelemetry(), timestamp: nowIso() });
    return this.getSpindleStatus();
  }

  async stopSpindle(): Promise<SpindleStatus> {
    this.requireConnected();
    this.spindle = {
      ...this.spindle,
      requestedRpm: 0,
      measuredRpm: 0,
      running: false,
      loadPercent: 0,
      timestamp: nowIso(),
    };
    this.sensors.coolantFlowLpm = 0;
    this.sensors.vibrationMmS = 0.08;
    this.emitTrace('TX', 'SPINDLE_OFF', '30 00 SPINDLE_STOP', 2);
    this.emit({ type: 'spindle.status', spindle: this.getSpindleStatus(), timestamp: nowIso() });
    return this.getSpindleStatus();
  }

  async setPolishingPressure(targetNewtons: number): Promise<SensorTelemetry> {
    this.requireConnected();
    if (this.testRigMode && targetNewtons > 0) {
      throw new Error('Polishing pressure force is locked in Test-Rig mode.');
    }
    if (!Number.isFinite(targetNewtons) || targetNewtons < 0 || targetNewtons > 50) {
      throw new Error('Polishing pressure must be between 0 and 50 N.');
    }
    this.sensors.targetPressureN = round2(targetNewtons);
    this.sensors.polishingPressureN = round2(targetNewtons === 0 ? 0 : targetNewtons * 0.99);
    this.sensors.timestamp = nowIso();
    this.emitTrace('TX', `SET_FORCE ${targetNewtons} N`, `34 01 FORCE_${targetNewtons}`, 2);
    this.emit({ type: 'sensors.telemetry', sensors: this.getSensorTelemetry(), timestamp: nowIso() });
    return this.getSensorTelemetry();
  }

  async validateProgram(program: MachineProgram): Promise<ProgramValidationResult> {
    return this.validator.validateProgram(
      program,
      this.getAxisConfigurations(),
      this.getCapabilities(),
    );
  }

  async loadProgram(program: MachineProgram): Promise<CommandResult> {
    this.requireConnected();
    const validation = await this.validateProgram(program);
    if (!validation.valid) {
      throw new Error(`Program validation failed: ${validation.notes.join(' ')}`);
    }
    this.loadedProgram = program;
    this.programStepIndex = 0;
    this.emitTrace('TX', `LOAD_PROG ${program.name} [${program.programHash}]`, `40 01 PROG_LOAD_${program.waypoints.length}`, 5);
    return {
      ok: true,
      commandId: randomUUID(),
      message: `Program ${program.name} validated and loaded (${program.waypoints.length} steps).`,
      timestamp: nowIso(),
    };
  }

  async startProgram(programId: string): Promise<CommandResult> {
    this.requireConnected();
    const status = this.getStatus();
    if (status.state !== 'READY') {
      throw new Error(`Machine must be READY (all enabled axes referenced) before automatic execution. Current state: ${status.state}.`);
    }
    if (!this.loadedProgram || this.loadedProgram.id !== programId) {
      throw new Error('Program must be loaded and validated before execution.');
    }
    if (this.safety.overallStatus === 'tripped_simulated') {
      throw new Error('Safety interlock tripped; execution blocked.');
    }

    this.programStepIndex = 0;
    this.activeRunId = randomUUID();
    this.activeOperation = this.loadedProgram.operationType;
    this.stateOverride = 'RUNNING';
    this.emitTrace('TX', `START_PROG ${this.loadedProgram.name}`, '41 01 CYCLE_START', 3);
    this.emit({ type: 'machine.status', status: this.getStatus(), timestamp: nowIso() });

    this.startProgramTimer();
    return {
      ok: true,
      commandId: randomUUID(),
      message: `Automatic ${this.loadedProgram.operationType.toLowerCase()} execution started in ${this.testRigMode ? 'Test-Rig dry run' : 'Simulation'} mode.`,
      timestamp: nowIso(),
    };
  }

  async holdProgram(): Promise<CommandResult> {
    this.requireConnected();
    if (this.stateOverride !== 'RUNNING') {
      throw new Error('No active program is currently running.');
    }
    this.stopProgramTimer();
    this.stateOverride = 'HELD';
    this.axes.forEach((a) => {
      a.velocity = 0;
    });
    this.emitTrace('TX', 'FEED_HOLD', '42 01 HOLD', 2);
    this.emit({ type: 'machine.status', status: this.getStatus(), timestamp: nowIso() });
    return { ok: true, commandId: randomUUID(), message: 'Program placed in FEED HOLD.', timestamp: nowIso() };
  }

  async resumeProgram(): Promise<CommandResult> {
    this.requireConnected();
    if (this.stateOverride !== 'HELD' || !this.loadedProgram) {
      throw new Error('Program is not in HELD state.');
    }
    this.stateOverride = 'RUNNING';
    this.emitTrace('TX', 'CYCLE_RESUME', '43 01 RESUME', 2);
    this.emit({ type: 'machine.status', status: this.getStatus(), timestamp: nowIso() });
    this.startProgramTimer();
    return { ok: true, commandId: randomUUID(), message: 'Program execution resumed.', timestamp: nowIso() };
  }

  async abortProgram(): Promise<CommandResult> {
    this.requireConnected();
    this.stopProgramTimer();
    this.stateOverride = null;
    this.activeOperation = 'Idle';
    this.activeRunId = null;
    this.spindle.running = false;
    this.spindle.requestedRpm = 0;
    this.spindle.measuredRpm = 0;
    this.spindle.loadPercent = 0;
    this.sensors.polishingPressureN = 0;
    this.sensors.targetPressureN = 0;
    this.axes.forEach((a) => {
      a.velocity = 0;
      a.commandedPosition = a.actualPosition;
    });
    this.emitTrace('TX', 'PROGRAM_ABORT', '4F 01 ABORT_SAFE', 2);
    this.emit({ type: 'spindle.status', spindle: this.getSpindleStatus(), timestamp: nowIso() });
    this.emit({ type: 'machine.status', status: this.getStatus(), timestamp: nowIso() });
    return { ok: true, commandId: randomUUID(), message: 'Program aborted and axes brought to controlled stop.', timestamp: nowIso() };
  }

  async injectFaultScenario(scenario: FaultScenarioId): Promise<MachineStatus> {
    this.requireConnected();
    this.stopProgramTimer();
    this.spindle.running = false;
    this.spindle.requestedRpm = 0;
    this.spindle.measuredRpm = 0;
    this.spindle.loadPercent = 0;
    this.sensors.polishingPressureN = 0;
    this.sensors.targetPressureN = 0;
    this.activeOperation = 'Idle';

    const ts = nowIso();
    switch (scenario) {
      case 'ESTOP_TRIP':
        this.stateOverride = 'SAFETY_STOP';
        this.safety = {
          ...this.safety,
          overallStatus: 'tripped_simulated',
          estopHealthy: false,
          stoActive: true,
          activeTripReason: 'Simulated physical E-stop circuit open (STO active)',
        };
        this.axes.forEach((a) => {
          a.servoEnabled = false;
          a.velocity = 0;
        });
        this.emitAlarm('SAF-101', 'Critical', 'Safety', 'SafetyPLC-Sim', 'Simulated Emergency Stop pressed; Safe Torque Off (STO) engaged.', 'Inspect enclosure and E-stop pushbutton, reset safety relay physically, then verify machine state.', 'SAFETY_STOP');
        break;
      case 'DOOR_OPEN':
        this.stateOverride = 'SAFETY_STOP';
        this.safety = {
          ...this.safety,
          overallStatus: 'tripped_simulated',
          guardDoorClosed: false,
          stoActive: true,
          activeTripReason: 'Guard door interlock open during motion readiness',
        };
        this.axes.forEach((a) => {
          a.servoEnabled = false;
          a.velocity = 0;
        });
        this.emitAlarm('SAF-104', 'Critical', 'Safety', 'GuardInterlock-Sim', 'Enclosure guard door interlock opened; drives placed in STO.', 'Close and latch enclosure guard door, perform independent safety reset, and re-home axes.', 'SAFETY_STOP');
        break;
      case 'FOLLOWING_ERROR': {
        this.stateOverride = 'FAULT';
        const xAxis = this.axes.get('X')!;
        xAxis.followingError = 0.042;
        xAxis.servoEnabled = false;
        this.emitAlarm('SRV-201', 'Critical', 'Following error', 'ServoDrive-X', 'X-axis following error (42.0 µm) exceeded limit (15.0 µm).', 'Inspect mechanical binding, linear scale coupling, and drive gain before recovery.', 'FAULT');
        break;
      }
      case 'LIMIT_TRIP': {
        this.stateOverride = 'FAULT';
        const zAxis = this.axes.get('Z')!;
        zAxis.positiveLimit = true;
        zAxis.servoEnabled = false;
        this.safety.limitChainHealthy = false;
        this.emitAlarm('LIM-302', 'Critical', 'Limit', 'LimitSwitch-Z+', 'Z-axis positive hardware overtravel limit switch activated.', 'Verify tool clearance visually, clear overtravel condition, and re-reference axes.', 'FAULT');
        break;
      }
      case 'COMM_LOSS':
        this.stateOverride = 'COMMUNICATION_LOST';
        this.axes.forEach((a) => {
          a.statusQuality = 'unknown';
          a.velocity = 0;
        });
        this.emitAlarm('COM-404', 'Critical', 'Communication', 'Watchdog', 'Controller communication watchdog expired; live feedback marked unknown/stale.', 'Check Ethernet/EtherCAT cable and controller power; reconnect and verify physical state before resuming.', 'COMMUNICATION_LOST');
        break;
      case 'SPINDLE_OVERLOAD':
        this.stateOverride = 'FAULT';
        this.spindle.overloadTripped = true;
        this.sensors.spindleTempC = 64.5;
        this.emitAlarm('SPN-501', 'Critical', 'Spindle', 'SpindleDrive', 'Spindle overload & elevated thermal load detected (64.5 °C).', 'Check coolant flow, diamond cutting load, and scaife wheel balance before restarting.', 'FAULT');
        break;
    }

    this.emitTrace('RX', `FAULT_INJECTED ${scenario}`, `EE FF ${scenario}`, 1, false);
    const status = this.getStatus();
    this.emit({ type: 'spindle.status', spindle: this.getSpindleStatus(), timestamp: ts });
    this.emit({ type: 'sensors.telemetry', sensors: this.getSensorTelemetry(), timestamp: ts });
    this.emit({ type: 'machine.status', status, timestamp: ts });
    return status;
  }

  async recoverFault(checklistConfirmed: boolean): Promise<MachineStatus> {
    this.requireConnected();
    if (!checklistConfirmed) {
      throw new Error('Operator recovery checklist must be confirmed before clearing simulated fault state (Policy §13.1).');
    }
    this.stateOverride = null;
    this.activeOperation = 'Idle';
    this.activeRunId = null;
    this.spindle.overloadTripped = false;
    this.sensors.spindleTempC = 25.0;
    this.safety = {
      ...this.safety,
      overallStatus: 'healthy_simulated',
      estopHealthy: true,
      guardDoorClosed: true,
      stoActive: false,
      overloadHealthy: true,
      limitChainHealthy: true,
      activeTripReason: null,
    };
    this.axes.forEach((axis) => {
      axis.homed = false;
      axis.servoEnabled = false;
      axis.followingError = 0;
      axis.positiveLimit = false;
      axis.negativeLimit = false;
      axis.statusQuality = 'valid';
      axis.timestamp = nowIso();
    });
    this.emitTrace('TX', 'RECOVERY_CHECKLIST_CONFIRMED', '05 01 RECOVER_TO_UNHOMED', 3);
    const status = this.getStatus();
    this.emit({ type: 'machine.status', status, timestamp: nowIso() });
    return status;
  }

  async runAxisAccuracyCheck(axisId: AxisId): Promise<CalibrationTestPoint[]> {
    this.requireConnected();
    const axis = this.requireAxis(axisId);
    const cfg = this.axisConfigs.get(axisId)!;
    if (!axis.homed) {
      throw new Error(`Reference axis ${axisId} before running accuracy verification.`);
    }
    const span = axis.unit === 'deg' ? [-90, -45, 0, 45, 90] : [-40, -20, 0, 20, 40];
    const points: CalibrationTestPoint[] = span.map((target, idx) => {
      const thermalDriftMm = ((this.sensors.ambientTempC - 20) * 0.0004);
      const residualErrMm = ((idx % 2 === 0 ? 1 : -1) * 0.0012) + thermalDriftMm;
      const forwardActual = round4(target + residualErrMm);
      const uncompensatedBacklashMm = Math.max(0.0005, cfg.backlashCompMm * 0.45);
      const reverseActual = round4(forwardActual - uncompensatedBacklashMm);
      return {
        targetPosition: target,
        forwardActual,
        reverseActual,
        encoderCounts: Math.round((forwardActual * 1000) / cfg.encoderResolutionUm),
        errorUm: round2(Math.abs(forwardActual - target) * 1000),
        backlashUm: round2(Math.abs(forwardActual - reverseActual) * 1000),
      };
    });
    this.emitTrace('RX', `ACCURACY_SCAN ${axisId} (${points.length} pts)`, `55 81 METROLOGY_${axisId}`, 14);
    return points;
  }

  subscribe(listener: (event: ControllerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private startProgramTimer() {
    this.stopProgramTimer();
    this.programTimer = setInterval(() => {
      if (!this.loadedProgram || this.stateOverride !== 'RUNNING') return;
      const waypoints = this.loadedProgram.waypoints;
      if (this.programStepIndex >= waypoints.length) {
        this.completeProgram();
        return;
      }
      const wp = waypoints[this.programStepIndex];
      this.programStepIndex += 1;
      const ts = nowIso();

      const updateAxis = (id: AxisId, target: number) => {
        const axis = this.axes.get(id);
        const cfg = this.axisConfigs.get(id);
        if (!axis || !cfg || !cfg.enabled) return;
        const delta = target - (axis.actualPosition ?? 0);
        const err = round4(Math.min(0.004, Math.abs(delta) * 0.0002));
        axis.commandedPosition = round4(target);
        axis.actualPosition = round4(target - err * 0.5);
        axis.workPosition = round4(axis.actualPosition - axis.workOffset);
        axis.followingError = err;
        axis.velocity = round2(wp.feedRateMmMin / 60);
        axis.encoderCounts = Math.round((axis.actualPosition * 1000) / cfg.encoderResolutionUm);
        axis.timestamp = ts;
        this.emit({ type: 'axis.status', axis: this.getAxisStatus(id), timestamp: ts });
      };

      updateAxis('X', wp.x);
      updateAxis('Y', wp.y);
      updateAxis('Z', wp.z);
      if (this.rotaryAxisEnabled) updateAxis('A', wp.a);

      if (!this.testRigMode && wp.spindleRpm > 0) {
        this.spindle.running = true;
        this.spindle.requestedRpm = wp.spindleRpm;
        this.spindle.measuredRpm = Math.round(wp.spindleRpm * (0.994 + (this.programStepIndex % 3) * 0.002));
        this.spindle.loadPercent = round2(18 + (wp.pressureN / 50) * 35);
        this.spindle.timestamp = ts;
        this.sensors.coolantFlowLpm = 2.1;
        this.sensors.targetPressureN = wp.pressureN;
        this.sensors.polishingPressureN = round2(wp.pressureN > 0 ? wp.pressureN * 0.992 : 0);
        this.sensors.spindleTempC = round2(Math.min(46, 26 + this.programStepIndex * 0.35));
        this.sensors.vibrationMmS = round2(0.24 + (wp.spindleRpm / 24000) * 0.35);
        this.sensors.timestamp = ts;
      }

      const progress = Math.min(100, Math.round((this.programStepIndex / waypoints.length) * 100));
      this.emit({
        type: 'program.progress',
        programId: this.loadedProgram.id,
        progress,
        step: wp.step,
        timestamp: ts,
      });
      this.emit({ type: 'spindle.status', spindle: this.getSpindleStatus(), timestamp: ts });
      this.emit({ type: 'sensors.telemetry', sensors: this.getSensorTelemetry(), timestamp: ts });

      if (this.programStepIndex >= waypoints.length) {
        this.completeProgram();
      }
    }, 650);
  }

  private completeProgram() {
    this.stopProgramTimer();
    const prog = this.loadedProgram;
    this.stateOverride = null;
    this.activeOperation = 'Idle';
    this.spindle.running = false;
    this.spindle.requestedRpm = 0;
    this.spindle.measuredRpm = 0;
    this.spindle.loadPercent = 0;
    this.sensors.polishingPressureN = 0;
    this.sensors.targetPressureN = 0;
    this.sensors.coolantFlowLpm = 0;
    this.axes.forEach((a) => {
      a.velocity = 0;
      a.followingError = 0;
      a.commandedPosition = a.actualPosition;
    });
    const ts = nowIso();
    this.emit({ type: 'spindle.status', spindle: this.getSpindleStatus(), timestamp: ts });
    this.emit({ type: 'sensors.telemetry', sensors: this.getSensorTelemetry(), timestamp: ts });
    this.emit({ type: 'machine.status', status: this.getStatus(), timestamp: ts });
    if (prog) {
      this.emitTrace('RX', `PROG_DONE ${prog.name}`, '4F 80 CYCLE_COMPLETE', 3);
      this.emit({
        type: 'program.completed',
        programId: prog.id,
        result: `${prog.operationType} sequence completed (${prog.waypoints.length} steps).`,
        timestamp: ts,
      });
    }
    this.activeRunId = null;
  }

  private stopProgramTimer() {
    if (this.programTimer) {
      clearInterval(this.programTimer);
      this.programTimer = null;
    }
  }

  private startTelemetryTicker() {
    this.stopTelemetryTicker();
    this.telemetryTimer = setInterval(() => {
      if (!this.connected || this.stateOverride === 'COMMUNICATION_LOST') return;
      this.lastHeartbeatMs = Date.now();
      this.sensors.ambientTempC = round2(21.8 + Math.sin(Date.now() / 15000) * 0.2);
      this.sensors.driveTempC = round2(28.5 + (this.spindle.running ? 3.2 : 0));
      this.sensors.timestamp = nowIso();
    }, 2000);
  }

  private stopTelemetryTicker() {
    if (this.telemetryTimer) {
      clearInterval(this.telemetryTimer);
      this.telemetryTimer = null;
    }
  }

  private emit(event: ControllerEvent) {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // Keep controller state loop resilient if a listener throws.
      }
    }
  }

  private emitTrace(
    direction: 'TX' | 'RX',
    summary: string,
    frameHexOrText: string,
    latencyMs: number,
    ok = true,
  ) {
    this.emit({
      type: 'protocol.trace',
      direction,
      summary,
      frameHexOrText,
      latencyMs,
      ok,
      timestamp: nowIso(),
    });
  }

  private emitAlarm(
    eventCode: string,
    severity: 'Info' | 'Warning' | 'Critical',
    category: Extract<ControllerEvent, { type: 'alarm.raised' }>['category'],
    source: string,
    message: string,
    recommendedAction: string,
    machineState: MachineState,
  ) {
    this.emit({
      type: 'alarm.raised',
      eventCode,
      severity,
      category,
      source,
      message,
      recommendedAction,
      machineState,
      timestamp: nowIso(),
    });
  }

  private requireConnected() {
    if (!this.connected) throw new Error('Connect to the simulation before using axis controls.');
  }

  private requireAxis(axisId: AxisId) {
    const axis = this.axes.get(axisId);
    if (!axis) throw new Error(`Axis ${axisId} is not available in this simulation.`);
    return axis;
  }
}
