import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileCode2,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Slice,
  Square,
} from 'lucide-react';
import type { DashboardSnapshot, MachineProgram } from '../../../shared/contracts';
import { Machine3DView } from '../components/Machine3DView';
import {
  Button,
  Callout,
  INPUT_CLASS,
  InterlockRow,
  PANEL_CLASS,
  PanelHeading,
  ProgressBar,
  StatusBadge,
  TD_CLASS,
  TH_CLASS,
  formatTime,
  getStateLabel,
} from '../components/UiPrimitives';

export function CuttingPage({
  snapshot,
  busy,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const cuttingRecipes = snapshot.recipes.filter((r) => r.operationType === 'Cutting');
  const cuttingPrograms = snapshot.programs.filter((p) => p.operationType === 'Cutting');

  const [programName, setProgramName] = useState('CUT-BRILLIANT-SEQ1');
  const [jobId, setJobId] = useState<string>(snapshot.jobs[0]?.id ?? '');
  const [diamondId, setDiamondId] = useState<string>(snapshot.diamonds[0]?.id ?? '');
  const [recipeId, setRecipeId] = useState<string>(cuttingRecipes[0]?.id ?? '');
  const [selectedProgramId, setSelectedProgramId] = useState<string>(cuttingPrograms[0]?.id ?? '');
  const [simStep, setSimStep] = useState<number>(0);

  const selectedProgram: MachineProgram | null = useMemo(
    () => cuttingPrograms.find((p) => p.id === selectedProgramId) ?? cuttingPrograms[0] ?? null,
    [cuttingPrograms, selectedProgramId],
  );

  const connected = snapshot.machine.connected;
  const allHomed = snapshot.axes.length > 0 && snapshot.axes.every((a) => a.homed);
  const safetyOk = snapshot.safety.overallStatus === 'healthy_simulated';
  const isRunning = snapshot.machine.state === 'RUNNING';
  const isHeld = snapshot.machine.state === 'HELD';
  const canStart = connected && allHomed && safetyOk && snapshot.machine.state === 'READY' && !!selectedProgram && !busy;

  const previewProgress = isRunning || isHeld ? snapshot.machine.programProgress : simStep;

  return (
    <>
      <Callout
        tone="neutral"
        icon={<Slice size={18} strokeWidth={1.65} />}
        title="Automatic cutting workflow — validated programs & supervised execution"
        message="Generate hashed cutting programs from diamond geometry and approved cutting recipes, verify axis envelope bounds, preview the 3D toolpath, and execute via controller state transitions."
      />

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Generate & validate cutting program" subtitle="Binds job, diamond geometry revision, cutting recipe & calibration version" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Program name</span>
              <input className={`${INPUT_CLASS} font-mono`} value={programName} onChange={(e) => setProgramName(e.target.value)} />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Production job</span>
              <select className={INPUT_CLASS} value={jobId} onChange={(e) => setJobId(e.target.value)}>
                <option value="">Unlinked / standalone</option>
                {snapshot.jobs.map((j) => (
                  <option key={j.id} value={j.id}>
                    {j.jobNumber} · {j.shape}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Diamond geometry</span>
              <select className={INPUT_CLASS} value={diamondId} onChange={(e) => setDiamondId(e.target.value)}>
                {snapshot.diamonds.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.internalReference} ({d.shape} · R{d.revision} · {d.approvalStatus})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Cutting recipe</span>
              <select className={INPUT_CLASS} value={recipeId} onChange={(e) => setRecipeId(e.target.value)}>
                {cuttingRecipes.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.spindleRpm} RPM · {r.approvalStatus})
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3.5 flex flex-wrap gap-2">
            <Button
              disabled={busy || !programName.trim()}
              onClick={() =>
                void onAction(async () => {
                  const created = await window.zyvora.generateProgram({
                    name: programName,
                    jobId: jobId || null,
                    diamondId: diamondId || null,
                    recipeId: recipeId || null,
                    operationType: 'Cutting',
                  });
                  setSelectedProgramId(created.id);
                  return `Generated cutting program ${created.name} [${created.programHash}].`;
                }, 'Cutting program generated.')
              }
            >
              <Plus size={15} strokeWidth={1.75} /> Generate &amp; hash program
            </Button>
            {selectedProgram && selectedProgram.approvalStatus !== 'Approved' && (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void onAction(
                    () => window.zyvora.approveProgram(selectedProgram.id, snapshot.profile.activeOperator),
                    `Program ${selectedProgram.name} approved.`,
                  )
                }
              >
                <ShieldCheck size={15} strokeWidth={1.65} /> Approve loaded program
              </Button>
            )}
          </div>

          {cuttingPrograms.length > 0 && (
            <div className="mt-4 border-t border-line-subtle pt-3.5">
              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
                <span>Loaded cutting program</span>
                <select
                  className={INPUT_CLASS}
                  value={selectedProgram?.id ?? ''}
                  onChange={(e) => setSelectedProgramId(e.target.value)}
                >
                  {cuttingPrograms.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · #{p.programHash} · {p.waypoints.length} steps · {p.approvalStatus}
                    </option>
                  ))}
                </select>
              </label>
              {selectedProgram && (
                <div className="mt-2.5 rounded-[6px] border border-line bg-surface-subtle p-3 text-[12.5px] text-ink-secondary">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      SHA-256 hash: <strong className="font-mono text-ink">{selectedProgram.programHash}</strong> · Cal: {selectedProgram.calibrationVersion}
                    </span>
                    <StatusBadge
                      label={`${selectedProgram.validationStatus} · ${selectedProgram.approvalStatus}`}
                      tone={selectedProgram.validationStatus === 'Valid' ? 'success' : 'warning'}
                    />
                  </div>
                  <p className="mt-1.5 mb-0 text-[12px] text-muted">{selectedProgram.validationNotes.join(' ')}</p>
                </div>
              )}
            </div>
          )}
        </div>

        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Pre-flight interlocks & execution" subtitle="Controller state transitions & real-time feedback monitor" />
          <div className="flex flex-col">
            <InterlockRow label="Controller connected" value={connected ? 'Online' : 'Offline'} tone={connected ? 'success' : 'warning'} />
            <InterlockRow label="All axes referenced" value={allHomed ? 'Homed' : 'Reference required'} tone={allHomed ? 'success' : 'warning'} />
            <InterlockRow label="Safety circuit" value={safetyOk ? 'Healthy (Sim)' : 'Not cleared'} tone={safetyOk ? 'success' : 'danger'} />
            <InterlockRow label="Program loaded & validated" value={selectedProgram ? `${selectedProgram.waypoints.length} steps` : 'None'} tone={selectedProgram ? 'success' : 'neutral'} />
          </div>

          <div className="mt-3.5 rounded-[6px] border border-line bg-surface-subtle p-3.5">
            <div className="mb-2 flex items-center justify-between">
              <strong className="text-[13px] font-semibold text-ink">
                State: {getStateLabel(snapshot.machine.state, snapshot.machine.simulation)}
              </strong>
              <span className="font-mono text-[13px] font-semibold text-brand tabular-nums">{snapshot.machine.programProgress}%</span>
            </div>
            <ProgressBar progress={snapshot.machine.programProgress} />
            <div className="mt-2.5 flex flex-wrap gap-4 font-mono text-[12px] text-ink-secondary tabular-nums">
              <span>Spindle: {snapshot.spindle.measuredRpm} RPM</span>
              <span>Temp: {snapshot.sensors.spindleTempC.toFixed(1)} °C</span>
              <span>Vib: {snapshot.sensors.vibrationMmS.toFixed(2)} mm/s</span>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2">
            <Button
              disabled={!canStart}
              onClick={() =>
                selectedProgram &&
                void onAction(() => window.zyvora.startProgramExecution(selectedProgram.id), `Started cutting program ${selectedProgram.name}.`)
              }
            >
              <Play size={14} strokeWidth={1.65} /> Start execution
            </Button>
            {isRunning && (
              <Button variant="secondary" disabled={busy} onClick={() => void onAction(() => window.zyvora.holdExecution(), 'Program placed in Feed Hold.')}>
                <Pause size={14} strokeWidth={1.65} /> Feed hold
              </Button>
            )}
            {isHeld && (
              <Button disabled={busy} onClick={() => void onAction(() => window.zyvora.resumeExecution(), 'Program resumed.')}>
                <Play size={14} strokeWidth={1.65} /> Resume
              </Button>
            )}
            {(isRunning || isHeld) && (
              <div className="ml-auto">
                <Button variant="danger" disabled={busy} onClick={() => void onAction(() => window.zyvora.abortExecution(), 'Program aborted safely.')}>
                  <Square size={14} strokeWidth={1.75} /> Abort run
                </Button>
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)]">
        <div>
          <Machine3DView
            axes={snapshot.axes}
            spindle={snapshot.spindle}
            connected={connected}
            testRigMode={snapshot.machine.testRigMode}
            rotaryAxisEnabled={snapshot.machine.rotaryAxisEnabled}
            waypoints={selectedProgram?.waypoints ?? []}
            activeStepProgress={previewProgress}
            heightClass="h-[300px]"
          />
          {selectedProgram && (
            <div className={`${PANEL_CLASS} mt-2.5 flex items-center gap-3 px-4 py-2.5`}>
              <span className="text-[12px] font-medium text-ink-secondary">Simulate toolpath scrubber</span>
              <input
                type="range"
                min={0}
                max={100}
                value={simStep}
                disabled={isRunning}
                onChange={(e) => setSimStep(Number(e.target.value))}
                className="flex-1"
              />
              <span className="font-mono text-[13px] font-semibold text-brand tabular-nums">{previewProgress}%</span>
            </div>
          )}
        </div>

        <div className={`${PANEL_CLASS} overflow-hidden p-5`}>
          <PanelHeading title="Program waypoints" subtitle="Validated X / Y / Z / A motion coordinates" />
          <div className="max-h-[320px] overflow-auto rounded-[6px] border border-line">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={TH_CLASS}>#</th>
                  <th className={TH_CLASS}>Command</th>
                  <th className={TH_CLASS}>X / Y / Z</th>
                  <th className={TH_CLASS}>RPM</th>
                </tr>
              </thead>
              <tbody>
                {(selectedProgram?.waypoints ?? []).map((wp) => (
                  <tr key={wp.step} className="group">
                    <td className={`${TD_CLASS} font-mono text-[12px]`}>{wp.step}</td>
                    <td className={TD_CLASS}>
                      <strong className="font-mono text-brand">{wp.command}</strong> · {wp.label}
                    </td>
                    <td className={`${TD_CLASS} font-mono text-[12px] tabular-nums`}>
                      {wp.x.toFixed(2)}, {wp.y.toFixed(2)}, {wp.z.toFixed(2)}
                    </td>
                    <td className={`${TD_CLASS} font-mono tabular-nums`}>{wp.spindleRpm}</td>
                  </tr>
                ))}
                {!selectedProgram && (
                  <tr>
                    <td className={TD_CLASS} colSpan={4}>Generate a cutting program to inspect waypoints.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <div className={`${PANEL_CLASS} overflow-hidden`}>
        <div className="px-5 pt-5 pb-2">
          <PanelHeading title="Cutting & execution history" subtitle="Auditable run log with following error & thermal peaks" />
        </div>
        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr>
                <th className={TH_CLASS}>Operation</th>
                <th className={TH_CLASS}>Mode</th>
                <th className={TH_CLASS}>Status</th>
                <th className={TH_CLASS}>Progress</th>
                <th className={TH_CLASS}>Max err (µm)</th>
                <th className={TH_CLASS}>Peak temp</th>
                <th className={TH_CLASS}>Started</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.executionRuns.slice(0, 8).map((run) => (
                <tr key={run.id} className="group">
                  <td className={TD_CLASS}>
                    <div className="flex items-center gap-2">
                      <FileCode2 size={15} strokeWidth={1.65} className="text-brand" />
                      <strong className="font-semibold text-ink">{run.operationType}</strong>
                      <span className="text-muted">({run.operator})</span>
                    </div>
                  </td>
                  <td className={TD_CLASS}>{run.mode}</td>
                  <td className={TD_CLASS}>
                    <StatusBadge
                      label={run.status}
                      tone={run.status === 'Completed' ? 'success' : run.status === 'Faulted' || run.status === 'Aborted' ? 'danger' : 'warning'}
                    />
                  </td>
                  <td className={`${TD_CLASS} font-mono tabular-nums`}>{run.progress}%</td>
                  <td className={`${TD_CLASS} font-mono tabular-nums`}>{(run.maxFollowingErrorMm * 1000).toFixed(2)} µm</td>
                  <td className={`${TD_CLASS} font-mono tabular-nums`}>{run.peakTempC.toFixed(1)} °C</td>
                  <td className={TD_CLASS}>{formatTime(run.startedAt)}</td>
                </tr>
              ))}
              {snapshot.executionRuns.length === 0 && (
                <tr>
                  <td className={TD_CLASS} colSpan={7}>
                    <span className="flex items-center gap-2 text-muted">
                      <CheckCircle2 size={15} strokeWidth={1.65} /> No automatic execution runs recorded yet. Connect, reference axes, and start a program above.
                    </span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
