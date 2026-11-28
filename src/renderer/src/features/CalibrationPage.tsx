import { useState } from 'react';
import { AlarmClock, CheckCircle2, Crosshair, Download, Plus, Target } from 'lucide-react';
import type { CalibrationTestPoint, DashboardSnapshot } from '../../../shared/contracts';
import {
  Button,
  Callout,
  EmptyState,
  INPUT_CLASS,
  MetricCard,
  PANEL_CLASS,
  PanelHeading,
  StatusBadge,
  TD_CLASS,
  TH_CLASS,
  TableFooter,
  TableToolbar,
  formatTime,
} from '../components/UiPrimitives';

export function CalibrationPage({
  snapshot,
  busy,
  onCreate,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  busy: boolean;
  onCreate: () => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const calibrations = snapshot.calibrations;
  const currentCount = calibrations.filter((item) => item.status === 'Current').length;
  const dueCount = calibrations.length - currentCount;

  const [probeAxis, setProbeAxis] = useState('X');
  const [toleranceUm, setToleranceUm] = useState(snapshot.profile.positioningTargetUm || 5);
  const [ambientTempC, setAmbientTempC] = useState(snapshot.sensors.ambientTempC);
  const [probePoints, setProbePoints] = useState<CalibrationTestPoint[]>([]);
  const [encoderVerified, setEncoderVerified] = useState(true);
  const [instrumentRef, setInstrumentRef] = useState('RENISHAW-XL80-CERT-2026');

  const maxErr = probePoints.length ? Math.max(...probePoints.map((p) => Math.abs(p.errorUm))) : null;
  const maxBacklash = probePoints.length ? Math.max(...probePoints.map((p) => Math.abs(p.backlashUm))) : null;
  const passed = maxErr !== null ? maxErr <= toleranceUm : false;

  return (
    <>
      <Callout
        tone="blue"
        icon={<Target size={18} />}
        title="Precision Calibration, Encoder Verification & Backlash Compensation"
        message={`Evaluate axis positioning accuracy and bidirectional repeatability against the engineering target (±${toleranceUm} µm / ${(toleranceUm / 1000).toFixed(4)} mm). Note: achieved precision depends on mechanics, linear scales, thermal stability and cutting load.`}
      />

      <div className="my-[11px] grid grid-cols-2 gap-[9px] md:my-[15px] md:grid-cols-3 md:gap-[13px]">
        <MetricCard
          label="Calibration records"
          value={calibrations.length.toString().padStart(2, '0')}
          detail="Versioned axis certificates"
          icon={<Target size={18} />}
          tone="blue"
          trend="Traceable history"
        />
        <MetricCard
          label="Current"
          value={currentCount.toString().padStart(2, '0')}
          detail="Within recorded due date"
          icon={<CheckCircle2 size={18} />}
          tone="green"
          trend="Verified"
        />
        <MetricCard
          label="Due / overdue"
          value={dueCount.toString().padStart(2, '0')}
          detail="Review before use"
          icon={<AlarmClock size={18} />}
          tone={dueCount ? 'amber' : 'purple'}
          trend="Policy gate"
        />
      </div>

      <section className={`${PANEL_CLASS} mb-[14px] p-[17px]`}>
        <PanelHeading
          title="Interactive axis accuracy, encoder & backlash probe"
          subtitle="Connect and reference an axis in Machine Control, then probe multi-point accuracy & reversal backlash"
          action="Export Calibration PDF"
          onAction={() => void onAction(() => window.zyvora.exportPdfReport({ kind: 'calibration' }), 'Calibration PDF exported.')}
        />

        <div className="mb-3 grid grid-cols-2 gap-2.5 md:grid-cols-5">
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Axis</span>
            <select className={INPUT_CLASS} value={probeAxis} onChange={(e) => setProbeAxis(e.target.value)}>
              {snapshot.axes.map((a) => (
                <option key={a.axis} value={a.axis}>{a.axis} ({a.unit})</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Target Tolerance (±µm)</span>
            <input type="number" step={0.5} className={INPUT_CLASS} value={toleranceUm} onChange={(e) => setToleranceUm(Number(e.target.value))} />
          </label>
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Ambient Temp (°C)</span>
            <input type="number" step={0.1} className={INPUT_CLASS} value={ambientTempC} onChange={(e) => setAmbientTempC(Number(e.target.value))} />
          </label>
          <label className="col-span-2 flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Reference Instrument / Certificate</span>
            <input className={INPUT_CLASS} value={instrumentRef} onChange={(e) => setInstrumentRef(e.target.value)} />
          </label>
        </div>

        <div className="mb-3 flex flex-wrap items-center gap-3">
          <Button
            disabled={busy || !snapshot.machine.connected}
            onClick={() =>
              void onAction(async () => {
                const pts = await window.zyvora.runAxisAccuracyCheck(probeAxis);
                setProbePoints(pts);
                return `Completed ${pts.length}-point accuracy & backlash scan on ${probeAxis}.`;
              }, 'Axis probe completed.')
            }
          >
            <Crosshair size={14} /> Run Accuracy & Backlash Probe
          </Button>
          <label className="flex items-center gap-1.5 text-[9px] text-[#5c6a80]">
            <input type="checkbox" checked={encoderVerified} onChange={(e) => setEncoderVerified(e.target.checked)} />
            <span>Encoder counts/mm scaling verified</span>
          </label>
          {probePoints.length > 0 && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void onAction(
                  () =>
                    window.zyvora.createCalibration({
                      axisName: probeAxis,
                      method: 'Bidirectional Laser/Encoder Scan',
                      instrumentReference: instrumentRef,
                      performedBy: snapshot.profile.activeOperator,
                      dueAt: new Date(Date.now() + 90 * 86400000).toISOString(),
                      note: `Ambient ${ambientTempC.toFixed(1)} °C · Max error ${maxErr} µm · Backlash ${maxBacklash} µm`,
                      targetToleranceUm: toleranceUm,
                      ambientTempC,
                      encoderVerified,
                      backlashCompMm: maxBacklash ? Math.round((maxBacklash / 1000) * 10000) / 10000 : 0,
                      points: probePoints,
                    }),
                  `Saved calibration revision & updated ${probeAxis} backlash compensation.`,
                )
              }
            >
              <Plus size={14} /> Save Probe & Apply Backlash Comp
            </Button>
          )}
        </div>

        {probePoints.length > 0 && (
          <div className="rounded-[6px] border border-[#edf0f5] bg-[#fafbfd] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[9px]">
              <span>
                Max Error: <strong className="text-[#35435a]">{maxErr?.toFixed(2)} µm</strong> · Measured Backlash:{' '}
                <strong className="text-[#35435a]">{maxBacklash?.toFixed(2)} µm</strong> ({((maxBacklash ?? 0) / 1000).toFixed(4)} mm comp)
              </span>
              <StatusBadge label={passed ? `PASS (≤ ±${toleranceUm} µm)` : `OUT OF TOLERANCE (> ±${toleranceUm} µm)`} tone={passed ? 'success' : 'danger'} />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr>
                    <th className={TH_CLASS}>TARGET</th>
                    <th className={TH_CLASS}>FORWARD ACTUAL</th>
                    <th className={TH_CLASS}>REVERSE ACTUAL</th>
                    <th className={TH_CLASS}>ENCODER COUNTS</th>
                    <th className={TH_CLASS}>ERROR (µM)</th>
                    <th className={TH_CLASS}>BACKLASH (µM)</th>
                  </tr>
                </thead>
                <tbody>
                  {probePoints.map((pt) => (
                    <tr key={pt.targetPosition} className="group">
                      <td className={TD_CLASS}>{pt.targetPosition.toFixed(3)}</td>
                      <td className={TD_CLASS}>{pt.forwardActual.toFixed(4)}</td>
                      <td className={TD_CLASS}>{pt.reverseActual.toFixed(4)}</td>
                      <td className={`${TD_CLASS} tabular-nums`}>{pt.encoderCounts.toLocaleString()}</td>
                      <td className={TD_CLASS}>{pt.errorUm.toFixed(2)} µm</td>
                      <td className={TD_CLASS}>{pt.backlashUm.toFixed(2)} µm</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </section>

      <div className={`${PANEL_CLASS} overflow-hidden`}>
        <TableToolbar title="Measurement & calibration certificate history" subtitle="Versioned axis calibration records, backlash comp & encoder verification">
          <Button variant="secondary" onClick={() => void onAction(() => window.zyvora.exportPdfReport({ kind: 'calibration' }), 'Calibration PDF saved.')}>
            <Download size={14} /> PDF Report
          </Button>
          <Button className="max-md:flex-none" onClick={onCreate}>
            <Plus size={16} /> Add manual record
          </Button>
        </TableToolbar>

        {calibrations.length ? (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left md:min-w-0">
              <thead>
                <tr>
                  <th className={TH_CLASS}>AXIS / REV</th>
                  <th className={TH_CLASS}>METHOD & INSTRUMENT</th>
                  <th className={TH_CLASS}>MAX ERR / BACKLASH</th>
                  <th className={TH_CLASS}>ENCODER</th>
                  <th className={TH_CLASS}>PERFORMED</th>
                  <th className={TH_CLASS}>NEXT DUE</th>
                  <th className={TH_CLASS}>STATUS</th>
                </tr>
              </thead>
              <tbody>
                {calibrations.map((record) => (
                  <tr key={record.id} className="group hover:bg-[#fcfdff]">
                    <td className={TD_CLASS}>
                      <div className="flex items-center gap-2">
                        <span className="inline-grid h-6 w-6 place-items-center rounded-[6px] bg-[#f0f3fa] text-[9px] font-bold text-[#5972b1]">{record.axisName}</span>
                        <span className="text-[8.5px] font-semibold text-[#45536b]">{record.calibrationRevision}</span>
                      </div>
                    </td>
                    <td className={TD_CLASS}>
                      <div className="font-medium text-[#45536b]">{record.method}</div>
                      <div className="text-[7.5px] text-[#8d99a9]">{record.instrumentReference} · {record.performedBy}</div>
                    </td>
                    <td className={`${TD_CLASS} tabular-nums`}>
                      {record.maxErrorUm !== null ? `${record.maxErrorUm.toFixed(2)} µm` : '—'} · BL {record.backlashCompMm.toFixed(4)} mm
                    </td>
                    <td className={TD_CLASS}>{record.encoderVerified ? 'Verified' : 'Unverified'}</td>
                    <td className={TD_CLASS}>{formatTime(record.performedAt)}</td>
                    <td className={TD_CLASS}>{new Date(record.dueAt).toLocaleDateString()}</td>
                    <td className={TD_CLASS}>
                      <StatusBadge
                        label={`${record.status}${record.passed ? '' : ' · FAIL'}`}
                        tone={record.status === 'Current' && record.passed ? 'success' : 'warning'}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="No calibration records"
            message="Run an interactive accuracy probe above or log a manual calibration certificate."
            action={<Button onClick={onCreate}><Plus size={15} /> Add manual record</Button>}
          />
        )}

        <TableFooter left="Calibration versions are referenced on generated machine programs" right={`Target: ±${toleranceUm} µm`} />
      </div>
    </>
  );
}
