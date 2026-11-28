import { afterEach, describe, expect, it } from 'vitest';
import { AppDatabase } from '../src/main/database';
import { MockMotionController } from '../src/main/hardware/adapters/MockMotionController';
import {
  buildGrblJogFrame,
  buildModbusReadHoldingRegistersFrame,
} from '../src/main/hardware/adapters/IndustrialAdapters';
import { HardwareGateway } from '../src/main/hardware/services/HardwareGateway';
import { computeProgramHash, MotionRequestValidator } from '../src/main/hardware/validation/MotionRequestValidator';
import { generatePdfReportBuffer } from '../src/main/reports/pdf-generator';

describe('Hardware Gateway, Adapters & Validation', () => {
  it('supports switching adapters, rotary axis A, work zeroing, test-rig spindle lock, and fault recovery', async () => {
    const gateway = new HardwareGateway();
    expect(gateway.getAdapterId()).toBe('simulation');

    await gateway.selectAdapter('modbus-tcp');
    expect(gateway.getAdapterId()).toBe('modbus-tcp');
    expect(gateway.getCapabilities().productionApproved).toBe(false);

    await gateway.selectAdapter('simulation');
    await gateway.connect({ testRigMode: true, rotaryAxisEnabled: true });
    expect(gateway.getAxes().map((a) => a.axis)).toEqual(['X', 'Y', 'Z', 'A']);

    await gateway.homeAll();
    const jogged = await gateway.jog('X', 1, 5);
    expect(jogged.actualPosition).toBe(5);
    const zeroed = await gateway.setWorkZero('X');
    expect(zeroed.workOffset).toBe(5);
    expect(zeroed.workPosition).toBe(0);

    // Test-rig mode blocks spindle rotation
    await expect(gateway.startSpindle(3400, 'CW')).rejects.toThrow('locked in Test-Rig mode');

    // Accuracy probe returns bidirectional points
    const pts = await gateway.runAxisAccuracyCheck('X');
    expect(pts).toHaveLength(5);
    expect(pts[0].encoderCounts).toBeTypeOf('number');

    // Fault injection & checklist-gated recovery
    const tripped = await gateway.injectFaultScenario('ESTOP_TRIP');
    expect(tripped.state).toBe('SAFETY_STOP');
    await expect(gateway.recoverFault(false)).rejects.toThrow('recovery checklist');
    const recovered = await gateway.recoverFault(true);
    expect(recovered.state).toBe('CONNECTED_NOT_REFERENCED');

    await gateway.disconnect();
  });

  it('builds valid Modbus TCP and GRBL protocol frames', () => {
    const modbus = buildModbusReadHoldingRegistersFrame(1, 1, 0, 8);
    expect(modbus).toHaveLength(12);
    expect(modbus.readUInt8(7)).toBe(3);

    const grbl = buildGrblJogFrame('X', -1, 0.5, 600);
    expect(grbl).toBe('$J=G91 G21 X-0.5000 F600');
  });

  it('rejects duplicate request IDs and corrupt program hashes', () => {
    const controller = new MockMotionController();
    controller.connect();
    const validator = new MotionRequestValidator();
    const axis = controller.getAxes()[0];
    const cfg = controller.getAxisConfigurations()[0];

    expect(() =>
      validator.validateJog(
        { requestId: 'dup-1', axis: 'X', direction: 1, distance: 1 },
        controller.getStatus(),
        { ...axis, homed: true },
        cfg,
        controller.getCapabilities(),
        controller.getSafetyStatus(),
      ),
    ).not.toThrow();

    expect(() =>
      validator.validateJog(
        { requestId: 'dup-1', axis: 'X', direction: 1, distance: 1 },
        controller.getStatus(),
        { ...axis, homed: true },
        cfg,
        controller.getCapabilities(),
        controller.getSafetyStatus(),
      ),
    ).toThrow('Duplicate command sequence');

    const validation = validator.validateProgram(
      {
        id: 'prog-1',
        name: 'Tampered',
        jobId: null,
        diamondId: null,
        recipeId: null,
        operationType: 'Cutting',
        programRevision: 1,
        programHash: 'deadbeefdeadbeef',
        calibrationVersion: 'CAL-SIM-R1',
        validationStatus: 'Valid',
        validationNotes: [],
        approvalStatus: 'Draft',
        waypoints: [
          { step: 1, command: 'G01', label: 'Cut', x: 1, y: 1, z: 1, a: 0, feedRateMmMin: 100, spindleRpm: 3000, pressureN: 0 },
        ],
        approvedBy: null,
        approvedAt: null,
        createdAt: new Date().toISOString(),
      },
      controller.getAxisConfigurations(),
      controller.getCapabilities(),
    );
    expect(validation.valid).toBe(false);
    expect(validation.notes[0]).toContain('hash mismatch');
  });
});

describe('Extended Database Workflows & PDF Reports', () => {
  let db: AppDatabase | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  it('persists diamond geometry revisions, role-separated recipes, programs, vision, calibrations and PDFs', async () => {
    db = new AppDatabase(':memory:');
    const controller = new MockMotionController();
    controller.connect();
    await controller.homeAxis('X');

    const diamond = db.createDiamond({
      internalReference: 'DIA-3D-1',
      shape: 'Round brilliant',
      materialType: 'Lab-grown diamond',
      carat: 1.5,
      notes: 'Initial rough scan',
    });
    expect(diamond.facets.length).toBeGreaterThan(10);

    const updatedDiamond = db.updateDiamondGeometry({
      id: diamond.id,
      dimensions: { ...diamond.dimensions, tablePercent: 58.5 },
      facets: diamond.facets,
      notes: 'Adjusted table %',
    });
    expect(updatedDiamond.revision).toBe(2);
    expect(updatedDiamond.approvalStatus).toBe('Draft');

    const approvedDiamond = db.transitionDiamondApproval(diamond.id, 'Approved', 'J. Patel');
    expect(approvedDiamond.approvalStatus).toBe('Approved');

    const recipe = db.createRecipe({
      name: 'Precision Polish 4k',
      operationType: 'Polishing',
      shapeFamily: 'Round brilliant',
      spindleRpm: 3600,
      feedRateMmMin: 40,
      targetPressureN: 8.0,
      oscillationHz: 2.0,
      dwellSeconds: 20,
      scaifeOrToolSpec: 'Cast-Iron #4000',
      maxTempC: 45,
      maxVibrationMmS: 0.8,
      authoredBy: 'ProcessEng',
    });

    // Separation of duties check
    expect(() => db!.approveRecipe(recipe.id, 'ProcessEng')).toThrow('Separation of duties');
    const approvedRecipe = db.approveRecipe(recipe.id, 'ChiefApprover');
    expect(approvedRecipe.approvalStatus).toBe('Approved');

    const program = db.generateProgram({
      name: 'PROG-TEST-1',
      jobId: null,
      diamondId: approvedDiamond.id,
      recipeId: approvedRecipe.id,
      operationType: 'Polishing',
    });
    expect(program.programHash).toBe(computeProgramHash(program));
    expect(program.validationStatus).toBe('Valid');

    const points = await controller.runAxisAccuracyCheck('X');
    const cal = db.createCalibration({
      axisName: 'X',
      method: 'Laser interferometer scan',
      instrumentReference: 'XL80-01',
      performedBy: 'Metrologist',
      dueAt: new Date(Date.now() + 90 * 86400000).toISOString(),
      note: 'Verified ±5 µm target',
      targetToleranceUm: 5,
      encoderVerified: true,
      points,
    });
    expect(cal.passed).toBe(true);
    expect(cal.maxErrorUm).toBeLessThanOrEqual(5);

    const inspection = db.saveVisionInspection(
      {
        jobId: null,
        diamondId: approvedDiamond.id,
        inspectionType: 'Alignment',
        offsetXMm: 0.12,
        offsetYMm: -0.08,
        orientationDeg: 1.5,
        measuredDiameterMm: 7.42,
        measuredTablePercent: 58.4,
        confidenceScore: 97.2,
        alignmentApplied: true,
        result: 'Pass',
        inspectedBy: 'A. Morgan',
        notes: 'Aligned cleanly',
      },
      null,
    );
    expect(inspection.confidenceScore).toBe(97.2);

    expect(db.runIntegrityCheck().ok).toBe(true);
    const backupJson = JSON.stringify(db.exportBackupPayload());
    expect(db.restoreBackupPayload(backupJson)).toContain('restored and validated');

    const snap = db.getSnapshot();
    const machine = controller.getStatus();
    for (const kind of ['production', 'job', 'calibration'] as const) {
      const pdf = generatePdfReportBuffer({
        kind,
        targetId: snap.jobs[0]?.id,
        generatedAt: new Date().toISOString(),
        machine,
        profile: snap.profile,
        jobs: snap.jobs,
        diamonds: snap.diamonds,
        calibrations: snap.calibrations,
        executionRuns: snap.executionRuns,
        inspections: snap.inspections,
        events: snap.events,
      });
      expect(pdf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
      expect(pdf.byteLength).toBeGreaterThan(1000);
    }
  });
});
