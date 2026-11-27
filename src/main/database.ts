import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import type {
  CalibrationRecord,
  DashboardSnapshot,
  DiamondRecord,
  Job,
  MachineEvent,
  NewCalibrationInput,
  NewDiamondInput,
  NewJobInput,
} from '../shared/contracts';

const now = () => new Date().toISOString();
const jobRowSchema = z.object({
  id: z.string(), job_number: z.string(), customer_reference: z.string(),
  diamond_id: z.string().nullable(), shape: z.string(),
  operation: z.enum(['Cutting', 'Polishing', 'Inspection']),
  status: z.enum(['Queued', 'In progress', 'On hold', 'Complete']),
  priority: z.enum(['Normal', 'High']), assigned_operator: z.string(),
  progress: z.number(), created_at: z.string(),
});
const diamondRowSchema = z.object({
  id: z.string(), internal_reference: z.string(), shape: z.string(),
  material_type: z.string(), carat: z.number().nullable(), notes: z.string(),
  revision: z.number(), approval_status: z.enum(['Draft', 'In review', 'Approved']),
  created_at: z.string(),
});
const eventRowSchema = z.object({
  id: z.string(), event_code: z.string(),
  severity: z.enum(['Info', 'Warning', 'Critical']), source: z.string(),
  message: z.string(), timestamp: z.string(), acknowledged_at: z.string().nullable(),
});
const calibrationRowSchema = z.object({
  id: z.string(), axis_name: z.string(), method: z.string(),
  instrument_reference: z.string(), performed_by: z.string(),
  status: z.enum(['Current', 'Due soon', 'Overdue']), performed_at: z.string(),
  due_at: z.string(), note: z.string(),
});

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

  getSnapshot(): Omit<DashboardSnapshot, 'machine' | 'axes'> {
    return {
      jobs: this.db.prepare('SELECT * FROM jobs ORDER BY created_at DESC').all().map((row) => rowToJob(jobRowSchema.parse(row))),
      diamonds: this.db.prepare('SELECT * FROM diamonds ORDER BY created_at DESC').all().map((row) => rowToDiamond(diamondRowSchema.parse(row))),
      events: this.db.prepare('SELECT * FROM machine_events ORDER BY timestamp DESC LIMIT 100').all().map((row) => rowToEvent(eventRowSchema.parse(row))),
      calibrations: this.db.prepare('SELECT * FROM calibration_records ORDER BY performed_at DESC').all().map((row) => rowToCalibration(calibrationRowSchema.parse(row))),
    };
  }

  createJob(input: NewJobInput): Job {
    const id = randomUUID();
    const createdAt = now();
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO jobs (id, job_number, customer_reference, shape, operation, status, priority, assigned_operator, progress, created_at)
        VALUES (?, ?, ?, ?, ?, 'Queued', ?, ?, 0, ?)
      `).run(id, input.jobNumber.trim(), input.customerReference.trim(), input.shape, input.operation, input.priority, input.assignedOperator.trim(), createdAt);
      this.audit('job.created', 'job', id, input.jobNumber);
    });
    return rowToJob(jobRowSchema.parse(this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id)));
  }

  updateJobStatus(id: string, status: Job['status']): Job {
    this.transaction(() => {
      const currentRow = this.db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
      if (!currentRow) throw new Error('Job not found.');
      const current = jobRowSchema.parse(currentRow);
      this.db.prepare('UPDATE jobs SET status = ?, progress = ?, updated_at = ? WHERE id = ?')
        .run(status, status === 'Complete' ? 100 : status === 'Queued' ? 0 : current.progress, now(), id);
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
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO diamonds (id, internal_reference, shape, material_type, carat, notes, revision, approval_status, created_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, 'Draft', ?)
      `).run(id, input.internalReference.trim(), input.shape, input.materialType.trim(), input.carat, input.notes.trim(), now());
      this.audit('diamond.created', 'diamond', id, input.internalReference);
    });
    return rowToDiamond(diamondRowSchema.parse(this.db.prepare('SELECT * FROM diamonds WHERE id = ?').get(id)));
  }

  acknowledgeEvent(id: string): MachineEvent {
    this.transaction(() => {
      const result = this.db.prepare('UPDATE machine_events SET acknowledged_at = ? WHERE id = ?').run(now(), id);
      if (result.changes === 0) throw new Error('Event not found.');
      this.audit('event.acknowledged', 'machine_event', id, '');
    });
    return rowToEvent(eventRowSchema.parse(this.db.prepare('SELECT * FROM machine_events WHERE id = ?').get(id)));
  }

  createCalibration(input: NewCalibrationInput): CalibrationRecord {
    const id = randomUUID();
    const performedAt = now();
    const dueInMs = new Date(input.dueAt).getTime() - Date.now();
    const status = dueInMs < 0 ? 'Overdue' : dueInMs < 30 * 24 * 60 * 60 * 1000 ? 'Due soon' : 'Current';
    this.transaction(() => {
      this.db.prepare(`
        INSERT INTO calibration_records (id, axis_name, method, instrument_reference, performed_by, status, performed_at, due_at, note)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(id, input.axisName, input.method.trim(), input.instrumentReference.trim(), input.performedBy.trim(), status, performedAt, input.dueAt, input.note.trim());
      this.audit('calibration.created', 'calibration', id, input.axisName);
    });
    return rowToCalibration(calibrationRowSchema.parse(this.db.prepare('SELECT * FROM calibration_records WHERE id = ?').get(id)));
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
  }

  private seedDemoData() {
    const jobCount = z.object({ count: z.number() })
      .parse(this.db.prepare('SELECT COUNT(*) AS count FROM jobs').get()).count;
    if (jobCount > 0) return;
    const insertJob = this.db.prepare(`
      INSERT INTO jobs (id, job_number, customer_reference, shape, operation, status, priority, assigned_operator, progress, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertDiamond = this.db.prepare(`
      INSERT INTO diamonds (id, internal_reference, shape, material_type, carat, notes, revision, approval_status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
    `);
    const insertEvent = this.db.prepare(`
      INSERT INTO machine_events (id, event_code, severity, source, message, timestamp, acknowledged_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    this.transaction(() => {
      insertDiamond.run('diamond-demo-001', 'DIA-2026-041', 'Round brilliant', 'Natural diamond', 1.24, 'Demonstration record; measurements not approved for production.', 'In review', now());
      insertDiamond.run('diamond-demo-002', 'DIA-2026-042', 'Oval', 'Lab-grown diamond', 0.86, 'Geometry awaiting measurement review.', 'Draft', now());
      insertJob.run(randomUUID(), 'JOB-2408', 'Northstar / A-17', 'Round brilliant', 'Cutting', 'In progress', 'High', 'A. Morgan', 64, now());
      insertJob.run(randomUUID(), 'JOB-2409', 'Meridian / B-04', 'Oval', 'Polishing', 'Queued', 'Normal', 'J. Patel', 0, now());
      insertJob.run(randomUUID(), 'JOB-2407', 'Atelier / C-12', 'Princess', 'Inspection', 'Complete', 'Normal', 'A. Morgan', 100, now());
      insertEvent.run(randomUUID(), 'SIM-001', 'Info', 'Simulation', 'Simulation workspace initialized. No physical machine is connected.', now(), null);
      insertEvent.run(randomUUID(), 'SIM-002', 'Warning', 'Calibration', 'Axis calibration requirements are not configured; values remain uncommissioned.', now(), null);
      insertEvent.run(randomUUID(), 'SIM-003', 'Info', 'System', 'Production motion is unavailable in this simulation build.', now(), now());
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
    id: row.id, jobNumber: row.job_number, customerReference: row.customer_reference,
    diamondId: row.diamond_id, shape: row.shape, operation: row.operation,
    status: row.status, priority: row.priority, assignedOperator: row.assigned_operator,
    progress: row.progress, createdAt: row.created_at,
  };
}

function rowToDiamond(row: z.infer<typeof diamondRowSchema>): DiamondRecord {
  return {
    id: row.id, internalReference: row.internal_reference, shape: row.shape,
    materialType: row.material_type, carat: row.carat, notes: row.notes,
    revision: row.revision, approvalStatus: row.approval_status, createdAt: row.created_at,
  };
}

function rowToEvent(row: z.infer<typeof eventRowSchema>): MachineEvent {
  return {
    id: row.id, eventCode: row.event_code, severity: row.severity, source: row.source,
    message: row.message, timestamp: row.timestamp, acknowledgedAt: row.acknowledged_at,
  };
}

function rowToCalibration(row: z.infer<typeof calibrationRowSchema>): CalibrationRecord {
  return {
    id: row.id, axisName: row.axis_name, method: row.method,
    instrumentReference: row.instrument_reference, performedBy: row.performed_by,
    status: row.status, performedAt: row.performed_at, dueAt: row.due_at, note: row.note,
  };
}
