import { Socket } from 'node:net';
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
import { MockMotionController } from './MockMotionController';

const nowIso = () => new Date().toISOString();

export interface AdapterDescriptor {
  adapterId: ControllerAdapterId;
  name: string;
  transport: string;
  recommendedTier: string;
  defaultEndpoint: string;
  productionApproved: boolean;
  notes: string;
}

export const CONTROLLER_ADAPTER_CATALOG: AdapterDescriptor[] = [
  {
    adapterId: 'simulation',
    name: 'ZYVORA Virtual Simulation Controller',
    transport: 'In-process deterministic simulation',
    recommendedTier: 'Development & Dry-Run',
    defaultEndpoint: 'virtual://local-sim',
    productionApproved: false,
    notes: 'Full closed-loop simulation, test-rig mode, fault injection, and 3D preview.',
  },
  {
    adapterId: 'ethercat',
    name: 'Industrial EtherCAT Motion Controller',
    transport: 'EtherCAT Distributed Clocks (1000 Hz)',
    recommendedTier: 'Option A · Production Recommended',
    defaultEndpoint: 'ethercat://nic0:master0',
    productionApproved: false,
    notes: 'Requires vendor EtherCAT master SDK/NIC binding and commissioned ESI topology.',
  },
  {
    adapterId: 'modbus-tcp',
    name: 'Modbus TCP Industrial PLC Gateway',
    transport: 'TCP/IP Port 502 (FC03/FC06/FC16)',
    recommendedTier: 'Supervisory PLC / Auxiliary I/O',
    defaultEndpoint: '192.168.10.50:502',
    productionApproved: false,
    notes: 'Builds and sends real Modbus TCP frames for read-only PLC register polling.',
  },
  {
    adapterId: 'serial-grbl',
    name: 'Arduino / GRBL USB-Serial Adapter',
    transport: 'USB Virtual COM / 115200 baud',
    recommendedTier: 'Option B · Experimental Prototype Only',
    defaultEndpoint: 'COM3',
    productionApproved: false,
    notes: 'For low-cost benchtop experiments only; not recommended for production diamond machinery.',
  },
  {
    adapterId: 'canopen',
    name: 'CAN / CANopen CiA 402 Servo Bus',
    transport: 'CAN 2.0B / CANopen 1 Mbps',
    recommendedTier: 'Drive Bus Option',
    defaultEndpoint: 'can0@1000000',
    productionApproved: false,
    notes: 'Supports CiA 402 statusword/controlword mapping when CAN interface hardware is attached.',
  },
  {
    adapterId: 'vendor-ethernet',
    name: 'Vendor Industrial Ethernet API',
    transport: 'TCP/IP Vendor Motion Gateway',
    recommendedTier: 'Turnkey Controller SDK',
    defaultEndpoint: '192.168.10.20:9000',
    productionApproved: false,
    notes: 'Connects over TCP socket to an industrial motion controller gateway endpoint.',
  },
];

export function buildModbusReadHoldingRegistersFrame(transactionId: number, unitId: number, startAddr: number, quantity: number): Buffer {
  const buf = Buffer.alloc(12);
  buf.writeUInt16BE(transactionId & 0xffff, 0);
  buf.writeUInt16BE(0, 2);
  buf.writeUInt16BE(6, 4);
  buf.writeUInt8(unitId & 0xff, 6);
  buf.writeUInt8(3, 7); // FC03
  buf.writeUInt16BE(startAddr & 0xffff, 8);
  buf.writeUInt16BE(quantity & 0xffff, 10);
  return buf;
}

export function buildGrblStatusPollFrame(): string {
  return '?';
}

export function buildGrblJogFrame(axis: AxisId, direction: -1 | 1, distance: number, feedRateMmMin = 600): string {
  const signed = (direction * distance).toFixed(4);
  return `$J=G91 G21 ${axis}${signed} F${Math.round(feedRateMmMin)}`;
}

async function probeTcpEndpoint(host: string, port: number, payload: Buffer, timeoutMs = 900): Promise<{ ok: boolean; responseHex: string; latencyMs: number; error?: string }> {
  const start = Date.now();
  return new Promise((resolve) => {
    const socket = new Socket();
    let settled = false;
    const finish = (res: { ok: boolean; responseHex: string; latencyMs: number; error?: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(res);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      socket.write(payload);
    });
    socket.once('data', (chunk) => {
      finish({
        ok: true,
        responseHex: chunk.toString('hex').match(/.{1,2}/g)?.join(' ') ?? '',
        latencyMs: Date.now() - start,
      });
    });
    socket.once('timeout', () => {
      finish({
        ok: false,
        responseHex: '',
        latencyMs: Date.now() - start,
        error: `TCP timeout after ${timeoutMs} ms contacting ${host}:${port}`,
      });
    });
    socket.once('error', (err) => {
      finish({
        ok: false,
        responseHex: '',
        latencyMs: Date.now() - start,
        error: err.message,
      });
    });
    socket.connect(port, host);
  });
}

function parseHostPort(endpoint: string, fallbackHost: string, fallbackPort: number): { host: string; port: number } {
  const trimmed = endpoint.trim();
  const match = /^([^:\s]+):(\d+)$/.exec(trimmed);
  if (match) return { host: match[1], port: Number(match[2]) };
  return { host: trimmed || fallbackHost, port: fallbackPort };
}

/**
 * Shared base adapter for external industrial transports.
 * Safely refuses uncommissioned physical motion while providing real protocol framing,
 * TCP/fieldbus reachability probing, and clean drop-in substitution behind MotionController.
 */
export class IndustrialProtocolAdapter implements MotionController {
  readonly adapterId: ControllerAdapterId;
  private endpoint: string;
  private connected = false;
  private testRigMode = true;
  private rotaryAxisEnabled = false;
  private seq = 0;
  private readonly listeners = new Set<(event: ControllerEvent) => void>();
  private readonly shadowState = new MockMotionController();

  constructor(adapterId: Exclude<ControllerAdapterId, 'simulation'>, defaultEndpoint: string) {
    this.adapterId = adapterId;
    this.endpoint = defaultEndpoint;
    this.shadowState.setTestRigMode(true);
  }

  getCapabilities(): ControllerCapabilities {
    const desc = CONTROLLER_ADAPTER_CATALOG.find((d) => d.adapterId === this.adapterId)!;
    const axes = this.shadowState.getAxisConfigurations().filter((a) => a.enabled).map((a) => a.axis);
    return {
      adapterId: this.adapterId,
      transport: desc.transport,
      coordinatedMultiAxis: this.adapterId === 'ethercat' || this.adapterId === 'vendor-ethernet',
      distributedClock: this.adapterId === 'ethercat',
      supportedAxes: axes,
      spindleControl: false,
      forceFeedback: this.adapterId === 'ethercat',
      maxCommandRateHz: this.adapterId === 'ethercat' ? 1000 : this.adapterId === 'modbus-tcp' ? 20 : 100,
      productionApproved: false,
    };
  }

  async connect(config?: Partial<ControllerConfig>): Promise<ConnectionResult> {
    if (config?.endpoint) this.endpoint = config.endpoint;
    if (config?.rotaryAxisEnabled !== undefined) this.rotaryAxisEnabled = config.rotaryAxisEnabled;

    const ts = nowIso();
    this.seq += 1;

    if (this.adapterId === 'modbus-tcp' || this.adapterId === 'vendor-ethernet') {
      const { host, port } = parseHostPort(
        this.endpoint,
        '127.0.0.1',
        this.adapterId === 'modbus-tcp' ? 502 : 9000,
      );
      const frame =
        this.adapterId === 'modbus-tcp'
          ? buildModbusReadHoldingRegistersFrame(this.seq, config?.unitId ?? 1, 0, 8)
          : Buffer.from(JSON.stringify({ op: 'HELLO', proto: 'ZYVORA-1.0', seq: this.seq }), 'utf8');
      const hex = frame.toString('hex').match(/.{1,2}/g)?.join(' ') ?? '';
      this.emitTrace('TX', `${this.adapterId.toUpperCase()} PROBE ${host}:${port}`, hex, 0, true);
      const res = await probeTcpEndpoint(host, port, frame, 750);
      if (!res.ok) {
        this.emitTrace('RX', `PROBE_FAIL: ${res.error}`, 'NO_RESPONSE', res.latencyMs, false);
        throw new Error(
          `${this.adapterId} hardware controller did not respond at ${host}:${port} (${res.error}). Switch to 'simulation' adapter for offline work.`,
        );
      }
      this.connected = true;
      this.emitTrace('RX', `PROBE_OK ${host}:${port}`, res.responseHex, res.latencyMs, true);
      return {
        connected: true,
        controllerName: `${this.adapterId} (${host}:${port})`,
        firmwareVersion: 'Read-only Gateway',
        transport: this.getCapabilities().transport,
        message: 'Read-only hardware handshake succeeded.',
      };
    }

    if (this.adapterId === 'serial-grbl') {
      const poll = buildGrblStatusPollFrame();
      this.emitTrace('TX', `SERIAL_GRBL OPEN ${this.endpoint} @ ${config?.baudRate ?? 115200}`, poll, 0, false);
      throw new Error(
        `Serial port ${this.endpoint} requires native RS-232/USB-CDC hardware binding and bench commissioning (Option B experimental). Use 'simulation' adapter until hardware is attached.`,
      );
    }

    if (this.adapterId === 'ethercat') {
      this.emitTrace('TX', `ETHERCAT DC MASTER INIT (${this.endpoint})`, '88 A4 LRW_STATE_SAFEOP', 0, false);
      throw new Error(
        `EtherCAT master adapter (${this.endpoint}) requires commissioned vendor EtherCAT master SDK & NIC driver binding. Use 'simulation' adapter for desktop testing.`,
      );
    }

    this.emitTrace('TX', `CANOPEN NMT PRE-OP (${this.endpoint})`, '000#80.00 (CiA 402)', 0, false);
    throw new Error(
      `CANopen adapter (${this.endpoint}) requires physical CAN interface hardware. Use 'simulation' adapter for desktop testing.`,
    );
  }

  async disconnect(): Promise<void> {
    this.connected = false;
    this.emit({ type: 'connection.changed', connected: false, adapterId: this.adapterId, timestamp: nowIso() });
  }

  async pingHeartbeat(): Promise<HeartbeatResult> {
    this.seq += 1;
    return {
      ok: this.connected,
      latencyMs: 0,
      seq: this.seq,
      message: this.connected ? 'Hardware heartbeat OK' : 'Hardware adapter disconnected.',
      timestamp: nowIso(),
    };
  }

  getMachineStatus(): MachineStatus {
    const desc = CONTROLLER_ADAPTER_CATALOG.find((d) => d.adapterId === this.adapterId)!;
    return {
      state: this.connected ? 'CONNECTED_NOT_REFERENCED' : 'OFFLINE',
      connected: this.connected,
      simulation: false,
      adapterId: this.adapterId,
      transport: desc.transport,
      controllerName: desc.name,
      firmwareVersion: this.connected ? 'Hardware Read-Only' : 'Not Connected',
      safetyStatus: 'unknown',
      mode: 'hardware_read_only',
      testRigMode: this.testRigMode,
      rotaryAxisEnabled: this.rotaryAxisEnabled,
      heartbeatAgeMs: 0,
      heartbeatHealthy: this.connected,
      activeProgramId: null,
      activeRunId: null,
      activeOperation: 'Idle',
      programProgress: 0,
      timestamp: nowIso(),
    };
  }

  getAxes(): AxisStatus[] {
    return this.shadowState.getAxes().map((a) => ({
      ...a,
      commandedPosition: null,
      actualPosition: null,
      workPosition: null,
      followingError: null,
      velocity: null,
      encoderCounts: null,
      statusQuality: 'unknown',
    }));
  }

  getAxisStatus(axis: AxisId): AxisStatus {
    const found = this.getAxes().find((a) => a.axis === axis);
    if (!found) throw new Error(`Axis ${axis} not configured.`);
    return found;
  }

  getAxisConfigurations(): AxisConfiguration[] {
    return this.shadowState.getAxisConfigurations();
  }

  setAxisConfiguration(config: AxisConfiguration): AxisConfiguration {
    return this.shadowState.setAxisConfiguration(config);
  }

  setTestRigMode(enabled: boolean): MachineStatus {
    this.testRigMode = enabled;
    return this.getMachineStatus();
  }

  setRotaryAxisEnabled(enabled: boolean): MachineStatus {
    this.rotaryAxisEnabled = enabled;
    this.shadowState.setRotaryAxisEnabled(enabled);
    return this.getMachineStatus();
  }

  getSpindleStatus(): SpindleStatus {
    return {
      ...this.shadowState.getSpindleStatus(),
      running: false,
      measuredRpm: 0,
      lockedByTestRig: true,
    };
  }

  getSensorTelemetry(): SensorTelemetry {
    return this.shadowState.getSensorTelemetry();
  }

  getSafetyStatus(): SafetySystemStatus {
    return {
      overallStatus: 'unknown',
      independentFromOs: true,
      estopHealthy: null,
      guardDoorClosed: null,
      stoActive: null,
      overloadHealthy: null,
      limitChainHealthy: null,
      standardRefs: ['IEC 60204-1', 'ISO 13849-1', 'ISO 12100'],
      activeTripReason: null,
      note: 'Physical hardware safety inputs cannot be verified while controller is offline/uncommissioned.',
    };
  }

  async homeAxis(): Promise<AxisStatus> {
    throw new Error(`Homing on ${this.adapterId} is blocked until read-only verification and engineering sign-off are complete.`);
  }

  async homeAll(): Promise<AxisStatus[]> {
    throw new Error(`Homing on ${this.adapterId} is blocked until engineering sign-off.`);
  }

  async setWorkZero(): Promise<AxisStatus> {
    throw new Error(`Work zero cannot be set while ${this.adapterId} is in read-only / offline mode.`);
  }

  async clearWorkZero(): Promise<AxisStatus> {
    throw new Error(`Work zero cannot be cleared while ${this.adapterId} is in read-only / offline mode.`);
  }

  async jog(request: JogRequest): Promise<AxisStatus> {
    if (this.adapterId === 'serial-grbl') {
      const frame = buildGrblJogFrame(request.axis, request.direction, request.distance);
      this.emitTrace('TX', `DRY_FRAME ${frame}`, frame, 0, false);
    }
    throw new Error(`Motion on ${this.adapterId} is disabled until physical controller commissioning.`);
  }

  async stopAxis(axis: AxisId): Promise<AxisStatus> {
    return this.getAxisStatus(axis);
  }

  async controlledStop(): Promise<MachineStatus> {
    return this.getMachineStatus();
  }

  async startSpindle(): Promise<SpindleStatus> {
    throw new Error(`Spindle actuation is disabled on uncommissioned ${this.adapterId} adapter.`);
  }

  async stopSpindle(): Promise<SpindleStatus> {
    return this.getSpindleStatus();
  }

  async setPolishingPressure(): Promise<SensorTelemetry> {
    throw new Error(`Polishing pressure actuation is disabled on uncommissioned ${this.adapterId} adapter.`);
  }

  async validateProgram(program: MachineProgram): Promise<ProgramValidationResult> {
    return this.shadowState.validateProgram(program);
  }

  async loadProgram(): Promise<CommandResult> {
    throw new Error(`Program transfer blocked on uncommissioned ${this.adapterId} adapter.`);
  }

  async startProgram(): Promise<CommandResult> {
    throw new Error(`Production execution blocked on uncommissioned ${this.adapterId} adapter.`);
  }

  async holdProgram(): Promise<CommandResult> {
    throw new Error('No program running.');
  }

  async resumeProgram(): Promise<CommandResult> {
    throw new Error('No program held.');
  }

  async abortProgram(): Promise<CommandResult> {
    throw new Error('No program running.');
  }

  async injectFaultScenario(): Promise<MachineStatus> {
    throw new Error('Fault injection is only available in Simulation adapter.');
  }

  async recoverFault(): Promise<MachineStatus> {
    return this.getMachineStatus();
  }

  async runAxisAccuracyCheck(): Promise<CalibrationTestPoint[]> {
    throw new Error(`Accuracy probe requires active simulation or commissioned ${this.adapterId} hardware.`);
  }

  subscribe(listener: (event: ControllerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(event: ControllerEvent) {
    for (const listener of this.listeners) {
      listener(event);
    }
  }

  private emitTrace(direction: 'TX' | 'RX', summary: string, frameHexOrText: string, latencyMs: number, ok: boolean) {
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
}
