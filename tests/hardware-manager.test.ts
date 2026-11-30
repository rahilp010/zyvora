import { createServer } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { AppDatabase } from '../src/main/database';
import { MockMotionController } from '../src/main/hardware/adapters/MockMotionController';
import { probeHardwareDevice, scanHostPorts } from '../src/main/hardware/services/PortDiscoveryService';

describe('Hardware Manager Persistence, Port Discovery & Probing', () => {
  let db: AppDatabase | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  it('seeds default hardware devices and supports CRUD + active controller switching', () => {
    db = new AppDatabase(':memory:');
    const snapshot = db.getSnapshot();
    expect(snapshot.hardwareDevices.length).toBeGreaterThanOrEqual(9);

    const primary = snapshot.hardwareDevices.find((d) => d.isPrimaryController);
    expect(primary).toBeDefined();
    expect(primary!.port).toBe('virtual://local-sim');

    // Create custom GRBL controller on COM4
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
    expect(created.isPrimaryController).toBe(false);

    // Update port and notes
    const updated = db.updateHardwareDevice({ ...created, port: 'COM5', notes: 'Moved USB port' });
    expect(updated.port).toBe('COM5');
    expect(updated.notes).toBe('Moved USB port');

    // Activate as primary controller and verify discovery profile syncs
    const nextProfile = db.activateControllerDevice(updated.id);
    expect(nextProfile.controllerAdapter).toBe('serial-grbl');
    expect(nextProfile.controllerEndpoint).toBe('COM5');

    // Cannot delete primary controller, can delete non-primary
    expect(() => db!.deleteHardwareDevice(updated.id)).toThrow('Cannot delete the primary active controller');
    db.activateControllerDevice(primary!.id);
    db.deleteHardwareDevice(updated.id);
    expect(db.getHardwareDevices().some((d) => d.id === updated.id)).toBe(false);
  });

  it('scans host network interfaces and probes virtual, disabled, hardwired, and real TCP endpoints', async () => {
    db = new AppDatabase(':memory:');
    const controller = new MockMotionController();

    const scan = await scanHostPorts();
    expect(scan.networkInterfaces.length).toBeGreaterThan(0);
    expect(Array.isArray(scan.serialPorts)).toBe(true);

    // Virtual controller: standby when offline, simulated when connected
    const primary = db.getHardwareDevices().find((d) => d.isPrimaryController)!;
    const offlineProbe = await probeHardwareDevice(primary, controller.getStatus());
    expect(offlineProbe.ok).toBe(false);
    expect(offlineProbe.status).toBe('standby');

    controller.connect();
    const onlineProbe = await probeHardwareDevice(primary, controller.getStatus());
    expect(onlineProbe.ok).toBe(true);
    expect(onlineProbe.status).toBe('simulated');

    // Disabled device reports disabled
    const servoA = db.getHardwareDevice('hw-servo-a');
    expect(servoA.enabled).toBe(false);
    const disabledProbe = await probeHardwareDevice(servoA, controller.getStatus());
    expect(disabledProbe.status).toBe('disabled');

    // Hardwired safety device reports independent status
    const safety = db.getHardwareDevice('hw-safety-plc');
    const safetyProbe = await probeHardwareDevice(safety, controller.getStatus());
    expect(safetyProbe.message).toContain('IEC 60204-1');

    // Real TCP socket probe against an ephemeral local server
    const server = createServer((socket) => {
      socket.on('data', () => {
        socket.write(Buffer.from([0x00, 0x01, 0x00, 0x00, 0x00, 0x03, 0x01, 0x03, 0x00]));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected TCP port.');

    try {
      const tcpDevice = db.createHardwareDevice({
        name: 'Local Modbus Loopback PLC',
        category: 'sensor',
        vendorModel: 'Test TCP Endpoint',
        transport: 'modbus-tcp',
        port: `127.0.0.1:${address.port}`,
        baudOrRate: '20 Hz Poll',
        unitOrNodeId: 'Unit #1',
        firmwareOrRev: 'v1.0',
        enabled: true,
        isSimulated: false,
        notes: 'Ephemeral TCP server probe test',
      });
      const tcpProbe = await probeHardwareDevice(tcpDevice, controller.getStatus());
      expect(tcpProbe.ok).toBe(true);
      expect(tcpProbe.status).toBe('online');
      expect(tcpProbe.latencyMs).toBeGreaterThanOrEqual(1);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
