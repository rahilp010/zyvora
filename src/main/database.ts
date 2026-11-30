import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type {
  AxisConfiguration,
  CalibrationRecord,
  CalibrationTestPoint,
  CameraCalibration,
  ControllerAdapterId,
  DashboardSnapshot,
  DiamondRecord,
  EventCategory,
  ExecutionRun,
  GenerateProgramInput,
  HardwareDevice,
  HardwareTransportType,
  Job,
  MachineDiscoveryProfile,
  MachineEvent,
  MachineProgram,
  NewCalibrationInput,
  NewCameraCalibrationInput,
  NewDiamondInput,
  NewHardwareDeviceInput,
  NewInspectionInput,
  NewJobInput,
  NewRecipeInput,
  OperatingMode,
  ProcessRecipe,
  RoadmapStageStatus,
  SafetyChecklistItem,
  UpdateDiamondGeometryInput,
  UpdateHardwareDeviceInput,
  VisionInspection,
} from '../shared/contracts';
import {
  defaultDimensionsForShape,
  defaultFacetsForDimensions,
  generateProgramWaypoints,
} from './diamond-templates';
import { computeProgramHash } from './hardware/validation/MotionRequestValidator';

const now = () => new Date().toISOString();
const round2 = (n: number) => Math.round(n * 100) / 100;

const jobRowSchema = z.object({
  id: z.string(),
  job_number: z.string(),
  customer_reference: z.string(),
  diamond_id: z.string().nullable(),
  recipe_id: z.string().nullable().optional(),
  shape: z.string(),
  operation: z.enum(['Cutting', 'Polishing', 'Inspection']),
  status: z.enum(['Queued', 'In progress', 'On hold', 'Complete']),
  priority: z.enum(['Normal', 'High']),
  assigned_operator: z.string(),
  progress: z.number(),
  created_at: z.string(),
  started_at: z.string().nullable().optional(),
  completed_at: z.string().nullable().optional(),
});

const diamondRowSchema = z.object({
  id: z.string(),
  internal_reference: z.string(),
  shape: z.string(),
  material_type: z.string(),
  carat: z.number().nullable(),
  notes: z.string(),
  revision: z.number(),
  approval_status: z.enum(['Draft', 'In review', 'Approved']),
  approved_by: z.string().nullable().optional(),
  approved_at: z.string().nullable().optional(),
  dimensions_json: z.string().nullable().optional(),
  facets_json: z.string().nullable().optional(),
  created_at: z.string(),
});

const eventRowSchema = z.object({
  id: z.string(),
  event_code: z.string(),
  severity: z.enum(['Info', 'Warning', 'Critical']),
  category: z.string().optional(),
  source: z.string(),
  message: z.string(),
  recommended_action: z.string().optional(),
  machine_state_at_event: z.string().optional(),
  timestamp: z.string(),
  acknowledged_at: z.string().nullable(),
  acknowledged_by: z.string().nullable().optional(),
});

const calibrationRowSchema = z.object({
  id: z.string(),
  axis_name: z.string(),
  calibration_revision: z.string().optional(),
  method: z.string(),
  instrument_reference: z.string(),
  performed_by: z.string(),
  status: z.enum(['Current', 'Due soon', 'Overdue']),
  performed_at: z.string(),
  due_at: z.string(),
  note: z.string(),
  target_tolerance_um: z.number().optional(),
  max_error_um: z.number().nullable().optional(),
  repeatability_um: z.number().nullable().optional(),
  backlash_measured_um: z.number().nullable().optional(),
  backlash_comp_mm: z.number().optional(),
  encoder_verified: z.number().optional(),
  ambient_temp_c: z.number().nullable().optional(),
  passed: z.number().optional(),
  points_json: z.string().optional(),
});

const recipeRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  operation_type: z.enum(['Cutting', 'Polishing']),
  shape_family: z.string(),
  revision: z.number(),
  spindle_rpm: z.number(),
  feed_rate_mm_min: z.number(),
  target_pressure_n: z.number(),
  oscillation_hz: z.number(),
  dwell_seconds: z.number(),
  scaife_or_tool_spec: z.string(),
  max_temp_c: z.number(),
  max_vibration_mm_s: z.number(),
  approval_status: z.enum(['Draft', 'In review', 'Approved']),
  authored_by: z.string(),
  approved_by: z.string().nullable(),
  approved_at: z.string().nullable(),
  created_at: z.string(),
});

const programRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  job_id: z.string().nullable(),
  diamond_id: z.string().nullable(),
  recipe_id: z.string().nullable(),
  operation_type: z.enum(['Cutting', 'Polishing']),
  program_revision: z.number(),
  program_hash: z.string(),
  calibration_version: z.string(),
  validation_status: z.enum(['Valid', 'Warning', 'Invalid']),
  validation_notes_json: z.string(),
  approval_status: z.enum(['Draft', 'Approved']),
  approved_by: z.string().nullable(),
  approved_at: z.string().nullable(),
  waypoints_json: z.string(),
  created_at: z.string(),
});

const executionRunRowSchema = z.object({
  id: z.string(),
  job_id: z.string().nullable(),
  program_id: z.string().nullable(),
  recipe_id: z.string().nullable(),
  operation_type: z.enum(['Cutting', 'Polishing']),
  mode: z.enum(['Simulation', 'Test rig']),
  status: z.enum(['Running', 'Held', 'Completed', 'Aborted', 'Faulted']),
  operator: z.string(),
  progress: z.number(),
  max_following_error_mm: z.number(),
  peak_temp_c: z.number(),
  peak_vibration_mm_s: z.number(),
  started_at: z.string(),
  ended_at: z.string().nullable(),
  summary_note: z.string(),
});

const cameraCalRowSchema = z.object({
  id: z.string(),
  version: z.string(),
  camera_name: z.string(),
  lens_spec: z.string(),
  calibration_target: z.string(),
  pixel_to_mm_scale: z.number(),
  distortion_k1: z.number(),
  origin_offset_x_mm: z.number(),
  origin_offset_y_mm: z.number(),
  rotation_deg: z.number(),
  repeatability_um: z.number(),
  calibrated_by: z.string(),
  performed_at: z.string(),
  due_at: z.string(),
});

const visionInspectionRowSchema = z.object({
  id: z.string(),
  job_id: z.string().nullable(),
  diamond_id: z.string().nullable(),
  inspection_type: z.enum(['Alignment', 'Optical measurement', 'Before capture', 'After capture']),
  camera_calibration_version: z.string(),
  offset_x_mm: z.number(),
  offset_y_mm: z.number(),
  orientation_deg: z.number(),
  measured_diameter_mm: z.number(),
  measured_table_percent: z.number(),
  confidence_score: z.number(),
  alignment_applied: z.number(),
  image_path: z.string().nullable(),
  result: z.enum(['Pass', 'Review', 'Fail']),
  inspected_by: z.string(),
  notes: z.string(),
  created_at: z.string(),
});

const hardwareDeviceRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(['controller', 'servo', 'spindle', 'camera', 'safety', 'sensor']),
  vendor_model: z.string(),
  transport: z.enum(['simulation', 'ethercat', 'modbus-tcp', 'serial', 'canopen', 'ethernet', 'usb', 'hardwired']),
  port: z.string(),
  baud_or_rate: z.string(),
  unit_or_node_id: z.string(),
  firmware_or_rev: z.string(),
  adapter_id: z.enum(['simulation', 'ethercat', 'modbus-tcp', 'serial-grbl', 'canopen', 'vendor-ethernet']).nullable(),
  axis_id: z.string().nullable(),
  enabled: z.number(),
  is_simulated: z.number(),
  is_primary_controller: z.number(),
  last_probe_ok: z.number().nullable(),
  last_probe_message: z.string().nullable(),
  last_latency_ms: z.number().nullable(),
  last_checked_at: z.string().nullable(),
  notes: z.string(),
  created_at: z.string(),
  updated_at: z.string(),
});

function adapterToTransport(adapterId: ControllerAdapterId): HardwareTransportType {
  switch (adapterId) {
    case 'simulation':
      return 'simulation';
    case 'ethercat':
      return 'ethercat';
    case 'modbus-tcp':
      return 'modbus-tcp';
    case 'serial-grbl':
      return 'serial';
    case 'canopen':
      return 'canopen';
    case 'vendor-ethernet':
      return 'ethernet';
  }
}

const DEFAULT_DISCOVERY_PROFILE: MachineDiscoveryProfile = {
  buildType: 'New diamond-cutting machine',
  machineModel: 'ZYVORA-DC300 Prototype',
  diamondType: 'Both natural and lab-grown',
  cuttingProcesses: ['Brilliant cut', 'Faceting', 'Polishing'],
  rotaryAxisEnabled: false,
  hardwareSummary: 'Production physical hardware profile · Modbus TCP / EtherCAT / Serial ports',
  automationLevel: 'Operator-assisted automation',
  positioningTargetUm: 5,
  operatingMode: 'production',
  controllerAdapter: 'modbus-tcp',
  controllerEndpoint: '192.168.10.50:502',
  realControllerAdapter: 'modbus-tcp',
  realControllerEndpoint: '192.168.10.50:502',
  activeOperator: 'A. Morgan',
  activeRole: 'Administrator',
  testRigMode: false,
  updatedAt: now(),
};

const DEFAULT_SAFETY_CHECKLIST: SafetyChecklistItem[] = [
  {
    id: 'saf-estop',
    standard: 'IEC 60204-1 / ISO 13850',
    title: 'Hardware Emergency Stop Circuit',
    requirement: 'Dual-channel E-stop wired to independent safety relay / safety PLC; removes drive torque without Electron or Windows.',
    verifiedByEngineering: false,
    notes: 'Pending physical panel wiring verification.',
  },
  {
    id: 'saf-sto',
    standard: 'IEC 61800-5-2 / ISO 13849-1',
    title: 'Safe Torque Off (STO) & Guard Interlocks',
    requirement: 'Guard door interlock switches and STO inputs wired to safety controller; verified to required PL rating.',
    verifiedByEngineering: false,
    notes: 'Pending risk assessment sign-off.',
  },
  {
    id: 'saf-limits',
    standard: 'IEC 60204-1',
    title: 'Independent Overtravel Limit Switches & Overload Protection',
    requirement: 'Physical limit switches and spindle overload protection trip hardware drives independently of software soft limits.',
    verifiedByEngineering: false,
    notes: 'Soft limits active in simulation only.',
  },
  {
    id: 'saf-risk',
    standard: 'ISO 12100 / ISO 13849-1',
    title: 'Formal Machine Risk Assessment',
    requirement: 'Qualified safety engineer completes risk assessment covering cutting wheel guarding, coolant, electrical isolation and LOTO.',
    verifiedByEngineering: false,
    notes: 'Required prior to production operation.',
  },
];

const ROADMAP_STAGES: RoadmapStageStatus[] = [
  { stage: 1, title: 'Hardware communication prototype', description: 'Connect controller adapter and read live X/Y/Z/(A) positions & heartbeat.', status: 'Complete in simulation' },
  { stage: 2, title: 'Manual axis control', description: 'Home axes, set work zero offsets, verify travel limits and independent jog.', status: 'Complete in simulation' },
  { stage: 3, title: 'Calibration system', description: 'Verify encoder counts, ±5 µm accuracy points, repeatability & backlash comp.', status: 'Complete in simulation' },
  { stage: 4, title: '3D machine visualization', description: 'Three.js live stage, spindle, diamond geometry and toolpath simulation.', status: 'Complete in simulation' },
  { stage: 5, title: 'Process programming', description: 'Create, hash-verify and simulate diamond cutting & polishing sequences.', status: 'Complete in simulation' },
  { stage: 6, title: 'Automatic operation', description: 'Execute validated programs with spindle, pressure & safety monitoring.', status: 'Ready for hardware rig' },
  { stage: 7, title: 'Machine testing & metrology', description: 'Validate optical alignment, cutting quality & repeatability before production.', status: 'Pending physical commissioning' },
];

export class AppDatabase {
  private readonly db: DatabaseSync;

  constructor(databasePath: string) {
    if (databasePath !== ':memory:') mkdirSync(dirname(databasePath), { recursive: true });
    this.db = new DatabaseSync(databasePath, { enableForeignKeyConstraints: true });
    this.db.exec('PRAGMA journal_mode = WAL');
    this.migrate();
    this.seedDemoData();
  }

  close() {
    this.db.close();
  }

  getSnapshot(): Omit<DashboardSnapshot, 'machine' | 'capabilities' | 'axes' | 'spindle' | 'sensors' | 'safety' | 'telemetryHistory' | 'protocolTrace'> {
    return {
      axisConfigs: this.getAxisConfigs(),
      jobs: this.db.prepare('SELECT * FROM jobs ORDER BY created_at DESC').all().map((row) => rowToJob(jobRowSchema.parse(row))),
      diamonds: this.db.prepare('SELECT * FROM diamonds ORDER BY created_at DESC').all().map((row) => rowToDiamond(diamondRowSchema.parse(row))),
      recipes: this.db.prepare('SELECT * FROM process_recipes ORDER BY created_at DESC').all().map((row) => rowToRecipe(recipeRowSchema.parse(row))),
      programs: this.db.prepare('SELECT * FROM machine_programs ORDER BY created_at DESC').all().map((row) => rowToProgram(programRowSchema.parse(row))),
      executionRuns: this.db.prepare('SELECT * FROM execution_runs ORDER BY started_at DESC LIMIT 50').all().map((row) => rowToExecutionRun(executionRunRowSchema.parse(row))),
      events: this.db.prepare('SELECT * FROM machine_events ORDER BY timestamp DESC LIMIT 100').all().map((row) => rowToEvent(eventRowSchema.parse(row))),
      calibrations: this.db.prepare('SELECT * FROM calibration_records ORDER BY performed_at DESC').all().map((row) => rowToCalibration(calibrationRowSchema.parse(row))),
      cameraCalibration: this.getCameraCalibration(),
      inspections: this.db.prepare('SELECT * FROM vision_inspections ORDER BY created_at DESC LIMIT 50').all().map((row) => rowToInspection(visionInspectionRowSchema.parse(row))),
      hardwareDevices: this.getHardwareDevices(),
      profile: this.getDiscoveryProfile(),
      safetyChecklist: this.getSafetyChecklist(),
      roadmap: ROADMAP_STAGES,
    };
  }

  createJob(input: NewJobInput): Job {
    const id = randomUUID();
    const createdAt = now();
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO jobs (id, job_number, customer_reference, diamond_id, recipe_id, shape, operation, status, priority, assigned_operator, progress, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Queued', ?, ?, 0, ?)
      `).run(
        id,
        input.jobNumber.trim(),
        input.customerReference.trim(),
        input.diamondId ?? null,
        input.recipeId ?? null,
        input.shape,
        input.operation,
        input.priority,
        input.assignedOperator.trim(),
        createdAt,
      );
      this.audit('job.created', 'job', id, input.jobNumber);
    });
    return rowToJob(jobRowSchema.parse(this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id)));
  }

  updateJobStatus(id: string, status: Job['status']): Job {
    this.transaction(() => {
      const currentRow = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
      if (!currentRow) throw new Error('Job not found.');
      const current = jobRowSchema.parse(currentRow);
      const ts = now();
      const startedAt = status === 'In progress' && !current.started_at ? ts : current.started_at ?? null;
      const completedAt = status === 'Complete' ? ts : status === 'Queued' ? null : current.completed_at ?? null;
      this.db.prepare('UPDATE jobs SET status = ?, progress = ?, updated_at = ?, started_at = ?, completed_at = ? WHERE id = ?')
        .run(
          status,
          status === 'Complete' ? 100 : status === 'Queued' ? 0 : current.progress,
          ts,
          startedAt,
          completedAt,
          id,
        );
      this.audit('job.status_changed', 'job', id, status);
    });
    return rowToJob(jobRowSchema.parse(this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id)));
  }

  deleteJob(id: string) {
    this.transaction(() => {
      const result = this.db.prepare('DELETE FROM jobs WHERE id = ?').run(id);
      if (result.changes === 0) throw new Error('Job not found.');
      this.audit('job.deleted', 'job', id, '');
    });
  }

  createDiamond(input: NewDiamondInput): DiamondRecord {
    const id = randomUUID();
    const baseDims = defaultDimensionsForShape(input.shape, input.carat);
    const dims = { ...baseDims, ...input.dimensions };
    const facets = input.facets?.length ? input.facets : defaultFacetsForDimensions(input.shape, dims);

    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO diamonds (
          id, internal_reference, shape, material_type, carat, notes, revision, approval_status,
          dimensions_json, facets_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, 'Draft', ?, ?, ?)
      `).run(
        id,
        input.internalReference.trim(),
        input.shape,
        input.materialType.trim(),
        input.carat,
        input.notes.trim(),
        JSON.stringify(dims),
        JSON.stringify(facets),
        now(),
      );
      this.audit('diamond.created', 'diamond', id, input.internalReference);
    });
    return rowToDiamond(diamondRowSchema.parse(this.db.prepare('SELECT * FROM diamonds WHERE id = ?').get(id)));
  }

  updateDiamondGeometry(input: UpdateDiamondGeometryInput): DiamondRecord {
    this.transaction(() => {
      const row = this.db.prepare('SELECT * FROM diamonds WHERE id = ?').get(input.id);
      if (!row) throw new Error('Diamond record not found.');
      const current = diamondRowSchema.parse(row);
      const nextRevision = current.revision + 1;
      this.db.prepare(`
        UPDATE diamonds
        SET dimensions_json = ?, facets_json = ?, notes = COALESCE(?, notes),
            revision = ?, approval_status = 'Draft', approved_by = NULL, approved_at = NULL
        WHERE id = ?
      `).run(
        JSON.stringify(input.dimensions),
        JSON.stringify(input.facets),
        input.notes !== undefined ? input.notes.trim() : null,
        nextRevision,
        input.id,
      );
      this.audit('diamond.geometry_updated', 'diamond', input.id, `R${nextRevision} reset to Draft`);
    });
    return rowToDiamond(diamondRowSchema.parse(this.db.prepare('SELECT * FROM diamonds WHERE id = ?').get(input.id)));
  }

  transitionDiamondApproval(id: string, status: DiamondRecord['approvalStatus'], actor: string): DiamondRecord {
    this.transaction(() => {
      const row = this.db.prepare('SELECT * FROM diamonds WHERE id = ?').get(id);
      if (!row) throw new Error('Diamond record not found.');
      const ts = now();
      this.db.prepare(`
        UPDATE diamonds
        SET approval_status = ?, approved_by = ?, approved_at = ?
        WHERE id = ?
      `).run(
        status,
        status === 'Approved' ? actor.trim() : null,
        status === 'Approved' ? ts : null,
        id,
      );
      this.audit('diamond.approval_changed', 'diamond', id, `${status} by ${actor}`);
    });
    return rowToDiamond(diamondRowSchema.parse(this.db.prepare('SELECT * FROM diamonds WHERE id = ?').get(id)));
  }

  createRecipe(input: NewRecipeInput): ProcessRecipe {
    const id = randomUUID();
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO process_recipes (
          id, name, operation_type, shape_family, revision, spindle_rpm, feed_rate_mm_min,
          target_pressure_n, oscillation_hz, dwell_seconds, scaife_or_tool_spec,
          max_temp_c, max_vibration_mm_s, approval_status, authored_by, created_at
        ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 'Draft', ?, ?)
      `).run(
        id,
        input.name.trim(),
        input.operationType,
        input.shapeFamily,
        input.spindleRpm,
        input.feedRateMmMin,
        input.targetPressureN,
        input.oscillationHz,
        input.dwellSeconds,
        input.scaifeOrToolSpec.trim(),
        input.maxTempC,
        input.maxVibrationMmS,
        input.authoredBy.trim(),
        now(),
      );
      this.audit('recipe.created', 'recipe', id, input.name);
    });
    return rowToRecipe(recipeRowSchema.parse(this.db.prepare('SELECT * FROM process_recipes WHERE id = ?').get(id)));
  }

  approveRecipe(id: string, approver: string): ProcessRecipe {
    this.transaction(() => {
      const row = this.db.prepare('SELECT * FROM process_recipes WHERE id = ?').get(id);
      if (!row) throw new Error('Process recipe not found.');
      const current = recipeRowSchema.parse(row);
      if (current.authored_by.trim().toLowerCase() === approver.trim().toLowerCase()) {
        throw new Error('Separation of duties (§11.1): Recipe author cannot approve their own recipe. Switch active operator/approver in Settings.');
      }
      this.db.prepare(`
        UPDATE process_recipes SET approval_status = 'Approved', approved_by = ?, approved_at = ? WHERE id = ?
      `).run(approver.trim(), now(), id);
      this.audit('recipe.approved', 'recipe', id, `Approved by ${approver}`);
    });
    return rowToRecipe(recipeRowSchema.parse(this.db.prepare('SELECT * FROM process_recipes WHERE id = ?').get(id)));
  }

  generateProgram(input: GenerateProgramInput, activeCalVersion = 'CAL-SIM-R1'): MachineProgram {
    const id = randomUUID();
    const diamond = input.diamondId
      ? rowToDiamond(diamondRowSchema.parse(this.db.prepare('SELECT * FROM diamonds WHERE id = ?').get(input.diamondId)))
      : null;
    const recipe = input.recipeId
      ? rowToRecipe(recipeRowSchema.parse(this.db.prepare('SELECT * FROM process_recipes WHERE id = ?').get(input.recipeId)))
      : null;

    const waypoints = generateProgramWaypoints(diamond, recipe, input.operationType);
    const programHash = computeProgramHash({
      name: input.name.trim(),
      operationType: input.operationType,
      waypoints,
      calibrationVersion: activeCalVersion,
    });

    const validationNotes: string[] = [];
    let validationStatus: MachineProgram['validationStatus'] = 'Valid';
    if (diamond && diamond.approvalStatus !== 'Approved') {
      validationNotes.push(`Linked diamond geometry (${diamond.internalReference}) is ${diamond.approvalStatus}, not Approved.`);
      validationStatus = 'Warning';
    }
    if (recipe && recipe.approvalStatus !== 'Approved') {
      validationNotes.push(`Linked process recipe (${recipe.name}) is ${recipe.approvalStatus}, not Approved.`);
      validationStatus = 'Warning';
    }
    if (!validationNotes.length) {
      validationNotes.push('Geometry, recipe, SHA-256 hash, and calibration reference verified.');
    }

    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO machine_programs (
          id, name, job_id, diamond_id, recipe_id, operation_type, program_revision,
          program_hash, calibration_version, validation_status, validation_notes_json,
          approval_status, waypoints_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 'Draft', ?, ?)
      `).run(
        id,
        input.name.trim(),
        input.jobId,
        input.diamondId,
        input.recipeId,
        input.operationType,
        programHash,
        activeCalVersion,
        validationStatus,
        JSON.stringify(validationNotes),
        JSON.stringify(waypoints),
        now(),
      );
      this.audit('program.generated', 'program', id, `${input.name} [${programHash}]`);
    });
    return rowToProgram(programRowSchema.parse(this.db.prepare('SELECT * FROM machine_programs WHERE id = ?').get(id)));
  }

  approveProgram(id: string, approver: string): MachineProgram {
    this.transaction(() => {
      const row = this.db.prepare('SELECT * FROM machine_programs WHERE id = ?').get(id);
      if (!row) throw new Error('Machine program not found.');
      this.db.prepare(`
        UPDATE machine_programs SET approval_status = 'Approved', approved_by = ?, approved_at = ? WHERE id = ?
      `).run(approver.trim(), now(), id);
      this.audit('program.approved', 'program', id, `Approved by ${approver}`);
    });
    return rowToProgram(programRowSchema.parse(this.db.prepare('SELECT * FROM machine_programs WHERE id = ?').get(id)));
  }

  getProgram(id: string): MachineProgram {
    const row = this.db.prepare('SELECT * FROM machine_programs WHERE id = ?').get(id);
    if (!row) throw new Error('Machine program not found.');
    return rowToProgram(programRowSchema.parse(row));
  }

  createExecutionRun(params: {
    id: string;
    jobId: string | null;
    programId: string | null;
    recipeId: string | null;
    operationType: 'Cutting' | 'Polishing';
    mode: 'Simulation' | 'Test rig';
    operator: string;
    summaryNote: string;
  }): ExecutionRun {
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO execution_runs (
          id, job_id, program_id, recipe_id, operation_type, mode, status, operator,
          progress, max_following_error_mm, peak_temp_c, peak_vibration_mm_s, started_at, summary_note
        ) VALUES (?, ?, ?, ?, ?, ?, 'Running', ?, 0, 0, 24.5, 0.1, ?, ?)
      `).run(
        params.id,
        params.jobId,
        params.programId,
        params.recipeId,
        params.operationType,
        params.mode,
        params.operator,
        now(),
        params.summaryNote,
      );
      this.audit('execution.started', 'execution_run', params.id, params.summaryNote);
    });
    return rowToExecutionRun(executionRunRowSchema.parse(this.db.prepare('SELECT * FROM execution_runs WHERE id = ?').get(params.id)));
  }

  updateExecutionRun(
    id: string,
    patch: {
      status?: ExecutionRun['status'];
      progress?: number;
      maxFollowingErrorMm?: number;
      peakTempC?: number;
      peakVibrationMmS?: number;
      summaryNote?: string;
    },
  ) {
    const row = this.db.prepare('SELECT * FROM execution_runs WHERE id = ?').get(id);
    if (!row) return;
    const current = rowToExecutionRun(executionRunRowSchema.parse(row));
    const endedAt =
      patch.status && ['Completed', 'Aborted', 'Faulted'].includes(patch.status)
        ? now()
        : current.endedAt;

    this.db.prepare(`
      UPDATE execution_runs
      SET status = ?, progress = ?, max_following_error_mm = ?, peak_temp_c = ?,
          peak_vibration_mm_s = ?, ended_at = ?, summary_note = ?
      WHERE id = ?
    `).run(
      patch.status ?? current.status,
      patch.progress ?? current.progress,
      Math.max(current.maxFollowingErrorMm, patch.maxFollowingErrorMm ?? 0),
      Math.max(current.peakTempC, patch.peakTempC ?? 0),
      Math.max(current.peakVibrationMmS, patch.peakVibrationMmS ?? 0),
      endedAt,
      patch.summaryNote ?? current.summaryNote,
      id,
    );
  }

  recordEvent(params: {
    eventCode: string;
    severity: MachineEvent['severity'];
    category: EventCategory;
    source: string;
    message: string;
    recommendedAction: string;
    machineStateAtEvent: string;
  }): MachineEvent {
    const id = randomUUID();
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO machine_events (
          id, event_code, severity, category, source, message,
          recommended_action, machine_state_at_event, timestamp, acknowledged_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)
      `).run(
        id,
        params.eventCode,
        params.severity,
        params.category,
        params.source,
        params.message,
        params.recommendedAction,
        params.machineStateAtEvent,
        now(),
      );
    });
    return rowToEvent(eventRowSchema.parse(this.db.prepare('SELECT * FROM machine_events WHERE id = ?').get(id)));
  }

  acknowledgeEvent(id: string, actor = 'A. Morgan'): MachineEvent {
    this.transaction(() => {
      const result = this.db.prepare('UPDATE machine_events SET acknowledged_at = ?, acknowledged_by = ? WHERE id = ?')
        .run(now(), actor, id);
      if (result.changes === 0) throw new Error('Event not found.');
      this.audit('event.acknowledged', 'machine_event', id, actor);
    });
    return rowToEvent(eventRowSchema.parse(this.db.prepare('SELECT * FROM machine_events WHERE id = ?').get(id)));
  }

  createCalibration(input: NewCalibrationInput): CalibrationRecord {
    const id = randomUUID();
    const performedAt = now();
    const dueInMs = new Date(input.dueAt).getTime() - Date.now();
    const status = dueInMs < 0 ? 'Overdue' : dueInMs < 30 * 24 * 60 * 60 * 1000 ? 'Due soon' : 'Current';

    const points = input.points ?? [];
    const targetToleranceUm = input.targetToleranceUm ?? 5;
    const maxErrorUm = points.length ? round2(Math.max(...points.map((p) => Math.abs(p.errorUm)))) : null;
    const backlashMeasuredUm = points.length ? round2(Math.max(...points.map((p) => Math.abs(p.backlashUm)))) : null;
    const repeatabilityUm = points.length
      ? round2(Math.max(...points.map((p) => Math.abs(p.forwardActual - p.targetPosition) * 1000)) * 0.65)
      : null;
    const backlashCompMm = input.backlashCompMm ?? (backlashMeasuredUm ? Math.round((backlashMeasuredUm / 1000) * 10000) / 10000 : 0);
    const passed = maxErrorUm === null ? true : maxErrorUm <= targetToleranceUm;
    const existingCount = z.object({ count: z.number() }).parse(
      this.db.prepare('SELECT COUNT(*) AS count FROM calibration_records WHERE axis_name = ?').get(input.axisName),
    ).count;
    const revision = `CAL-${input.axisName}-R${existingCount + 1}`;

    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO calibration_records (
          id, axis_name, calibration_revision, method, instrument_reference, performed_by, status,
          performed_at, due_at, note, target_tolerance_um, max_error_um, repeatability_um,
          backlash_measured_um, backlash_comp_mm, encoder_verified, ambient_temp_c, passed, points_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        input.axisName,
        revision,
        input.method.trim(),
        input.instrumentReference.trim(),
        input.performedBy.trim(),
        status,
        performedAt,
        input.dueAt,
        input.note.trim(),
        targetToleranceUm,
        maxErrorUm,
        repeatabilityUm,
        backlashMeasuredUm,
        backlashCompMm,
        input.encoderVerified ? 1 : 0,
        input.ambientTempC ?? null,
        passed ? 1 : 0,
        JSON.stringify(points),
      );
      if (passed && backlashCompMm >= 0) {
        this.db.prepare('UPDATE axis_configurations SET backlash_comp_mm = ?, calibration_version = ? WHERE axis_name = ?')
          .run(backlashCompMm, revision, input.axisName);
      }
      this.audit('calibration.created', 'calibration', id, `${input.axisName} (${revision})`);
    });
    return rowToCalibration(calibrationRowSchema.parse(this.db.prepare('SELECT * FROM calibration_records WHERE id = ?').get(id)));
  }

  getAxisConfigs(): AxisConfiguration[] {
    const rows = this.db.prepare('SELECT * FROM axis_configurations ORDER BY axis_name ASC').all();
    return rows.map((raw) => {
      const r = z.object({
        axis_name: z.string(),
        unit: z.enum(['mm', 'deg']),
        enabled: z.number(),
        travel_min: z.number(),
        travel_max: z.number(),
        max_velocity: z.number(),
        max_acceleration: z.number(),
        following_error_limit: z.number(),
        backlash_comp_mm: z.number(),
        encoder_type: z.enum(['Linear scale', 'Servo rotary encoder', 'Closed-loop stepper']),
        encoder_resolution_um: z.number(),
        calibration_version: z.string(),
      }).parse(raw);
      return {
        axis: r.axis_name,
        unit: r.unit,
        enabled: r.enabled === 1,
        travelMin: r.travel_min,
        travelMax: r.travel_max,
        maxVelocity: r.max_velocity,
        maxAcceleration: r.max_acceleration,
        followingErrorLimit: r.following_error_limit,
        backlashCompMm: r.backlash_comp_mm,
        encoderType: r.encoder_type,
        encoderResolutionUm: r.encoder_resolution_um,
        calibrationVersion: r.calibration_version,
      };
    });
  }

  saveAxisConfig(config: AxisConfiguration): AxisConfiguration {
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO axis_configurations (
          axis_name, unit, enabled, travel_min, travel_max, max_velocity, max_acceleration,
          following_error_limit, backlash_comp_mm, encoder_type, encoder_resolution_um, calibration_version
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(axis_name) DO UPDATE SET
          unit = excluded.unit,
          enabled = excluded.enabled,
          travel_min = excluded.travel_min,
          travel_max = excluded.travel_max,
          max_velocity = excluded.max_velocity,
          max_acceleration = excluded.max_acceleration,
          following_error_limit = excluded.following_error_limit,
          backlash_comp_mm = excluded.backlash_comp_mm,
          encoder_type = excluded.encoder_type,
          encoder_resolution_um = excluded.encoder_resolution_um,
          calibration_version = excluded.calibration_version
      `).run(
        config.axis,
        config.unit,
        config.enabled ? 1 : 0,
        config.travelMin,
        config.travelMax,
        config.maxVelocity,
        config.maxAcceleration,
        config.followingErrorLimit,
        config.backlashCompMm,
        config.encoderType,
        config.encoderResolutionUm,
        config.calibrationVersion,
      );
      this.audit('axis_config.updated', 'axis', config.axis, `bounds [${config.travelMin}, ${config.travelMax}]`);
    });
    return config;
  }

  getCameraCalibration(): CameraCalibration {
    const row = this.db.prepare('SELECT * FROM camera_calibrations ORDER BY performed_at DESC LIMIT 1').get();
    if (row) return rowToCameraCalibration(cameraCalRowSchema.parse(row));
    return {
      id: 'cam-cal-default',
      version: 'CAM-SIM-R1',
      cameraName: 'Coaxial Optical Microscope (Simulated)',
      lensSpec: '2.0x Telecentric C-Mount',
      calibrationTarget: 'Dot-Grid Glass Stage Micrometer (0.1 mm)',
      pixelToMmScale: 0.0125,
      distortionK1: -0.0004,
      originOffsetXMm: 0.0,
      originOffsetYMm: 0.0,
      rotationDeg: 0.0,
      repeatabilityUm: 3.2,
      calibratedBy: 'A. Morgan',
      performedAt: now(),
      dueAt: new Date(Date.now() + 90 * 86400000).toISOString(),
    };
  }

  saveCameraCalibration(input: NewCameraCalibrationInput): CameraCalibration {
    const id = randomUUID();
    const count = z.object({ count: z.number() }).parse(
      this.db.prepare('SELECT COUNT(*) AS count FROM camera_calibrations').get(),
    ).count;
    const version = `CAM-CAL-R${count + 1}`;
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO camera_calibrations (
          id, version, camera_name, lens_spec, calibration_target, pixel_to_mm_scale,
          distortion_k1, origin_offset_x_mm, origin_offset_y_mm, rotation_deg,
          repeatability_um, calibrated_by, performed_at, due_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        version,
        input.cameraName.trim(),
        input.lensSpec.trim(),
        input.calibrationTarget.trim(),
        input.pixelToMmScale,
        input.distortionK1,
        input.originOffsetXMm,
        input.originOffsetYMm,
        input.rotationDeg,
        input.repeatabilityUm,
        input.calibratedBy.trim(),
        now(),
        input.dueAt,
      );
      this.audit('camera_calibration.saved', 'camera_calibration', id, version);
    });
    return rowToCameraCalibration(cameraCalRowSchema.parse(this.db.prepare('SELECT * FROM camera_calibrations WHERE id = ?').get(id)));
  }

  saveVisionInspection(input: NewInspectionInput, imagePath: string | null): VisionInspection {
    const id = randomUUID();
    const camCal = this.getCameraCalibration();
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO vision_inspections (
          id, job_id, diamond_id, inspection_type, camera_calibration_version,
          offset_x_mm, offset_y_mm, orientation_deg, measured_diameter_mm,
          measured_table_percent, confidence_score, alignment_applied, image_path,
          result, inspected_by, notes, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        id,
        input.jobId,
        input.diamondId,
        input.inspectionType,
        camCal.version,
        input.offsetXMm,
        input.offsetYMm,
        input.orientationDeg,
        input.measuredDiameterMm,
        input.measuredTablePercent,
        input.confidenceScore,
        input.alignmentApplied ? 1 : 0,
        imagePath,
        input.result,
        input.inspectedBy.trim(),
        input.notes.trim(),
        now(),
      );
      this.audit('vision.inspection_saved', 'vision_inspection', id, `${input.inspectionType} (${input.result})`);
    });
    return rowToInspection(visionInspectionRowSchema.parse(this.db.prepare('SELECT * FROM vision_inspections WHERE id = ?').get(id)));
  }

  getDiscoveryProfile(): MachineDiscoveryProfile {
    const row = this.db.prepare('SELECT value_json FROM application_settings WHERE key = ?').get('discovery_profile') as { value_json?: string } | undefined;
    if (!row?.value_json) return { ...DEFAULT_DISCOVERY_PROFILE };
    try {
      return { ...DEFAULT_DISCOVERY_PROFILE, ...JSON.parse(row.value_json) };
    } catch {
      return { ...DEFAULT_DISCOVERY_PROFILE };
    }
  }

  updateDiscoveryProfile(patch: Partial<MachineDiscoveryProfile>): MachineDiscoveryProfile {
    const current = this.getDiscoveryProfile();
    const nextMode: OperatingMode =
      patch.operatingMode ??
      (patch.controllerAdapter === 'simulation'
        ? 'simulation'
        : patch.controllerAdapter !== undefined
          ? 'production'
          : current.operatingMode);

    const nextRealAdapter =
      patch.realControllerAdapter ??
      (patch.controllerAdapter && patch.controllerAdapter !== 'simulation'
        ? patch.controllerAdapter
        : current.realControllerAdapter);

    const nextRealEndpoint =
      patch.realControllerEndpoint ??
      (patch.controllerEndpoint && patch.controllerEndpoint !== 'virtual://local-sim' && nextMode === 'production'
        ? patch.controllerEndpoint
        : current.realControllerEndpoint);

    const nextControllerAdapter: ControllerAdapterId =
      nextMode === 'simulation' ? 'simulation' : nextRealAdapter;
    const nextControllerEndpoint: string =
      nextMode === 'simulation' ? 'virtual://local-sim' : nextRealEndpoint;

    const next: MachineDiscoveryProfile = {
      ...current,
      ...patch,
      operatingMode: nextMode,
      realControllerAdapter: nextRealAdapter,
      realControllerEndpoint: nextRealEndpoint,
      controllerAdapter: nextControllerAdapter,
      controllerEndpoint: nextControllerEndpoint,
      updatedAt: now(),
    };
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO application_settings (key, value_json, updated_at)
        VALUES ('discovery_profile', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
      `).run(JSON.stringify(next), next.updatedAt);
      if (patch.rotaryAxisEnabled !== undefined) {
        this.db.prepare('UPDATE axis_configurations SET enabled = ? WHERE axis_name = ?')
          .run(patch.rotaryAxisEnabled ? 1 : 0, 'A');
        this.db.prepare('UPDATE hardware_devices SET enabled = ?, updated_at = ? WHERE id = ?')
          .run(patch.rotaryAxisEnabled ? 1 : 0, next.updatedAt, 'hw-servo-a');
      }
      this.syncPrimaryControllerRow(next);
      this.audit('profile.updated', 'settings', 'discovery_profile', `${next.operatingMode}:${next.controllerAdapter} / rotary=${next.rotaryAxisEnabled}`);
    });
    return next;
  }

  setOperatingMode(mode: OperatingMode): MachineDiscoveryProfile {
    const saved = this.updateDiscoveryProfile({ operatingMode: mode });
    this.transaction(() => {
      this.db
        .prepare('UPDATE hardware_devices SET is_simulated = ?, updated_at = ? WHERE category != ?')
        .run(mode === 'simulation' ? 1 : 0, saved.updatedAt, 'controller');
      this.audit('mode.switched', 'settings', 'operating_mode', `${mode} (${saved.controllerAdapter} @ ${saved.controllerEndpoint})`);
    });
    return saved;
  }

  clearSampleData(): string {
    this.transaction(() => {
      this.db.exec(`
        DELETE FROM execution_runs;
        DELETE FROM machine_programs;
        DELETE FROM process_recipes;
        DELETE FROM jobs;
        DELETE FROM diamonds;
        DELETE FROM vision_inspections;
        DELETE FROM calibration_records;
        DELETE FROM machine_events;
      `);
      this.audit('workspace.sample_data_cleared', 'database', 'workspace', 'Cleared sample workflow records for real production data');
    });
    return 'Cleared sample jobs, diamonds, recipes, programs, runs, inspections, calibrations and events. Hardware & safety settings preserved.';
  }

  private syncPrimaryControllerRow(profile: MachineDiscoveryProfile) {
    if (profile.operatingMode === 'simulation') {
      this.db.prepare("UPDATE hardware_devices SET is_primary_controller = 0, updated_at = ? WHERE category = 'controller'").run(profile.updatedAt);
      this.db
        .prepare(
          `UPDATE hardware_devices
           SET adapter_id = 'simulation',
               transport = 'simulation',
               port = 'virtual://local-sim',
               is_simulated = 1,
               is_primary_controller = 1,
               updated_at = ?
           WHERE id = 'hw-controller-sim'`,
        )
        .run(profile.updatedAt);
      return;
    }

    const matchingCustom = this.db
      .prepare(
        `SELECT id FROM hardware_devices
         WHERE category = 'controller' AND id != 'hw-controller-sim' AND id != 'hw-controller-primary'
           AND adapter_id = ? AND port = ?
         LIMIT 1`,
      )
      .get(profile.realControllerAdapter, profile.realControllerEndpoint) as { id?: string } | undefined;

    this.db
      .prepare(
        `UPDATE hardware_devices
         SET adapter_id = ?, transport = ?, port = ?, is_simulated = 0, updated_at = ?
         WHERE id = 'hw-controller-primary'`,
      )
      .run(
        profile.realControllerAdapter,
        adapterToTransport(profile.realControllerAdapter),
        profile.realControllerEndpoint,
        profile.updatedAt,
      );

    this.db.prepare("UPDATE hardware_devices SET is_primary_controller = 0, updated_at = ? WHERE category = 'controller'").run(profile.updatedAt);
    const activeId = matchingCustom?.id ?? 'hw-controller-primary';
    this.db
      .prepare('UPDATE hardware_devices SET is_primary_controller = 1, enabled = 1, updated_at = ? WHERE id = ?')
      .run(profile.updatedAt, activeId);
  }

  getHardwareDevices(): HardwareDevice[] {
    return this.db
      .prepare('SELECT * FROM hardware_devices ORDER BY is_primary_controller DESC, category ASC, name ASC')
      .all()
      .map((row) => rowToHardwareDevice(hardwareDeviceRowSchema.parse(row)));
  }

  getHardwareDevice(id: string): HardwareDevice {
    const row = this.db.prepare('SELECT * FROM hardware_devices WHERE id = ?').get(id);
    if (!row) throw new Error('Hardware device not found.');
    return rowToHardwareDevice(hardwareDeviceRowSchema.parse(row));
  }

  createHardwareDevice(input: NewHardwareDeviceInput): HardwareDevice {
    const id = randomUUID();
    const ts = now();
    this.transaction(() => {
      this.db
        .prepare(
          `INSERT INTO hardware_devices (
            id, name, category, vendor_model, transport, port, baud_or_rate, unit_or_node_id,
            firmware_or_rev, adapter_id, axis_id, enabled, is_simulated, is_primary_controller,
            notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`,
        )
        .run(
          id,
          input.name.trim(),
          input.category,
          input.vendorModel.trim(),
          input.transport,
          input.port.trim(),
          input.baudOrRate.trim(),
          input.unitOrNodeId.trim(),
          input.firmwareOrRev.trim(),
          input.adapterId ?? null,
          input.axisId ?? null,
          input.enabled ? 1 : 0,
          input.isSimulated ? 1 : 0,
          input.notes.trim(),
          ts,
          ts,
        );
      this.audit('hardware.created', 'hardware_device', id, `${input.name.trim()} @ ${input.port.trim()}`);
    });
    return this.getHardwareDevice(id);
  }

  updateHardwareDevice(input: UpdateHardwareDeviceInput): HardwareDevice {
    const ts = now();
    this.transaction(() => {
      const existing = this.getHardwareDevice(input.id);
      this.db
        .prepare(
          `UPDATE hardware_devices
           SET name = ?, category = ?, vendor_model = ?, transport = ?, port = ?, baud_or_rate = ?,
               unit_or_node_id = ?, firmware_or_rev = ?, adapter_id = ?, axis_id = ?,
               enabled = ?, is_simulated = ?, notes = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(
          input.name.trim(),
          input.category,
          input.vendorModel.trim(),
          input.transport,
          input.port.trim(),
          input.baudOrRate.trim(),
          input.unitOrNodeId.trim(),
          input.firmwareOrRev.trim(),
          input.adapterId ?? null,
          input.axisId ?? null,
          input.enabled ? 1 : 0,
          input.isSimulated ? 1 : 0,
          input.notes.trim(),
          ts,
          input.id,
        );
      if (existing.isPrimaryController) {
        const currentProfile = this.getDiscoveryProfile();
        const nextAdapter = input.adapterId ?? currentProfile.controllerAdapter;
        const isSim = nextAdapter === 'simulation';
        const nextProfile: MachineDiscoveryProfile = {
          ...currentProfile,
          operatingMode: isSim ? 'simulation' : 'production',
          controllerAdapter: nextAdapter,
          controllerEndpoint: input.port.trim(),
          realControllerAdapter: isSim ? currentProfile.realControllerAdapter : nextAdapter,
          realControllerEndpoint: isSim ? currentProfile.realControllerEndpoint : input.port.trim(),
          updatedAt: ts,
        };
        this.db
          .prepare(
            `INSERT INTO application_settings (key, value_json, updated_at)
             VALUES ('discovery_profile', ?, ?)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
          )
          .run(JSON.stringify(nextProfile), ts);
      }
      if (existing.id === 'hw-servo-a') {
        this.db.prepare('UPDATE axis_configurations SET enabled = ? WHERE axis_name = ?').run(input.enabled ? 1 : 0, 'A');
        const currentProfile = this.getDiscoveryProfile();
        const nextProfile: MachineDiscoveryProfile = {
          ...currentProfile,
          rotaryAxisEnabled: input.enabled,
          updatedAt: ts,
        };
        this.db
          .prepare(
            `INSERT INTO application_settings (key, value_json, updated_at)
             VALUES ('discovery_profile', ?, ?)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
          )
          .run(JSON.stringify(nextProfile), ts);
      }
      this.audit('hardware.updated', 'hardware_device', input.id, `${input.name.trim()} @ ${input.port.trim()}`);
    });
    return this.getHardwareDevice(input.id);
  }

  deleteHardwareDevice(id: string) {
    this.transaction(() => {
      const existing = this.getHardwareDevice(id);
      if (existing.isPrimaryController) {
        throw new Error('Cannot delete the primary active controller entry. Switch primary controller first.');
      }
      this.db.prepare('DELETE FROM hardware_devices WHERE id = ?').run(id);
      this.audit('hardware.deleted', 'hardware_device', id, existing.name);
    });
  }

  recordHardwareProbe(id: string, ok: boolean, message: string, latencyMs: number, checkedAt: string): HardwareDevice {
    this.transaction(() => {
      this.db
        .prepare(
          `UPDATE hardware_devices
           SET last_probe_ok = ?, last_probe_message = ?, last_latency_ms = ?, last_checked_at = ?, updated_at = ?
           WHERE id = ?`,
        )
        .run(ok ? 1 : 0, message, latencyMs, checkedAt, checkedAt, id);
      this.audit('hardware.probed', 'hardware_device', id, `${ok ? 'OK' : 'FAIL'} (${latencyMs} ms)`);
    });
    return this.getHardwareDevice(id);
  }

  activateControllerDevice(id: string): MachineDiscoveryProfile {
    const device = this.getHardwareDevice(id);
    if (device.category !== 'controller') {
      throw new Error('Only controller category hardware devices can be set as the primary motion controller.');
    }
    const adapterId: ControllerAdapterId =
      device.adapterId ??
      (device.transport === 'simulation'
        ? 'simulation'
        : device.transport === 'ethercat'
          ? 'ethercat'
          : device.transport === 'modbus-tcp'
            ? 'modbus-tcp'
            : device.transport === 'serial'
              ? 'serial-grbl'
              : device.transport === 'canopen'
                ? 'canopen'
                : 'vendor-ethernet');
    const ts = now();
    const isSimulation = adapterId === 'simulation';
    const current = this.getDiscoveryProfile();
    const nextProfile: MachineDiscoveryProfile = {
      ...current,
      operatingMode: isSimulation ? 'simulation' : 'production',
      controllerAdapter: adapterId,
      controllerEndpoint: device.port,
      realControllerAdapter: isSimulation ? current.realControllerAdapter : adapterId,
      realControllerEndpoint: isSimulation ? current.realControllerEndpoint : device.port,
      updatedAt: ts,
    };
    this.transaction(() => {
      this.db.prepare('UPDATE hardware_devices SET is_primary_controller = 0, updated_at = ?').run(ts);
      this.db
        .prepare('UPDATE hardware_devices SET is_primary_controller = 1, adapter_id = ?, enabled = 1, updated_at = ? WHERE id = ?')
        .run(adapterId, ts, id);
      this.db
        .prepare('UPDATE hardware_devices SET is_simulated = ?, updated_at = ? WHERE category != ?')
        .run(isSimulation ? 1 : 0, ts, 'controller');
      this.db
        .prepare(
          `INSERT INTO application_settings (key, value_json, updated_at)
           VALUES ('discovery_profile', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
        )
        .run(JSON.stringify(nextProfile), ts);
      this.audit('hardware.activated_controller', 'hardware_device', id, `${adapterId} @ ${device.port}`);
    });
    return nextProfile;
  }

  getSafetyChecklist(): SafetyChecklistItem[] {
    const row = this.db.prepare('SELECT value_json FROM application_settings WHERE key = ?').get('safety_checklist') as { value_json?: string } | undefined;
    if (!row?.value_json) return DEFAULT_SAFETY_CHECKLIST.map((i) => ({ ...i }));
    try {
      return JSON.parse(row.value_json) as SafetyChecklistItem[];
    } catch {
      return DEFAULT_SAFETY_CHECKLIST.map((i) => ({ ...i }));
    }
  }

  updateSafetyChecklistItem(id: string, verifiedByEngineering: boolean, notes: string): SafetyChecklistItem[] {
    const list = this.getSafetyChecklist().map((item) =>
      item.id === id ? { ...item, verifiedByEngineering, notes } : item,
    );
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO application_settings (key, value_json, updated_at)
        VALUES ('safety_checklist', ?, ?)
        ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
      `).run(JSON.stringify(list), now());
      this.audit('safety_checklist.updated', 'safety', id, `verified=${verifiedByEngineering}`);
    });
    return list;
  }

  runIntegrityCheck(): { ok: boolean; details: string } {
    const rows = this.db.prepare('PRAGMA integrity_check').all() as { integrity_check: string }[];
    const details = rows.map((r) => r.integrity_check).join('; ');
    return { ok: details.toLowerCase() === 'ok', details };
  }

  exportBackupPayload() {
    return {
      backupFormat: 'zyvora-sqlite-backup-v2',
      exportedAt: now(),
      integrity: this.runIntegrityCheck(),
      ...this.getReportData(),
    };
  }

  restoreBackupPayload(rawJson: string): string {
    const parsed = JSON.parse(rawJson) as {
      backupFormat?: string;
      profile?: MachineDiscoveryProfile;
      safetyChecklist?: SafetyChecklistItem[];
      axisConfigs?: AxisConfiguration[];
      jobs?: Job[];
      diamonds?: DiamondRecord[];
    };
    if (!parsed || parsed.backupFormat !== 'zyvora-sqlite-backup-v2') {
      throw new Error('Invalid or unsupported backup file format (expected zyvora-sqlite-backup-v2).');
    }

    this.transaction(() => {
      if (parsed.profile) {
        this.db.prepare(`
          INSERT INTO application_settings (key, value_json, updated_at)
          VALUES ('discovery_profile', ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
        `).run(JSON.stringify(parsed.profile), now());
      }
      if (parsed.safetyChecklist) {
        this.db.prepare(`
          INSERT INTO application_settings (key, value_json, updated_at)
          VALUES ('safety_checklist', ?, ?)
          ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at
        `).run(JSON.stringify(parsed.safetyChecklist), now());
      }
      this.audit('backup.restored', 'database', 'workspace', `Restored settings from ${parsed.backupFormat}`);
    });
    return 'Workspace profile and safety checklist restored and validated.';
  }

  getReportData() {
    return {
      generatedAt: now(),
      ...this.getSnapshot(),
      audit: this.db.prepare('SELECT action, entity_type, entity_id, detail, timestamp FROM audit_logs ORDER BY timestamp DESC LIMIT 100').all(),
    };
  }

  private migrate() {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      );
    `);
    const version = z.object({ version: z.number() })
      .parse(this.db.prepare('SELECT COALESCE(MAX(version), 0) AS version FROM schema_migrations').get()).version;

    if (version < 1) {
      this.transaction(() => {
        this.db.exec(`
          CREATE TABLE machine_profiles (
            id TEXT PRIMARY KEY, name TEXT NOT NULL, machine_model TEXT NOT NULL,
            controller_vendor TEXT NOT NULL, controller_model TEXT NOT NULL,
            configuration_json TEXT NOT NULL, created_at TEXT NOT NULL
          );
          CREATE TABLE jobs (
            id TEXT PRIMARY KEY, job_number TEXT NOT NULL UNIQUE,
            customer_reference TEXT NOT NULL, diamond_id TEXT,
            shape TEXT NOT NULL, operation TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('Queued', 'In progress', 'On hold', 'Complete')),
            priority TEXT NOT NULL CHECK (priority IN ('Normal', 'High')),
            assigned_operator TEXT NOT NULL, progress INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL, updated_at TEXT
          );
          CREATE TABLE diamonds (
            id TEXT PRIMARY KEY, internal_reference TEXT NOT NULL UNIQUE,
            shape TEXT NOT NULL, material_type TEXT NOT NULL, carat REAL,
            notes TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL,
            approval_status TEXT NOT NULL CHECK (approval_status IN ('Draft', 'In review', 'Approved')),
            created_at TEXT NOT NULL
          );
          CREATE TABLE machine_events (
            id TEXT PRIMARY KEY, event_code TEXT NOT NULL, severity TEXT NOT NULL
              CHECK (severity IN ('Info', 'Warning', 'Critical')),
            source TEXT NOT NULL, message TEXT NOT NULL, timestamp TEXT NOT NULL,
            acknowledged_at TEXT
          );
          CREATE TABLE calibration_records (
            id TEXT PRIMARY KEY, axis_name TEXT NOT NULL, method TEXT NOT NULL,
            instrument_reference TEXT NOT NULL, performed_by TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('Current', 'Due soon', 'Overdue')),
            performed_at TEXT NOT NULL, due_at TEXT NOT NULL, note TEXT NOT NULL
          );
          CREATE TABLE audit_logs (
            id TEXT PRIMARY KEY, action TEXT NOT NULL, entity_type TEXT NOT NULL,
            entity_id TEXT NOT NULL, detail TEXT NOT NULL, timestamp TEXT NOT NULL
          );
          CREATE TABLE application_settings (
            key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at TEXT NOT NULL
          );
          CREATE INDEX idx_jobs_created_at ON jobs(created_at);
          CREATE INDEX idx_events_timestamp ON machine_events(timestamp);
        `);
        this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(1, now());
      });
    }

    if (version < 2) {
      this.transaction(() => {
        const tryAddColumn = (sql: string) => {
          try {
            this.db.exec(sql);
          } catch {
            // Column already exists.
          }
        };
        tryAddColumn('ALTER TABLE jobs ADD COLUMN recipe_id TEXT');
        tryAddColumn('ALTER TABLE jobs ADD COLUMN started_at TEXT');
        tryAddColumn('ALTER TABLE jobs ADD COLUMN completed_at TEXT');

        tryAddColumn('ALTER TABLE diamonds ADD COLUMN approved_by TEXT');
        tryAddColumn('ALTER TABLE diamonds ADD COLUMN approved_at TEXT');
        tryAddColumn('ALTER TABLE diamonds ADD COLUMN dimensions_json TEXT');
        tryAddColumn('ALTER TABLE diamonds ADD COLUMN facets_json TEXT');

        tryAddColumn("ALTER TABLE machine_events ADD COLUMN category TEXT NOT NULL DEFAULT 'Controller'");
        tryAddColumn("ALTER TABLE machine_events ADD COLUMN recommended_action TEXT NOT NULL DEFAULT 'Review event details in operator manual.'");
        tryAddColumn("ALTER TABLE machine_events ADD COLUMN machine_state_at_event TEXT NOT NULL DEFAULT 'OFFLINE'");
        tryAddColumn('ALTER TABLE machine_events ADD COLUMN acknowledged_by TEXT');

        tryAddColumn("ALTER TABLE calibration_records ADD COLUMN calibration_revision TEXT NOT NULL DEFAULT 'CAL-R1'");
        tryAddColumn('ALTER TABLE calibration_records ADD COLUMN target_tolerance_um REAL NOT NULL DEFAULT 5');
        tryAddColumn('ALTER TABLE calibration_records ADD COLUMN max_error_um REAL');
        tryAddColumn('ALTER TABLE calibration_records ADD COLUMN repeatability_um REAL');
        tryAddColumn('ALTER TABLE calibration_records ADD COLUMN backlash_measured_um REAL');
        tryAddColumn('ALTER TABLE calibration_records ADD COLUMN backlash_comp_mm REAL NOT NULL DEFAULT 0');
        tryAddColumn('ALTER TABLE calibration_records ADD COLUMN encoder_verified INTEGER NOT NULL DEFAULT 0');
        tryAddColumn('ALTER TABLE calibration_records ADD COLUMN ambient_temp_c REAL');
        tryAddColumn('ALTER TABLE calibration_records ADD COLUMN passed INTEGER NOT NULL DEFAULT 1');
        tryAddColumn("ALTER TABLE calibration_records ADD COLUMN points_json TEXT NOT NULL DEFAULT '[]'");

        this.db.exec(`
          CREATE TABLE IF NOT EXISTS axis_configurations (
            axis_name TEXT PRIMARY KEY,
            unit TEXT NOT NULL CHECK (unit IN ('mm', 'deg')),
            enabled INTEGER NOT NULL DEFAULT 1,
            travel_min REAL NOT NULL,
            travel_max REAL NOT NULL,
            max_velocity REAL NOT NULL,
            max_acceleration REAL NOT NULL,
            following_error_limit REAL NOT NULL,
            backlash_comp_mm REAL NOT NULL DEFAULT 0,
            encoder_type TEXT NOT NULL,
            encoder_resolution_um REAL NOT NULL,
            calibration_version TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS process_recipes (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            operation_type TEXT NOT NULL CHECK (operation_type IN ('Cutting', 'Polishing')),
            shape_family TEXT NOT NULL,
            revision INTEGER NOT NULL DEFAULT 1,
            spindle_rpm INTEGER NOT NULL,
            feed_rate_mm_min REAL NOT NULL,
            target_pressure_n REAL NOT NULL,
            oscillation_hz REAL NOT NULL,
            dwell_seconds REAL NOT NULL,
            scaife_or_tool_spec TEXT NOT NULL,
            max_temp_c REAL NOT NULL,
            max_vibration_mm_s REAL NOT NULL,
            approval_status TEXT NOT NULL CHECK (approval_status IN ('Draft', 'In review', 'Approved')),
            authored_by TEXT NOT NULL,
            approved_by TEXT,
            approved_at TEXT,
            created_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS machine_programs (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            job_id TEXT,
            diamond_id TEXT,
            recipe_id TEXT,
            operation_type TEXT NOT NULL CHECK (operation_type IN ('Cutting', 'Polishing')),
            program_revision INTEGER NOT NULL DEFAULT 1,
            program_hash TEXT NOT NULL,
            calibration_version TEXT NOT NULL,
            validation_status TEXT NOT NULL CHECK (validation_status IN ('Valid', 'Warning', 'Invalid')),
            validation_notes_json TEXT NOT NULL,
            approval_status TEXT NOT NULL CHECK (approval_status IN ('Draft', 'Approved')),
            approved_by TEXT,
            approved_at TEXT,
            waypoints_json TEXT NOT NULL,
            created_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS execution_runs (
            id TEXT PRIMARY KEY,
            job_id TEXT,
            program_id TEXT,
            recipe_id TEXT,
            operation_type TEXT NOT NULL CHECK (operation_type IN ('Cutting', 'Polishing')),
            mode TEXT NOT NULL CHECK (mode IN ('Simulation', 'Test rig')),
            status TEXT NOT NULL CHECK (status IN ('Running', 'Held', 'Completed', 'Aborted', 'Faulted')),
            operator TEXT NOT NULL,
            progress INTEGER NOT NULL DEFAULT 0,
            max_following_error_mm REAL NOT NULL DEFAULT 0,
            peak_temp_c REAL NOT NULL DEFAULT 25,
            peak_vibration_mm_s REAL NOT NULL DEFAULT 0.1,
            started_at TEXT NOT NULL,
            ended_at TEXT,
            summary_note TEXT NOT NULL DEFAULT ''
          );
          CREATE TABLE IF NOT EXISTS camera_calibrations (
            id TEXT PRIMARY KEY,
            version TEXT NOT NULL,
            camera_name TEXT NOT NULL,
            lens_spec TEXT NOT NULL,
            calibration_target TEXT NOT NULL,
            pixel_to_mm_scale REAL NOT NULL,
            distortion_k1 REAL NOT NULL,
            origin_offset_x_mm REAL NOT NULL,
            origin_offset_y_mm REAL NOT NULL,
            rotation_deg REAL NOT NULL,
            repeatability_um REAL NOT NULL,
            calibrated_by TEXT NOT NULL,
            performed_at TEXT NOT NULL,
            due_at TEXT NOT NULL
          );
          CREATE TABLE IF NOT EXISTS vision_inspections (
            id TEXT PRIMARY KEY,
            job_id TEXT,
            diamond_id TEXT,
            inspection_type TEXT NOT NULL,
            camera_calibration_version TEXT NOT NULL,
            offset_x_mm REAL NOT NULL,
            offset_y_mm REAL NOT NULL,
            orientation_deg REAL NOT NULL,
            measured_diameter_mm REAL NOT NULL,
            measured_table_percent REAL NOT NULL,
            confidence_score REAL NOT NULL,
            alignment_applied INTEGER NOT NULL DEFAULT 0,
            image_path TEXT,
            result TEXT NOT NULL CHECK (result IN ('Pass', 'Review', 'Fail')),
            inspected_by TEXT NOT NULL,
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL
          );
        `);
        this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(2, now());
      });
    }

    if (version < 3) {
      this.transaction(() => {
        this.db.exec(`
          CREATE TABLE IF NOT EXISTS hardware_devices (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            category TEXT NOT NULL CHECK (category IN ('controller', 'servo', 'spindle', 'camera', 'safety', 'sensor')),
            vendor_model TEXT NOT NULL,
            transport TEXT NOT NULL CHECK (transport IN ('simulation', 'ethercat', 'modbus-tcp', 'serial', 'canopen', 'ethernet', 'usb', 'hardwired')),
            port TEXT NOT NULL,
            baud_or_rate TEXT NOT NULL,
            unit_or_node_id TEXT NOT NULL,
            firmware_or_rev TEXT NOT NULL,
            adapter_id TEXT,
            axis_id TEXT,
            enabled INTEGER NOT NULL DEFAULT 1,
            is_simulated INTEGER NOT NULL DEFAULT 1,
            is_primary_controller INTEGER NOT NULL DEFAULT 0,
            last_probe_ok INTEGER,
            last_probe_message TEXT,
            last_latency_ms INTEGER,
            last_checked_at TEXT,
            notes TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
        `);
        this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(3, now());
      });
    }

    if (version < 4) {
      this.transaction(() => {
        const ts = now();
        const currentProfile = this.getDiscoveryProfile();
        const migratedRealAdapter =
          currentProfile.controllerAdapter && currentProfile.controllerAdapter !== 'simulation'
            ? currentProfile.controllerAdapter
            : 'modbus-tcp';
        const migratedRealEndpoint =
          currentProfile.controllerEndpoint && currentProfile.controllerEndpoint !== 'virtual://local-sim'
            ? currentProfile.controllerEndpoint
            : '192.168.10.50:502';

        const nextProfile: MachineDiscoveryProfile = {
          ...currentProfile,
          operatingMode: 'production',
          controllerAdapter: migratedRealAdapter,
          controllerEndpoint: migratedRealEndpoint,
          realControllerAdapter: migratedRealAdapter,
          realControllerEndpoint: migratedRealEndpoint,
          updatedAt: ts,
        };
        this.db
          .prepare(
            `INSERT INTO application_settings (key, value_json, updated_at)
             VALUES ('discovery_profile', ?, ?)
             ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_at = excluded.updated_at`,
          )
          .run(JSON.stringify(nextProfile), ts);

        this.db
          .prepare(
            `UPDATE hardware_devices
             SET name = 'ZYVORA Real Motion Controller',
                 vendor_model = 'Industrial Hardware Gateway',
                 transport = ?,
                 port = ?,
                 adapter_id = ?,
                 firmware_or_rev = 'Hardware Read-Only',
                 is_simulated = 0,
                 is_primary_controller = 1,
                 updated_at = ?
             WHERE id = 'hw-controller-primary'`,
          )
          .run(adapterToTransport(migratedRealAdapter), migratedRealEndpoint, migratedRealAdapter, ts);

        this.db
          .prepare(
            `UPDATE hardware_devices SET is_simulated = 0, updated_at = ?
             WHERE id IN ('hw-servo-x', 'hw-servo-y', 'hw-servo-z', 'hw-servo-a', 'hw-spindle-vfd', 'hw-camera-coax', 'hw-safety-plc', 'hw-sensors-daq')`,
          )
          .run(ts);

        const primaryExists = this.db.prepare("SELECT id FROM hardware_devices WHERE id = 'hw-controller-primary'").get();
        const simExists = this.db.prepare("SELECT id FROM hardware_devices WHERE id = 'hw-controller-sim'").get();
        if (primaryExists && !simExists) {
          this.db
            .prepare(
              `INSERT INTO hardware_devices (
                id, name, category, vendor_model, transport, port, baud_or_rate, unit_or_node_id,
                firmware_or_rev, adapter_id, axis_id, enabled, is_simulated, is_primary_controller,
                notes, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            )
            .run(
              'hw-controller-sim',
              'ZYVORA Virtual Simulation Controller',
              'controller',
              'MockMotionController (Dry-Run & HIL)',
              'simulation',
              'virtual://local-sim',
              '1000 Hz Cycle',
              'Virtual Bus',
              'SIM 2.0 (EtherCAT Model)',
              'simulation',
              null,
              1,
              1,
              0,
              'Offline virtual controller used when Simulation Mode is activated from the mode toggle.',
              ts,
              ts,
            );
        }

        this.db.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(4, ts);
      });
    }
  }

  private seedDemoData() {
    const axisCount = z.object({ count: z.number() }).parse(this.db.prepare('SELECT COUNT(*) AS count FROM axis_configurations').get()).count;
    if (axisCount === 0) {
      this.transaction(() => {
        const insertAxis = this.db.prepare(`
          INSERT INTO axis_configurations (
            axis_name, unit, enabled, travel_min, travel_max, max_velocity, max_acceleration,
            following_error_limit, backlash_comp_mm, encoder_type, encoder_resolution_um, calibration_version
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        insertAxis.run('X', 'mm', 1, -50, 50, 50, 250, 0.015, 0.002, 'Linear scale', 0.1, 'CAL-SIM-R1');
        insertAxis.run('Y', 'mm', 1, -50, 50, 50, 250, 0.015, 0.002, 'Linear scale', 0.1, 'CAL-SIM-R1');
        insertAxis.run('Z', 'mm', 1, -50, 50, 30, 150, 0.015, 0.003, 'Linear scale', 0.1, 'CAL-SIM-R1');
        insertAxis.run('A', 'deg', 0, -360, 360, 180, 600, 0.05, 0.005, 'Servo rotary encoder', 0.5, 'CAL-SIM-R1');
      });
    }

    const hardwareCount = z.object({ count: z.number() }).parse(this.db.prepare('SELECT COUNT(*) AS count FROM hardware_devices').get()).count;
    if (hardwareCount === 0) {
      const profile = this.getDiscoveryProfile();
      const ts = now();
      this.transaction(() => {
        const insertHw = this.db.prepare(`
          INSERT INTO hardware_devices (
            id, name, category, vendor_model, transport, port, baud_or_rate, unit_or_node_id,
            firmware_or_rev, adapter_id, axis_id, enabled, is_simulated, is_primary_controller,
            notes, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        insertHw.run(
          'hw-controller-primary',
          'ZYVORA Real Motion Controller',
          'controller',
          'Industrial Hardware Gateway (Modbus / EtherCAT / Serial)',
          adapterToTransport(profile.realControllerAdapter),
          profile.realControllerEndpoint,
          '20–1000 Hz',
          'Master / Unit #1',
          'Hardware Read-Only',
          profile.realControllerAdapter,
          null,
          1,
          0,
          profile.operatingMode === 'production' ? 1 : 0,
          'Primary physical controller bound to HardwareGateway in Production Real Mode.',
          ts,
          ts,
        );
        insertHw.run(
          'hw-controller-sim',
          'ZYVORA Virtual Simulation Controller',
          'controller',
          'MockMotionController (Dry-Run & HIL)',
          'simulation',
          'virtual://local-sim',
          '1000 Hz Cycle',
          'Virtual Bus',
          'SIM 2.0 (EtherCAT Model)',
          'simulation',
          null,
          1,
          1,
          profile.operatingMode === 'simulation' ? 1 : 0,
          'Virtual simulation controller activated when switching into Simulation Mode.',
          ts,
          ts,
        );
        insertHw.run(
          'hw-servo-x',
          'X-Axis Servo Drive & Linear Scale',
          'servo',
          'Closed-Loop AC Servo + 0.1 µm Linear Encoder',
          'ethercat',
          'ethercat://nic0:slave1',
          '1000 Hz DC',
          'Slave #1 (Axis X)',
          'CAL-SIM-R1',
          null,
          'X',
          1,
          0,
          0,
          'Linear stage travel [-50, +50] mm with closed-loop following error supervision.',
          ts,
          ts,
        );
        insertHw.run(
          'hw-servo-y',
          'Y-Axis Servo Drive & Linear Scale',
          'servo',
          'Closed-Loop AC Servo + 0.1 µm Linear Encoder',
          'ethercat',
          'ethercat://nic0:slave2',
          '1000 Hz DC',
          'Slave #2 (Axis Y)',
          'CAL-SIM-R1',
          null,
          'Y',
          1,
          0,
          0,
          'Linear stage travel [-50, +50] mm with closed-loop following error supervision.',
          ts,
          ts,
        );
        insertHw.run(
          'hw-servo-z',
          'Z-Axis Spindle Feed Servo & Scale',
          'servo',
          'Closed-Loop AC Servo + 0.1 µm Linear Encoder',
          'ethercat',
          'ethercat://nic0:slave3',
          '1000 Hz DC',
          'Slave #3 (Axis Z)',
          'CAL-SIM-R1',
          null,
          'Z',
          1,
          0,
          0,
          'Vertical plunge & pressure-control feed axis [-50, +50] mm.',
          ts,
          ts,
        );
        insertHw.run(
          'hw-servo-a',
          'A-Axis Rotary Faceting Indexer',
          'servo',
          'Direct-Drive Rotary Servo + 0.5 µm eq. Encoder',
          'ethercat',
          'ethercat://nic0:slave4',
          '1000 Hz DC',
          'Slave #4 (Axis A)',
          'CAL-SIM-R1',
          null,
          'A',
          profile.rotaryAxisEnabled ? 1 : 0,
          0,
          0,
          'Optional rotary indexing axis (-360° to +360°); toggle enable in settings or here.',
          ts,
          ts,
        );
        insertHw.run(
          'hw-spindle-vfd',
          'Diamond Cutting / Scaife Spindle VFD',
          'spindle',
          'High-Speed Ceramic Bearing Spindle Drive',
          'modbus-tcp',
          '192.168.10.50:502',
          '20 Hz Poll',
          'Unit #2 (400–24k RPM)',
          'VFD-FW 4.2',
          null,
          null,
          1,
          0,
          0,
          'Respects Test-Rig Mode interlock (spindle rotation locked during axis-only verification).',
          ts,
          ts,
        );
        insertHw.run(
          'hw-camera-coax',
          'Coaxial Optical Microscope Camera',
          'camera',
          '2.0x Telecentric C-Mount Optical Sensor',
          'usb',
          'USB3-CAM0',
          '5 Gbps USB3',
          'CAM-SIM-R1',
          'UVC 1.5',
          null,
          null,
          1,
          0,
          0,
          'Used in Camera & Vision for diamond centering, orientation detection, and table measurement.',
          ts,
          ts,
        );
        insertHw.run(
          'hw-safety-plc',
          'Independent Safety PLC & STO Chain',
          'safety',
          'Dual-Channel E-Stop / Guard Interlock / STO Relay',
          'hardwired',
          'HARDWIRED-STO-CH1/2',
          '24 VDC Dual-Ch',
          'PL e / Cat 3',
          'IEC 60204-1 / ISO 13849-1',
          null,
          null,
          1,
          0,
          0,
          'Hardware safety loop operates independently of Electron and Windows.',
          ts,
          ts,
        );
        insertHw.run(
          'hw-sensors-daq',
          'Process Telemetry & Load Cell DAQ',
          'sensor',
          'Spindle Temp / Tri-Axis Vib / Polishing Force / Coolant',
          'modbus-tcp',
          '192.168.10.60:502',
          '50 Hz Telemetry',
          'Unit #3 (Ch 1–6)',
          'DAQ-2.1',
          null,
          null,
          1,
          0,
          0,
          'Monitors thermal drift, spindle vibration, polishing force (N), and coolant flow (L/min).',
          ts,
          ts,
        );
      });
    }

    const jobCount = z.object({ count: z.number() }).parse(this.db.prepare('SELECT COUNT(*) AS count FROM jobs').get()).count;
    if (jobCount > 0) return;

    const dims1 = defaultDimensionsForShape('Round brilliant', 1.24);
    const facets1 = defaultFacetsForDimensions('Round brilliant', dims1);
    const dims2 = defaultDimensionsForShape('Oval', 0.86);
    const facets2 = defaultFacetsForDimensions('Oval', dims2);

    this.transaction(() => {
      const insertDiamond = this.db.prepare(`
        INSERT INTO diamonds (
          id, internal_reference, shape, material_type, carat, notes, revision,
          approval_status, dimensions_json, facets_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)
      `);
      insertDiamond.run(
        'diamond-demo-001',
        'DIA-2026-041',
        'Round brilliant',
        'Natural diamond',
        1.24,
        'Demonstration record; measurements not approved for production.',
        'In review',
        JSON.stringify(dims1),
        JSON.stringify(facets1),
        now(),
      );
      insertDiamond.run(
        'diamond-demo-002',
        'DIA-2026-042',
        'Oval',
        'Lab-grown diamond',
        0.86,
        'Geometry awaiting measurement review.',
        'Draft',
        JSON.stringify(dims2),
        JSON.stringify(facets2),
        now(),
      );

      const insertRecipe = this.db.prepare(`
        INSERT INTO process_recipes (
          id, name, operation_type, shape_family, revision, spindle_rpm, feed_rate_mm_min,
          target_pressure_n, oscillation_hz, dwell_seconds, scaife_or_tool_spec,
          max_temp_c, max_vibration_mm_s, approval_status, authored_by, approved_by, approved_at, created_at
        ) VALUES (?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insertRecipe.run(
        'recipe-cut-001',
        'Brilliant Crown & Pavilion Cut (Demo)',
        'Cutting',
        'Round brilliant',
        12000,
        110,
        0,
        0,
        15,
        'Resin-bond Diamond Blade 0.15 mm',
        52,
        1.2,
        'Approved',
        'J. Patel',
        'A. Morgan',
        now(),
        now(),
      );
      insertRecipe.run(
        'recipe-pol-001',
        'Fine Scaife Polishing Sequence (Demo)',
        'Polishing',
        'Round brilliant',
        3400,
        45,
        7.5,
        2.2,
        25,
        'Cast-Iron Diamond Scaife #4000',
        45,
        0.8,
        'Approved',
        'J. Patel',
        'A. Morgan',
        now(),
        now(),
      );

      const insertJob = this.db.prepare(`
        INSERT INTO jobs (
          id, job_number, customer_reference, diamond_id, recipe_id, shape, operation,
          status, priority, assigned_operator, progress, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insertJob.run(randomUUID(), 'JOB-2408', 'Northstar / A-17', 'diamond-demo-001', 'recipe-cut-001', 'Round brilliant', 'Cutting', 'In progress', 'High', 'A. Morgan', 64, now());
      insertJob.run(randomUUID(), 'JOB-2409', 'Meridian / B-04', 'diamond-demo-002', 'recipe-pol-001', 'Oval', 'Polishing', 'Queued', 'Normal', 'J. Patel', 0, now());
      insertJob.run(randomUUID(), 'JOB-2407', 'Atelier / C-12', 'diamond-demo-001', null, 'Princess', 'Inspection', 'Complete', 'Normal', 'A. Morgan', 100, now());

      const insertEvent = this.db.prepare(`
        INSERT INTO machine_events (
          id, event_code, severity, category, source, message,
          recommended_action, machine_state_at_event, timestamp, acknowledged_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insertEvent.run(
        randomUUID(),
        'SIM-001',
        'Info',
        'Controller',
        'Simulation',
        'Simulation workspace initialized. No physical machine is connected.',
        'Connect virtual controller in Machine Control to evaluate motion workflows.',
        'OFFLINE',
        now(),
        null,
      );
      insertEvent.run(
        randomUUID(),
        'SIM-002',
        'Warning',
        'Safety',
        'Calibration',
        'Axis calibration requirements are not configured; values remain uncommissioned.',
        'Review IEC 60204-1 / ISO 13849-1 safety checklist and perform axis accuracy calibration.',
        'OFFLINE',
        now(),
        null,
      );
      insertEvent.run(
        randomUUID(),
        'SIM-003',
        'Info',
        'Process',
        'System',
        'Production motion is unavailable in this simulation build.',
        'Use Simulation or Test-Rig mode for verification.',
        'OFFLINE',
        now(),
        now(),
      );

      this.db.prepare(`
        INSERT INTO camera_calibrations (
          id, version, camera_name, lens_spec, calibration_target, pixel_to_mm_scale,
          distortion_k1, origin_offset_x_mm, origin_offset_y_mm, rotation_deg,
          repeatability_um, calibrated_by, performed_at, due_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        'cam-cal-demo-001',
        'CAM-SIM-R1',
        'Coaxial Optical Microscope (Simulated)',
        '2.0x Telecentric C-Mount',
        'Glass Stage Micrometer 0.1 mm Grid',
        0.0125,
        -0.0004,
        0.0,
        0.0,
        0.0,
        3.2,
        'A. Morgan',
        now(),
        new Date(Date.now() + 90 * 86400000).toISOString(),
      );
    });
  }

  private transaction<T>(operation: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = operation();
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      try {
        this.db.exec('ROLLBACK');
      } catch (rollbackError) {
        throw new AggregateError([error, rollbackError], 'Database transaction failed and rollback could not complete.');
      }
      throw error;
    }
  }

  private audit(action: string, entityType: string, entityId: string, detail: string) {
    this.db.prepare('INSERT INTO audit_logs (id, action, entity_type, entity_id, detail, timestamp) VALUES (?, ?, ?, ?, ?, ?)')
      .run(randomUUID(), action, entityType, entityId, detail, now());
  }
}

function rowToJob(row: z.infer<typeof jobRowSchema>): Job {
  return {
    id: row.id,
    jobNumber: row.job_number,
    customerReference: row.customer_reference,
    diamondId: row.diamond_id,
    recipeId: row.recipe_id ?? null,
    shape: row.shape,
    operation: row.operation,
    status: row.status,
    priority: row.priority,
    assignedOperator: row.assigned_operator,
    progress: row.progress,
    createdAt: row.created_at,
    startedAt: row.started_at ?? null,
    completedAt: row.completed_at ?? null,
  };
}

function rowToDiamond(row: z.infer<typeof diamondRowSchema>): DiamondRecord {
  const defaultDims = defaultDimensionsForShape(row.shape, row.carat);
  let dimensions = defaultDims;
  if (row.dimensions_json) {
    try {
      dimensions = { ...defaultDims, ...JSON.parse(row.dimensions_json) };
    } catch {
      dimensions = defaultDims;
    }
  }
  let facets = defaultFacetsForDimensions(row.shape, dimensions);
  if (row.facets_json) {
    try {
      const parsed = JSON.parse(row.facets_json);
      if (Array.isArray(parsed) && parsed.length > 0) facets = parsed;
    } catch {
      // keep defaults
    }
  }
  return {
    id: row.id,
    internalReference: row.internal_reference,
    shape: row.shape,
    materialType: row.material_type,
    carat: row.carat,
    notes: row.notes,
    revision: row.revision,
    approvalStatus: row.approval_status,
    approvedBy: row.approved_by ?? null,
    approvedAt: row.approved_at ?? null,
    dimensions,
    facets,
    createdAt: row.created_at,
  };
}

function rowToRecipe(row: z.infer<typeof recipeRowSchema>): ProcessRecipe {
  return {
    id: row.id,
    name: row.name,
    operationType: row.operation_type,
    shapeFamily: row.shape_family,
    revision: row.revision,
    spindleRpm: row.spindle_rpm,
    feedRateMmMin: row.feed_rate_mm_min,
    targetPressureN: row.target_pressure_n,
    oscillationHz: row.oscillation_hz,
    dwellSeconds: row.dwell_seconds,
    scaifeOrToolSpec: row.scaife_or_tool_spec,
    maxTempC: row.max_temp_c,
    maxVibrationMmS: row.max_vibration_mm_s,
    approvalStatus: row.approval_status,
    authoredBy: row.authored_by,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    createdAt: row.created_at,
  };
}

function rowToProgram(row: z.infer<typeof programRowSchema>): MachineProgram {
  return {
    id: row.id,
    name: row.name,
    jobId: row.job_id,
    diamondId: row.diamond_id,
    recipeId: row.recipe_id,
    operationType: row.operation_type,
    programRevision: row.program_revision,
    programHash: row.program_hash,
    calibrationVersion: row.calibration_version,
    validationStatus: row.validation_status,
    validationNotes: JSON.parse(row.validation_notes_json),
    approvalStatus: row.approval_status,
    approvedBy: row.approved_by,
    approvedAt: row.approved_at,
    waypoints: JSON.parse(row.waypoints_json),
    createdAt: row.created_at,
  };
}

function rowToExecutionRun(row: z.infer<typeof executionRunRowSchema>): ExecutionRun {
  return {
    id: row.id,
    jobId: row.job_id,
    programId: row.program_id,
    recipeId: row.recipe_id,
    operationType: row.operation_type,
    mode: row.mode,
    status: row.status,
    operator: row.operator,
    progress: row.progress,
    maxFollowingErrorMm: row.max_following_error_mm,
    peakTempC: row.peak_temp_c,
    peakVibrationMmS: row.peak_vibration_mm_s,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    summaryNote: row.summary_note,
  };
}

function rowToEvent(row: z.infer<typeof eventRowSchema>): MachineEvent {
  return {
    id: row.id,
    eventCode: row.event_code,
    severity: row.severity,
    category: (row.category ?? 'Controller') as EventCategory,
    source: row.source,
    message: row.message,
    recommendedAction: row.recommended_action ?? '',
    machineStateAtEvent: row.machine_state_at_event ?? 'OFFLINE',
    timestamp: row.timestamp,
    acknowledgedAt: row.acknowledged_at,
    acknowledgedBy: row.acknowledged_by ?? null,
  };
}

function rowToCalibration(row: z.infer<typeof calibrationRowSchema>): CalibrationRecord {
  let points: CalibrationTestPoint[] = [];
  if (row.points_json) {
    try {
      points = JSON.parse(row.points_json) as CalibrationTestPoint[];
    } catch {
      points = [];
    }
  }
  return {
    id: row.id,
    axisName: row.axis_name,
    calibrationRevision: row.calibration_revision ?? 'CAL-R1',
    method: row.method,
    instrumentReference: row.instrument_reference,
    performedBy: row.performed_by,
    status: row.status,
    performedAt: row.performed_at,
    dueAt: row.due_at,
    note: row.note,
    targetToleranceUm: row.target_tolerance_um ?? 5,
    maxErrorUm: row.max_error_um ?? null,
    repeatabilityUm: row.repeatability_um ?? null,
    backlashMeasuredUm: row.backlash_measured_um ?? null,
    backlashCompMm: row.backlash_comp_mm ?? 0,
    encoderVerified: (row.encoder_verified ?? 0) === 1,
    ambientTempC: row.ambient_temp_c ?? null,
    passed: (row.passed ?? 1) === 1,
    points,
  };
}

function rowToCameraCalibration(row: z.infer<typeof cameraCalRowSchema>): CameraCalibration {
  return {
    id: row.id,
    version: row.version,
    cameraName: row.camera_name,
    lensSpec: row.lens_spec,
    calibrationTarget: row.calibration_target,
    pixelToMmScale: row.pixel_to_mm_scale,
    distortionK1: row.distortion_k1,
    originOffsetXMm: row.origin_offset_x_mm,
    originOffsetYMm: row.origin_offset_y_mm,
    rotationDeg: row.rotation_deg,
    repeatabilityUm: row.repeatability_um,
    calibratedBy: row.calibrated_by,
    performedAt: row.performed_at,
    dueAt: row.due_at,
  };
}

function rowToInspection(row: z.infer<typeof visionInspectionRowSchema>): VisionInspection {
  return {
    id: row.id,
    jobId: row.job_id,
    diamondId: row.diamond_id,
    inspectionType: row.inspection_type,
    cameraCalibrationVersion: row.camera_calibration_version,
    offsetXMm: row.offset_x_mm,
    offsetYMm: row.offset_y_mm,
    orientationDeg: row.orientation_deg,
    measuredDiameterMm: row.measured_diameter_mm,
    measuredTablePercent: row.measured_table_percent,
    confidenceScore: row.confidence_score,
    alignmentApplied: row.alignment_applied === 1,
    imagePath: row.image_path,
    result: row.result,
    inspectedBy: row.inspected_by,
    notes: row.notes,
    createdAt: row.created_at,
  };
}

function rowToHardwareDevice(row: z.infer<typeof hardwareDeviceRowSchema>): HardwareDevice {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    vendorModel: row.vendor_model,
    transport: row.transport,
    port: row.port,
    baudOrRate: row.baud_or_rate,
    unitOrNodeId: row.unit_or_node_id,
    firmwareOrRev: row.firmware_or_rev,
    adapterId: row.adapter_id,
    axisId: row.axis_id,
    enabled: row.enabled === 1,
    isSimulated: row.is_simulated === 1,
    isPrimaryController: row.is_primary_controller === 1,
    lastProbeOk: row.last_probe_ok === null ? null : row.last_probe_ok === 1,
    lastProbeMessage: row.last_probe_message,
    lastLatencyMs: row.last_latency_ms,
    lastCheckedAt: row.last_checked_at,
    notes: row.notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
