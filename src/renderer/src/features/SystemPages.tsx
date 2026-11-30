import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CircleHelp,
  Command,
  Database,
  Diamond,
  Download,
  FileCheck2,
  FileText,
  HardDrive,
  RotateCcw,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import type {
  AxisConfiguration,
  ControllerAdapterId,
  DashboardSnapshot,
  EventCategory,
  MachineDiscoveryProfile,
  UserRole,
} from '../../../shared/contracts';
import {
  Button,
  Callout,
  EmptyState,
  INPUT_CLASS,
  InfoCard,
  PANEL_CLASS,
  PanelHeading,
  SearchBox,
  SetupNote,
  StatusBadge,
  TD_CLASS,
  TH_CLASS,
  TableToolbar,
} from '../components/UiPrimitives';
import { EventRow } from './DashboardPage';

const CATEGORIES: ('All' | EventCategory)[] = [
  'All',
  'Safety',
  'Communication',
  'Controller',
  'Servo',
  'Following error',
  'Limit',
  'Spindle',
  'Process',
];

export function AlarmsPage({
  snapshot,
  search,
  onSearch,
  onAcknowledge,
}: {
  snapshot: DashboardSnapshot;
  search: string;
  onSearch: (value: string) => void;
  onAcknowledge: (id: string) => void;
}) {
  const [category, setCategory] = useState<'All' | EventCategory>('All');
  const events = snapshot.events;
  const filtered = events.filter((event) => {
    const matchesCat = category === 'All' || event.category === category;
    const matchesQuery = `${event.eventCode} ${event.message} ${event.source} ${event.severity} ${event.category}`
      .toLowerCase()
      .includes(search.toLowerCase());
    return matchesCat && matchesQuery;
  });
  const unacknowledged = events.filter((event) => !event.acknowledgedAt).length;

  return (
    <>
      <Callout
        tone="amber"
        icon={<ShieldAlert size={18} strokeWidth={1.65} />}
        title="Application acknowledgement does not reset machine faults"
        message="Safety and controller faults must be cleared only through the engineered physical reset and recovery checklist."
      />
      <div className={`${PANEL_CLASS} overflow-hidden`}>
        <TableToolbar title="Event & alarm center" subtitle={`${unacknowledged} unacknowledged · latest ${events.length} events`}>
          <SearchBox value={search} onChange={onSearch} placeholder="Search events..." />
        </TableToolbar>

        <div className="flex flex-wrap gap-1.5 border-b border-line-subtle px-4 pb-3.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`cursor-pointer rounded-[6px] border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                category === cat
                  ? 'border-brand bg-brand-soft text-brand'
                  : 'border-line bg-surface text-ink-secondary hover:bg-surface-subtle'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="flex flex-col">
          {filtered.map((event) => (
            <EventRow key={event.id} event={event} onAcknowledge={onAcknowledge} />
          ))}
          {filtered.length === 0 && (
            <EmptyState title="No matching events" message="Try a different category or search query." />
          )}
        </div>
      </div>
    </>
  );
}

export function ReportsPage({
  snapshot,
  busy,
  onExportJson,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  busy: boolean;
  onExportJson: () => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const [selectedJobId, setSelectedJobId] = useState(snapshot.jobs[0]?.id ?? '');

  return (
    <>
      <section className={`${PANEL_CLASS} mb-4 flex flex-wrap items-center gap-4 p-5 lg:flex-nowrap`}>
        <div className="grid h-12 w-12 shrink-0 place-items-center rounded-[8px] border border-line bg-surface-subtle text-brand">
          <FileText size={22} strokeWidth={1.65} />
        </div>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-[16px] font-semibold text-ink">Generate printable PDF &amp; JSON production reports</h2>
          <p className="mt-1 mb-0 max-w-[600px] text-[13px] leading-[1.5] text-muted">
            Export formatted A4 PDF certificates for Production Summary, Job Sheets (with diamond specs &amp; measurements), and Calibration Metrology, or export a full JSON workspace snapshot.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy}
            onClick={() => void onAction(() => window.zyvora.exportPdfReport({ kind: 'production' }), 'Production Summary PDF exported.')}
          >
            <Download size={15} strokeWidth={1.65} /> Production summary PDF
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onExportJson}>
            <Download size={15} strokeWidth={1.65} /> JSON snapshot
          </Button>
        </div>
      </section>

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Production job sheet PDF" subtitle="Includes work order, diamond geometry, execution runs & vision measurements" />
          <div className="flex flex-wrap gap-2">
            <select
              className={`${INPUT_CLASS} flex-1`}
              value={selectedJobId}
              onChange={(e) => setSelectedJobId(e.target.value)}
            >
              {snapshot.jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.jobNumber} · {j.shape} ({j.status})
                </option>
              ))}
            </select>
            <Button
              disabled={busy || !selectedJobId}
              onClick={() =>
                void onAction(() => window.zyvora.exportPdfReport({ kind: 'job', id: selectedJobId }), 'Job Sheet PDF exported.')
              }
            >
              <Download size={14} strokeWidth={1.65} /> Export job PDF
            </Button>
          </div>
        </div>

        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Axis calibration & metrology PDF" subtitle="Includes ±5 µm accuracy probe results, repeatability & backlash values" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-[13px] text-ink-secondary">
              {snapshot.calibrations.length} axis calibration certificate(s) · Target ±{snapshot.profile.positioningTargetUm} µm
            </span>
            <Button
              disabled={busy}
              onClick={() =>
                void onAction(() => window.zyvora.exportPdfReport({ kind: 'calibration' }), 'Calibration PDF exported.')
              }
            >
              <Download size={14} strokeWidth={1.65} /> Export calibration PDF
            </Button>
          </div>
        </div>
      </section>

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-3">
        <InfoCard icon={<HardDrive size={18} strokeWidth={1.65} />} title="Local-first SQLite storage" text="All jobs, diamonds, recipes, programs, calibrations, and audit trails persist offline in local SQLite." />
        <InfoCard icon={<FileCheck2 size={18} strokeWidth={1.65} />} title="Traceable PDF reports" text="PDF generation embeds timestamps, operator identity, machine profile, and simulation/hardware mode." />
        <InfoCard icon={<ShieldAlert size={18} strokeWidth={1.65} />} title="Backup & restore in Settings" text="Use Settings → Database integrity & backup to verify PRAGMA integrity_check and save backups." />
      </section>

      <Callout
        tone="neutral"
        icon={<CircleHelp size={18} strokeWidth={1.65} />}
        title="Protect exported records"
        message="Reports may contain customer references and operator details. Store them in accordance with your site's data-handling policy."
      />
    </>
  );
}

const PROCESS_OPTIONS = ['Brilliant cut', 'Fancy cut', 'Bruting', 'Faceting', 'Polishing'];
const ROLES: UserRole[] = ['Administrator', 'Process engineer', 'Approver', 'Setup technician', 'Operator', 'Maintenance', 'Viewer'];

export function SettingsPage({
  snapshot,
  busy,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const [profile, setProfile] = useState<MachineDiscoveryProfile>(snapshot.profile);
  const [axisConfigs, setAxisConfigs] = useState<AxisConfiguration[]>(snapshot.axisConfigs);

  useEffect(() => {
    setProfile(snapshot.profile);
    setAxisConfigs(snapshot.axisConfigs);
  }, [snapshot.profile, snapshot.axisConfigs]);

  const toggleProcess = (proc: string) => {
    const exists = profile.cuttingProcesses.includes(proc);
    const next = exists
      ? profile.cuttingProcesses.filter((p) => p !== proc)
      : [...profile.cuttingProcesses, proc];
    setProfile({ ...profile, cuttingProcesses: next });
  };

  const updateAxisField = (axis: string, patch: Partial<AxisConfiguration>) => {
    setAxisConfigs((prev) => prev.map((a) => (a.axis === axis ? { ...a, ...patch } : a)));
  };

  return (
    <>
      <div className={`${PANEL_CLASS} mb-4 p-5`}>
        <div className="flex flex-wrap items-center gap-3.5 border-b border-line-subtle pb-4">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[8px] border border-line bg-surface-subtle text-brand">
            <Diamond size={18} strokeWidth={1.65} />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="m-0 text-[15px] font-semibold text-ink">
              {snapshot.profile.machineModel} · Active operator: {snapshot.profile.activeOperator}
            </h2>
            <p className="mt-0.5 mb-0 text-[12px] text-muted">Role-separated authoring &amp; approval · Local SQLite · Offline-first</p>
          </div>
          <StatusBadge
            label={snapshot.safetyChecklist.every((s) => s.verifiedByEngineering) ? 'Checklist verified' : 'Not commissioned'}
            tone={snapshot.safetyChecklist.every((s) => s.verifiedByEngineering) ? 'success' : 'warning'}
          />
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3.5 lg:grid-cols-3">
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Active operator name</span>
            <input
              className={INPUT_CLASS}
              value={profile.activeOperator}
              onChange={(e) => setProfile({ ...profile, activeOperator: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Active role (separation of duties)</span>
            <select
              className={INPUT_CLASS}
              value={profile.activeRole}
              onChange={(e) => setProfile({ ...profile, activeRole: e.target.value as UserRole })}
            >
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </label>
          <div className="flex items-end">
            <Button
              disabled={busy}
              onClick={() =>
                void onAction(
                  () => window.zyvora.updateDiscoveryProfile({ activeOperator: profile.activeOperator, activeRole: profile.activeRole }),
                  `Switched operator to ${profile.activeOperator} (${profile.activeRole}).`,
                )
              }
            >
              Apply operator / role
            </Button>
          </div>
        </div>
      </div>

      <div className={`${PANEL_CLASS} mb-4 p-5`}>
        <PanelHeading
          title="Machine discovery & hardware specification"
          subtitle="Capture build type, diamond type, processes, axes (X/Y/Z or +A), hardware & automation level"
        />
        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-3">
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Machine build type</span>
            <select
              className={INPUT_CLASS}
              value={profile.buildType}
              onChange={(e) => setProfile({ ...profile, buildType: e.target.value as MachineDiscoveryProfile['buildType'] })}
            >
              <option>New diamond-cutting machine</option>
              <option>Existing machine retrofit</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Machine model / ID</span>
            <input
              className={INPUT_CLASS}
              value={profile.machineModel}
              onChange={(e) => setProfile({ ...profile, machineModel: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Diamond material</span>
            <select
              className={INPUT_CLASS}
              value={profile.diamondType}
              onChange={(e) => setProfile({ ...profile, diamondType: e.target.value as MachineDiscoveryProfile['diamondType'] })}
            >
              <option>Natural diamond</option>
              <option>Lab-grown diamond</option>
              <option>Both natural and lab-grown</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Automation level</span>
            <select
              className={INPUT_CLASS}
              value={profile.automationLevel}
              onChange={(e) => setProfile({ ...profile, automationLevel: e.target.value as MachineDiscoveryProfile['automationLevel'] })}
            >
              <option>Fully automatic cutting & polishing</option>
              <option>Operator-assisted automation</option>
            </select>
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Positioning target (±µm)</span>
            <input
              type="number"
              className={`${INPUT_CLASS} font-mono tabular-nums`}
              value={profile.positioningTargetUm}
              onChange={(e) => setProfile({ ...profile, positioningTargetUm: Number(e.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
            <span>Default controller adapter</span>
            <select
              className={INPUT_CLASS}
              value={profile.controllerAdapter}
              onChange={(e) => setProfile({ ...profile, controllerAdapter: e.target.value as ControllerAdapterId })}
            >
              <option value="simulation">Simulation Virtual Controller</option>
              <option value="ethercat">EtherCAT Motion Controller (Option A)</option>
              <option value="modbus-tcp">Modbus TCP PLC</option>
              <option value="serial-grbl">Arduino / GRBL (Option B)</option>
              <option value="canopen">CAN / CANopen CiA 402</option>
              <option value="vendor-ethernet">Vendor Industrial Ethernet API</option>
            </select>
          </label>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-5">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[12px] font-medium text-muted">Processes:</span>
            {PROCESS_OPTIONS.map((proc) => (
              <label key={proc} className="flex cursor-pointer items-center gap-1.5 text-[13px] text-ink">
                <input
                  type="checkbox"
                  checked={profile.cuttingProcesses.includes(proc)}
                  onChange={() => toggleProcess(proc)}
                />
                <span>{proc}</span>
              </label>
            ))}
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-brand">
            <input
              type="checkbox"
              checked={profile.rotaryAxisEnabled}
              onChange={(e) => setProfile({ ...profile, rotaryAxisEnabled: e.target.checked })}
            />
            <span>Enable rotary indexing axis (A)</span>
          </label>
        </div>

        <label className="mt-4 flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
          <span>Motors, drives, encoders &amp; controller notes</span>
          <input
            className={INPUT_CLASS}
            value={profile.hardwareSummary}
            onChange={(e) => setProfile({ ...profile, hardwareSummary: e.target.value })}
          />
        </label>

        <div className="mt-4 flex justify-end">
          <Button disabled={busy} onClick={() => void onAction(() => window.zyvora.updateDiscoveryProfile(profile), 'Saved machine discovery profile.')}>
            Save machine profile
          </Button>
        </div>
      </div>

      <div className={`${PANEL_CLASS} mb-4 overflow-hidden p-5`}>
        <PanelHeading title="Axis limits, encoder & backlash configuration" subtitle="Per-axis software envelope, following-error tolerance & encoder resolution" />
        <div className="overflow-x-auto rounded-[6px] border border-line">
          <table className="w-full min-w-[740px] border-collapse text-left">
            <thead>
              <tr>
                <th className={TH_CLASS}>Axis</th>
                <th className={TH_CLASS}>Min</th>
                <th className={TH_CLASS}>Max</th>
                <th className={TH_CLASS}>Max vel</th>
                <th className={TH_CLASS}>Err limit</th>
                <th className={TH_CLASS}>Backlash comp</th>
                <th className={TH_CLASS}>Encoder</th>
                <th className={TH_CLASS}>Save</th>
              </tr>
            </thead>
            <tbody>
              {axisConfigs.map((cfg) => (
                <tr key={cfg.axis} className="group">
                  <td className={TD_CLASS}><strong className="font-mono text-ink">{cfg.axis} ({cfg.unit})</strong></td>
                  <td className={TD_CLASS}>
                    <input type="number" className="w-[70px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums" value={cfg.travelMin} onChange={(e) => updateAxisField(cfg.axis, { travelMin: Number(e.target.value) })} />
                  </td>
                  <td className={TD_CLASS}>
                    <input type="number" className="w-[70px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums" value={cfg.travelMax} onChange={(e) => updateAxisField(cfg.axis, { travelMax: Number(e.target.value) })} />
                  </td>
                  <td className={TD_CLASS}>
                    <input type="number" className="w-[70px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums" value={cfg.maxVelocity} onChange={(e) => updateAxisField(cfg.axis, { maxVelocity: Number(e.target.value) })} />
                  </td>
                  <td className={TD_CLASS}>
                    <input type="number" step={0.001} className="w-[76px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums" value={cfg.followingErrorLimit} onChange={(e) => updateAxisField(cfg.axis, { followingErrorLimit: Number(e.target.value) })} />
                  </td>
                  <td className={TD_CLASS}>
                    <input type="number" step={0.0005} className="w-[76px] rounded-[5px] border border-line-strong bg-surface px-2 py-1 font-mono text-[12.5px] text-ink tabular-nums" value={cfg.backlashCompMm} onChange={(e) => updateAxisField(cfg.axis, { backlashCompMm: Number(e.target.value) })} />
                  </td>
                  <td className={`${TD_CLASS} font-mono text-[12px]`}>{cfg.encoderType} ({cfg.encoderResolutionUm} µm)</td>
                  <td className={TD_CLASS}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onAction(() => window.zyvora.saveAxisConfiguration(cfg), `Saved ${cfg.axis} axis configuration.`)}
                      className="cursor-pointer rounded-[5px] border border-brand/30 bg-brand-soft px-2.5 py-1 text-[12px] font-medium text-brand hover:not-disabled:bg-brand/15"
                    >
                      Save
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Independent safety checklist (IEC 60204-1 / ISO 13849-1)" subtitle="Safety circuits must operate independently of Electron & Windows" />
          <div className="flex flex-col gap-2.5">
            {snapshot.safetyChecklist.map((item) => (
              <div key={item.id} className="rounded-[6px] border border-line bg-surface-subtle p-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 text-[13px] font-semibold text-ink">
                    <input
                      type="checkbox"
                      checked={item.verifiedByEngineering}
                      onChange={(e) =>
                        void onAction(
                          () => window.zyvora.updateSafetyChecklistItem(item.id, e.target.checked, item.notes),
                          `Updated safety item ${item.title}.`,
                        )
                      }
                    />
                    <span>{item.title}</span>
                  </label>
                  <StatusBadge label={item.standard} tone={item.verifiedByEngineering ? 'success' : 'warning'} />
                </div>
                <p className="mt-1.5 mb-0 text-[12px] text-muted">{item.requirement}</p>
              </div>
            ))}
          </div>
          <SetupNote text="Software checklists document engineering sign-off only and never replace physical safety relays or STO hardware." />
        </div>

        <div className={`${PANEL_CLASS} flex flex-col justify-between p-5`}>
          <div>
            <PanelHeading title="Development roadmap & database operations" subtitle="7-stage commissioning tracker, integrity verification & backup/restore" />
            <div className="mb-4 flex flex-col gap-2">
              {snapshot.roadmap.map((stage) => (
                <div key={stage.stage} className="flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle py-2 text-[12.5px] last:border-b-0">
                  <div className="min-w-0 flex-1 basis-[220px]">
                    <strong className="text-ink">{stage.stage}. {stage.title}</strong>
                    <div className="text-[12px] text-muted">{stage.description}</div>
                  </div>
                  <StatusBadge
                    label={stage.status}
                    tone={stage.status === 'Complete in simulation' ? 'success' : stage.status === 'Ready for hardware rig' ? 'warning' : 'neutral'}
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-line-subtle pt-4">
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void onAction(async () => {
                  const res = await window.zyvora.runIntegrityCheck();
                  return `SQLite PRAGMA integrity_check: ${res.details}`;
                }, 'Integrity check passed.')
              }
            >
              <Database size={14} strokeWidth={1.65} /> Check DB integrity
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void onAction(() => window.zyvora.backupWorkspace(), 'Workspace backup saved.')}
            >
              <Download size={14} strokeWidth={1.65} /> Backup workspace
            </Button>
            <Button
              variant="secondary"
              disabled={busy || snapshot.machine.state === 'RUNNING'}
              onClick={() => void onAction(() => window.zyvora.restoreWorkspace(), 'Workspace backup restored.')}
            >
              <Upload size={14} strokeWidth={1.65} /> Restore backup
            </Button>
            <div className="ml-auto">
              <Button
                variant="danger"
                disabled={busy || snapshot.machine.state === 'RUNNING'}
                onClick={() => {
                  if (
                    window.confirm(
                      'Clear all sample/demo jobs, diamonds, recipes, programs, runs, inspections, calibrations and events? Your hardware devices, ports, axis limits and safety checklist will be kept.',
                    )
                  ) {
                    void onAction(() => window.zyvora.clearSampleData(), 'Sample workspace records cleared.');
                  }
                }}
              >
                <RotateCcw size={14} strokeWidth={1.65} /> Clear sample data
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className={`${PANEL_CLASS} flex items-center gap-3.5 p-4`}>
        <div className="grid h-9 w-9 shrink-0 place-items-center rounded-[6px] border border-line bg-surface-subtle text-brand">
          <Command size={18} strokeWidth={1.65} />
        </div>
        <div className="flex-1">
          <strong className="text-[13.5px] font-semibold text-ink">Replaceable hardware communication architecture</strong>
          <p className="mt-0.5 mb-0 text-[12.5px] leading-[1.5] text-muted">
            All motion adapters implement the unified MotionController contract behind HardwareGateway, isolating React &amp; SQLite from future vendor controller swaps.
          </p>
        </div>
        <CheckCircle2 size={18} strokeWidth={1.65} className="shrink-0 text-ok" />
      </div>
    </>
  );
}
