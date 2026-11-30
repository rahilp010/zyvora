import { useState } from 'react';
import {
  Activity,
  Disc3,
  Gauge,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Square,
  Thermometer,
} from 'lucide-react';
import type { DashboardSnapshot } from '../../../shared/contracts';
import {
  Button,
  Callout,
  INPUT_CLASS,
  PANEL_CLASS,
  PanelHeading,
  ProgressBar,
  StatusBadge,
  TD_CLASS,
  TH_CLASS,
  getStateLabel,
} from '../components/UiPrimitives';

export function PolishingPage({
  snapshot,
  busy,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const polishingRecipes = snapshot.recipes.filter((r) => r.operationType === 'Polishing');
  const polishingPrograms = snapshot.programs.filter((p) => p.operationType === 'Polishing');

  const [recipeName, setRecipeName] = useState('Fine Table Polish #4000');
  const [spindleRpm, setSpindleRpm] = useState(3400);
  const [pressureN, setPressureN] = useState(7.5);
  const [oscHz, setOscHz] = useState(2.2);
  const [dwellSec, setDwellSec] = useState(25);
  const [scaifeSpec, setScaifeSpec] = useState('Cast-Iron Diamond Scaife #4000');
  const [selectedRecipeId, setSelectedRecipeId] = useState(polishingRecipes[0]?.id ?? '');
  const [selectedDiamondId, setSelectedDiamondId] = useState(snapshot.diamonds[0]?.id ?? '');
  const [selectedJobId, setSelectedJobId] = useState(snapshot.jobs[1]?.id ?? snapshot.jobs[0]?.id ?? '');
  const [manualPressure, setManualPressure] = useState(6.0);

  const connected = snapshot.machine.connected;
  const isRunning = snapshot.machine.state === 'RUNNING';
  const isHeld = snapshot.machine.state === 'HELD';
  const samples = snapshot.telemetryHistory.slice(-24);

  return (
    <>
      <Callout
        tone="neutral"
        icon={<Disc3 size={18} strokeWidth={1.65} />}
        title="Automatic polishing sequences, controlled pressure & spindle monitoring"
        message="Author and approve polishing sequences (spindle RPM, controlled pressure in Newtons, oscillation frequency, thermal & vibration thresholds) and monitor live closed-loop process telemetry."
      />

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Spindle speed control" subtitle="Requested vs measured speed feedback" />
          <div className="mb-3 grid grid-cols-2 gap-2.5 rounded-[6px] border border-line bg-surface-subtle p-3.5">
            <div>
              <span className="text-[11.5px] font-medium text-muted">Requested RPM</span>
              <strong className="mt-1 block font-mono text-[20px] font-semibold text-ink tabular-nums">{snapshot.spindle.requestedRpm}</strong>
            </div>
            <div>
              <span className="text-[11.5px] font-medium text-muted">Measured RPM</span>
              <strong className="mt-1 block font-mono text-[20px] font-semibold text-brand tabular-nums">{snapshot.spindle.measuredRpm}</strong>
            </div>
          </div>
          <div className="mb-3 flex items-center justify-between text-[12px] text-ink-secondary">
            <span>Scaife: {snapshot.spindle.toolType}</span>
            <span className="font-mono tabular-nums">Load {snapshot.spindle.loadPercent.toFixed(1)}%</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!connected || busy || snapshot.machine.testRigMode}
              onClick={() =>
                void onAction(
                  () => window.zyvora.startSpindle({ targetRpm: spindleRpm, direction: 'CW' }),
                  `Spindle running at ${spindleRpm} RPM.`,
                )
              }
            >
              <Gauge size={15} strokeWidth={1.65} /> Run {spindleRpm} RPM
            </Button>
            <Button
              variant="secondary"
              disabled={!connected || busy || !snapshot.spindle.running}
              onClick={() => void onAction(() => window.zyvora.stopSpindle(), 'Spindle stopped.')}
            >
              Stop spindle
            </Button>
          </div>
        </div>

        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Controlled polishing pressure" subtitle="Force transducer closed-loop target (0–50 N)" />
          <div className="mb-3 grid grid-cols-2 gap-2.5 rounded-[6px] border border-line bg-surface-subtle p-3.5">
            <div>
              <span className="text-[11.5px] font-medium text-muted">Target force</span>
              <strong className="mt-1 block font-mono text-[20px] font-semibold text-ink tabular-nums">{snapshot.sensors.targetPressureN.toFixed(1)} N</strong>
            </div>
            <div>
              <span className="text-[11.5px] font-medium text-muted">Actual force</span>
              <strong className="mt-1 block font-mono text-[20px] font-semibold text-ok tabular-nums">{snapshot.sensors.polishingPressureN.toFixed(2)} N</strong>
            </div>
          </div>
          <div className="mb-3 flex items-center gap-3">
            <input
              type="range"
              min={0}
              max={25}
              step={0.5}
              value={manualPressure}
              onChange={(e) => setManualPressure(Number(e.target.value))}
              className="flex-1"
            />
            <span className="w-[54px] text-right font-mono text-[13px] font-semibold text-ink tabular-nums">{manualPressure.toFixed(1)} N</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!connected || busy || snapshot.machine.testRigMode}
              onClick={() =>
                void onAction(() => window.zyvora.setPolishingPressure(manualPressure), `Polishing pressure target set to ${manualPressure} N.`)
              }
            >
              Apply pressure
            </Button>
            <Button
              variant="secondary"
              disabled={!connected || busy}
              onClick={() => void onAction(() => window.zyvora.setPolishingPressure(0), 'Polishing force released (0 N).')}
            >
              Release (0 N)
            </Button>
          </div>
        </div>

        <div className={`${PANEL_CLASS} p-5 lg:col-span-2 xl:col-span-1`}>
          <PanelHeading title="Process health & thresholds" subtitle="Temperature, vibration & coolant flow monitoring" />
          <div className="flex flex-col gap-2.5 text-[13px]">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line bg-surface-subtle px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-ink-secondary"><Thermometer size={15} strokeWidth={1.65} className="shrink-0 text-brand" /> Spindle temp</span>
              <strong className="font-mono font-semibold text-ink tabular-nums">{snapshot.sensors.spindleTempC.toFixed(1)} °C / 45 °C max</strong>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line bg-surface-subtle px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-ink-secondary"><Activity size={15} strokeWidth={1.65} className="shrink-0 text-brand" /> Vibration sensor</span>
              <strong className="font-mono font-semibold text-ink tabular-nums">{snapshot.sensors.vibrationMmS.toFixed(2)} mm/s / 0.80 max</strong>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line bg-surface-subtle px-3.5 py-2.5">
              <span className="text-ink-secondary">Coolant flow</span>
              <strong className="font-mono font-semibold text-ink tabular-nums">{snapshot.sensors.coolantFlowLpm.toFixed(1)} L/min</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Polishing sequence recipes" subtitle="Separation of authoring & approval — only approved recipes run in production" />
          <div className="mb-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary sm:col-span-2 md:col-span-1">
              <span>Sequence name</span>
              <input className={INPUT_CLASS} value={recipeName} onChange={(e) => setRecipeName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Spindle RPM</span>
              <input type="number" className={`${INPUT_CLASS} font-mono tabular-nums`} value={spindleRpm} onChange={(e) => setSpindleRpm(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Pressure (N)</span>
              <input type="number" step={0.5} className={`${INPUT_CLASS} font-mono tabular-nums`} value={pressureN} onChange={(e) => setPressureN(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Oscillation (Hz)</span>
              <input type="number" step={0.1} className={`${INPUT_CLASS} font-mono tabular-nums`} value={oscHz} onChange={(e) => setOscHz(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Dwell time (s)</span>
              <input type="number" className={`${INPUT_CLASS} font-mono tabular-nums`} value={dwellSec} onChange={(e) => setDwellSec(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Scaife / pad ID</span>
              <input className={INPUT_CLASS} value={scaifeSpec} onChange={(e) => setScaifeSpec(e.target.value)} />
            </label>
          </div>
          <Button
            disabled={busy || !recipeName.trim()}
            onClick={() =>
              void onAction(
                () =>
                  window.zyvora.createRecipe({
                    name: recipeName,
                    operationType: 'Polishing',
                    shapeFamily: 'Round brilliant',
                    spindleRpm,
                    feedRateMmMin: 45,
                    targetPressureN: pressureN,
                    oscillationHz: oscHz,
                    dwellSeconds: dwellSec,
                    scaifeOrToolSpec: scaifeSpec,
                    maxTempC: 45,
                    maxVibrationMmS: 0.8,
                    authoredBy: snapshot.profile.activeOperator,
                  }),
                `Saved polishing sequence "${recipeName}" as Draft.`,
              )
            }
          >
            <Plus size={15} strokeWidth={1.75} /> Create polishing recipe (Draft)
          </Button>

          <div className="mt-4 max-h-[240px] overflow-auto rounded-[6px] border border-line">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={TH_CLASS}>Recipe</th>
                  <th className={TH_CLASS}>RPM / force</th>
                  <th className={TH_CLASS}>Author</th>
                  <th className={TH_CLASS}>Status</th>
                  <th className={TH_CLASS}>Action</th>
                </tr>
              </thead>
              <tbody>
                {polishingRecipes.map((r) => (
                  <tr key={r.id} className="group">
                    <td className={TD_CLASS}>
                      <strong className="font-semibold text-ink">{r.name}</strong>
                      <div className="text-[11.5px] text-muted">{r.scaifeOrToolSpec}</div>
                    </td>
                    <td className={`${TD_CLASS} font-mono tabular-nums`}>{r.spindleRpm} RPM · {r.targetPressureN} N</td>
                    <td className={TD_CLASS}>{r.authoredBy}</td>
                    <td className={TD_CLASS}>
                      <StatusBadge label={r.approvalStatus} tone={r.approvalStatus === 'Approved' ? 'success' : 'warning'} />
                    </td>
                    <td className={TD_CLASS}>
                      {r.approvalStatus !== 'Approved' ? (
                        <button
                          type="button"
                          onClick={() =>
                            void onAction(
                              () => window.zyvora.approveRecipe(r.id, snapshot.profile.activeOperator),
                              `Approved recipe ${r.name}.`,
                            )
                          }
                          className="inline-flex cursor-pointer items-center gap-1 rounded-[5px] border border-brand/30 bg-brand-soft px-2.5 py-1 text-[12px] font-medium text-brand hover:bg-brand/15"
                        >
                          <ShieldCheck size={13} strokeWidth={1.65} /> Approve
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedRecipeId(r.id)}
                          className={`cursor-pointer border-0 bg-transparent text-[12.5px] font-semibold ${
                            selectedRecipeId === r.id ? 'text-ok' : 'text-brand hover:underline'
                          }`}
                        >
                          {selectedRecipeId === r.id ? 'Selected' : 'Select'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading
            title="Execute polishing sequence & monitor"
            subtitle={`State: ${getStateLabel(snapshot.machine.state, snapshot.machine.simulation)}`}
          />
          <div className="mb-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Job</span>
              <select className={INPUT_CLASS} value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
                <option value="">Standalone polishing</option>
                {snapshot.jobs.map((j) => (
                  <option key={j.id} value={j.id}>{j.jobNumber} · {j.shape}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Diamond</span>
              <select className={INPUT_CLASS} value={selectedDiamondId} onChange={(e) => setSelectedDiamondId(e.target.value)}>
                {snapshot.diamonds.map((d) => (
                  <option key={d.id} value={d.id}>{d.internalReference} ({d.shape})</option>
                ))}
              </select>
            </label>
          </div>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <Button
              disabled={busy || !connected || snapshot.machine.state !== 'READY'}
              onClick={() =>
                void onAction(async () => {
                  const prog = await window.zyvora.generateProgram({
                    name: `POLISH-${Date.now().toString().slice(-4)}`,
                    jobId: selectedJobId || null,
                    diamondId: selectedDiamondId || null,
                    recipeId: selectedRecipeId || polishingRecipes[0]?.id || null,
                    operationType: 'Polishing',
                  });
                  await window.zyvora.startProgramExecution(prog.id);
                  return `Polishing sequence ${prog.name} started.`;
                }, 'Polishing sequence started.')
              }
            >
              <Play size={14} strokeWidth={1.65} /> Run automatic polishing
            </Button>
            {isRunning && (
              <Button variant="secondary" disabled={busy} onClick={() => void onAction(() => window.zyvora.holdExecution(), 'Polishing paused (Feed Hold).')}>
                <Pause size={14} strokeWidth={1.65} /> Hold
              </Button>
            )}
            {isHeld && (
              <Button disabled={busy} onClick={() => void onAction(() => window.zyvora.resumeExecution(), 'Polishing resumed.')}>
                <Play size={14} strokeWidth={1.65} /> Resume
              </Button>
            )}
            {(isRunning || isHeld) && (
              <div className="ml-auto">
                <Button variant="danger" disabled={busy} onClick={() => void onAction(() => window.zyvora.abortExecution(), 'Polishing aborted safely.')}>
                  <Square size={14} strokeWidth={1.75} /> Abort
                </Button>
              </div>
            )}
          </div>

          <ProgressBar progress={snapshot.machine.programProgress} />
          <div className="mt-2 mb-3.5 flex justify-between text-[12px] text-muted tabular-nums">
            <span>Sequence progress: {snapshot.machine.programProgress}%</span>
            <span>{polishingPrograms.length} generated polishing sequences</span>
          </div>

          <div className="rounded-[6px] border border-line bg-surface-subtle p-3.5">
            <span className="mb-1.5 block text-[12px] font-medium text-ink-secondary">Live pressure &amp; temperature trend</span>
            <svg className="h-[92px] w-full" viewBox="0 0 360 80" preserveAspectRatio="none">
              <line x1="0" x2="360" y1="68" y2="68" stroke="#E3E4DF" strokeDasharray="3 3" />
              {samples.length >= 2 && (
                <>
                  <path
                    d={samples
                      .map((s, i) => `${i === 0 ? 'M' : 'L'}${(i / (samples.length - 1)) * 360} ${70 - Math.min(60, s.pressureN * 4)}`)
                      .join(' ')}
                    fill="none"
                    stroke="#16795A"
                    strokeWidth="2"
                  />
                  <path
                    d={samples
                      .map((s, i) => `${i === 0 ? 'M' : 'L'}${(i / (samples.length - 1)) * 360} ${70 - Math.min(60, Math.max(0, s.tempC - 18) * 1.6)}`)
                      .join(' ')}
                    fill="none"
                    stroke="#B45309"
                    strokeWidth="1.75"
                  />
                </>
              )}
            </svg>
            <div className="mt-1.5 flex justify-between font-mono text-[12px] tabular-nums">
              <span className="text-ok">Force (N): {snapshot.sensors.polishingPressureN.toFixed(2)}</span>
              <span className="text-warn">Temp (°C): {snapshot.sensors.spindleTempC.toFixed(1)}</span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
