import { createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDatabase } from '../src/main/database';
import {
  IndustrialProtocolAdapter,
  parseGrblStatusReport,
} from '../src/main/hardware/adapters/IndustrialAdapters';
import { MockMotionController } from '../src/main/hardware/adapters/MockMotionController';
import { HardwareGateway } from '../src/main/hardware/services/HardwareGateway';
import { probeHardwareDevice, scanHostPorts } from '../src/main/hardware/services/PortDiscoveryService';

function buildModbusTelemetryResponse(transactionId: number): Buffer {
  // 16 registers = 32 data bytes + 9 byte MBAP/FC header = 41 bytes
  const buf = Buffer.alloc(41);
  buf.writeUInt16BE(transactionId, 0);
  buf.writeUInt16BE(0, 2);
  buf.writeUInt16BE(35, 4);
  buf.writeUInt8(1, 6);
  buf.writeUInt8(3, 7);
  buf.writeUInt8(32, 8);

  const payload = buf.subarray(9);
  payload.writeInt32BE(125000, 0); // X = 12.5000 mm
  payload.writeInt32BE(-42500, 4); // Y = -4.2500 mm
  payload.writeInt32BE(31000, 8); // Z = 3.1000 mm
  payload.writeInt32BE(45500, 12); // A = 45.500 deg
  // bits 0..3 homed (X,Y,Z,A), bit 4 servo ON, bit 5 estop OK, bit 6 door closed, bit 7 STO=0
  payload.writeUInt16BE(0b01111111, 16);
  payload.writeUInt16BE(3600, 18); // 3600 RPM
  payload.writeUInt16BE(245, 20); // 24.5 % load
  payload.writeInt16BE(312, 22); // 31.2 C spindle
  payload.writeInt16BE(348, 24); // 34.8 C drive
  payload.writeUInt16BE(24, 26); // 0.24 mm/s vib
  payload.writeUInt16BE(85, 28); // 8.5 N pressure
  payload.writeUInt16BE(19, 30); // 1.9 L/min coolant
  return buf;
}

describe('Hardware Manager Persistence, Real Mode Defaults, Port Discovery & Live Protocol Parsing', () => {
  let db: AppDatabase | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  it('starts in production real mode by default and switches cleanly to simulation mode and back', () => {
    db = new AppDatabase(':memory:');
    const snapshot = db.getSnapshot();
    expect(snapshot.profile.operatingMode).toBe('production');
    expect(snapshot.profile.controllerAdapter).toBe('modbus-tcp');
    expect(snapshot.profile.controllerEndpoint).toBe('192.168.10.50:502');
    expect(snapshot.hardwareDevices.length).toBeGreaterThanOrEqual(10);

    const realPrimary = snapshot.hardwareDevices.find((d) => d.id === 'hw-controller-primary')!;
    const simController = snapshot.hardwareDevices.find((d) => d.id === 'hw-controller-sim')!;
    expect(realPrimary.isPrimaryController).toBe(true);
    expect(realPrimary.isSimulated).toBe(false);
    expect(realPrimary.port).toBe('192.168.10.50:502');
    expect(simController.isPrimaryController).toBe(false);
    expect(simController.port).toBe('virtual://local-sim');

    // Switch to simulation mode -> preserves real endpoint while activating virtual://local-sim
    const simProfile = db.setOperatingMode('simulation');
    expect(simProfile.operatingMode).toBe('simulation');
    expect(simProfile.controllerAdapter).toBe('simulation');
    expect(simProfile.controllerEndpoint).toBe('virtual://local-sim');
    expect(simProfile.realControllerAdapter).toBe('modbus-tcp');
    expect(simProfile.realControllerEndpoint).toBe('192.168.10.50:502');
    expect(db.getHardwareDevice('hw-controller-sim').isPrimaryController).toBe(true);
    expect(db.getHardwareDevice('hw-controller-sim').port).toBe('virtual://local-sim');
    expect(db.getHardwareDevice('hw-controller-primary').port).toBe('192.168.10.50:502');

    // Switch back to production real mode -> restores real adapter & port
    const realProfile = db.setOperatingMode('production');
    expect(realProfile.operatingMode).toBe('production');
    expect(realProfile.controllerAdapter).toBe('modbus-tcp');
    expect(realProfile.controllerEndpoint).toBe('192.168.10.50:502');
    expect(db.getHardwareDevice('hw-controller-primary').isPrimaryController).toBe(true);
    expect(db.getHardwareDevice('hw-controller-sim').isPrimaryController).toBe(false);
  });

  it('supports hardware CRUD, custom controller activation, and clearing sample workflow data', () => {
    db = new AppDatabase(':memory:');
    const realPrimary = db.getHardwareDevice('hw-controller-primary');

    const created = db.createHardwareDevice({
      name: 'Benchtop GRBL Rig',
      category: 'controller',
      vendorModel: 'Arduino Mega + GRBL 1.1',
      transport: 'serial',
      port: 'COM4',
      baudOrRate: '115200 baud',
      unitOrNodeId: 'USB-CDC',
      firmwareOrRev: 'GRBL 1.1h',
      adapterId: 'serial-grbl',
      axisId: null,
      enabled: true,
      isSimulated: false,
      notes: 'Prototype bench rig',
    });
    expect(created.port).toBe('COM4');

    const updated = db.updateHardwareDevice({ ...created, port: 'COM5', notes: 'Moved USB port' });
    expect(updated.port).toBe('COM5');

    const nextProfile = db.activateControllerDevice(updated.id);
    expect(nextProfile.operatingMode).toBe('production');
    expect(nextProfile.controllerAdapter).toBe('serial-grbl');
    expect(nextProfile.controllerEndpoint).toBe('COM5');
    expect(nextProfile.realControllerEndpoint).toBe('COM5');

    expect(() => db!.deleteHardwareDevice(updated.id)).toThrow('Cannot delete the primary active controller');
    db.activateControllerDevice(realPrimary.id);
    db.deleteHardwareDevice(updated.id);
    expect(db.getHardwareDevices().some((d) => d.id === updated.id)).toBe(false);

    // Clear sample workflow data while preserving hardware devices
    db.clearSampleData();
    const afterClear = db.getSnapshot();
    expect(afterClear.jobs).toHaveLength(0);
    expect(afterClear.diamonds).toHaveLength(0);
    expect(afterClear.hardwareDevices.length).toBeGreaterThanOrEqual(10);
  });

  it('connects to live Modbus TCP and Vendor Ethernet controllers and decodes real axis positions & telemetry', async () => {
    // 1. Live Modbus TCP server
    const modbusServer = createServer((socket) => {
      socket.on('data', (chunk) => {
        const txId = chunk.byteLength >= 2 ? chunk.readUInt16BE(0) : 1;
        socket.write(buildModbusTelemetryResponse(txId));
      });
    });
    await new Promise<void>((resolve) => modbusServer.listen(0, '127.0.0.1', resolve));
    const modbusAddr = modbusServer.address();
    if (!modbusAddr || typeof modbusAddr === 'string') throw new Error('Expected Modbus TCP port.');

    // 2. Live Vendor Ethernet JSON server
    const jsonServer = createServer((socket) => {
      socket.on('data', () => {
        socket.write(
          `${JSON.stringify({
            firmwareVersion: 'Vendor-Motion 5.4',
            axes: {
              X: { actualPosition: 4.125, commandedPosition: 4.125, homed: true, servoEnabled: true },
              Y: { actualPosition: -1.875, commandedPosition: -1.875, homed: true, servoEnabled: true },
              Z: { actualPosition: 0.5, commandedPosition: 0.5, homed: true, servoEnabled: true },
            },
            spindle: { measuredRpm: 12000, running: true, loadPercent: 18.4 },
            sensors: { spindleTempC: 33.4, driveTempC: 37.1, vibrationMmS: 0.31, polishingPressureN: 6.2, coolantFlowLpm: 2.1 },
            safety: { estopHealthy: true, guardDoorClosed: true, stoActive: false, limitChainHealthy: true },
          })}\n`,
        );
      });
    });
    await new Promise<void>((resolve) => jsonServer.listen(0, '127.0.0.1', resolve));
    const jsonAddr = jsonServer.address();
    if (!jsonAddr || typeof jsonAddr === 'string') throw new Error('Expected Vendor JSON port.');

    try {
      const gateway = new HardwareGateway(
        new IndustrialProtocolAdapter('modbus-tcp', `127.0.0.1:${modbusAddr.port}`),
      );
      const status = await gateway.connect({ rotaryAxisEnabled: true });
      expect(status.connected).toBe(true);
      expect(status.operatingMode).toBe('production');
      expect(status.endpoint).toBe(`127.0.0.1:${modbusAddr.port}`);
      expect(status.state).toBe('READY');

      const axes = gateway.getAxes();
      expect(axes.find((a) => a.axis === 'X')?.actualPosition).toBe(12.5);
      expect(axes.find((a) => a.axis === 'Y')?.actualPosition).toBe(-4.25);
      expect(axes.find((a) => a.axis === 'Z')?.actualPosition).toBe(3.1);
      expect(axes.find((a) => a.axis === 'A')?.actualPosition).toBe(45.5);
      expect(gateway.getSpindleStatus().measuredRpm).toBe(3600);
      expect(gateway.getSensorTelemetry().spindleTempC).toBe(31.2);
      expect(gateway.getSafetyStatus().overallStatus).toBe('healthy_simulated');
      await gateway.disconnect();

      await gateway.selectAdapter('vendor-ethernet', `127.0.0.1:${jsonAddr.port}`);
      const jsonStatus = await gateway.connect();
      expect(jsonStatus.connected).toBe(true);
      expect(jsonStatus.firmwareVersion).toBe('Vendor-Motion 5.4');
      expect(gateway.getAxes().find((a) => a.axis === 'X')?.actualPosition).toBe(4.125);
      expect(gateway.getSpindleStatus().measuredRpm).toBe(12000);
      await gateway.disconnect();
    } finally {
      await new Promise<void>((resolve) => modbusServer.close(() => resolve()));
      await new Promise<void>((resolve) => jsonServer.close(() => resolve()));
    }
  });

  it('decodes GRBL status reports and scans/probes host ports cleanly', async () => {
    const grbl = parseGrblStatusReport('<Idle|MPos:1.250,-2.500,0.500|FS:500,12000>');
    expect(grbl).not.toBeNull();
    expect(grbl!.axes?.X?.actualPosition).toBe(1.25);
    expect(grbl!.axes?.Y?.actualPosition).toBe(-2.5);
    expect(grbl!.axes?.Z?.actualPosition).toBe(0.5);
    expect(grbl!.spindle?.measuredRpm).toBe(12000);

    db = new AppDatabase(':memory:');
    const controller = new MockMotionController();

    const scan = await scanHostPorts();
    expect(scan.networkInterfaces.length).toBeGreaterThan(0);
    expect(Array.isArray(scan.serialPorts)).toBe(true);

    const simCtrl = db.getHardwareDevice('hw-controller-sim');
    expect((await probeHardwareDevice(simCtrl, controller.getStatus())).status).toBe('standby');

    controller.connect();
    expect((await probeHardwareDevice(simCtrl, controller.getStatus())).status).toBe('simulated');

    const servoA = db.getHardwareDevice('hw-servo-a');
    expect((await probeHardwareDevice(servoA, controller.getStatus())).status).toBe('disabled');

    const safety = db.getHardwareDevice('hw-safety-plc');
    expect((await probeHardwareDevice(safety, controller.getStatus())).message).toContain('IEC 60204-1');
  });
});
