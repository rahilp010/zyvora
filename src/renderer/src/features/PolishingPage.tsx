import { useState } from 'react';
import {
  Activity,
  Gauge,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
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
        tone="purple"
        icon={<Sparkles size={18} />}
        title="Automatic Polishing Sequences, Controlled Pressure & Spindle Monitoring"
        message="Author and approve polishing sequences (spindle RPM, controlled pressure in Newtons, oscillation frequency, thermal & vibration thresholds) and monitor live closed-loop process telemetry."
      />

      <section className="mb-[14px] grid grid-cols-1 gap-[14px] lg:grid-cols-3">
        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading title="Spindle Speed Control" subtitle="Requested vs measured speed feedback" />
          <div className="mb-3 grid grid-cols-2 gap-2 rounded-[7px] border border-[#edf0f5] bg-[#fafbfd] p-3">
            <div>
              <span className="text-[7px] font-bold text-[#9aa5b4] uppercase">Requested RPM</span>
              <strong className="mt-1 block text-[18px] text-[#35435a] tabular-nums">{snapshot.spindle.requestedRpm}</strong>
            </div>
            <div>
              <span className="text-[7px] font-bold text-[#9aa5b4] uppercase">Measured RPM</span>
              <strong className="mt-1 block text-[18px] text-[#4968b6] tabular-nums">{snapshot.spindle.measuredRpm}</strong>
            </div>
          </div>
          <div className="mb-2 flex items-center justify-between text-[8px] text-[#7a879b]">
            <span>Tool / Scaife: {snapshot.spindle.toolType}</span>
            <span>Load: {snapshot.spindle.loadPercent.toFixed(1)}%</span>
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
              <Gauge size={14} /> Run {spindleRpm} RPM
            </Button>
            <Button
              variant="secondary"
              disabled={!connected || busy || !snapshot.spindle.running}
              onClick={() => void onAction(() => window.zyvora.stopSpindle(), 'Spindle stopped.')}
            >
              Stop Spindle
            </Button>
          </div>
        </div>

        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading title="Controlled Polishing Pressure" subtitle="Force transducer closed-loop target (0–50 N)" />
          <div className="mb-3 grid grid-cols-2 gap-2 rounded-[7px] border border-[#edf0f5] bg-[#fafbfd] p-3">
            <div>
              <span className="text-[7px] font-bold text-[#9aa5b4] uppercase">Target Force</span>
              <strong className="mt-1 block text-[18px] text-[#35435a] tabular-nums">{snapshot.sensors.targetPressureN.toFixed(1)} N</strong>
            </div>
            <div>
              <span className="text-[7px] font-bold text-[#9aa5b4] uppercase">Actual Force</span>
              <strong className="mt-1 block text-[18px] text-[#2e7f63] tabular-nums">{snapshot.sensors.polishingPressureN.toFixed(2)} N</strong>
            </div>
          </div>
          <div className="mb-2 flex items-center gap-2">
            <input
              type="range"
              min={0}
              max={25}
              step={0.5}
              value={manualPressure}
              onChange={(e) => setManualPressure(Number(e.target.value))}
              className="flex-1"
            />
            <span className="w-[46px] text-right text-[9px] font-bold text-[#35435a] tabular-nums">{manualPressure.toFixed(1)} N</span>
          </div>
          <div className="flex gap-2">
            <Button
              disabled={!connected || busy || snapshot.machine.testRigMode}
              onClick={() =>
                void onAction(() => window.zyvora.setPolishingPressure(manualPressure), `Polishing pressure target set to ${manualPressure} N.`)
              }
            >
              Apply Pressure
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

        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading title="Process Health & Thresholds" subtitle="Temperature, vibration & coolant flow monitoring" />
          <div className="flex flex-col gap-2 text-[9px]">
            <div className="flex items-center justify-between rounded-[6px] border border-[#edf0f5] bg-[#fafbfd] px-3 py-2">
              <span className="flex items-center gap-1.5 text-[#667388]"><Thermometer size={14} /> Spindle Temp</span>
              <strong className="text-[#35435a] tabular-nums">{snapshot.sensors.spindleTempC.toFixed(1)} °C / 45 °C max</strong>
            </div>
            <div className="flex items-center justify-between rounded-[6px] border border-[#edf0f5] bg-[#fafbfd] px-3 py-2">
              <span className="flex items-center gap-1.5 text-[#667388]"><Activity size={14} /> Vibration Sensor</span>
              <strong className="text-[#35435a] tabular-nums">{snapshot.sensors.vibrationMmS.toFixed(2)} mm/s / 0.80 max</strong>
            </div>
            <div className="flex items-center justify-between rounded-[6px] border border-[#edf0f5] bg-[#fafbfd] px-3 py-2">
              <span className="text-[#667388]">Coolant Flow</span>
              <strong className="text-[#35435a] tabular-nums">{snapshot.sensors.coolantFlowLpm.toFixed(1)} L/min</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="mb-[14px] grid grid-cols-1 gap-[14px] lg:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading title="Polishing sequence recipes (Separation of authoring & approval)" subtitle="Only approved recipes should be used for production polishing" />
          <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-3">
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a] col-span-2 md:col-span-1">
              <span>Sequence Name</span>
              <input className={INPUT_CLASS} value={recipeName} onChange={(e) => setRecipeName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Spindle RPM</span>
              <input type="number" className={INPUT_CLASS} value={spindleRpm} onChange={(e) => setSpindleRpm(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Pressure (N)</span>
              <input type="number" step={0.5} className={INPUT_CLASS} value={pressureN} onChange={(e) => setPressureN(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Oscillation (Hz)</span>
              <input type="number" step={0.1} className={INPUT_CLASS} value={oscHz} onChange={(e) => setOscHz(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Dwell Time (s)</span>
              <input type="number" className={INPUT_CLASS} value={dwellSec} onChange={(e) => setDwellSec(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Scaife / Pad ID</span>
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
            <Plus size={14} /> Create Polishing Recipe (Draft)
          </Button>

          <div className="mt-3 max-h-[210px] overflow-auto rounded-[6px] border border-[#edf0f5]">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={TH_CLASS}>RECIPE</th>
                  <th className={TH_CLASS}>RPM / FORCE</th>
                  <th className={TH_CLASS}>AUTHOR</th>
                  <th className={TH_CLASS}>STATUS</th>
                  <th className={TH_CLASS}>ACTION</th>
                </tr>
              </thead>
              <tbody>
                {polishingRecipes.map((r) => (
                  <tr key={r.id} className="group">
                    <td className={TD_CLASS}>
                      <strong className="text-[#35435a]">{r.name}</strong>
                      <div className="text-[7.5px] text-[#8d99a9]">{r.scaifeOrToolSpec}</div>
                    </td>
                    <td className={TD_CLASS}>{r.spindleRpm} RPM · {r.targetPressureN} N</td>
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
                          className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#dce6f6] bg-[#f4f7fd] px-2 py-1 text-[8px] font-semibold text-[#4968b6]"
                        >
                          <ShieldCheck size={12} /> Approve
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedRecipeId(r.id)}
                          className="cursor-pointer border-0 bg-transparent text-[8px] font-semibold text-[#388368]"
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

        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading
            title="Execute polishing sequence & monitor"
            subtitle={`State: ${getStateLabel(snapshot.machine.state, snapshot.machine.simulation)}`}
          />
          <div className="mb-3 grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Job</span>
              <select className={INPUT_CLASS} value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
                <option value="">Standalone Polishing</option>
                {snapshot.jobs.map((j) => (
                  <option key={j.id} value={j.id}>{j.jobNumber} · {j.shape}</option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Diamond</span>
              <select className={INPUT_CLASS} value={selectedDiamondId} onChange={(e) => setSelectedDiamondId(e.target.value)}>
                {snapshot.diamonds.map((d) => (
                  <option key={d.id} value={d.id}>{d.internalReference} ({d.shape})</option>
                ))}
              </select>
            </label>
          </div>
          <div className="mb-3 flex flex-wrap gap-2">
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
              <Play size={14} /> Run Automatic Polishing
            </Button>
            {isRunning && (
              <Button variant="secondary" disabled={busy} onClick={() => void onAction(() => window.zyvora.holdExecution(), 'Polishing paused (Feed Hold).')}>
                <Pause size={14} /> Hold
              </Button>
            )}
            {isHeld && (
              <Button disabled={busy} onClick={() => void onAction(() => window.zyvora.resumeExecution(), 'Polishing resumed.')}>
                <Play size={14} /> Resume
              </Button>
            )}
            {(isRunning || isHeld) && (
              <Button variant="danger" disabled={busy} onClick={() => void onAction(() => window.zyvora.abortExecution(), 'Polishing aborted safely.')}>
                <Square size={14} /> Abort
              </Button>
            )}
          </div>

          <ProgressBar progress={snapshot.machine.programProgress} />
          <div className="mt-2 mb-3 flex justify-between text-[8px] text-[#7a879b]">
            <span>Sequence progress: {snapshot.machine.programProgress}%</span>
            <span>{polishingPrograms.length} generated polishing sequences</span>
          </div>

          <div className="rounded-[6px] border border-[#edf0f5] bg-[#fafbfd] p-2.5">
            <span className="mb-1 block text-[8px] font-bold text-[#7c899d]">LIVE PRESSURE & TEMPERATURE TREND</span>
            <svg className="h-[85px] w-full" viewBox="0 0 360 80" preserveAspectRatio="none">
              <line x1="0" x2="360" y1="68" y2="68" stroke="#e4e8f0" strokeDasharray="3 3" />
              {samples.length >= 2 && (
                <>
                  <path
                    d={samples
                      .map((s, i) => `${i === 0 ? 'M' : 'L'}${(i / (samples.length - 1)) * 360} ${70 - Math.min(60, s.pressureN * 4)}`)
                      .join(' ')}
                    fill="none"
                    stroke="#2e7f63"
                    strokeWidth="2"
                  />
                  <path
                    d={samples
                      .map((s, i) => `${i === 0 ? 'M' : 'L'}${(i / (samples.length - 1)) * 360} ${70 - Math.min(60, Math.max(0, s.tempC - 18) * 1.6)}`)
                      .join(' ')}
                    fill="none"
                    stroke="#d98e2b"
                    strokeWidth="1.6"
                  />
                </>
              )}
            </svg>
            <div className="flex justify-between text-[7.5px] text-[#8895a9]">
              <span className="text-[#2e7f63]">— Force (N): {snapshot.sensors.polishingPressureN.toFixed(2)}</span>
              <span className="text-[#b17c29]">— Temp (°C): {snapshot.sensors.spindleTempC.toFixed(1)}</span>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
