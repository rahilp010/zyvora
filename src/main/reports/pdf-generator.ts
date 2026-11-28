import { jsPDF } from 'jspdf';
import type {
  CalibrationRecord,
  DiamondRecord,
  ExecutionRun,
  Job,
  MachineDiscoveryProfile,
  MachineEvent,
  MachineStatus,
  PdfReportKind,
  VisionInspection,
} from '../../shared/contracts';

export interface PdfReportInput {
  kind: PdfReportKind;
  targetId?: string;
  generatedAt: string;
  machine: MachineStatus;
  profile: MachineDiscoveryProfile;
  jobs: Job[];
  diamonds: DiamondRecord[];
  calibrations: CalibrationRecord[];
  executionRuns: ExecutionRun[];
  inspections: VisionInspection[];
  events: MachineEvent[];
}

export function generatePdfReportBuffer(input: PdfReportInput): Buffer {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  let y = 16;

  const ensurePage = (neededMm = 14) => {
    if (y + neededMm > 278) {
      doc.addPage();
      y = 18;
    }
  };

  const drawHeader = (title: string, subtitle: string) => {
    doc.setFillColor(23, 35, 56);
    doc.rect(0, 0, 210, 28, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text('ZYVORA', 14, 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(title, 14, 19);
    doc.setFontSize(8);
    doc.setTextColor(195, 208, 232);
    doc.text(subtitle, 14, 24);
    doc.setTextColor(32, 44, 65);
    y = 36;
  };

  const sectionHeading = (label: string) => {
    ensurePage(14);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(38, 52, 75);
    doc.text(label, 14, y);
    y += 2;
    doc.setDrawColor(225, 231, 240);
    doc.line(14, y, 196, y);
    y += 5;
  };

  const addKv = (key: string, val: string) => {
    ensurePage(6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(105, 118, 138);
    doc.text(key, 14, y);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(38, 52, 75);
    doc.text(val, 68, y);
    y += 5;
  };

  const addLine = (text: string) => {
    ensurePage(6);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(55, 68, 90);
    const wrapped = doc.splitTextToSize(text, 180) as string[];
    doc.text(wrapped, 14, y);
    y += wrapped.length * 4.2 + 1;
  };

  const modeNotice = input.machine.simulation
    ? 'MODE: SIMULATION / NON-PRODUCTION WORKSPACE'
    : `CONTROLLER: ${input.machine.controllerName}`;

  if (input.kind === 'job') {
    const job = input.jobs.find((j) => j.id === input.targetId) ?? input.jobs[0];
    drawHeader(
      `PRODUCTION JOB SHEET — ${job ? job.jobNumber : 'N/A'}`,
      `Generated ${new Date(input.generatedAt).toLocaleString()} · ${modeNotice}`,
    );

    if (!job) {
      addLine('No production job records found in local database.');
    } else {
      const diamond = input.diamonds.find((d) => d.id === job.diamondId);
      const runs = input.executionRuns.filter((r) => r.jobId === job.id);
      const inspections = input.inspections.filter((i) => i.jobId === job.id);

      sectionHeading('1. Work Order & Operator Details');
      addKv('Job Number:', job.jobNumber);
      addKv('Customer Ref:', job.customerReference || '—');
      addKv('Operation / Shape:', `${job.operation} · ${job.shape}`);
      addKv('Priority / Status:', `${job.priority} · ${job.status} (${job.progress}%)`);
      addKv('Assigned Operator:', job.assignedOperator);
      addKv('Machine Profile:', `${input.profile.machineModel} (${input.profile.controllerAdapter})`);

      sectionHeading('2. Diamond Record & Geometry Specification');
      if (diamond) {
        addKv('Internal Ref / Rev:', `${diamond.internalReference} · R${diamond.revision} (${diamond.approvalStatus})`);
        addKv('Material / Carat:', `${diamond.materialType} · ${diamond.carat ? `${diamond.carat.toFixed(2)} ct` : 'Unmeasured'}`);
        addKv(
          'Dimensions:',
          `Dia ${diamond.dimensions.diameterMm} mm · Depth ${diamond.dimensions.totalDepthMm} mm · Table ${diamond.dimensions.tablePercent}%`,
        );
        addKv(
          'Crown / Pavilion:',
          `Crown ${diamond.dimensions.crownAngleDeg}° / Pavilion ${diamond.dimensions.pavilionAngleDeg}° (${diamond.facets.length} facets)`,
        );
      } else {
        addLine('No diamond geometry linked to this job.');
      }

      sectionHeading('3. Execution Run History');
      if (!runs.length) {
        addLine('No automatic cutting or polishing runs recorded for this job yet.');
      } else {
        runs.forEach((run) => {
          addLine(
            `${run.operationType} (${run.mode}) · ${run.status} (${run.progress}%) · Max Following Err: ${(run.maxFollowingErrorMm * 1000).toFixed(2)} µm · Peak Temp: ${run.peakTempC} °C · Operator: ${run.operator}`,
          );
        });
      }

      sectionHeading('4. Optical Vision & Inspection Measurements');
      if (!inspections.length) {
        addLine('No camera vision inspections linked to this job.');
      } else {
        inspections.forEach((ins) => {
          addLine(
            `${ins.inspectionType} [${ins.result}] · Offset ΔX=${ins.offsetXMm.toFixed(3)} mm, ΔY=${ins.offsetYMm.toFixed(3)} mm, θ=${ins.orientationDeg.toFixed(2)}° · Dia=${ins.measuredDiameterMm.toFixed(2)} mm · Conf=${ins.confidenceScore}% (Cal ${ins.cameraCalibrationVersion})`,
          );
        });
      }
    }
  } else if (input.kind === 'calibration') {
    drawHeader(
      'AXIS CALIBRATION & METROLOGY REPORT',
      `Target Tolerance: ±${input.profile.positioningTargetUm} µm · Generated ${new Date(input.generatedAt).toLocaleString()}`,
    );

    sectionHeading('1. Precision Engineering Summary');
    addKv('Machine Model:', input.profile.machineModel);
    addKv('Positioning Target:', `±${input.profile.positioningTargetUm} µm (${(input.profile.positioningTargetUm / 1000).toFixed(4)} mm)`);
    addKv('Rotary Axis (A):', input.profile.rotaryAxisEnabled ? 'Enabled' : 'Disabled (X/Y/Z only)');

    sectionHeading('2. Axis Calibration & Backlash Records');
    if (!input.calibrations.length) {
      addLine('No axis calibration records have been saved yet.');
    } else {
      input.calibrations.forEach((cal) => {
        ensurePage(24);
        addKv(
          `${cal.axisName} Axis (${cal.calibrationRevision}):`,
          `${cal.status} · ${cal.passed ? 'PASS' : 'OUT OF TOLERANCE'} · Method: ${cal.method}`,
        );
        addLine(
          `Instrument: ${cal.instrumentReference} · Max Error: ${cal.maxErrorUm ?? '—'} µm · Repeatability: ${cal.repeatabilityUm ?? '—'} µm · Backlash Measured: ${cal.backlashMeasuredUm ?? '—'} µm (Comp: ${cal.backlashCompMm} mm) · Encoder Verified: ${cal.encoderVerified ? 'Yes' : 'No'}`,
        );
        if (cal.points.length) {
          addLine(
            `Test points: ${cal.points.map((p) => `[${p.targetPosition} -> err ${p.errorUm}µm / bl ${p.backlashUm}µm]`).join(', ')}`,
          );
        }
        y += 2;
      });
    }
  } else {
    drawHeader(
      'PRODUCTION & QUALITY SUMMARY REPORT',
      `Generated ${new Date(input.generatedAt).toLocaleString()} · ${modeNotice}`,
    );

    sectionHeading('1. Machine Configuration & Safety Boundary');
    addKv('Machine Profile:', `${input.profile.machineModel} (${input.profile.buildType})`);
    addKv('Adapter / Endpoint:', `${input.machine.adapterId} · ${input.profile.controllerEndpoint}`);
    addKv('Safety Chain:', `Status: ${input.machine.safetyStatus} · Independent hardware E-stop & STO required (IEC 60204-1 / ISO 13849-1)`);
    addKv('Active Operator:', `${input.profile.activeOperator} (${input.profile.activeRole})`);

    sectionHeading(`2. Production Jobs (${input.jobs.length})`);
    input.jobs.slice(0, 15).forEach((job) => {
      addLine(
        `${job.jobNumber} · ${job.shape} (${job.operation}) · ${job.status} (${job.progress}%) · Customer: ${job.customerReference || '—'} · Operator: ${job.assignedOperator}`,
      );
    });

    sectionHeading(`3. Diamond Geometry Records (${input.diamonds.length})`);
    input.diamonds.slice(0, 12).forEach((d) => {
      addLine(
        `${d.internalReference} · ${d.shape} · ${d.materialType} · ${d.carat ? `${d.carat.toFixed(2)} ct` : '—'} · Rev R${d.revision} (${d.approvalStatus})`,
      );
    });

    sectionHeading(`4. Calibration & Vision Summary`);
    addLine(`Axis calibration entries: ${input.calibrations.length} · Vision inspection captures: ${input.inspections.length} · Execution runs: ${input.executionRuns.length}`);

    sectionHeading(`5. Recent Machine Events & Alarms (${input.events.length})`);
    input.events.slice(0, 10).forEach((ev) => {
      addLine(
        `[${ev.severity}] ${ev.eventCode} (${ev.category}) · ${ev.message} · Ack: ${ev.acknowledgedAt ? 'Yes' : 'Pending'}`,
      );
    });
  }

  ensurePage(16);
  y += 4;
  doc.setDrawColor(220, 226, 236);
  doc.line(14, y, 196, y);
  y += 5;
  doc.setFontSize(7.5);
  doc.setTextColor(125, 136, 154);
  doc.text(
    'ZYVORA Local-First Machine Control Platform · Electronic document for operator & engineering traceability.',
    14,
    y,
  );

  const arrayBuffer = doc.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}
