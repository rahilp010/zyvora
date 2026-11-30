import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { app, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { z } from 'zod';
import type { DashboardSnapshot } from '../shared/contracts';
import type { AppDatabase } from './database';
import type { HardwareGateway } from './hardware/services/HardwareGateway';
import { probeHardwareDevice, scanHostPorts } from './hardware/services/PortDiscoveryService';
import { generatePdfReportBuffer } from './reports/pdf-generator';

const axisSchema = z.string().regex(/^[A-Z]$/, 'Axis identifier is invalid.');
const adapterIdSchema = z.enum(['simulation', 'ethercat', 'modbus-tcp', 'serial-grbl', 'canopen', 'vendor-ethernet']);
const jobSchema = z.object({
  jobNumber: z.string().trim().min(1).max(40),
  customerReference: z.string().trim().max(120),
  diamondId: z.string().nullable().optional(),
  recipeId: z.string().nullable().optional(),
  shape: z.string().trim().min(1).max(60),
  operation: z.enum(['Cutting', 'Polishing', 'Inspection']),
  priority: z.enum(['Normal', 'High']),
  assignedOperator: z.string().trim().min(1).max(80),
});

const diamondDimensionsSchema = z.object({
  diameterMm: z.number().positive().max(100),
  lengthMm: z.number().positive().max(100),
  widthMm: z.number().positive().max(100),
  totalDepthMm: z.number().positive().max(100),
  tablePercent: z.number().min(20).max(95),
  crownAngleDeg: z.number().min(5).max(65),
  crownHeightPercent: z.number().min(2).max(40),
  pavilionAngleDeg: z.number().min(15).max(65),
  pavilionDepthPercent: z.number().min(15).max(75),
  girdleThicknessPercent: z.number().min(0.5).max(15),
  culetPercent: z.number().min(0).max(15),
});

const facetSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(60),
  tier: z.enum(['Table', 'Crown', 'Girdle', 'Pavilion', 'Culet']),
  azimuthDeg: z.number().min(0).max(360),
  elevationDeg: z.number().min(0).max(90),
  rotaryIndexDeg: z.number().min(-360).max(360),
  targetDepthMm: z.number().min(0).max(50),
  feedRateMmMin: z.number().positive().max(3000),
  spindleRpm: z.number().min(0).max(24000),
  polishingPressureN: z.number().min(0).max(50),
  polishingDwellSec: z.number().min(0).max(600),
});

const diamondSchema = z.object({
  internalReference: z.string().trim().min(1).max(40),
  shape: z.string().trim().min(1).max(60),
  materialType: z.string().trim().min(1).max(80),
  carat: z.number().positive().max(100).nullable(),
  notes: z.string().trim().max(1000),
  dimensions: diamondDimensionsSchema.partial().optional(),
  facets: z.array(facetSchema).optional(),
});

const calibrationPointSchema = z.object({
  targetPosition: z.number().finite(),
  forwardActual: z.number().finite(),
  reverseActual: z.number().finite(),
  encoderCounts: z.number().finite(),
  errorUm: z.number().finite(),
  backlashUm: z.number().finite(),
});

const calibrationSchema = z.object({
  axisName: axisSchema,
  method: z.string().trim().min(1).max(120),
  instrumentReference: z.string().trim().min(1).max(120),
  performedBy: z.string().trim().min(1).max(80),
  dueAt: z.string().datetime(),
  note: z.string().trim().max(1000),
  targetToleranceUm: z.number().positive().max(100).optional(),
  ambientTempC: z.number().finite().nullable().optional(),
  encoderVerified: z.boolean().optional(),
  backlashCompMm: z.number().min(0).max(0.5).optional(),
  points: z.array(calibrationPointSchema).optional(),
});

const recipeSchema = z.object({
  name: z.string().trim().min(1).max(100),
  operationType: z.enum(['Cutting', 'Polishing']),
  shapeFamily: z.string().trim().min(1).max(60),
  spindleRpm: z.number().min(100).max(24000),
  feedRateMmMin: z.number().positive().max(3000),
  targetPressureN: z.number().min(0).max(50),
  oscillationHz: z.number().min(0).max(30),
  dwellSeconds: z.number().min(1).max(600),
  scaifeOrToolSpec: z.string().trim().min(1).max(120),
  maxTempC: z.number().min(20).max(100),
  maxVibrationMmS: z.number().positive().max(25),
  authoredBy: z.string().trim().min(1).max(80),
});

const axisConfigSchema = z.object({
  axis: axisSchema,
  unit: z.enum(['mm', 'deg']),
  enabled: z.boolean(),
  travelMin: z.number().finite(),
  travelMax: z.number().finite(),
  maxVelocity: z.number().positive().max(2000),
  maxAcceleration: z.number().positive().max(5000),
  followingErrorLimit: z.number().positive().max(5),
  backlashCompMm: z.number().min(0).max(0.5),
  encoderType: z.enum(['Linear scale', 'Servo rotary encoder', 'Closed-loop stepper']),
  encoderResolutionUm: z.number().positive().max(100),
  calibrationVersion: z.string().trim().min(1).max(60),
});

const visionInspectionSchema = z.object({
  jobId: z.string().nullable(),
  diamondId: z.string().nullable(),
  inspectionType: z.enum(['Alignment', 'Optical measurement', 'Before capture', 'After capture']),
  offsetXMm: z.number().finite().min(-25).max(25),
  offsetYMm: z.number().finite().min(-25).max(25),
  orientationDeg: z.number().finite().min(-180).max(180),
  measuredDiameterMm: z.number().positive().max(100),
  measuredTablePercent: z.number().min(10).max(98),
  confidenceScore: z.number().min(0).max(100),
  alignmentApplied: z.boolean(),
  imageDataUrl: z.string().max(4_000_000).optional(),
  result: z.enum(['Pass', 'Review', 'Fail']),
  inspectedBy: z.string().trim().min(1).max(80),
  notes: z.string().trim().max(1000),
});

const cameraCalibrationSchema = z.object({
  cameraName: z.string().trim().min(1).max(100),
  lensSpec: z.string().trim().min(1).max(100),
  calibrationTarget: z.string().trim().min(1).max(120),
  pixelToMmScale: z.number().positive().max(10),
  distortionK1: z.number().finite().min(-1).max(1),
  originOffsetXMm: z.number().finite().min(-50).max(50),
  originOffsetYMm: z.number().finite().min(-50).max(50),
  rotationDeg: z.number().finite().min(-180).max(180),
  repeatabilityUm: z.number().positive().max(500),
  calibratedBy: z.string().trim().min(1).max(80),
  dueAt: z.string().datetime(),
});

const hardwareDeviceSchema = z.object({
  name: z.string().trim().min(1).max(100),
  category: z.enum(['controller', 'servo', 'spindle', 'camera', 'safety', 'sensor']),
  vendorModel: z.string().trim().min(1).max(140),
  transport: z.enum(['simulation', 'ethercat', 'modbus-tcp', 'serial', 'canopen', 'ethernet', 'usb', 'hardwired']),
  port: z.string().trim().min(1).max(120),
  baudOrRate: z.string().trim().min(1).max(60),
  unitOrNodeId: z.string().trim().min(1).max(60),
  firmwareOrRev: z.string().trim().min(1).max(60),
  adapterId: adapterIdSchema.nullable().optional(),
  axisId: axisSchema.nullable().optional(),
  enabled: z.boolean(),
  isSimulated: z.boolean(),
  notes: z.string().trim().max(500),
});

function assertTrustedSender(event: IpcMainInvokeEvent) {
  const frame = event.senderFrame;
  if (!frame || frame !== event.sender.mainFrame) {
    throw new Error('IPC is restricted to the application main frame.');
  }
  const url = new URL(frame.url);
  const isDevelopment =
    process.env.ELECTRON_RENDERER_URL && ['localhost', '127.0.0.1'].includes(url.hostname);
  if (url.protocol !== 'file:' && !isDevelopment) {
    throw new Error('IPC request came from an untrusted origin.');
  }
}

function formatIpcError(reason: unknown): string {
  if (reason instanceof z.ZodError) {
    const issues = reason.issues.slice(0, 2).map((issue) => {
      const path = issue.path.length ? `${issue.path.join('.')}: ` : '';
      return `${path}${issue.message}`;
    });
    return issues.length ? `Validation error — ${issues.join(' · ')}` : 'Invalid input provided.';
  }
  if (reason instanceof Error) {
    return reason.message || 'The requested operation failed.';
  }
  return String(reason || 'The requested operation failed.');
}

function registerHandler(
  channel: string,
  handler: (_event: IpcMainInvokeEvent, input?: unknown) => unknown,
) {
  ipcMain.handle(channel, async (event, input) => {
    assertTrustedSender(event);
    try {
      return await handler(event, input);
    } catch (reason) {
      return { __zyvoraIpcError: formatIpcError(reason) };
    }
  });
}

export function registerIpcHandlers(database: AppDatabase, gateway: HardwareGateway) {
  let activeRunId: string | null = null;
  let activeJobId: string | null = null;

  gateway.subscribe((event) => {
    try {
      if (event.type === 'alarm.raised') {
        database.recordEvent({
          eventCode: event.eventCode,
          severity: event.severity,
          category: event.category,
          source: event.source,
          message: event.message,
          recommendedAction: event.recommendedAction,
          machineStateAtEvent: event.machineState,
        });
        if (activeRunId) {
          database.updateExecutionRun(activeRunId, {
            status: 'Faulted',
            summaryNote: `${event.eventCode}: ${event.message}`,
          });
          activeRunId = null;
        }
      } else if (event.type === 'program.progress' && activeRunId) {
        const sensors = gateway.getSensorTelemetry();
        const maxErr = gateway.getAxes().reduce((m, a) => Math.max(m, Math.abs(a.followingError ?? 0)), 0);
        database.updateExecutionRun(activeRunId, {
          progress: event.progress,
          maxFollowingErrorMm: maxErr,
          peakTempC: sensors.spindleTempC,
          peakVibrationMmS: sensors.vibrationMmS,
        });
        if (activeJobId && event.progress < 100) {
          try {
            const job = database.getSnapshot().jobs.find((j) => j.id === activeJobId);
            if (job && job.status === 'Queued') {
              database.updateJobStatus(activeJobId, 'In progress');
            }
          } catch {
            // ignore
          }
        }
      } else if (event.type === 'program.completed' && activeRunId) {
        database.updateExecutionRun(activeRunId, {
          status: 'Completed',
          progress: 100,
          summaryNote: event.result,
        });
        if (activeJobId) {
          try {
            database.updateJobStatus(activeJobId, 'Complete');
          } catch {
            // ignore
          }
        }
        activeRunId = null;
        activeJobId = null;
      }
    } catch (err) {
      console.error('[ZYVORA gateway subscriber]', err);
    }
  });

  const getSnapshot = (): DashboardSnapshot => ({
    machine: gateway.getMachineStatus(),
    capabilities: gateway.getCapabilities(),
    axes: gateway.getAxes(),
    spindle: gateway.getSpindleStatus(),
    sensors: gateway.getSensorTelemetry(),
    safety: gateway.getSafetyStatus(),
    telemetryHistory: gateway.getTelemetryHistory(),
    protocolTrace: gateway.getProtocolTrace(),
    ...database.getSnapshot(),
  });

  registerHandler('app:snapshot', () => getSnapshot());

  registerHandler('machine:switch-mode', async (_event, input) => {
    const mode = z.enum(['production', 'simulation']).parse(input);
    if (gateway.getMachineStatus().state === 'RUNNING') {
      throw new Error('Cannot switch operating mode while a machine program is running. Stop or abort first.');
    }
    const saved = database.setOperatingMode(mode);
    await gateway.selectAdapter(saved.controllerAdapter, saved.controllerEndpoint);
    if (mode === 'simulation') {
      await gateway.connect({
        adapterId: 'simulation',
        endpoint: 'virtual://local-sim',
        testRigMode: saved.testRigMode,
        rotaryAxisEnabled: saved.rotaryAxisEnabled,
      });
      database.recordEvent({
        eventCode: 'MOD-200',
        severity: 'Info',
        category: 'Controller',
        source: 'ModeSwitch',
        message: 'Switched to Simulation Mode (virtual simulation controller online).',
        recommendedAction: 'Use Simulation Mode for virtual testing; click Switch to Real Mode to return to Production hardware.',
        machineStateAtEvent: gateway.getMachineStatus().state,
      });
    } else {
      try {
        await gateway.connect({
          adapterId: saved.realControllerAdapter,
          endpoint: saved.realControllerEndpoint,
          testRigMode: saved.testRigMode,
          rotaryAxisEnabled: saved.rotaryAxisEnabled,
        });
        database.recordHardwareProbe(
          'hw-controller-primary',
          true,
          `Connected to ${saved.realControllerAdapter} @ ${saved.realControllerEndpoint}`,
          0,
          new Date().toISOString(),
        );
      } catch (reason) {
        database.recordHardwareProbe(
          'hw-controller-primary',
          false,
          reason instanceof Error ? reason.message : 'Controller unreachable',
          0,
          new Date().toISOString(),
        );
      }
      database.recordEvent({
        eventCode: 'MOD-100',
        severity: 'Info',
        category: 'Controller',
        source: 'ModeSwitch',
        message: `Switched to Production Real Mode (${saved.realControllerAdapter} @ ${saved.realControllerEndpoint}).`,
        recommendedAction: 'Check live hardware connections and ports in Hardware Manager.',
        machineStateAtEvent: gateway.getMachineStatus().state,
      });
    }
    return gateway.getMachineStatus();
  });

  registerHandler('machine:connect-simulation', async (_event, input) => {
    const parsed = z
      .object({
        adapterId: adapterIdSchema.optional(),
        endpoint: z.string().trim().max(120).optional(),
        testRigMode: z.boolean().optional(),
        rotaryAxisEnabled: z.boolean().optional(),
      })
      .optional()
      .parse(input);
    if (parsed?.adapterId || parsed?.endpoint) {
      database.updateDiscoveryProfile({
        ...(parsed.adapterId ? { controllerAdapter: parsed.adapterId } : {}),
        ...(parsed.endpoint ? { controllerEndpoint: parsed.endpoint } : {}),
      });
    }
    try {
      const status = await gateway.connect(parsed);
      if (parsed?.adapterId !== 'simulation') {
        database.recordHardwareProbe(
          'hw-controller-primary',
          true,
          `Connected ${status.adapterId} @ ${status.endpoint}`,
          0,
          new Date().toISOString(),
        );
      }
      return status;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Unable to connect to hardware controller.';
      if (parsed?.adapterId !== 'simulation') {
        database.recordHardwareProbe('hw-controller-primary', false, message, 0, new Date().toISOString());
      }
      throw new Error(message);
    }
  });

  registerHandler('machine:disconnect-simulation', () => gateway.disconnect());
  registerHandler('machine:ping', () => gateway.pingHeartbeat());
  registerHandler('machine:home-axis', (_event, input) => gateway.homeAxis(axisSchema.parse(input)));
  registerHandler('machine:home-all', () => gateway.homeAll());
  registerHandler('machine:set-work-zero', (_event, input) => gateway.setWorkZero(axisSchema.parse(input)));
  registerHandler('machine:clear-work-zero', (_event, input) => gateway.clearWorkZero(axisSchema.parse(input)));

  registerHandler('machine:jog-axis', (_event, input) => {
    const request = z.object({
      axis: axisSchema,
      direction: z.union([z.literal(-1), z.literal(1)]),
      distance: z.number().finite().positive().max(45),
      speedMmS: z.number().finite().positive().max(500).optional(),
    }).parse(input);
    return gateway.jog(request.axis, request.direction, request.distance, request.speedMmS);
  });

  registerHandler('machine:stop-axis', (_event, input) => gateway.stopAxis(axisSchema.parse(input)));
  registerHandler('machine:controlled-stop', async () => {
    if (activeRunId) {
      database.updateExecutionRun(activeRunId, { status: 'Aborted', summaryNote: 'Stopped by operator Controlled Stop.' });
      activeRunId = null;
    }
    return gateway.controlledStop();
  });

  registerHandler('machine:start-spindle', (_event, input) => {
    const req = z.object({
      targetRpm: z.number().finite().min(100).max(24000),
      direction: z.enum(['CW', 'CCW']),
    }).parse(input);
    return gateway.startSpindle(req.targetRpm, req.direction);
  });

  registerHandler('machine:stop-spindle', () => gateway.stopSpindle());
  registerHandler('machine:set-pressure', (_event, input) =>
    gateway.setPolishingPressure(z.number().finite().min(0).max(50).parse(input)),
  );

  registerHandler('machine:inject-fault', (_event, input) =>
    gateway.injectFaultScenario(
      z.enum(['ESTOP_TRIP', 'DOOR_OPEN', 'FOLLOWING_ERROR', 'LIMIT_TRIP', 'COMM_LOSS', 'SPINDLE_OVERLOAD']).parse(input),
    ),
  );

  registerHandler('machine:recover-fault', (_event, input) =>
    gateway.recoverFault(z.boolean().parse(input)),
  );

  registerHandler('machine:apply-vision-alignment', async (_event, input) => {
    const req = z.object({
      offsetXMm: z.number().finite().min(-15).max(15),
      offsetYMm: z.number().finite().min(-15).max(15),
      offsetADeg: z.number().finite().min(-180).max(180).optional(),
    }).parse(input);
    const updated = [
      await gateway.setWorkZero('X', req.offsetXMm),
      await gateway.setWorkZero('Y', req.offsetYMm),
    ];
    if (req.offsetADeg !== undefined && gateway.getMachineStatus().rotaryAxisEnabled) {
      updated.push(await gateway.setWorkZero('A', req.offsetADeg));
    }
    return updated;
  });

  registerHandler('jobs:create', (_event, input) => database.createJob(jobSchema.parse(input)));
  registerHandler('jobs:update-status', (_event, input) => {
    const req = z.object({
      id: z.string().uuid(),
      status: z.enum(['Queued', 'In progress', 'On hold', 'Complete']),
    }).parse(input);
    return database.updateJobStatus(req.id, req.status);
  });
  registerHandler('jobs:delete', (_event, input) => database.deleteJob(z.string().uuid().parse(input)));

  registerHandler('diamonds:create', (_event, input) => database.createDiamond(diamondSchema.parse(input)));
  registerHandler('diamonds:update-geometry', (_event, input) => {
    const req = z.object({
      id: z.string().min(1),
      dimensions: diamondDimensionsSchema,
      facets: z.array(facetSchema).min(1),
      notes: z.string().max(1000).optional(),
    }).parse(input);
    return database.updateDiamondGeometry(req);
  });
  registerHandler('diamonds:transition-approval', (_event, input) => {
    const req = z.object({
      id: z.string().min(1),
      status: z.enum(['Draft', 'In review', 'Approved']),
      actor: z.string().trim().min(1).max(80),
    }).parse(input);
    return database.transitionDiamondApproval(req.id, req.status, req.actor);
  });

  registerHandler('recipes:create', (_event, input) => database.createRecipe(recipeSchema.parse(input)));
  registerHandler('recipes:approve', (_event, input) => {
    const req = z.object({ id: z.string().min(1), approver: z.string().trim().min(1).max(80) }).parse(input);
    return database.approveRecipe(req.id, req.approver);
  });

  registerHandler('programs:generate', (_event, input) => {
    const req = z.object({
      name: z.string().trim().min(1).max(100),
      jobId: z.string().nullable(),
      diamondId: z.string().nullable(),
      recipeId: z.string().nullable(),
      operationType: z.enum(['Cutting', 'Polishing']),
    }).parse(input);
    const activeCal = database.getSnapshot().calibrations[0]?.calibrationRevision ?? 'CAL-SIM-R1';
    return database.generateProgram(req, activeCal);
  });

  registerHandler('programs:approve', (_event, input) => {
    const req = z.object({ id: z.string().min(1), approver: z.string().trim().min(1).max(80) }).parse(input);
    return database.approveProgram(req.id, req.approver);
  });

  registerHandler('programs:start', async (_event, input) => {
    const programId = z.string().min(1).parse(input);
    const program = database.getProgram(programId);
    const profile = database.getDiscoveryProfile();
    await gateway.executeProgram(program);

    const runId = randomUUID();
    activeRunId = runId;
    activeJobId = program.jobId;
    return database.createExecutionRun({
      id: runId,
      jobId: program.jobId,
      programId: program.id,
      recipeId: program.recipeId,
      operationType: program.operationType,
      mode: gateway.getMachineStatus().testRigMode ? 'Test rig' : 'Simulation',
      operator: profile.activeOperator,
      summaryNote: `Executed ${program.name} [${program.programHash}]`,
    });
  });

  registerHandler('programs:hold', async () => {
    await gateway.holdProgram();
    if (activeRunId) database.updateExecutionRun(activeRunId, { status: 'Held' });
    return gateway.getMachineStatus();
  });

  registerHandler('programs:resume', async () => {
    await gateway.resumeProgram();
    if (activeRunId) database.updateExecutionRun(activeRunId, { status: 'Running' });
    return gateway.getMachineStatus();
  });

  registerHandler('programs:abort', async () => {
    await gateway.abortProgram();
    if (activeRunId) {
      database.updateExecutionRun(activeRunId, { status: 'Aborted', summaryNote: 'Aborted by operator.' });
      activeRunId = null;
      activeJobId = null;
    }
    return gateway.getMachineStatus();
  });

  registerHandler('events:acknowledge', (_event, input) => {
    const actor = database.getDiscoveryProfile().activeOperator;
    return database.acknowledgeEvent(z.string().uuid().parse(input), actor);
  });

  registerHandler('calibrations:create', (_event, input) => {
    const parsed = calibrationSchema.parse(input);
    const created = database.createCalibration(parsed);
    const axisCfg = database.getAxisConfigs().find((a) => a.axis === parsed.axisName);
    if (axisCfg) gateway.setAxisConfiguration(axisCfg);
    return created;
  });

  registerHandler('calibrations:accuracy-check', (_event, input) =>
    gateway.runAxisAccuracyCheck(axisSchema.parse(input)),
  );

  registerHandler('settings:save-axis-config', (_event, input) => {
    const parsed = axisConfigSchema.parse(input);
    if (parsed.travelMin >= parsed.travelMax) {
      throw new Error('Travel minimum must be strictly less than travel maximum.');
    }
    const saved = database.saveAxisConfig(parsed);
    gateway.setAxisConfiguration(saved);
    return saved;
  });

  registerHandler('vision:save-inspection', async (_event, input) => {
    const parsed = visionInspectionSchema.parse(input);
    let imagePath: string | null = null;
    if (parsed.imageDataUrl && parsed.imageDataUrl.startsWith('data:image/png;base64,')) {
      const dir = join(app.getPath('userData'), 'inspections');
      mkdirSync(dir, { recursive: true });
      const fileName = `inspection-${Date.now()}-${randomUUID().slice(0, 8)}.png`;
      imagePath = join(dir, fileName);
      const base64 = parsed.imageDataUrl.replace(/^data:image\/png;base64,/, '');
      await writeFile(imagePath, Buffer.from(base64, 'base64'));
    }
    return database.saveVisionInspection(parsed, imagePath);
  });

  registerHandler('vision:save-camera-calibration', (_event, input) =>
    database.saveCameraCalibration(cameraCalibrationSchema.parse(input)),
  );

  registerHandler('settings:update-profile', async (_event, input) => {
    const patch = z.object({
      buildType: z.enum(['New diamond-cutting machine', 'Existing machine retrofit']).optional(),
      machineModel: z.string().trim().min(1).max(80).optional(),
      diamondType: z.enum(['Natural diamond', 'Lab-grown diamond', 'Both natural and lab-grown']).optional(),
      cuttingProcesses: z.array(z.string().trim().min(1)).optional(),
      rotaryAxisEnabled: z.boolean().optional(),
      hardwareSummary: z.string().trim().max(400).optional(),
      automationLevel: z.enum(['Fully automatic cutting & polishing', 'Operator-assisted automation']).optional(),
      positioningTargetUm: z.number().positive().max(100).optional(),
      operatingMode: z.enum(['production', 'simulation']).optional(),
      controllerAdapter: adapterIdSchema.optional(),
      controllerEndpoint: z.string().trim().max(120).optional(),
      realControllerAdapter: z.enum(['ethercat', 'modbus-tcp', 'serial-grbl', 'canopen', 'vendor-ethernet']).optional(),
      realControllerEndpoint: z.string().trim().max(120).optional(),
      activeOperator: z.string().trim().min(1).max(80).optional(),
      activeRole: z.enum(['Viewer', 'Operator', 'Setup technician', 'Maintenance', 'Process engineer', 'Approver', 'Administrator']).optional(),
      testRigMode: z.boolean().optional(),
    }).parse(input);

    const saved = database.updateDiscoveryProfile(patch);
    if (patch.controllerAdapter !== undefined || patch.controllerEndpoint !== undefined || patch.operatingMode !== undefined) {
      await gateway.selectAdapter(saved.controllerAdapter, saved.controllerEndpoint);
    }
    if (patch.testRigMode !== undefined) {
      gateway.setTestRigMode(patch.testRigMode);
    }
    if (patch.rotaryAxisEnabled !== undefined) {
      gateway.setRotaryAxisEnabled(patch.rotaryAxisEnabled);
    }
    return saved;
  });

  registerHandler('settings:update-safety-checklist', (_event, input) => {
    const req = z.object({
      id: z.string().min(1),
      verifiedByEngineering: z.boolean(),
      notes: z.string().trim().max(400),
    }).parse(input);
    return database.updateSafetyChecklistItem(req.id, req.verifiedByEngineering, req.notes);
  });

  registerHandler('hardware:scan-ports', () => scanHostPorts());

  registerHandler('hardware:create', (_event, input) =>
    database.createHardwareDevice(hardwareDeviceSchema.parse(input)),
  );

  registerHandler('hardware:update', async (_event, input) => {
    const parsed = hardwareDeviceSchema.extend({ id: z.string().min(1) }).parse(input);
    const saved = database.updateHardwareDevice(parsed);
    if (saved.id === 'hw-servo-a') {
      gateway.setRotaryAxisEnabled(saved.enabled);
    }
    if (saved.isPrimaryController && saved.adapterId) {
      await gateway.selectAdapter(saved.adapterId);
    }
    return saved;
  });

  registerHandler('hardware:delete', (_event, input) =>
    database.deleteHardwareDevice(z.string().min(1).parse(input)),
  );

  registerHandler('hardware:probe', async (_event, input) => {
    const device = database.getHardwareDevice(z.string().min(1).parse(input));
    const result = await probeHardwareDevice(device, gateway.getMachineStatus());
    database.recordHardwareProbe(device.id, result.ok, result.message, result.latencyMs, result.checkedAt);
    return result;
  });

  registerHandler('hardware:activate-controller', async (_event, input) => {
    const id = z.string().min(1).parse(input);
    const savedProfile = database.activateControllerDevice(id);
    await gateway.selectAdapter(savedProfile.controllerAdapter, savedProfile.controllerEndpoint);
    return savedProfile;
  });

  registerHandler('reports:export', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Export ZYVORA activity report (JSON)',
      defaultPath: `zyvora-report-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON report', extensions: ['json'] }],
    });
    if (canceled || !filePath) return 'Report export cancelled.';
    await writeFile(filePath, JSON.stringify(database.getReportData(), null, 2), { encoding: 'utf8' });
    return `Report saved to ${filePath}`;
  });

  registerHandler('reports:export-pdf', async (_event, input) => {
    const req = z.object({
      kind: z.enum(['production', 'job', 'calibration']),
      id: z.string().optional(),
    }).parse(input);
    const snap = getSnapshot();
    const pdfBuffer = generatePdfReportBuffer({
      kind: req.kind,
      targetId: req.id,
      generatedAt: new Date().toISOString(),
      machine: snap.machine,
      profile: snap.profile,
      jobs: snap.jobs,
      diamonds: snap.diamonds,
      calibrations: snap.calibrations,
      executionRuns: snap.executionRuns,
      inspections: snap.inspections,
      events: snap.events,
    });
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: `Export ZYVORA ${req.kind} PDF report`,
      defaultPath: `zyvora-${req.kind}-report-${new Date().toISOString().slice(0, 10)}.pdf`,
      filters: [{ name: 'PDF Document', extensions: ['pdf'] }],
    });
    if (canceled || !filePath) return 'PDF export cancelled.';
    await writeFile(filePath, pdfBuffer);
    return `PDF report saved to ${filePath}`;
  });

  registerHandler('database:integrity-check', () => database.runIntegrityCheck());
  registerHandler('database:clear-sample-data', () => database.clearSampleData());

  registerHandler('database:backup', async () => {
    const { canceled, filePath } = await dialog.showSaveDialog({
      title: 'Save ZYVORA workspace backup',
      defaultPath: `zyvora-backup-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'ZYVORA Backup', extensions: ['json'] }],
    });
    if (canceled || !filePath) return 'Backup cancelled.';
    await writeFile(filePath, JSON.stringify(database.exportBackupPayload(), null, 2), { encoding: 'utf8' });
    return `Validated workspace backup saved to ${filePath}`;
  });

  registerHandler('database:restore', async () => {
    if (gateway.getMachineStatus().state === 'RUNNING') {
      throw new Error('Restore is blocked while machine execution is running.');
    }
    const { canceled, filePaths } = await dialog.showOpenDialog({
      title: 'Restore ZYVORA workspace backup',
      filters: [{ name: 'ZYVORA Backup', extensions: ['json'] }],
      properties: ['openFile'],
    });
    if (canceled || filePaths.length === 0) return 'Restore cancelled.';
    const raw = await readFile(filePaths[0], 'utf8');
    const msg = database.restoreBackupPayload(raw);
    const profile = database.getDiscoveryProfile();
    gateway.setTestRigMode(profile.testRigMode);
    gateway.setRotaryAxisEnabled(profile.rotaryAxisEnabled);
    return msg;
  });
}
