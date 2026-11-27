import { afterEach, describe, expect, it } from 'vitest';
import { AppDatabase } from '../src/main/database';

describe('AppDatabase', () => {
  let database: AppDatabase | undefined;

  afterEach(() => {
    database?.close();
    database = undefined;
  });

  it('migrates an empty database and seeds clearly marked sample workspace data', () => {
    const testDatabase = new AppDatabase(':memory:');
    database = testDatabase;

    const snapshot = testDatabase.getSnapshot();
    expect(snapshot.jobs).toHaveLength(3);
    expect(snapshot.diamonds).toHaveLength(2);
    expect(snapshot.events).toHaveLength(3);
    expect(snapshot.jobs.map((job) => job.jobNumber)).toContain('JOB-2408');
  });

  it('persists job changes, diamond records, calibration and event acknowledgements', () => {
    const testDatabase = new AppDatabase(':memory:');
    database = testDatabase;
    const job = testDatabase.createJob({
      jobNumber: 'JOB-TEST-1',
      customerReference: 'Test fixture',
      shape: 'Round brilliant',
      operation: 'Inspection',
      priority: 'Normal',
      assignedOperator: 'Test operator',
    });

    expect(testDatabase.updateJobStatus(job.id, 'Complete').progress).toBe(100);
    expect(testDatabase.createDiamond({
      internalReference: 'DIA-TEST-1',
      shape: 'Oval',
      materialType: 'Unspecified',
      carat: null,
      notes: '',
    }).approvalStatus).toBe('Draft');

    const calibration = testDatabase.createCalibration({
      axisName: 'X',
      method: 'Traceable reference comparison',
      instrumentReference: 'TEST-CERT-1',
      performedBy: 'Test operator',
      dueAt: new Date(Date.now() + 90 * 86400000).toISOString(),
      note: '',
    });
    expect(calibration.status).toBe('Current');

    const event = testDatabase.getSnapshot().events.find((item) => !item.acknowledgedAt);
    expect(event).toBeDefined();
    expect(testDatabase.acknowledgeEvent(event!.id).acknowledgedAt).not.toBeNull();
    expect(testDatabase.getReportData().audit).toHaveLength(5);
  });

  it('rolls back a duplicate job insertion without writing a partial audit entry', () => {
    const testDatabase = new AppDatabase(':memory:');
    database = testDatabase;
    const before = testDatabase.getReportData().audit.length;

    expect(() => testDatabase.createJob({
      jobNumber: 'JOB-2408',
      customerReference: 'Duplicate',
      shape: 'Oval',
      operation: 'Cutting',
      priority: 'Normal',
      assignedOperator: 'Test operator',
    })).toThrow();

    expect(testDatabase.getReportData().audit).toHaveLength(before);
  });
});
