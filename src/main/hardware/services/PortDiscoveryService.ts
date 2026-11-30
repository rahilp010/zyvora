import { execFile } from 'node:child_process';
import { Socket } from 'node:net';
import { networkInterfaces } from 'node:os';
import { promisify } from 'node:util';
import type {
  HardwareDevice,
  HardwareProbeResult,
  HostNetworkInterfaceInfo,
  HostPortScanResult,
  HostSerialPortInfo,
  MachineStatus,
} from '../../../shared/contracts';
import { buildModbusReadHoldingRegistersFrame } from '../adapters/IndustrialAdapters';

const execFileAsync = promisify(execFile);

function parseHostPortEndpoint(portText: string, defaultPort: number): { host: string; port: number } | null {
  const trimmed = portText.trim();
  const match = /^([a-zA-Z0-9.-]+):(\d{1,5})$/.exec(trimmed);
  if (!match) return null;
  const port = Number(match[2]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) return null;
  return { host: match[1], port };
}

function probeTcpSocket(
  host: string,
  port: number,
  payload?: Buffer,
  timeoutMs = 650,
): Promise<{ ok: boolean; responded: boolean; latencyMs: number; detail: string }> {
  const start = Date.now();
  return new Promise((resolve) => {
    const socket = new Socket();
    let settled = false;
    let connected = false;

    const finish = (res: { ok: boolean; responded: boolean; latencyMs: number; detail: string }) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(res);
    };

    socket.setTimeout(timeoutMs);
    socket.once('connect', () => {
      connected = true;
      if (payload) {
        socket.write(payload);
      } else {
        finish({
          ok: true,
          responded: false,
          latencyMs: Math.max(1, Date.now() - start),
          detail: `TCP port ${host}:${port} is listening.`,
        });
      }
    });

    socket.once('data', (chunk) => {
      finish({
        ok: true,
        responded: true,
        latencyMs: Math.max(1, Date.now() - start),
        detail: `TCP ${host}:${port} responded (${chunk.byteLength} bytes).`,
      });
    });

    socket.once('timeout', () => {
      finish({
        ok: connected,
        responded: false,
        latencyMs: Math.max(1, Date.now() - start),
        detail: connected
          ? `TCP socket opened to ${host}:${port}, but protocol frame timed out.`
          : `Timed out after ${timeoutMs} ms connecting to ${host}:${port}.`,
      });
    });

    socket.once('error', (err) => {
      finish({
        ok: false,
        responded: false,
        latencyMs: Math.max(1, Date.now() - start),
        detail: `${host}:${port} unreachable (${err.message}).`,
      });
    });

    socket.connect(port, host);
  });
}

export async function scanSerialPorts(): Promise<HostSerialPortInfo[]> {
  if (process.platform !== 'win32') {
    return [];
  }
  try {
    const { stdout } = await execFileAsync(
      'reg.exe',
      ['query', 'HKLM\\HARDWARE\\DEVICEMAP\\SERIALCOMM'],
      { timeout: 1500, windowsHide: true },
    );
    const ports: HostSerialPortInfo[] = [];
    for (const rawLine of stdout.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('HKEY_')) continue;
      const match = /^(.+?)\s+REG_SZ\s+(COM\d+)$/i.exec(line);
      if (match) {
        ports.push({
          port: match[2].toUpperCase(),
          label: match[1].trim(),
          source: 'windows-registry',
        });
      }
    }
    return ports.sort((a, b) => a.port.localeCompare(b.port, undefined, { numeric: true }));
  } catch {
    return [];
  }
}

export function scanNetworkInterfaces(): HostNetworkInterfaceInfo[] {
  const raw = networkInterfaces();
  const list: HostNetworkInterfaceInfo[] = [];
  for (const [name, entries] of Object.entries(raw)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4' && entry.family !== 'IPv6') continue;
      list.push({
        name,
        address: entry.address,
        family: entry.family,
        mac: entry.mac,
        internal: entry.internal,
      });
    }
  }
  return list.sort((a, b) => {
    if (a.internal !== b.internal) return a.internal ? 1 : -1;
    if (a.family !== b.family) return a.family === 'IPv4' ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export async function scanHostPorts(): Promise<HostPortScanResult> {
  const [serialPorts, nics] = await Promise.all([scanSerialPorts(), Promise.resolve(scanNetworkInterfaces())]);
  const externalIpv4Count = nics.filter((n) => !n.internal && n.family === 'IPv4').length;
  return {
    scannedAt: new Date().toISOString(),
    platform: process.platform,
    serialPorts,
    networkInterfaces: nics,
    note:
      serialPorts.length > 0
        ? `Detected ${serialPorts.length} active serial COM port(s) and ${externalIpv4Count} external IPv4 interface(s).`
        : `No physical COM serial ports detected in OS device map; ${externalIpv4Count} external IPv4 interface(s) available.`,
  };
}

export async function probeHardwareDevice(
  device: HardwareDevice,
  machine: MachineStatus,
): Promise<HardwareProbeResult> {
  const checkedAt = new Date().toISOString();

  if (!device.enabled) {
    return {
      deviceId: device.id,
      ok: false,
      status: 'disabled',
      latencyMs: 0,
      message: `${device.name} is disabled in hardware configuration.`,
      checkedAt,
    };
  }

  if (device.transport === 'simulation' || device.port.startsWith('virtual://')) {
    const ok = device.isPrimaryController ? machine.connected && machine.heartbeatHealthy : machine.connected;
    return {
      deviceId: device.id,
      ok,
      status: ok ? 'simulated' : 'standby',
      latencyMs: ok ? 1 : 0,
      message: ok
        ? `Virtual simulation bus active on ${device.port} (${machine.state}).`
        : `Virtual device on ${device.port} is in standby (controller disconnected).`,
      checkedAt,
    };
  }

  if (device.transport === 'hardwired') {
    return {
      deviceId: device.id,
      ok: machine.connected && machine.safetyStatus === 'healthy_simulated',
      status: machine.connected
        ? machine.safetyStatus === 'tripped_simulated'
          ? 'fault'
          : 'simulated'
        : 'unknown',
      latencyMs: 0,
      message:
        'Independent hardwired safety circuit (IEC 60204-1 / ISO 13849-1). Status is monitored from controller inputs, never probed over OS bus.',
      checkedAt,
    };
  }

  if (device.transport === 'serial') {
    const serialPorts = await scanSerialPorts();
    const targetPort = device.port.trim().toUpperCase();
    const found = serialPorts.find((p) => p.port === targetPort);
    if (found) {
      return {
        deviceId: device.id,
        ok: true,
        status: 'online',
        latencyMs: 3,
        message: `OS serial port ${found.port} detected (${found.label}).`,
        checkedAt,
      };
    }
    return {
      deviceId: device.id,
      ok: false,
      status: 'offline',
      latencyMs: 0,
      message: `Serial port ${device.port} not found in host OS device map.`,
      checkedAt,
    };
  }

  if (device.transport === 'modbus-tcp' || device.transport === 'ethernet') {
    const parsed = parseHostPortEndpoint(device.port, device.transport === 'modbus-tcp' ? 502 : 9000);
    if (!parsed) {
      return {
        deviceId: device.id,
        ok: false,
        status: 'unknown',
        latencyMs: 0,
        message: `Port "${device.port}" is not a valid host:port TCP endpoint.`,
        checkedAt,
      };
    }
    const payload =
      device.transport === 'modbus-tcp' ? buildModbusReadHoldingRegistersFrame(1, 1, 0, 4) : undefined;
    const probe = await probeTcpSocket(parsed.host, parsed.port, payload);
    return {
      deviceId: device.id,
      ok: probe.ok,
      status: probe.ok ? 'online' : 'offline',
      latencyMs: probe.latencyMs,
      message: probe.detail,
      checkedAt,
    };
  }

  if (device.transport === 'ethercat') {
    const nics = scanNetworkInterfaces().filter((n) => !n.internal && n.family === 'IPv4');
    if (device.isSimulated && machine.connected) {
      return {
        deviceId: device.id,
        ok: true,
        status: 'simulated',
        latencyMs: 1,
        message: `EtherCAT topology modeled via simulation bus (${device.port}); physical NIC master requires vendor SDK.`,
        checkedAt,
      };
    }
    return {
      deviceId: device.id,
      ok: false,
      status: nics.length > 0 ? 'standby' : 'offline',
      latencyMs: 0,
      message:
        nics.length > 0
          ? `Found ${nics.length} host Ethernet interface(s) (${nics.map((n) => n.name).join(', ')}), awaiting EtherCAT master SDK binding for ${device.port}.`
          : `No active non-loopback Ethernet NIC detected for ${device.port}.`,
      checkedAt,
    };
  }

  if (device.transport === 'usb') {
    return {
      deviceId: device.id,
      ok: device.isSimulated,
      status: device.isSimulated ? 'simulated' : 'standby',
      latencyMs: device.isSimulated ? 2 : 0,
      message: device.isSimulated
        ? `Optical USB3 device configured on ${device.port} (synthetic/WebRTC preview available in Camera & Vision).`
        : `USB endpoint ${device.port} configured; verify camera stream in Camera & Vision.`,
      checkedAt,
    };
  }

  // CANopen / fallback
  return {
    deviceId: device.id,
    ok: false,
    status: 'standby',
    latencyMs: 0,
    message: `CANopen interface ${device.port} requires physical CAN adapter binding.`,
    checkedAt,
  };
}
