import { randomUUID } from 'node:crypto';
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
  MachineStatus,
  ProtocolMessageTrace,
  SafetySystemStatus,
  SensorTelemetry,
  SpindleStatus,
  TelemetrySample,
} from '../../../shared/contracts';
import type { ControllerEvent, MotionController } from '../contracts/MotionController';
import { MockMotionController } from '../adapters/MockMotionController';
import { CONTROLLER_ADAPTER_CATALOG, IndustrialProtocolAdapter } from '../adapters/IndustrialAdapters';

const MAX_TRACE = 40;
const MAX_TELEMETRY = 60;

export class HardwareGateway {
  private controller: MotionController;
  private unsubscribeController: (() => void) | null = null;
  private traceSeq = 0;
  private readonly traceBuffer: ProtocolMessageTrace[] = [];
  private readonly telemetryHistory: TelemetrySample[] = [];
  private readonly eventListeners = new Set<(event: ControllerEvent) => void>();

  constructor(initialController?: MotionController) {
    this.controller = initialController ?? new MockMotionController();
    this.bindControllerEvents();
  }

  getAdapterId(): ControllerAdapterId {
    return this.controller.adapterId;
  }

  async selectAdapter(adapterId: ControllerAdapterId, endpoint?: string) {
    if (this.controller.adapterId === adapterId) {
      if (endpoint && this.controller instanceof IndustrialProtocolAdapter) {
        this.controller.setEndpoint(endpoint);
      }
      return;
    }
    await Promise.resolve(this.controller.disconnect()).catch(() => undefined);
    this.unsubscribeController?.();

    const configs = this.controller.getAxisConfigurations();
    const status = this.controller.getMachineStatus();

    if (adapterId === 'simulation') {
      this.controller = new MockMotionController();
    } else {
      const desc = CONTROLLER_ADAPTER_CATALOG.find((item) => item.adapterId === adapterId);
      this.controller = new IndustrialProtocolAdapter(
        adapterId,
        endpoint?.trim() || desc?.defaultEndpoint || '127.0.0.1:502',
      );
    }

    configs.forEach((cfg) => this.controller.setAxisConfiguration(cfg));
    this.controller.setTestRigMode(status.testRigMode);
    this.controller.setRotaryAxisEnabled(status.rotaryAxisEnabled);
    this.bindControllerEvents();
  }

  async connect(config?: Partial<ControllerConfig>): Promise<MachineStatus> {
    if (config?.adapterId) {
      await this.selectAdapter(config.adapterId, config.endpoint);
    } else if (config?.endpoint && this.controller instanceof IndustrialProtocolAdapter) {
      this.controller.setEndpoint(config.endpoint);
    }
    await this.controller.connect(config);
    this.recordTelemetrySample();
    return this.controller.getMachineStatus();
  }

  async disconnect(): Promise<MachineStatus> {
    await this.controller.disconnect();
    return this.controller.getMachineStatus();
  }

  pingHeartbeat() {
    return this.controller.pingHeartbeat();
  }

  getCapabilities(): ControllerCapabilities {
    return this.controller.getCapabilities();
  }

  getMachineStatus(): MachineStatus {
    return this.controller.getMachineStatus();
  }

  getAxes(): AxisStatus[] {
    return this.controller.getAxes();
  }

  getAxisConfigurations(): AxisConfiguration[] {
    return this.controller.getAxisConfigurations();
  }

  setAxisConfiguration(config: AxisConfiguration): AxisConfiguration {
    return this.controller.setAxisConfiguration(config);
  }

  setTestRigMode(enabled: boolean): MachineStatus {
    return this.controller.setTestRigMode(enabled);
  }

  setRotaryAxisEnabled(enabled: boolean): MachineStatus {
    return this.controller.setRotaryAxisEnabled(enabled);
  }

  getSpindleStatus(): SpindleStatus {
    return this.controller.getSpindleStatus();
  }

  getSensorTelemetry(): SensorTelemetry {
    return this.controller.getSensorTelemetry();
  }

  getSafetyStatus(): SafetySystemStatus {
    return this.controller.getSafetyStatus();
  }

  getProtocolTrace(): ProtocolMessageTrace[] {
    return [...this.traceBuffer];
  }

  getTelemetryHistory(): TelemetrySample[] {
    return [...this.telemetryHistory];
  }

  homeAxis(axis: AxisId) {
    return this.controller.homeAxis(axis);
  }

  homeAll() {
    return this.controller.homeAll();
  }

  setWorkZero(axis: AxisId, offset?: number) {
    return this.controller.setWorkZero(axis, offset);
  }

  clearWorkZero(axis: AxisId) {
    return this.controller.clearWorkZero(axis);
  }

  async jog(axis: AxisId, direction: -1 | 1, distance: number, speedMmS?: number) {
    const res = await this.controller.jog({
      requestId: randomUUID(),
      axis,
      direction,
      distance,
      speedMmS,
    });
    this.recordTelemetrySample();
    return res;
  }

  stopAxis(axis: AxisId) {
    return this.controller.stopAxis(axis);
  }

  controlledStop() {
    return this.controller.controlledStop();
  }

  async startSpindle(targetRpm: number, direction: 'CW' | 'CCW') {
    const res = await this.controller.startSpindle(targetRpm, direction);
    this.recordTelemetrySample();
    return res;
  }

  async stopSpindle() {
    const res = await this.controller.stopSpindle();
    this.recordTelemetrySample();
    return res;
  }

  async setPolishingPressure(targetNewtons: number) {
    const res = await this.controller.setPolishingPressure(targetNewtons);
    this.recordTelemetrySample();
    return res;
  }

  validateProgram(program: MachineProgram) {
    return this.controller.validateProgram(program);
  }

  async executeProgram(program: MachineProgram) {
    await this.controller.loadProgram(program);
    return this.controller.startProgram(program.id);
  }

  holdProgram() {
    return this.controller.holdProgram();
  }

  resumeProgram() {
    return this.controller.resumeProgram();
  }

  abortProgram() {
    return this.controller.abortProgram();
  }

  injectFaultScenario(scenario: FaultScenarioId) {
    return this.controller.injectFaultScenario(scenario);
  }

  recoverFault(checklistConfirmed: boolean) {
    return this.controller.recoverFault(checklistConfirmed);
  }

  runAxisAccuracyCheck(axis: AxisId): Promise<CalibrationTestPoint[]> {
    return this.controller.runAxisAccuracyCheck(axis);
  }

  subscribe(listener: (event: ControllerEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  private bindControllerEvents() {
    this.unsubscribeController = this.controller.subscribe((event) => {
      if (event.type === 'protocol.trace') {
        this.traceSeq += 1;
        this.traceBuffer.unshift({
          id: randomUUID(),
          seq: this.traceSeq,
          direction: event.direction,
          adapterId: this.controller.adapterId,
          transport: this.controller.getCapabilities().transport,
          summary: event.summary,
          frameHexOrText: event.frameHexOrText,
          latencyMs: event.latencyMs,
          ok: event.ok,
          timestamp: event.timestamp,
        });
        if (this.traceBuffer.length > MAX_TRACE) {
          this.traceBuffer.length = MAX_TRACE;
        }
      } else if (event.type === 'sensors.telemetry' || event.type === 'program.progress') {
        this.recordTelemetrySample();
      }
      for (const listener of this.eventListeners) {
        listener(event);
      }
    });
  }

  private recordTelemetrySample() {
    const spindle = this.controller.getSpindleStatus();
    const sensors = this.controller.getSensorTelemetry();
    const axes = this.controller.getAxes();
    const maxErrUm = axes.reduce((max, a) => {
      const errUm = Math.abs(a.followingError ?? 0) * 1000;
      return Math.max(max, errUm);
    }, 0);

    this.telemetryHistory.push({
      timestamp: new Date().toISOString(),
      spindleRpm: spindle.measuredRpm,
      pressureN: sensors.polishingPressureN,
      tempC: sensors.spindleTempC,
      vibrationMmS: sensors.vibrationMmS,
      maxFollowingErrorUm: Math.round(maxErrUm * 100) / 100,
    });
    if (this.telemetryHistory.length > MAX_TELEMETRY) {
      this.telemetryHistory.shift();
    }
  }
}
