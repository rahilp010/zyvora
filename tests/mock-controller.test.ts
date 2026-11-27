import { describe, expect, it } from 'vitest';
import { MockMotionController } from '../src/main/mock-controller';

describe('MockMotionController', () => {
  it('starts offline and refuses setup commands until the simulation is connected', async () => {
    const controller = new MockMotionController();

    expect(controller.getStatus().state).toBe('OFFLINE');
    expect(controller.getAxes()[0].statusQuality).toBe('unknown');
    await expect(controller.homeAxis('X')).rejects.toThrow('Connect to the simulation');
  });

  it('requires an axis to be referenced before jogging', () => {
    const controller = new MockMotionController();
    controller.connect();

    expect(() => controller.jog('X', 1, 0.1)).toThrow('must be referenced');
  });

  it('updates only simulated feedback and enforces the illustrative travel boundary', async () => {
    const controller = new MockMotionController();
    controller.connect();
    await controller.homeAxis('X');

    expect(controller.jog('X', 1, 0.1).actualPosition).toBe(0.1);
    for (let step = 0; step < 9; step += 1) controller.jog('X', 1, 5);
    expect(() => controller.jog('X', 1, 5)).toThrow('simulation travel boundary');
    expect(controller.getStatus().simulation).toBe(true);

    controller.disconnect();
    expect(controller.getStatus().state).toBe('OFFLINE');
    expect(controller.getAxes()[0].statusQuality).toBe('unknown');
  });
});
