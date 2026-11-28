import { createHash } from 'node:crypto';
import type {
  AxisConfiguration,
  AxisStatus,
  ControllerCapabilities,
  MachineProgram,
  MachineStatus,
  SafetySystemStatus,
} from '../../../shared/contracts';
import type { JogRequest, ProgramValidationResult } from '../contracts/MotionController';

export class MotionRequestValidator {
  private readonly seenRequestIds = new Set<string>();

  validateJog(
    request: JogRequest,
    machine: MachineStatus,
    axis: AxisStatus | undefined,
    config: AxisConfiguration | undefined,
    capabilities: ControllerCapabilities,
    safety: SafetySystemStatus,
  ) {
    this.assertUniqueRequestId(request.requestId);
    this.assertMachineReadyForMotion(machine, safety);

    if (!axis || !config || !config.enabled) {
      throw new Error(`Axis ${request.axis} is not enabled on the active controller profile.`);
    }
    if (!capabilities.supportedAxes.includes(request.axis)) {
      throw new Error(`Controller adapter ${capabilities.adapterId} does not support axis ${request.axis}.`);
    }
    if (axis.statusQuality !== 'valid') {
      throw new Error(`Axis ${request.axis} telemetry is ${axis.statusQuality}; fresh feedback is required before jogging.`);
    }
    if (!axis.homed) {
      throw new Error(`${request.axis} must be referenced in simulation before jogging.`);
    }
    if (!Number.isFinite(request.distance) || request.distance <= 0) {
      throw new Error('Jog distance must be a positive finite number.');
    }
    const maxStep = axis.unit === 'deg' ? 45 : 5;
    if (request.distance > maxStep) {
      throw new Error(`Incremental jog step cannot exceed ${maxStep} ${axis.unit}.`);
    }
    if (request.speedMmS !== undefined && (request.speedMmS <= 0 || request.speedMmS > config.maxVelocity)) {
      throw new Error(`Requested jog speed exceeds configured limit (${config.maxVelocity} ${axis.unit}/s).`);
    }
    const nextPosition = (axis.actualPosition ?? 0) + request.direction * request.distance;
    if (nextPosition < config.travelMin || nextPosition > config.travelMax) {
      if (config.travelMin === -50 && config.travelMax === 50) {
        throw new Error('Jog blocked by the simulation travel boundary (±50 mm).');
      }
      throw new Error(
        `Jog blocked by axis ${request.axis} soft limit (${config.travelMin} to ${config.travelMax} ${axis.unit}).`,
      );
    }
  }

  validateSpindleCommand(targetRpm: number, machine: MachineStatus, safety: SafetySystemStatus) {
    this.assertMachineReadyForMotion(machine, safety);
    if (machine.testRigMode) {
      throw new Error('Spindle rotation is locked in Test-Rig mode (ZYVORA Roadmap Stage 1/2 safety rule).');
    }
    if (!Number.isFinite(targetRpm) || targetRpm < 100 || targetRpm > 24000) {
      throw new Error('Spindle speed must be between 100 and 24,000 RPM.');
    }
  }

  validateProgram(
    program: MachineProgram,
    axisConfigs: AxisConfiguration[],
    capabilities: ControllerCapabilities,
  ): ProgramValidationResult {
    const notes: string[] = [];
    const expectedHash = computeProgramHash(program);
    if (program.programHash && program.programHash !== expectedHash) {
      notes.push('Program integrity hash mismatch; file may be modified or corrupt.');
    }
    if (!program.waypoints.length) {
      notes.push('Program contains zero motion waypoints.');
    }

    const configMap = new Map(axisConfigs.map((cfg) => [cfg.axis, cfg]));
    for (const wp of program.waypoints) {
      const checks: [string, number][] = [
        ['X', wp.x],
        ['Y', wp.y],
        ['Z', wp.z],
      ];
      const aCfg = configMap.get('A');
      if (aCfg?.enabled) checks.push(['A', wp.a]);

      for (const [axisName, pos] of checks) {
        const cfg = configMap.get(axisName);
        if (!cfg) {
          notes.push(`Step ${wp.step}: axis ${axisName} missing in machine configuration.`);
          continue;
        }
        if (!capabilities.supportedAxes.includes(axisName)) {
          notes.push(`Step ${wp.step}: controller adapter does not support axis ${axisName}.`);
        }
        if (pos < cfg.travelMin || pos > cfg.travelMax) {
          notes.push(
            `Step ${wp.step} (${wp.label}): ${axisName}=${pos}${cfg.unit} exceeds travel envelope [${cfg.travelMin}, ${cfg.travelMax}] ${cfg.unit}.`,
          );
        }
      }

      if (wp.feedRateMmMin <= 0 || wp.feedRateMmMin > 3000) {
        notes.push(`Step ${wp.step}: feedrate ${wp.feedRateMmMin} mm/min out of allowable bounds (1–3000).`);
      }
      if (wp.spindleRpm < 0 || wp.spindleRpm > 24000) {
        notes.push(`Step ${wp.step}: spindle speed ${wp.spindleRpm} RPM out of bounds (0–24,000).`);
      }
      if (wp.pressureN < 0 || wp.pressureN > 50) {
        notes.push(`Step ${wp.step}: polishing pressure ${wp.pressureN} N out of bounds (0–50 N).`);
      }
    }

    const hasError = notes.length > 0;
    return {
      valid: !hasError,
      status: hasError ? 'Invalid' : 'Valid',
      notes: hasError ? notes : ['All waypoint bounds, feedrates, capabilities, and checksum verified.'],
      programHash: expectedHash,
    };
  }

  private assertUniqueRequestId(requestId?: string) {
    if (!requestId) return;
    if (this.seenRequestIds.has(requestId)) {
      throw new Error(`Duplicate command sequence rejected (${requestId}).`);
    }
    this.seenRequestIds.add(requestId);
    if (this.seenRequestIds.size > 500) {
      const oldest = this.seenRequestIds.values().next().value;
      if (oldest) this.seenRequestIds.delete(oldest);
    }
  }

  private assertMachineReadyForMotion(machine: MachineStatus, safety: SafetySystemStatus) {
    if (!machine.connected) {
      throw new Error('Connect to the simulation before using axis controls.');
    }
    if (machine.state === 'SAFETY_STOP' || safety.overallStatus === 'tripped_simulated') {
      throw new Error(`Motion blocked: safety trip active (${safety.activeTripReason ?? 'Independent safety interlock'}).`);
    }
    if (machine.state === 'FAULT') {
      throw new Error('Motion blocked: machine is in FAULT state. Complete recovery checklist first.');
    }
    if (machine.state === 'COMMUNICATION_LOST') {
      throw new Error('Motion blocked: controller communication lost.');
    }
  }
}

export function computeProgramHash(program: Pick<MachineProgram, 'name' | 'operationType' | 'waypoints' | 'calibrationVersion'>): string {
  const payload = JSON.stringify({
    name: program.name,
    operationType: program.operationType,
    calibrationVersion: program.calibrationVersion,
    waypoints: program.waypoints,
  });
  return createHash('sha256').update(payload).digest('hex').slice(0, 16);
}
