import type { AxisId, AxisStatus, MachineStatus } from '../shared/contracts';

const axisIds: AxisId[] = ['X', 'Y', 'Z'];
const timestamp = () => new Date().toISOString();

export class MockMotionController {
  private connected = false;
  private readonly axes = new Map<AxisId, AxisStatus>(
    axisIds.map((axis) => [axis, {
      axis,
      unit: 'mm',
      commandedPosition: 0,
      actualPosition: 0,
      followingError: 0,
      velocity: 0,
      homed: false,
      servoEnabled: false,
      positiveLimit: false,
      negativeLimit: false,
      statusQuality: 'unknown',
      timestamp: timestamp(),
    }]),
  );

  getStatus(): MachineStatus {
    const allHomed = [...this.axes.values()].every((axis) => axis.homed);
    return {
      state: !this.connected ? 'OFFLINE' : allHomed ? 'READY' : 'CONNECTED_NOT_REFERENCED',
      connected: this.connected,
      simulation: true,
      controllerName: 'ZYVORA Virtual Controller',
      firmwareVersion: 'SIM 1.0',
      safetyStatus: 'unknown',
      mode: 'simulation',
      timestamp: timestamp(),
    };
  }

  getAxes() {
    return [...this.axes.values()].map((axis) => this.connected ? axis : { ...axis, statusQuality: 'unknown' as const });
  }

  connect() {
    this.connected = true;
    this.axes.forEach((axis) => {
      axis.statusQuality = 'valid';
      axis.timestamp = timestamp();
    });
    return this.getStatus();
  }

  disconnect() {
    this.connected = false;
    this.axes.forEach((axis) => {
      axis.servoEnabled = false;
      axis.statusQuality = 'unknown';
      axis.timestamp = timestamp();
    });
    return this.getStatus();
  }

  async homeAxis(axisId: AxisId) {
    this.requireConnected();
    const axis = this.requireAxis(axisId);
    await new Promise((resolve) => setTimeout(resolve, 350));
    axis.commandedPosition = 0;
    axis.actualPosition = 0;
    axis.followingError = 0;
    axis.velocity = 0;
    axis.homed = true;
    axis.servoEnabled = true;
    axis.timestamp = timestamp();
    return axis;
  }

  jog(axisId: AxisId, direction: -1 | 1, distance: number) {
    this.requireConnected();
    const axis = this.requireAxis(axisId);
    if (!axis.homed) throw new Error(`${axisId} must be referenced in simulation before jogging.`);
    const nextPosition = (axis.actualPosition ?? 0) + direction * distance;
    if (nextPosition < -50 || nextPosition > 50) throw new Error('Jog blocked by the simulation travel boundary (±50 mm).');
    axis.commandedPosition = nextPosition;
    axis.actualPosition = nextPosition;
    axis.followingError = 0;
    axis.velocity = 0;
    axis.servoEnabled = true;
    axis.statusQuality = 'valid';
    axis.timestamp = timestamp();
    return axis;
  }

  stopAxis(axisId: AxisId) {
    this.requireConnected();
    const axis = this.requireAxis(axisId);
    axis.velocity = 0;
    axis.commandedPosition = axis.actualPosition;
    axis.timestamp = timestamp();
    return axis;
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
