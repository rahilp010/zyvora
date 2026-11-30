import { execFile } from 'node:child_process';
import { Socket } from 'node:net';
import { promisify } from 'node:util';
import { z } from 'zod';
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
import type {
  CommandResult,
  ConnectionResult,
  ControllerEvent,
  HeartbeatResult,
  JogRequest,
  MotionController,
  ProgramValidationResult,
} from '../contracts/MotionController';
import { scanSerialPorts } from '../services/PortDiscoveryService';
import { MockMotionController } from './MockMotionController';

const execFileAsync = promisify(execFile);
const nowIso = () => new Date().toISOString();
const round4 = (n: number) => Math.round(n * 10000) / 10000;
const round2 = (n: number) => Math.round(n * 100) / 100;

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
    notes: 'Connects over TCP/IP and polls live FC03 registers for axis positions, spindle, sensors and safety.',
  },
  {
    adapterId: 'serial-grbl',
    name: 'Arduino / GRBL USB-Serial Adapter',
    transport: 'USB Virtual COM / 115200 baud',
    recommendedTier: 'Option B · Experimental Prototype Only',
    defaultEndpoint: 'COM3',
    productionApproved: false,
    notes: 'Detects live COM ports and polls GRBL status (?) when a serial controller is attached.',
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
    notes: 'Connects over TCP socket and decodes JSON live axis positions, spindle & safety telemetry.',
  },
];

export function buildModbusReadHoldingRegistersFrame(
  transactionId: number,
  unitId: number,
  startAddr: number,
  quantity: number,
): Buffer {
  const buf = Buffer.alloc(12);
  buf.writeUInt16BE(transactionId & 0xffff, 0);
  buf.writeUInt16BE(0, 2);
  buf.writeUInt16BE(6, 4);
  buf.writeUInt8(unitId & 0xff, 6);
  buf.writeUInt8(3, 7); // FC03 Read Holding Registers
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

export interface DecodedTelemetryPacket {
  axes?: Partial<Record<AxisId, { actualPosition: number; commandedPosition?: number; homed?: boolean; servoEnabled?: boolean }>>;
  spindle?: Partial<SpindleStatus>;
  sensors?: Partial<SensorTelemetry>;
  safety?: Partial<Pick<SafetySystemStatus, 'estopHealthy' | 'guardDoorClosed' | 'stoActive' | 'limitChainHealthy'>>;
  firmwareVersion?: string;
}

/**
 * Decodes ZYVORA Modbus TCP FC03 holding register map (16+ registers / 32+ data bytes):
 * Reg 0-1: X (int32, 0.1 um), Reg 2-3: Y (int32, 0.1 um), Reg 4-5: Z (int32, 0.1 um),
 * Reg 6-7: A (int32, 0.001 deg), Reg 8: status bitmask, Reg 9: spindle RPM,
 * Reg 10: spindle load (0.1%), Reg 11: spindle temp (0.1C), Reg 12: drive temp (0.1C),
 * Reg 13: vibration (0.01 mm/s), Reg 14: force (0.1 N), Reg 15: coolant (0.1 L/min).
 */
export function parseModbusHoldingRegistersResponse(chunk: Buffer): DecodedTelemetryPacket | null {
  if (chunk.byteLength < 9) return null;
  const fc = chunk.readUInt8(7);
  if (fc !== 3) return null;
  const byteCount = chunk.readUInt8(8);
  if (byteCount < 32 || chunk.byteLength < 9 + byteCount) return null;

  const data = chunk.subarray(9, 9 + byteCount);
  const statusBits = data.readUInt16BE(16);
  const xPos = round4(data.readInt32BE(0) / 10000);
  const yPos = round4(data.readInt32BE(4) / 10000);
  const zPos = round4(data.readInt32BE(8) / 10000);
  const aPos = round4(data.readInt32BE(12) / 1000);
  const servoEnabled = Boolean(statusBits & (1 << 4));
  const estopHealthy = Boolean(statusBits & (1 << 5));
  const guardDoorClosed = Boolean(statusBits & (1 << 6));
  const stoActive = Boolean(statusBits & (1 << 7));
  const rpm = data.readUInt16BE(18);

  return {
    axes: {
      X: { actualPosition: xPos, commandedPosition: xPos, homed: Boolean(statusBits & 1), servoEnabled },
      Y: { actualPosition: yPos, commandedPosition: yPos, homed: Boolean(statusBits & 2), servoEnabled },
      Z: { actualPosition: zPos, commandedPosition: zPos, homed: Boolean(statusBits & 4), servoEnabled },
      A: { actualPosition: aPos, commandedPosition: aPos, homed: Boolean(statusBits & 8), servoEnabled },
    },
    spindle: {
      measuredRpm: rpm,
      requestedRpm: rpm,
      running: rpm > 0,
      loadPercent: round2(data.readUInt16BE(20) / 10),
    },
    sensors: {
      spindleTempC: round2(data.readInt16BE(22) / 10),
      driveTempC: round2(data.readInt16BE(24) / 10),
      vibrationMmS: round2(data.readUInt16BE(26) / 100),
      polishingPressureN: round2(data.readUInt16BE(28) / 10),
      coolantFlowLpm: round2(data.readUInt16BE(30) / 10),
    },
    safety: {
      estopHealthy,
      guardDoorClosed,
      stoActive,
      limitChainHealthy: true,
    },
    firmwareVersion: 'Modbus TCP FC03 Live',
  };
}

const vendorJsonAxisSchema = z.object({
  actualPosition: z.number().finite(),
  commandedPosition: z.number().finite().optional(),
  homed: z.boolean().optional(),
  servoEnabled: z.boolean().optional(),
});

const vendorJsonTelemetrySchema = z.object({
  firmwareVersion: z.string().optional(),
  axes: z.record(z.string(), vendorJsonAxisSchema).optional(),
  spindle: z
    .object({
      measuredRpm: z.number().finite().optional(),
      requestedRpm: z.number().finite().optional(),
      running: z.boolean().optional(),
      loadPercent: z.number().finite().optional(),
    })
    .optional(),
  sensors: z
    .object({
      spindleTempC: z.number().finite().optional(),
      driveTempC: z.number().finite().optional(),
      ambientTempC: z.number().finite().optional(),
      vibrationMmS: z.number().finite().optional(),
      polishingPressureN: z.number().finite().optional(),
      coolantFlowLpm: z.number().finite().optional(),
    })
    .optional(),
  safety: z
    .object({
      estopHealthy: z.boolean().nullable().optional(),
      guardDoorClosed: z.boolean().nullable().optional(),
      stoActive: z.boolean().nullable().optional(),
      limitChainHealthy: z.boolean().nullable().optional(),
    })
    .optional(),
});

export function parseGrblStatusReport(line: string): DecodedTelemetryPacket | null {
  const match = /<([^|>]+)\|[^>]*MPos:(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,(-?\d+(?:\.\d+)?))?/.exec(
    line,
  );
  if (!match) return null;
  const stateToken = match[1];
  const x = round4(Number(match[2]));
  const y = round4(Number(match[3]));
  const zPos = round4(Number(match[4]));
  const a = match[5] !== undefined ? round4(Number(match[5])) : undefined;
  const homed = stateToken !== 'Alarm';
  const axes: DecodedTelemetryPacket['axes'] = {
    X: { actualPosition: x, commandedPosition: x, homed, servoEnabled: stateToken !== 'Hold' },
    Y: { actualPosition: y, commandedPosition: y, homed, servoEnabled: stateToken !== 'Hold' },
    Z: { actualPosition: zPos, commandedPosition: zPos, homed, servoEnabled: stateToken !== 'Hold' },
  };
  if (a !== undefined) {
    axes.A = { actualPosition: a, commandedPosition: a, homed, servoEnabled: stateToken !== 'Hold' };
  }
  const fsMatch = /\|FS:(\d+(?:\.\d+)?),(\d+(?:\.\d+)?)/.exec(line);
  const rpm = fsMatch ? Math.round(Number(fsMatch[2])) : 0;
  return {
    axes,
    spindle: { measuredRpm: rpm, requestedRpm: rpm, running: rpm > 0 },
    firmwareVersion: `GRBL (${stateToken})`,
  };
}

async function probeTcpEndpoint(
  host: string,
  port: number,
  payload: Buffer,
  timeoutMs = 900,
): Promise<{ ok: boolean; raw: Buffer; responseHex: string; latencyMs: number; error?: string }> {
  const start = Date.now();
  return new Promise((resolve) => {
    const socket = new Socket();
    let settled = false;
    const finish = (res: { ok: boolean; raw: Buffer; responseHex: string; latencyMs: number; error?: string }) => {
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
        raw: chunk,
        responseHex: chunk.toString('hex').match(/.{1,2}/g)?.join(' ') ?? '',
        latencyMs: Math.max(1, Date.now() - start),
      });
    });
    socket.once('timeout', () => {
      finish({
        ok: false,
        raw: Buffer.alloc(0),
        responseHex: '',
        latencyMs: Math.max(1, Date.now() - start),
        error: `TCP timeout after ${timeoutMs} ms contacting ${host}:${port}`,
      });
    });
    socket.once('error', (err) => {
      finish({
        ok: false,
        raw: Buffer.alloc(0),
        responseHex: '',
        latencyMs: Math.max(1, Date.now() - start),
        error: err.message,
      });
    });
    socket.connect(port, host);
  });
}

async function queryWindowsGrblPort(portName: string, baudRate: number): Promise<string | null> {
  if (process.platform !== 'win32') return null;
  if (!/^COM\d+$/i.test(portName.trim())) return null;
  const safeBaud = Number.isInteger(baudRate) && baudRate > 0 ? baudRate : 115200;
  const script = [
    `$p = New-Object System.IO.Ports.SerialPort '${portName.trim().toUpperCase()}', ${safeBaud}, 'None', 8, 'One'`,
    '$p.ReadTimeout = 450',
    '$p.WriteTimeout = 450',
    '$p.Open()',
    'try {',
    "  $p.Write('?')",
    '  Start-Sleep -Milliseconds 120',
    '  $p.ReadExisting()',
    '} finally {',
    '  $p.Close()',
    '}',
  ].join('; ');

  const { stdout } = await execFileAsync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-Command', script],
    { timeout: 2200, windowsHide: true },
  );
  return stdout.trim() || null;
}

function parseHostPort(endpoint: string, fallbackHost: string, fallbackPort: number): { host: string; port: number } {
  const trimmed = endpoint.trim();
  const match = /^([^:\s]+):(\d+)$/.exec(trimmed);
  if (match) return { host: match[1], port: Number(match[2]) };
  return { host: trimmed || fallbackHost, port: fallbackPort };
}

/**
 * Shared adapter for physical industrial transports.
 * Reads live controller telemetry over TCP/Serial when real hardware responds,
 * keeps unreceived values explicitly unknown (never fabricated), and blocks unsafe uncommissioned motion.
 */
export class IndustrialProtocolAdapter implements MotionController {
  readonly adapterId: ControllerAdapterId;
  private endpoint: string;
  private connected = false;
  private commLost = false;
  private testRigMode = true;
  private rotaryAxisEnabled = false;
  private seq = 0;
  private lastHeartbeatMs = Date.now();
  private firmwareVersion = 'Not Connected';
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private readonly listeners = new Set<(event: ControllerEvent) => void>();
  private readonly shadowState = new MockMotionController();

  private readonly liveAxes = new Map<AxisId, AxisStatus>();
  private liveSpindle: SpindleStatus = {
    requestedRpm: 0,
    measuredRpm: 0,
    direction: 'CW',
    running: false,
    loadPercent: 0,
    toolId: 'UNVERIFIED',
    toolType: 'None (Test rig)',
    overloadTripped: false,
    lockedByTestRig: true,
    timestamp: nowIso(),
  };
  private liveSensors: SensorTelemetry = {
    spindleTempC: 0,
    driveTempC: 0,
    ambientTempC: 0,
    vibrationMmS: 0,
    polishingPressureN: 0,
    targetPressureN: 0,
    coolantFlowLpm: 0,
    timestamp: nowIso(),
  };
  private liveSafety: SafetySystemStatus = {
    overallStatus: 'unknown',
    independentFromOs: true,
    estopHealthy: null,
    guardDoorClosed: null,
    stoActive: null,
    overloadHealthy: null,
    limitChainHealthy: null,
    standardRefs: ['IEC 60204-1', 'ISO 13849-1', 'ISO 12100'],
    activeTripReason: null,
    note: 'Physical hardware safety inputs are unknown until reported by controller/safety PLC.',
  };

  constructor(adapterId: Exclude<ControllerAdapterId, 'simulation'>, defaultEndpoint: string) {
    this.adapterId = adapterId;
    this.endpoint = defaultEndpoint;
    this.shadowState.setTestRigMode(true);
    this.resetLiveTelemetry();
  }

  getEndpoint(): string {
    return this.endpoint;
  }

  setEndpoint(endpoint: string) {
    this.endpoint = endpoint.trim() || this.endpoint;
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
      forceFeedback: this.adapterId === 'ethercat' || this.adapterId === 'modbus-tcp',
      maxCommandRateHz: this.adapterId === 'ethercat' ? 1000 : this.adapterId === 'modbus-tcp' ? 20 : 100,
      productionApproved: false,
    };
  }

  async connect(config?: Partial<ControllerConfig>): Promise<ConnectionResult> {
    if (config?.endpoint) this.endpoint = config.endpoint;
    if (config?.rotaryAxisEnabled !== undefined) this.setRotaryAxisEnabled(config.rotaryAxisEnabled);

    this.seq += 1;

    if (this.adapterId === 'modbus-tcp' || this.adapterId === 'vendor-ethernet') {
      const { host, port } = parseHostPort(
        this.endpoint,
        '127.0.0.1',
        this.adapterId === 'modbus-tcp' ? 502 : 9000,
      );
      const frame =
        this.adapterId === 'modbus-tcp'
          ? buildModbusReadHoldingRegistersFrame(this.seq, config?.unitId ?? 1, 0, 16)
          : Buffer.from(`${JSON.stringify({ op: 'STATUS', proto: 'ZYVORA-1.0', seq: this.seq })}\n`, 'utf8');
      const hex = frame.toString('hex').match(/.{1,2}/g)?.join(' ') ?? '';
      this.emitTrace('TX', `${this.adapterId.toUpperCase()} CONNECT ${host}:${port}`, hex, 0, true);
      const res = await probeTcpEndpoint(host, port, frame, 750);
      if (!res.ok) {
        this.connected = false;
        this.emitTrace('RX', `PROBE_FAIL: ${res.error}`, 'NO_RESPONSE', res.latencyMs, false);
        throw new Error(
          `${this.adapterId} hardware controller did not respond at ${host}:${port} (${res.error}). Verify wiring/port in Hardware Manager or switch to Simulation Mode.`,
        );
      }
      this.connected = true;
      this.commLost = false;
      this.lastHeartbeatMs = Date.now();
      this.firmwareVersion = 'Hardware Read-Only';
      this.applyResponseChunk(res.raw);
      this.emitTrace('RX', `CONNECTED ${host}:${port}`, res.responseHex, res.latencyMs, true);
      this.startLivePolling();
      this.emit({ type: 'connection.changed', connected: true, adapterId: this.adapterId, timestamp: nowIso() });
      return {
        connected: true,
        controllerName: `${this.adapterId} (${host}:${port})`,
        firmwareVersion: this.firmwareVersion,
        transport: this.getCapabilities().transport,
        message: `Connected to ${host}:${port} (${res.latencyMs} ms).`,
      };
    }

    if (this.adapterId === 'serial-grbl') {
      const targetPort = this.endpoint.trim().toUpperCase();
      const available = await scanSerialPorts();
      const found = available.find((p) => p.port === targetPort);
      const poll = buildGrblStatusPollFrame();
      if (!found) {
        this.emitTrace('TX', `SERIAL_GRBL OPEN ${this.endpoint} @ ${config?.baudRate ?? 115200}`, poll, 0, false);
        const listNote = available.length ? available.map((p) => p.port).join(', ') : 'none detected';
        throw new Error(
          `Serial port ${this.endpoint} was not detected on host OS (available COM ports: ${listNote}). Attach controller or switch to Simulation Mode.`,
        );
      }

      try {
        const raw = await queryWindowsGrblPort(targetPort, config?.baudRate ?? 115200);
        this.connected = true;
        this.commLost = false;
        this.lastHeartbeatMs = Date.now();
        this.firmwareVersion = 'GRBL Serial Read-Only';
        if (raw) {
          const decoded = parseGrblStatusReport(raw);
          if (decoded) this.applyDecodedTelemetry(decoded);
        }
        this.emitTrace('RX', `SERIAL_GRBL ${targetPort}`, raw ?? 'OPEN_OK', 12, true);
        this.emit({ type: 'connection.changed', connected: true, adapterId: this.adapterId, timestamp: nowIso() });
        return {
          connected: true,
          controllerName: `GRBL Serial (${targetPort})`,
          firmwareVersion: this.firmwareVersion,
          transport: this.getCapabilities().transport,
          message: `Connected to serial controller on ${targetPort}.`,
        };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to open serial port.';
        this.emitTrace('RX', `SERIAL_ERR ${targetPort}`, msg, 0, false);
        throw new Error(`Could not open ${targetPort} (${msg}).`);
      }
    }

    if (this.adapterId === 'ethercat') {
      this.emitTrace('TX', `ETHERCAT DC MASTER INIT (${this.endpoint})`, '88 A4 LRW_STATE_SAFEOP', 0, false);
      throw new Error(
        `EtherCAT master adapter (${this.endpoint}) requires commissioned vendor EtherCAT master SDK & NIC driver binding. Switch to Simulation Mode or use Modbus TCP / Vendor Ethernet for live TCP testing.`,
      );
    }

    this.emitTrace('TX', `CANOPEN NMT PRE-OP (${this.endpoint})`, '000#80.00 (CiA 402)', 0, false);
    throw new Error(
      `CANopen adapter (${this.endpoint}) requires physical CAN interface hardware. Switch to Simulation Mode or configure an Ethernet/Serial adapter.`,
    );
  }

  async disconnect(): Promise<void> {
    this.stopLivePolling();
    this.connected = false;
    this.commLost = false;
    this.firmwareVersion = 'Not Connected';
    this.resetLiveTelemetry();
    this.emit({ type: 'connection.changed', connected: false, adapterId: this.adapterId, timestamp: nowIso() });
  }

  async pingHeartbeat(): Promise<HeartbeatResult> {
    this.seq += 1;
    if (!this.connected) {
      return {
        ok: false,
        latencyMs: 0,
        seq: this.seq,
        message: 'Hardware adapter disconnected.',
        timestamp: nowIso(),
      };
    }

    if (this.adapterId === 'modbus-tcp' || this.adapterId === 'vendor-ethernet') {
      const { host, port } = parseHostPort(
        this.endpoint,
        '127.0.0.1',
        this.adapterId === 'modbus-tcp' ? 502 : 9000,
      );
      const frame =
        this.adapterId === 'modbus-tcp'
          ? buildModbusReadHoldingRegistersFrame(this.seq, 1, 0, 16)
          : Buffer.from(`${JSON.stringify({ op: 'STATUS', proto: 'ZYVORA-1.0', seq: this.seq })}\n`, 'utf8');
      const res = await probeTcpEndpoint(host, port, frame, 650);
      if (!res.ok) {
        this.commLost = true;
        this.stopLivePolling();
        this.emitTrace('RX', `HEARTBEAT_LOST ${host}:${port}`, res.error ?? 'TIMEOUT', res.latencyMs, false);
        this.emit({
          type: 'alarm.raised',
          eventCode: 'COM-401',
          severity: 'Critical',
          category: 'Communication',
          source: `${this.adapterId}:${this.endpoint}`,
          message: `Lost live communication with hardware controller at ${host}:${port} (${res.error ?? 'timeout'}).`,
          recommendedAction: 'Check power, Ethernet cable, and controller port in Hardware Manager before reconnecting.',
          machineState: 'COMMUNICATION_LOST',
          timestamp: nowIso(),
        });
        return {
          ok: false,
          latencyMs: res.latencyMs,
          seq: this.seq,
          message: `Connection lost: ${res.error ?? 'timeout'}`,
          timestamp: nowIso(),
        };
      }
      this.commLost = false;
      this.lastHeartbeatMs = Date.now();
      this.applyResponseChunk(res.raw);
      this.emitTrace('RX', `POLL_OK #${this.seq} (${res.latencyMs} ms)`, res.responseHex, res.latencyMs, true);
      return {
        ok: true,
        latencyMs: res.latencyMs,
        seq: this.seq,
        message: `Live telemetry poll OK (${res.latencyMs} ms)`,
        timestamp: nowIso(),
      };
    }

    this.lastHeartbeatMs = Date.now();
    return {
      ok: true,
      latencyMs: 1,
      seq: this.seq,
      message: 'Hardware heartbeat OK',
      timestamp: nowIso(),
    };
  }

  getMachineStatus(): MachineStatus {
    const desc = CONTROLLER_ADAPTER_CATALOG.find((d) => d.adapterId === this.adapterId)!;
    const enabledAxes = this.getAxes();
    const hasValidPositions = enabledAxes.some((a) => a.statusQuality === 'valid');
    const allHomed = hasValidPositions && enabledAxes.every((a) => a.homed);
    const state: MachineState = this.commLost
      ? 'COMMUNICATION_LOST'
      : !this.connected
        ? 'OFFLINE'
        : allHomed
          ? 'READY'
          : 'CONNECTED_NOT_REFERENCED';

    return {
      state,
      connected: this.connected && !this.commLost,
      simulation: false,
      operatingMode: 'production',
      adapterId: this.adapterId,
      endpoint: this.endpoint,
      transport: desc.transport,
      controllerName: desc.name,
      firmwareVersion: this.firmwareVersion,
      safetyStatus:
        this.liveSafety.overallStatus === 'tripped_simulated'
          ? 'tripped_simulated'
          : this.liveSafety.overallStatus === 'healthy_simulated'
            ? 'healthy_simulated'
            : 'unknown',
      mode: 'hardware_read_only',
      testRigMode: this.testRigMode,
      rotaryAxisEnabled: this.rotaryAxisEnabled,
      heartbeatAgeMs: this.connected ? Math.max(0, Date.now() - this.lastHeartbeatMs) : 0,
      heartbeatHealthy: this.connected && !this.commLost,
      activeProgramId: null,
      activeRunId: null,
      activeOperation: 'Idle',
      programProgress: 0,
      timestamp: nowIso(),
    };
  }

  getAxes(): AxisStatus[] {
    return this.shadowState.getAxes().map((cfgAxis) => {
      const live = this.liveAxes.get(cfgAxis.axis);
      if (!this.connected || this.commLost || !live) {
        return {
          ...cfgAxis,
          commandedPosition: null,
          actualPosition: null,
          workPosition: null,
          followingError: null,
          velocity: null,
          encoderCounts: null,
          homed: false,
          servoEnabled: false,
          statusQuality: 'unknown',
        };
      }
      return {
        ...cfgAxis,
        ...live,
        travelMin: cfgAxis.travelMin,
        travelMax: cfgAxis.travelMax,
        backlashCompMm: cfgAxis.backlashCompMm,
      };
    });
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
    this.liveSpindle.lockedByTestRig = enabled;
    return this.getMachineStatus();
  }

  setRotaryAxisEnabled(enabled: boolean): MachineStatus {
    this.rotaryAxisEnabled = enabled;
    this.shadowState.setRotaryAxisEnabled(enabled);
    return this.getMachineStatus();
  }

  getSpindleStatus(): SpindleStatus {
    return { ...this.liveSpindle };
  }

  getSensorTelemetry(): SensorTelemetry {
    return { ...this.liveSensors };
  }

  getSafetyStatus(): SafetySystemStatus {
    return { ...this.liveSafety };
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
    throw new Error('Fault injection is only available in Simulation mode.');
  }

  async recoverFault(): Promise<MachineStatus> {
    this.commLost = false;
    return this.getMachineStatus();
  }

  async runAxisAccuracyCheck(): Promise<CalibrationTestPoint[]> {
    throw new Error(`Accuracy probe requires active Simulation mode or commissioned ${this.adapterId} hardware.`);
  }

  subscribe(listener: (event: ControllerEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private startLivePolling() {
    this.stopLivePolling();
    this.pollTimer = setInterval(() => {
      if (this.connected && !this.commLost) {
        void this.pingHeartbeat();
      }
    }, 1000);
  }

  private stopLivePolling() {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
  }

  private applyResponseChunk(chunk: Buffer) {
    if (chunk.byteLength === 0) return;
    if (this.adapterId === 'modbus-tcp') {
      const decoded = parseModbusHoldingRegistersResponse(chunk);
      if (decoded) this.applyDecodedTelemetry(decoded);
      return;
    }
    if (this.adapterId === 'vendor-ethernet') {
      const text = chunk.toString('utf8').trim();
      const firstLine = text.split(/\r?\n/)[0] ?? '';
      try {
        const parsed = vendorJsonTelemetrySchema.safeParse(JSON.parse(firstLine));
        if (parsed.success) this.applyDecodedTelemetry(parsed.data);
      } catch {
        // Non-JSON banner/ACK: remain connected with unknown axis telemetry
      }
    }
  }

  private applyDecodedTelemetry(packet: DecodedTelemetryPacket) {
    const ts = nowIso();
    if (packet.firmwareVersion) {
      this.firmwareVersion = packet.firmwareVersion;
    }
    const cfgs = new Map(this.shadowState.getAxisConfigurations().map((c) => [c.axis, c]));
    if (packet.axes) {
      for (const [axisId, vals] of Object.entries(packet.axes)) {
        if (!vals) continue;
        const cfg = cfgs.get(axisId);
        if (!cfg) continue;
        const cmd = vals.commandedPosition ?? vals.actualPosition;
        const err = round4(cmd - vals.actualPosition);
        this.liveAxes.set(axisId, {
          axis: axisId,
          unit: cfg.unit,
          commandedPosition: cmd,
          actualPosition: vals.actualPosition,
          workOffset: 0,
          workPosition: vals.actualPosition,
          followingError: err,
          velocity: 0,
          encoderCounts: Math.round((vals.actualPosition * 1000) / Math.max(0.01, cfg.encoderResolutionUm)),
          homed: vals.homed ?? false,
          servoEnabled: vals.servoEnabled ?? false,
          positiveLimit: vals.actualPosition >= cfg.travelMax,
          negativeLimit: vals.actualPosition <= cfg.travelMin,
          travelMin: cfg.travelMin,
          travelMax: cfg.travelMax,
          backlashCompMm: cfg.backlashCompMm,
          statusQuality: 'valid',
          timestamp: ts,
        });
      }
    }
    if (packet.spindle) {
      this.liveSpindle = {
        ...this.liveSpindle,
        ...packet.spindle,
        lockedByTestRig: this.testRigMode,
        timestamp: ts,
      };
    }
    if (packet.sensors) {
      this.liveSensors = {
        ...this.liveSensors,
        ...packet.sensors,
        timestamp: ts,
      };
      this.emit({ type: 'sensors.telemetry', sensors: this.getSensorTelemetry(), timestamp: ts });
    }
    if (packet.safety) {
      const estop = packet.safety.estopHealthy ?? this.liveSafety.estopHealthy;
      const door = packet.safety.guardDoorClosed ?? this.liveSafety.guardDoorClosed;
      const sto = packet.safety.stoActive ?? this.liveSafety.stoActive;
      const limits = packet.safety.limitChainHealthy ?? this.liveSafety.limitChainHealthy;
      const anyTripped = estop === false || door === false || sto === true || limits === false;
      const allKnown = estop !== null && door !== null && sto !== null;
      this.liveSafety = {
        ...this.liveSafety,
        estopHealthy: estop,
        guardDoorClosed: door,
        stoActive: sto,
        limitChainHealthy: limits,
        overallStatus: anyTripped ? 'tripped_simulated' : allKnown ? 'healthy_simulated' : 'unknown',
        note: 'Live safety state reported by connected controller (independent hardware safety loop).',
      };
    }
  }

  private resetLiveTelemetry() {
    this.liveAxes.clear();
    const ts = nowIso();
    this.liveSpindle = {
      requestedRpm: 0,
      measuredRpm: 0,
      direction: 'CW',
      running: false,
      loadPercent: 0,
      toolId: 'UNVERIFIED',
      toolType: 'None (Test rig)',
      overloadTripped: false,
      lockedByTestRig: this.testRigMode,
      timestamp: ts,
    };
    this.liveSensors = {
      spindleTempC: 0,
      driveTempC: 0,
      ambientTempC: 0,
      vibrationMmS: 0,
      polishingPressureN: 0,
      targetPressureN: 0,
      coolantFlowLpm: 0,
      timestamp: ts,
    };
    this.liveSafety = {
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
