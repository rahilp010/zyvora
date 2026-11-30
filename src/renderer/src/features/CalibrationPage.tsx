import { useState } from 'react';
import { CheckCircle2, Clock, Crosshair, Download, Home, Plus } from 'lucide-react';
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
  const selectedAxisHomed = Boolean(snapshot.axes.find((a) => a.axis === probeAxis)?.homed);

  return (
    <>
      <Callout
        tone="neutral"
        icon={<Crosshair size={18} strokeWidth={1.65} />}
        title="Precision calibration, encoder verification & backlash compensation"
        message={`Evaluate axis positioning accuracy and bidirectional repeatability against the engineering target (±${toleranceUm} µm / ${(toleranceUm / 1000).toFixed(4)} mm). Achieved precision depends on mechanics, linear scales, thermal stability, and cutting load.`}
      />

      <div className="my-4 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <MetricCard
          label="Calibration records"
          value={calibrations.length.toString().padStart(2, '0')}
          detail="Versioned axis certificates"
          icon={<Crosshair size={16} strokeWidth={1.65} />}
          tone="brand"
          trend="Traceable history"
        />
        <MetricCard
          label="Current"
          value={currentCount.toString().padStart(2, '0')}
          detail="Within recorded due date"
          icon={<CheckCircle2 size={16} strokeWidth={1.65} />}
          tone="success"
          trend="Verified"
        />
        <MetricCard
          label="Due / overdue"
          value={dueCount.toString().padStart(2, '0')}
          detail="Review before use"
          icon={<Clock size={16} strokeWidth={1.65} />}
          tone={dueCount ? 'warning' : 'neutral'}
          trend="Policy gate"
        />
      </div>

      <section className={`${PANEL_CLASS} mb-4 p-5`}>
        <PanelHeading
          title="Interactive axis accuracy, encoder & backlash probe"
          subtitle="Connect and reference an axis in Machine Control, then probe multi-point accuracy & reversal backlash"
          action="Export calibration PDF"
          onAction={() => void onAction(() => window.zyvora.exportPdfReport({ kind: 'calibration' }), 'Calibration PDF exported.')}
        />

        <div className="mb-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Axis</span>
            <select className={INPUT_CLASS} value={probeAxis} onChange={(e) => setProbeAxis(e.target.value)}>
              {snapshot.axes.map((a) => (
                <option key={a.axis} value={a.axis}>{a.axis} ({a.unit})</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Target tolerance (±µm)</span>
            <input type="number" step={0.5} className={`${INPUT_CLASS} font-mono tabular-nums`} value={toleranceUm} onChange={(e) => setToleranceUm(Number(e.target.value))} />
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Ambient temp (°C)</span>
            <input type="number" step={0.1} className={`${INPUT_CLASS} font-mono tabular-nums`} value={ambientTempC} onChange={(e) => setAmbientTempC(Number(e.target.value))} />
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary sm:col-span-2">
            <span>Reference instrument / certificate</span>
            <input className={`${INPUT_CLASS} font-mono`} value={instrumentRef} onChange={(e) => setInstrumentRef(e.target.value)} />
          </label>
        </div>

        <div className="mb-3.5 flex flex-wrap items-center gap-3">
          {snapshot.machine.connected && !selectedAxisHomed && (
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void onAction(() => window.zyvora.homeAxis(probeAxis), `${probeAxis} axis referenced to home.`)}
            >
              <Home size={14} strokeWidth={1.65} /> Reference {probeAxis} axis
            </Button>
          )}
          <Button
            disabled={busy || !snapshot.machine.connected || !selectedAxisHomed}
            title={
              !snapshot.machine.connected
                ? 'Connect controller first'
                : !selectedAxisHomed
                  ? `Reference ${probeAxis} axis before running accuracy probe`
                  : undefined
            }
            onClick={() =>
              void onAction(async () => {
                const pts = await window.zyvora.runAxisAccuracyCheck(probeAxis);
                setProbePoints(pts);
                return `Completed ${pts.length}-point accuracy & backlash scan on ${probeAxis}.`;
              }, 'Axis probe completed.')
            }
          >
            <Crosshair size={14} strokeWidth={1.65} /> Run accuracy &amp; backlash probe
          </Button>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-secondary">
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
              <Plus size={14} strokeWidth={1.75} /> Save probe &amp; apply backlash comp
            </Button>
          )}
        </div>

        {probePoints.length > 0 && (
          <div className="rounded-[6px] border border-line bg-surface-subtle p-3.5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[13px]">
              <span>
                Max error: <strong className="font-mono text-ink">{maxErr?.toFixed(2)} µm</strong> · Measured backlash:{' '}
                <strong className="font-mono text-ink">{maxBacklash?.toFixed(2)} µm</strong> ({((maxBacklash ?? 0) / 1000).toFixed(4)} mm comp)
              </span>
              <StatusBadge label={passed ? `Pass (≤ ±${toleranceUm} µm)` : `Out of tolerance (> ±${toleranceUm} µm)`} tone={passed ? 'success' : 'danger'} />
            </div>
            <div className="overflow-x-auto rounded-[6px] border border-line bg-surface">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr>
                    <th className={TH_CLASS}>Target</th>
                    <th className={TH_CLASS}>Forward actual</th>
                    <th className={TH_CLASS}>Reverse actual</th>
                    <th className={TH_CLASS}>Encoder counts</th>
                    <th className={TH_CLASS}>Error (µm)</th>
                    <th className={TH_CLASS}>Backlash (µm)</th>
                  </tr>
                </thead>
                <tbody>
                  {probePoints.map((pt) => (
                    <tr key={pt.targetPosition} className="group">
                      <td className={`${TD_CLASS} font-mono tabular-nums`}>{pt.targetPosition.toFixed(3)}</td>
                      <td className={`${TD_CLASS} font-mono tabular-nums`}>{pt.forwardActual.toFixed(4)}</td>
                      <td className={`${TD_CLASS} font-mono tabular-nums`}>{pt.reverseActual.toFixed(4)}</td>
                      <td className={`${TD_CLASS} font-mono tabular-nums`}>{pt.encoderCounts.toLocaleString()}</td>
                      <td className={`${TD_CLASS} font-mono tabular-nums`}>{pt.errorUm.toFixed(2)} µm</td>
                      <td className={`${TD_CLASS} font-mono tabular-nums`}>{pt.backlashUm.toFixed(2)} µm</td>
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
            <Download size={14} strokeWidth={1.65} /> PDF report
          </Button>
          <Button onClick={onCreate}>
            <Plus size={15} strokeWidth={1.75} /> Add manual record
          </Button>
        </TableToolbar>

        {calibrations.length ? (
          <div className="w-full overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-left md:min-w-0">
              <thead>
                <tr>
                  <th className={TH_CLASS}>Axis / rev</th>
                  <th className={TH_CLASS}>Method &amp; instrument</th>
                  <th className={TH_CLASS}>Max err / backlash</th>
                  <th className={TH_CLASS}>Encoder</th>
                  <th className={TH_CLASS}>Performed</th>
                  <th className={TH_CLASS}>Next due</th>
                  <th className={TH_CLASS}>Status</th>
                </tr>
              </thead>
              <tbody>
                {calibrations.map((record) => (
                  <tr key={record.id} className="group hover:bg-surface-subtle/60">
                    <td className={TD_CLASS}>
                      <div className="flex items-center gap-2">
                        <span className="inline-grid h-7 w-7 place-items-center rounded-[5px] border border-line bg-surface-subtle font-mono text-[12px] font-semibold text-ink">
                          {record.axisName}
                        </span>
                        <span className="font-mono text-[12.5px] font-semibold text-ink">{record.calibrationRevision}</span>
                      </div>
                    </td>
                    <td className={TD_CLASS}>
                      <div className="font-medium text-ink">{record.method}</div>
                      <div className="text-[11.5px] text-muted">{record.instrumentReference} · {record.performedBy}</div>
                    </td>
                    <td className={`${TD_CLASS} font-mono tabular-nums`}>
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
            action={<Button onClick={onCreate}><Plus size={15} strokeWidth={1.75} /> Add manual record</Button>}
          />
        )}

        <TableFooter left="Calibration versions are referenced on generated machine programs" right={`Target: ±${toleranceUm} µm`} />
      </div>
    </>
  );
}
