import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  CircleHelp,
  Command,
  Database,
  Download,
  FileBarChart2,
  FileCheck2,
  Gem,
  HardDrive,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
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
  EYEBROW_CLASS,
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
        icon={<ShieldAlert size={18} />}
        title="Application acknowledgement does not reset machine faults"
        message="Safety and controller faults must be cleared only through the engineered physical reset and recovery checklist."
      />
      <div className={`${PANEL_CLASS} overflow-hidden`}>
        <TableToolbar title="Event & alarm center" subtitle={`${unacknowledged} unacknowledged · latest ${events.length} events`}>
          <SearchBox value={search} onChange={onSearch} placeholder="Search events..." />
        </TableToolbar>

        <div className="flex flex-wrap gap-1.5 border-b border-[#eff1f5] px-4 pb-3">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`cursor-pointer rounded-[5px] border px-2.5 py-1 text-[8px] font-semibold ${
                category === cat
                  ? 'border-[#4968b6] bg-[#eef2fc] text-[#3554a1]'
                  : 'border-[#e4e8f0] bg-white text-[#6d7a8f] hover:bg-[#f6f8fb]'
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
      <section className="mb-[14px] flex flex-wrap items-center gap-[17px] rounded-[10px] border border-[#e7ebf3] bg-[linear-gradient(112deg,#fff,#f2f5fc)] p-4 shadow-card md:flex-nowrap md:p-[22px]">
        <div className="grid h-[51px] w-[51px] shrink-0 place-items-center rounded-[12px] border border-[#e5ebf6] bg-[#edf2fb] text-[#5772b2]">
          <FileBarChart2 size={24} />
        </div>
        <div className="flex-1">
          <span className={EYEBROW_CLASS}>PDF & LOCAL DATA REPORTS</span>
          <h2 className="mt-[6px] mb-[5px] text-[16px] font-bold text-[#35435a]">Generate printable PDF & JSON production reports.</h2>
          <p className="m-0 max-w-[560px] text-[9px] leading-[1.6] text-[#8591a3]">
            Export formatted A4 PDF certificates for Production Summary, Job Sheets (with diamond specs & measurements), and Calibration Metrology, or export a full JSON workspace snapshot.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            disabled={busy}
            onClick={() => void onAction(() => window.zyvora.exportPdfReport({ kind: 'production' }), 'Production Summary PDF exported.')}
          >
            <Download size={15} /> Production Summary PDF
          </Button>
          <Button variant="secondary" disabled={busy} onClick={onExportJson}>
            <Download size={15} /> JSON Snapshot
          </Button>
        </div>
      </section>

      <section className="mb-[14px] grid grid-cols-1 gap-[13px] md:grid-cols-2">
        <div className={`${PANEL_CLASS} p-4`}>
          <PanelHeading title="Production Job Sheet PDF" subtitle="Includes work order, diamond geometry, execution runs & vision measurements" />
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
              <Download size={14} /> Export Job PDF
            </Button>
          </div>
        </div>

        <div className={`${PANEL_CLASS} p-4`}>
          <PanelHeading title="Axis Calibration & Metrology PDF" subtitle="Includes ±5 µm accuracy probe results, repeatability & backlash values" />
          <div className="flex items-center justify-between gap-3">
            <span className="text-[9px] text-[#7a879b]">
              {snapshot.calibrations.length} axis calibration certificate(s) · Target ±{snapshot.profile.positioningTargetUm} µm
            </span>
            <Button
              disabled={busy}
              onClick={() =>
                void onAction(() => window.zyvora.exportPdfReport({ kind: 'calibration' }), 'Calibration PDF exported.')
              }
            >
              <Download size={14} /> Export Calibration PDF
            </Button>
          </div>
        </div>
      </section>

      <section className="mb-[14px] grid grid-cols-1 gap-[13px] md:grid-cols-3">
        <InfoCard icon={<HardDrive size={19} />} title="Local-first SQLite storage" text="All jobs, diamonds, recipes, programs, calibrations and audit trails persist offline in local SQLite." />
        <InfoCard icon={<FileCheck2 size={19} />} title="Traceable PDF reports" text="PDF generation embeds timestamps, operator identity, machine profile and simulation/hardware mode." />
        <InfoCard icon={<ShieldAlert size={19} />} title="Backup & restore in Settings" text="Use Settings -> Database Backup & Integrity to verify PRAGMA integrity_check and save backups." />
      </section>

      <Callout
        tone="blue"
        icon={<CircleHelp size={17} />}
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
      <div className={`${PANEL_CLASS} mb-[14px] p-[17px]`}>
        <div className="flex flex-wrap items-center gap-3 border-b border-[#eff1f5] pb-[15px]">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-[#f0f3fa] text-[#6a7fb8]">
            <Gem size={22} />
          </div>
          <div className="flex-1">
            <span className={EYEBROW_CLASS}>OPERATOR ROLE & ACTIVE PROFILE</span>
            <h2 className="mt-1 mb-[3px] text-[13px] font-bold text-[#3d4b62]">
              {snapshot.profile.machineModel} · Active Operator: {snapshot.profile.activeOperator}
            </h2>
            <p className="m-0 text-[8px] text-[#929dae]">Role-separated authoring & approval · Local SQLite · Offline-first</p>
          </div>
          <StatusBadge label={snapshot.safetyChecklist.every((s) => s.verifiedByEngineering) ? 'CHECKLIST VERIFIED' : 'NOT COMMISSIONED'} tone={snapshot.safetyChecklist.every((s) => s.verifiedByEngineering) ? 'success' : 'warning'} />
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Active Operator Name</span>
            <input
              className={INPUT_CLASS}
              value={profile.activeOperator}
              onChange={(e) => setProfile({ ...profile, activeOperator: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Active Role (Separation of Duties)</span>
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
              Apply Operator / Role
            </Button>
          </div>
        </div>
      </div>

      <div className={`${PANEL_CLASS} mb-[14px] p-[17px]`}>
        <PanelHeading
          title="Machine Discovery & Hardware Specification (§7 of specification)"
          subtitle="Capture build type, diamond type, processes, axes (X/Y/Z or +A), hardware & automation level"
        />
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Machine Build Type</span>
            <select
              className={INPUT_CLASS}
              value={profile.buildType}
              onChange={(e) => setProfile({ ...profile, buildType: e.target.value as MachineDiscoveryProfile['buildType'] })}
            >
              <option>New diamond-cutting machine</option>
              <option>Existing machine retrofit</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Machine Model / ID</span>
            <input
              className={INPUT_CLASS}
              value={profile.machineModel}
              onChange={(e) => setProfile({ ...profile, machineModel: e.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Diamond Material</span>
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
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Automation Level</span>
            <select
              className={INPUT_CLASS}
              value={profile.automationLevel}
              onChange={(e) => setProfile({ ...profile, automationLevel: e.target.value as MachineDiscoveryProfile['automationLevel'] })}
            >
              <option>Fully automatic cutting & polishing</option>
              <option>Operator-assisted automation</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Positioning Target (±µm)</span>
            <input
              type="number"
              className={INPUT_CLASS}
              value={profile.positioningTargetUm}
              onChange={(e) => setProfile({ ...profile, positioningTargetUm: Number(e.target.value) })}
            />
          </label>
          <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
            <span>Default Controller Adapter</span>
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

        <div className="mt-3 flex flex-wrap items-center gap-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[8px] font-bold text-[#69768a] uppercase">Processes:</span>
            {PROCESS_OPTIONS.map((proc) => (
              <label key={proc} className="flex items-center gap-1 text-[8.5px] text-[#4e5c73]">
                <input
                  type="checkbox"
                  checked={profile.cuttingProcesses.includes(proc)}
                  onChange={() => toggleProcess(proc)}
                />
                <span>{proc}</span>
              </label>
            ))}
          </div>
          <label className="flex items-center gap-1.5 text-[8.5px] font-semibold text-[#4968b6]">
            <input
              type="checkbox"
              checked={profile.rotaryAxisEnabled}
              onChange={(e) => setProfile({ ...profile, rotaryAxisEnabled: e.target.checked })}
            />
            <span>Enable Rotary Indexing Axis (A)</span>
          </label>
        </div>

        <label className="mt-3 flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
          <span>Motors, Drives, Encoders & Controller Notes</span>
          <input
            className={INPUT_CLASS}
            value={profile.hardwareSummary}
            onChange={(e) => setProfile({ ...profile, hardwareSummary: e.target.value })}
          />
        </label>

        <div className="mt-3 flex justify-end">
          <Button disabled={busy} onClick={() => void onAction(() => window.zyvora.updateDiscoveryProfile(profile), 'Saved machine discovery profile.')}>
            Save Machine Profile
          </Button>
        </div>
      </div>

      <div className={`${PANEL_CLASS} mb-[14px] overflow-hidden p-[17px]`}>
        <PanelHeading title="Axis limits, encoder & backlash configuration" subtitle="Per-axis software envelope, following-error tolerance & encoder resolution" />
        <div className="overflow-x-auto rounded-[6px] border border-[#edf0f5]">
          <table className="w-full min-w-[740px] border-collapse text-left">
            <thead>
              <tr>
                <th className={TH_CLASS}>AXIS</th>
                <th className={TH_CLASS}>MIN</th>
                <th className={TH_CLASS}>MAX</th>
                <th className={TH_CLASS}>MAX VEL</th>
                <th className={TH_CLASS}>ERR LIMIT</th>
                <th className={TH_CLASS}>BACKLASH COMP</th>
                <th className={TH_CLASS}>ENCODER</th>
                <th className={TH_CLASS}>SAVE</th>
              </tr>
            </thead>
            <tbody>
              {axisConfigs.map((cfg) => (
                <tr key={cfg.axis} className="group">
                  <td className={TD_CLASS}><strong>{cfg.axis} ({cfg.unit})</strong></td>
                  <td className={TD_CLASS}>
                    <input type="number" className="w-[58px] rounded border border-[#e3e8ef] px-1.5 py-1 text-[8.5px]" value={cfg.travelMin} onChange={(e) => updateAxisField(cfg.axis, { travelMin: Number(e.target.value) })} />
                  </td>
                  <td className={TD_CLASS}>
                    <input type="number" className="w-[58px] rounded border border-[#e3e8ef] px-1.5 py-1 text-[8.5px]" value={cfg.travelMax} onChange={(e) => updateAxisField(cfg.axis, { travelMax: Number(e.target.value) })} />
                  </td>
                  <td className={TD_CLASS}>
                    <input type="number" className="w-[58px] rounded border border-[#e3e8ef] px-1.5 py-1 text-[8.5px]" value={cfg.maxVelocity} onChange={(e) => updateAxisField(cfg.axis, { maxVelocity: Number(e.target.value) })} />
                  </td>
                  <td className={TD_CLASS}>
                    <input type="number" step={0.001} className="w-[62px] rounded border border-[#e3e8ef] px-1.5 py-1 text-[8.5px]" value={cfg.followingErrorLimit} onChange={(e) => updateAxisField(cfg.axis, { followingErrorLimit: Number(e.target.value) })} />
                  </td>
                  <td className={TD_CLASS}>
                    <input type="number" step={0.0005} className="w-[62px] rounded border border-[#e3e8ef] px-1.5 py-1 text-[8.5px]" value={cfg.backlashCompMm} onChange={(e) => updateAxisField(cfg.axis, { backlashCompMm: Number(e.target.value) })} />
                  </td>
                  <td className={TD_CLASS}>{cfg.encoderType} ({cfg.encoderResolutionUm} µm)</td>
                  <td className={TD_CLASS}>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onAction(() => window.zyvora.saveAxisConfiguration(cfg), `Saved ${cfg.axis} axis configuration.`)}
                      className="cursor-pointer rounded border border-[#dce6f6] bg-[#f4f7fd] px-2 py-1 text-[8px] font-semibold text-[#4968b6]"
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

      <section className="mb-[14px] grid grid-cols-1 gap-[14px] lg:grid-cols-2">
        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading title="Independent safety checklist (IEC 60204-1 / ISO 13849-1)" subtitle="Safety circuits must operate independently of Electron & Windows" />
          <div className="flex flex-col gap-2">
            {snapshot.safetyChecklist.map((item) => (
              <div key={item.id} className="rounded-[6px] border border-[#edf0f5] bg-[#fafbfd] p-2.5 text-[8.5px]">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex cursor-pointer items-center gap-2 font-bold text-[#35435a]">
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
                <p className="mt-1 mb-0 text-[8px] text-[#7a879b]">{item.requirement}</p>
              </div>
            ))}
          </div>
          <SetupNote text="Software checklists document engineering sign-off only and never replace physical safety relays or STO hardware." />
        </div>

        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading title="Development Roadmap & Database Operations (§6)" subtitle="7-stage commissioning tracker, integrity verification & backup/restore" />
          <div className="mb-4 flex flex-col gap-1.5">
            {snapshot.roadmap.map((stage) => (
              <div key={stage.stage} className="flex items-center justify-between gap-2 border-b border-[#f0f2f6] py-1.5 text-[8.5px] last:border-b-0">
                <div>
                  <strong className="text-[#35435a]">{stage.stage}. {stage.title}</strong>
                  <div className="text-[7.5px] text-[#8d99a9]">{stage.description}</div>
                </div>
                <StatusBadge
                  label={stage.status}
                  tone={stage.status === 'Complete in simulation' ? 'success' : stage.status === 'Ready for hardware rig' ? 'warning' : 'neutral'}
                />
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2 border-t border-[#eff1f5] pt-3">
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
              <Database size={14} /> Check DB Integrity
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() => void onAction(() => window.zyvora.backupWorkspace(), 'Workspace backup saved.')}
            >
              <Download size={14} /> Backup Workspace
            </Button>
            <Button
              variant="secondary"
              disabled={busy || snapshot.machine.state === 'RUNNING'}
              onClick={() => void onAction(() => window.zyvora.restoreWorkspace(), 'Workspace backup restored.')}
            >
              <Upload size={14} /> Restore Backup
            </Button>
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
              <RotateCcw size={14} /> Clear Sample Data
            </Button>
          </div>
        </div>
      </section>

      <div className={`${PANEL_CLASS} flex items-start gap-3 p-[15px]`}>
        <div className="grid h-[31px] w-[31px] shrink-0 place-items-center rounded-lg bg-[#f0f3fa] text-[#6f82b4]">
          <Command size={18} />
        </div>
        <div className="flex-1">
          <strong className="text-[10px] text-[#536179]">Replaceable Hardware Communication Architecture</strong>
          <p className="mt-1 mb-0 text-[8px] leading-[1.55] text-[#8d99a9]">
            All motion adapters implement the unified MotionController contract behind HardwareGateway, isolating React & SQLite from future vendor controller swaps.
          </p>
        </div>
        <CheckCircle2 size={16} className="text-[#388368]" />
        <RotateCcw size={15} className="hidden" />
        <ShieldCheck size={15} className="hidden" />
      </div>
    </>
  );
}
