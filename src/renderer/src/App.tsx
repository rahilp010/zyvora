import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity, AlarmClock, AlertCircle, ArrowDownRight, ArrowUpRight, Axis3D, Bell, Boxes,
  Check, CheckCircle2, ChevronDown, ChevronRight, CircleHelp, ClipboardCheck,
  Command, Download, Ellipsis, FileBarChart2, FileCheck2, Gem, HardDrive,
  Home, LayoutDashboard, Menu, Plus, Search, Settings2, ShieldAlert,
  Sparkles, Target, Wifi, WifiOff, X, Zap,
} from 'lucide-react';
import type {
  AxisStatus, CalibrationRecord, DashboardSnapshot, DiamondRecord, Job, JobStatus,
  MachineEvent, MachineState,
} from '../../shared/contracts';

type PageId = 'dashboard' | 'machine' | 'jobs' | 'diamonds' | 'calibration' | 'alarms' | 'reports' | 'settings';
type DialogId = 'job' | 'diamond' | 'calibration' | null;

const navigation: { id: PageId; label: string; icon: typeof Home; group: string }[] = [
  { id: 'dashboard', label: 'Overview', icon: LayoutDashboard, group: 'WORKSPACE' },
  { id: 'machine', label: 'Machine control', icon: Axis3D, group: 'WORKSPACE' },
  { id: 'jobs', label: 'Production jobs', icon: Boxes, group: 'PRODUCTION' },
  { id: 'diamonds', label: 'Diamond records', icon: Gem, group: 'PRODUCTION' },
  { id: 'calibration', label: 'Calibration', icon: Target, group: 'QUALITY' },
  { id: 'alarms', label: 'Events & alarms', icon: Bell, group: 'QUALITY' },
  { id: 'reports', label: 'Reports', icon: FileBarChart2, group: 'SYSTEM' },
  { id: 'settings', label: 'Settings', icon: Settings2, group: 'SYSTEM' },
];

const pageTitles: Record<PageId, { title: string; subtitle: string }> = {
  dashboard: { title: 'Machine overview', subtitle: 'A clear view of your shop floor, jobs and system health.' },
  machine: { title: 'Machine control', subtitle: 'Inspect axis feedback and explore setup workflows in simulation.' },
  jobs: { title: 'Production jobs', subtitle: 'Organize diamond work orders and review their current status.' },
  diamonds: { title: 'Diamond records', subtitle: 'Maintain traceable stone records and geometry review status.' },
  calibration: { title: 'Calibration', subtitle: 'Track measurement records and upcoming calibration work.' },
  alarms: { title: 'Events & alarms', subtitle: 'Review system events and acknowledge items for follow-up.' },
  reports: { title: 'Reports', subtitle: 'Export a local activity snapshot for review and record keeping.' },
  settings: { title: 'System settings', subtitle: 'Review the active profile and commissioning prerequisites.' },
};

const formatNumber = (value: number | null, digits = 3) =>
  value === null ? '—' : value.toFixed(digits);

function formatTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function getStateLabel(state: MachineState) {
  const labels: Record<MachineState, string> = {
    OFFLINE: 'Offline', CONNECTING: 'Connecting', CONNECTED_NOT_REFERENCED: 'Not referenced',
    REFERENCING: 'Referencing', READY: 'Ready · simulation', RUNNING: 'Running',
    HELD: 'Held', FAULT: 'Fault', SAFETY_STOP: 'Safety stop', COMMUNICATION_LOST: 'Connection lost',
  };
  return labels[state];
}

function getStateTone(state: MachineState) {
  if (state === 'READY') return 'success';
  if (state === 'FAULT' || state === 'SAFETY_STOP' || state === 'COMMUNICATION_LOST') return 'danger';
  if (state === 'CONNECTED_NOT_REFERENCED' || state === 'REFERENCING') return 'warning';
  return 'neutral';
}

function App() {
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [page, setPage] = useState<PageId>('dashboard');
  const [dialog, setDialog] = useState<DialogId>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const current = await window.zyvora.getSnapshot();
      setSnapshot(current);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Unable to load local machine data.');
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2500);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const runAction = useCallback(async (action: () => Promise<unknown>, successMessage: string): Promise<boolean> => {
    setBusy(true);
    setError('');
    try {
      const result = await action();
      await refresh();
      setNotice(typeof result === 'string' ? result : successMessage);
      window.setTimeout(() => setNotice(''), 3500);
      return true;
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The requested action could not be completed.');
      return false;
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  const activePage = pageTitles[page];
  const openPage = (nextPage: PageId) => {
    setPage(nextPage);
    setMobileNavOpen(false);
    setSearch('');
  };

  const handleCreateJob = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const saved = await runAction(() => window.zyvora.createJob({
      jobNumber: value(form, 'jobNumber'),
      customerReference: value(form, 'customerReference'),
      shape: value(form, 'shape'),
      operation: value(form, 'operation') as Job['operation'],
      priority: value(form, 'priority') as Job['priority'],
      assignedOperator: value(form, 'assignedOperator'),
    }), 'Job added to the local queue.');
    if (saved) setDialog(null);
  };

  const handleCreateDiamond = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const caratInput = value(form, 'carat');
    const saved = await runAction(() => window.zyvora.createDiamond({
      internalReference: value(form, 'internalReference'),
      shape: value(form, 'shape'),
      materialType: value(form, 'materialType'),
      carat: caratInput ? Number(caratInput) : null,
      notes: value(form, 'notes'),
    }), 'Diamond record created as a draft.');
    if (saved) setDialog(null);
  };

  const handleCreateCalibration = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const saved = await runAction(() => window.zyvora.createCalibration({
      axisName: value(form, 'axisName'),
      method: value(form, 'method'),
      instrumentReference: value(form, 'instrumentReference'),
      performedBy: value(form, 'performedBy'),
      dueAt: new Date(value(form, 'dueAt')).toISOString(),
      note: value(form, 'note'),
    }), 'Calibration record saved.');
    if (saved) setDialog(null);
  };

  const renderPage = () => {
    if (!snapshot) return <LoadingState />;
    switch (page) {
      case 'dashboard':
        return <DashboardPage snapshot={snapshot} onNavigate={openPage} onAcknowledge={(id) => void runAction(() => window.zyvora.acknowledgeEvent(id), 'Event acknowledged.')} />;
      case 'machine':
        return <MachinePage snapshot={snapshot} busy={busy} onAction={runAction} />;
      case 'jobs':
        return <JobsPage jobs={snapshot.jobs} search={search} onSearch={setSearch} onCreate={() => setDialog('job')} onAction={runAction} />;
      case 'diamonds':
        return <DiamondsPage diamonds={snapshot.diamonds} search={search} onSearch={setSearch} onCreate={() => setDialog('diamond')} />;
      case 'calibration':
        return <CalibrationPage calibrations={snapshot.calibrations} onCreate={() => setDialog('calibration')} />;
      case 'alarms':
        return <AlarmsPage events={snapshot.events} search={search} onSearch={setSearch} onAcknowledge={(id) => void runAction(() => window.zyvora.acknowledgeEvent(id), 'Event acknowledged.')} />;
      case 'reports':
        return <ReportsPage onExport={() => void runAction(() => window.zyvora.exportReport(), 'Report export complete.')} />;
      case 'settings':
        return <SettingsPage />;
    }
  };

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNavOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><Gem size={20} strokeWidth={2.2} /></div>
          <div><span className="brand-name">ZYVORA</span><span className="brand-caption">MACHINE PLATFORM</span></div>
          <button className="icon-button mobile-close" aria-label="Close navigation" onClick={() => setMobileNavOpen(false)}><X size={18} /></button>
        </div>
        <div className="profile-switcher">
          <div className="profile-avatar">Z</div>
          <div className="profile-copy"><strong>Diamond cell</strong><span>Local workstation</span></div>
          <ChevronDown size={15} className="muted-icon" />
        </div>
        <nav className="side-nav" aria-label="Main navigation">
          {['WORKSPACE', 'PRODUCTION', 'QUALITY', 'SYSTEM'].map((group) => (
            <div className="nav-group" key={group}>
              <span className="nav-group-label">{group}</span>
              {navigation.filter((item) => item.group === group).map(({ id, label, icon: Icon }) => (
                <button key={id} className={`nav-item ${page === id ? 'nav-item-active' : ''}`} onClick={() => openPage(id)}>
                  <Icon size={17} strokeWidth={1.9} /><span>{label}</span>
                  {id === 'alarms' && snapshot?.events.some((item) => !item.acknowledgedAt && item.severity !== 'Info') && <i className="nav-unread" />}
                </button>
              ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="help-card">
            <div className="help-icon"><CircleHelp size={17} /></div>
            <strong>Commissioning mode</strong>
            <p>This workspace is isolated from physical machine control.</p>
            <button onClick={() => openPage('settings')}>View prerequisites <ChevronRight size={14} /></button>
          </div>
          <div className="user-card">
            <div className="user-avatar">AM</div>
            <div className="profile-copy"><strong>A. Morgan</strong><span>Demo operator</span></div>
            <Ellipsis size={18} className="muted-icon" />
          </div>
        </div>
      </aside>
      {mobileNavOpen && <button className="mobile-backdrop" aria-label="Close navigation overlay" onClick={() => setMobileNavOpen(false)} />}
      <main className="main-area">
        <header className="topbar">
          <div className="topbar-left">
            <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNavOpen(true)}><Menu size={19} /></button>
            <div className="breadcrumb"><span>ZYVORA</span><ChevronRight size={14} /><strong>{activePage.title}</strong></div>
          </div>
          <div className="topbar-actions">
            <div className="simulation-pill"><span className="pulse-dot" /> SIMULATION</div>
            <button className="icon-button notification-button" aria-label="View events" onClick={() => openPage('alarms')}>
              <Bell size={18} />
              {snapshot?.events.some((event) => !event.acknowledgedAt && event.severity === 'Warning') && <i />}
            </button>
            <div className="topbar-divider" />
            <span className="today-date">{new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
          </div>
        </header>
        <div className="page-scroll">
          <div className="page-heading">
            <div><div className="eyebrow">MACHINE WORKSPACE <span>•</span> LOCAL</div><h1>{activePage.title}</h1><p>{activePage.subtitle}</p></div>
            {page === 'calibration' && <button className="button button-primary" onClick={() => setDialog('calibration')}><Plus size={16} /> Add record</button>}
          </div>
          {error && <div className="notice notice-error" role="alert"><AlertCircle size={17} /><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={15} /></button></div>}
          {notice && <div className="notice notice-success" role="status"><CheckCircle2 size={17} /><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={15} /></button></div>}
          {renderPage()}
          <footer className="page-footer"><span>ZYVORA • Local machine workspace</span><span>Application foundation v0.1.0</span></footer>
        </div>
      </main>
      {dialog && (
        <Modal title={dialog === 'job' ? 'Create production job' : dialog === 'diamond' ? 'Add diamond record' : 'Add calibration record'} onClose={() => setDialog(null)}>
          {dialog === 'job' && <form className="form-grid" onSubmit={(event) => void handleCreateJob(event)}>
            <Field label="Job number"><input name="jobNumber" required maxLength={40} placeholder="e.g. JOB-2410" autoFocus /></Field>
            <Field label="Customer reference"><input name="customerReference" maxLength={120} placeholder="Customer / work order" /></Field>
            <Field label="Shape"><select name="shape"><option>Round brilliant</option><option>Oval</option><option>Princess</option><option>Cushion</option><option>Other / unclassified</option></select></Field>
            <Field label="Operation"><select name="operation"><option>Cutting</option><option>Polishing</option><option>Inspection</option></select></Field>
            <Field label="Priority"><select name="priority"><option>Normal</option><option>High</option></select></Field>
            <Field label="Assigned operator"><input name="assignedOperator" required maxLength={80} defaultValue="A. Morgan" /></Field>
            <div className="form-note"><ShieldAlert size={16} /> Adding a job records workflow metadata only. It does not start machine motion.</div>
            <FormActions onCancel={() => setDialog(null)} busy={busy} />
          </form>}
          {dialog === 'diamond' && <form className="form-grid" onSubmit={(event) => void handleCreateDiamond(event)}>
            <Field label="Internal reference"><input name="internalReference" required maxLength={40} placeholder="e.g. DIA-2026-043" autoFocus /></Field>
            <Field label="Shape"><select name="shape"><option>Round brilliant</option><option>Oval</option><option>Princess</option><option>Cushion</option><option>Emerald</option><option>Other / unclassified</option></select></Field>
            <Field label="Material type"><input name="materialType" required maxLength={80} defaultValue="Unspecified" /></Field>
            <Field label="Carat (optional)"><input name="carat" type="number" step="0.001" min="0.001" max="100" placeholder="Not measured" /></Field>
            <Field label="Notes" wide><textarea name="notes" rows={3} maxLength={1000} placeholder="Measurement provenance, review notes..." /></Field>
            <div className="form-note"><ShieldAlert size={16} /> New records start as drafts and are not approved for production use.</div>
            <FormActions onCancel={() => setDialog(null)} busy={busy} />
          </form>}
          {dialog === 'calibration' && <form className="form-grid" onSubmit={(event) => void handleCreateCalibration(event)}>
            <Field label="Axis"><select name="axisName"><option>X</option><option>Y</option><option>Z</option></select></Field>
            <Field label="Method"><input name="method" required maxLength={120} placeholder="Documented measurement method" autoFocus /></Field>
            <Field label="Instrument / certificate"><input name="instrumentReference" required maxLength={120} placeholder="Instrument ID and certificate" /></Field>
            <Field label="Performed by"><input name="performedBy" required maxLength={80} defaultValue="A. Morgan" /></Field>
            <Field label="Next due date"><input name="dueAt" type="date" required min={new Date().toISOString().slice(0, 10)} defaultValue={new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)} /></Field>
            <Field label="Notes" wide><textarea name="note" rows={3} maxLength={1000} placeholder="Record the method and result reference; do not enter unverified compensation." /></Field>
            <div className="form-note"><ShieldAlert size={16} /> This is a traceability record, not a calibration measurement or compensation table.</div>
            <FormActions onCancel={() => setDialog(null)} busy={busy} />
          </form>}
        </Modal>
      )}
    </div>
  );
}

function DashboardPage({ snapshot, onNavigate, onAcknowledge }: {
  snapshot: DashboardSnapshot; onNavigate: (page: PageId) => void; onAcknowledge: (id: string) => void;
}) {
  const activeJobs = snapshot.jobs.filter((job) => job.status !== 'Complete');
  const openEvents = snapshot.events.filter((event) => !event.acknowledgedAt);
  const completedJobs = snapshot.jobs.filter((job) => job.status === 'Complete').length;
  const machineTone = getStateTone(snapshot.machine.state);
  return (
    <>
      <section className={`machine-hero tone-${machineTone}`}>
        <div className="hero-main">
          <div className="hero-status-icon"><Activity size={21} /></div>
          <div className="hero-copy"><span className="hero-kicker">MACHINE STATE</span><strong>{getStateLabel(snapshot.machine.state)}</strong><span>{snapshot.machine.connected ? 'Virtual controller connected · no physical machine' : 'No controller connected · simulation is available'}</span></div>
        </div>
        <div className="hero-metadata">
          <div><span>CONTROLLER</span><strong>{snapshot.machine.controllerName}</strong></div>
          <div><span>FIRMWARE</span><strong>{snapshot.machine.firmwareVersion}</strong></div>
          <div><span>SAFETY INPUT</span><strong className="text-warning">Unknown · not connected</strong></div>
        </div>
        <div className="hero-link"><button onClick={() => onNavigate('machine')}>Open machine control <ArrowUpRight size={15} /></button></div>
      </section>

      <section className="metric-grid" aria-label="Workspace summary">
        <MetricCard label="Open jobs" value={activeJobs.length.toString().padStart(2, '0')} detail="Across all operations" icon={<ClipboardCheck size={18} />} tone="blue" trend="Local queue" />
        <MetricCard label="Diamonds tracked" value={snapshot.diamonds.length.toString().padStart(2, '0')} detail="Versioned records" icon={<Gem size={18} />} tone="purple" trend="Traceable" />
        <MetricCard label="Events to review" value={openEvents.length.toString().padStart(2, '0')} detail="Acknowledgement required" icon={<Bell size={18} />} tone={openEvents.some((event) => event.severity === 'Warning') ? 'amber' : 'green'} trend="View activity" onClick={() => onNavigate('alarms')} />
        <MetricCard label="Completed jobs" value={completedJobs.toString().padStart(2, '0')} detail="Workflow records" icon={<CheckCircle2 size={18} />} tone="green" trend="This workspace" />
      </section>

      <section className="dashboard-grid">
        <div className="panel axis-panel">
          <PanelHeading title="Live axis feedback" subtitle="Controller-reported positions" action="Axis controls" onAction={() => onNavigate('machine')} />
          <div className="axis-list">
            {snapshot.axes.map((axis) => <AxisSummary key={axis.axis} axis={axis} />)}
          </div>
          <div className="panel-footnote"><span className="footnote-dot" /> Data quality is displayed per axis · values are simulated</div>
        </div>
        <div className="panel production-panel">
          <PanelHeading title="Production queue" subtitle="Latest active work orders" action="All jobs" onAction={() => onNavigate('jobs')} />
          <div className="queue-list">
            {activeJobs.slice(0, 3).map((job) => <QueueJob key={job.id} job={job} />)}
            {activeJobs.length === 0 && <EmptyState title="Queue is clear" message="Create a job to begin organizing work." />}
          </div>
          <button className="panel-bottom-link" onClick={() => onNavigate('jobs')}>View production jobs <ChevronRight size={15} /></button>
        </div>
        <div className="panel trend-panel">
          <PanelHeading title="Activity pulse" subtitle="Sampled workspace activity" action="Last 7 days" />
          <div className="trend-summary"><div><strong>07</strong><span>days observed</span></div><div className="trend-change"><ArrowUpRight size={14} /> Demo data</div></div>
          <ActivityChart />
          <div className="chart-labels"><span>MON</span><span>TUE</span><span>WED</span><span>THU</span><span>FRI</span><span>SAT</span><span>SUN</span></div>
        </div>
        <div className="panel events-panel">
          <PanelHeading title="Recent events" subtitle="Latest system activity" action="Event center" onAction={() => onNavigate('alarms')} />
          <div className="event-list compact-event-list">
            {snapshot.events.slice(0, 4).map((event) => <EventRow key={event.id} event={event} onAcknowledge={onAcknowledge} compact />)}
          </div>
        </div>
      </section>
    </>
  );
}

function MachinePage({ snapshot, busy, onAction }: {
  snapshot: DashboardSnapshot; busy: boolean; onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const [increment, setIncrement] = useState(0.1);
  const connected = snapshot.machine.connected;
  return (
    <>
      <div className="callout callout-blue"><Sparkles size={18} /><div><strong>Simulation environment</strong><span>All controls below operate a virtual controller only. This build cannot connect to, move or stop physical equipment.</span></div><span className="simulation-pill">VIRTUAL</span></div>
      <section className="machine-control-grid">
        <div className="panel connection-panel">
          <PanelHeading title="Controller connection" subtitle="Simulation adapter · read and write test state" />
          <div className="connection-card">
            <div className={`connection-icon ${connected ? 'connected' : ''}`}>{connected ? <Wifi size={20} /> : <WifiOff size={20} />}</div>
            <div className="connection-copy"><strong>{connected ? 'Virtual controller online' : 'Disconnected'}</strong><span>{connected ? 'Status feed is available in this local session.' : 'Connect to inspect virtual axis feedback.'}</span></div>
            <StatusBadge label={getStateLabel(snapshot.machine.state)} tone={getStateTone(snapshot.machine.state)} />
          </div>
          <div className="connection-details"><div><span>Adapter</span><strong>MockMotionController</strong></div><div><span>Mode</span><strong>Simulation only</strong></div><div><span>Safety state</span><strong className="text-warning">Unknown (not wired)</strong></div></div>
          <div className="connection-actions">
            {connected
              ? <button className="button button-secondary" disabled={busy} onClick={() => void onAction(() => window.zyvora.disconnectSimulation(), 'Simulation controller disconnected.')}><WifiOff size={16} /> Disconnect simulation</button>
              : <button className="button button-primary" disabled={busy} onClick={() => void onAction(() => window.zyvora.connectSimulation(), 'Simulation controller connected.')}><Wifi size={16} /> Connect simulation</button>}
          </div>
        </div>
        <div className="panel setup-panel">
          <PanelHeading title="Setup interlocks" subtitle="Status needed before real commissioning" />
          <div className="interlock-list">
            <InterlockRow label="Physical controller" value="Not configured" tone="warning" />
            <InterlockRow label="Safety system interface" value="Unknown" tone="warning" />
            <InterlockRow label="Machine profile limits" value="Not commissioned" tone="warning" />
            <InterlockRow label="Production execution" value="Disabled" tone="neutral" />
          </div>
          <div className="setup-note"><ShieldAlert size={15} /><span>Unknown safety status is never treated as safe. Do not connect this application to production equipment.</span></div>
        </div>
      </section>
      <section className="panel axis-control-section">
        <div className="axis-section-heading">
          <PanelHeading title="Axis setup" subtitle="Illustrative ±50 mm simulation envelope · not machine limits" />
          <label className="increment-select"><span>Jog increment</span><select value={increment} onChange={(event) => setIncrement(Number(event.target.value))}><option value={0.1}>0.1 mm</option><option value={1}>1.0 mm</option><option value={5}>5.0 mm</option></select></label>
        </div>
        <div className="axis-control-list">
          {snapshot.axes.map((axis) => <AxisControlCard key={axis.axis} axis={axis} increment={increment} connected={connected} busy={busy} onAction={onAction} />)}
        </div>
      </section>
      <div className="callout callout-amber"><ShieldAlert size={17} /><div><strong>Software stop is not an emergency stop</strong><span>Physical E-stop and safety functions must remain independent of this desktop application.</span></div></div>
    </>
  );
}

function JobsPage({ jobs, search, onSearch, onCreate, onAction }: {
  jobs: Job[]; search: string; onSearch: (value: string) => void; onCreate: () => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const filtered = jobs.filter((job) => `${job.jobNumber} ${job.customerReference} ${job.shape} ${job.operation}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <div className="panel table-panel">
    <div className="table-toolbar"><div><h2>Job register</h2><p>{jobs.length} local workflow records · no machine execution</p></div><SearchBox value={search} onChange={onSearch} placeholder="Search jobs..." /><button className="button button-primary" onClick={onCreate}><Plus size={16} /> New job</button></div>
      <div className="data-table-wrap"><table className="data-table"><thead><tr><th>JOB</th><th>CUSTOMER / REFERENCE</th><th>SHAPE & OPERATION</th><th>PRIORITY</th><th>STATUS</th><th>PROGRESS</th><th className="right-align">ACTIONS</th></tr></thead><tbody>
        {filtered.map((job) => <JobRow key={job.id} job={job} onAction={onAction} />)}
        {filtered.length === 0 && <tr><td colSpan={7}><EmptyState title={jobs.length ? 'No matching jobs' : 'No jobs yet'} message={jobs.length ? 'Try another search term.' : 'Add a job to establish your local production queue.'} /></td></tr>}
      </tbody></table></div>
      <div className="table-footer"><span>Showing {filtered.length} of {jobs.length} jobs</span><span>Local records are stored on this workstation</span></div>
    </div>
  );
}

function DiamondsPage({ diamonds, search, onSearch, onCreate }: {
  diamonds: DiamondRecord[]; search: string; onSearch: (value: string) => void; onCreate: () => void;
}) {
  const filtered = diamonds.filter((diamond) => `${diamond.internalReference} ${diamond.shape} ${diamond.materialType}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <div className="callout callout-purple"><Gem size={18} /><div><strong>Geometry and approval are separate</strong><span>Records created here are drafts; no geometry-to-toolpath conversion is implemented or authorized.</span></div></div>
      <div className="record-grid">
        {filtered.map((diamond) => <DiamondCard key={diamond.id} diamond={diamond} />)}
        {filtered.length === 0 && <div className="panel empty-panel"><EmptyState title="No diamond records found" message="Add a traceable record to begin organizing geometry and inspection work." action={<button className="button button-primary" onClick={onCreate}><Plus size={15} /> Add diamond</button>} /></div>}
      </div>
      <div className="panel table-panel diamond-toolbar"><div className="table-toolbar"><div><h2>Diamond register</h2><p>{diamonds.length} versioned records</p></div><SearchBox value={search} onChange={onSearch} placeholder="Search records..." /><button className="button button-primary" onClick={onCreate}><Plus size={16} /> Add diamond</button></div></div>
    </>
  );
}

function CalibrationPage({ calibrations, onCreate }: { calibrations: CalibrationRecord[]; onCreate: () => void }) {
  const currentCount = calibrations.filter((item) => item.status === 'Current').length;
  const dueCount = calibrations.length - currentCount;
  return (
    <>
      <div className="metric-grid metric-grid-three">
        <MetricCard label="Calibration records" value={calibrations.length.toString().padStart(2, '0')} detail="All recorded axes" icon={<Target size={18} />} tone="blue" trend="Traceable history" />
        <MetricCard label="Current" value={currentCount.toString().padStart(2, '0')} detail="Within recorded due date" icon={<CheckCircle2 size={18} />} tone="green" trend="Record status only" />
        <MetricCard label="Due / overdue" value={dueCount.toString().padStart(2, '0')} detail="Review before use" icon={<AlarmClock size={18} />} tone={dueCount ? 'amber' : 'purple'} trend="No motion compensation" />
      </div>
      <div className="panel table-panel">
        <div className="table-toolbar"><div><h2>Measurement history</h2><p>Calibration evidence and next-due dates</p></div><button className="button button-primary" onClick={onCreate}><Plus size={16} /> Add record</button></div>
        {calibrations.length ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>AXIS</th><th>METHOD</th><th>INSTRUMENT / CERTIFICATE</th><th>PERFORMED BY</th><th>PERFORMED</th><th>NEXT DUE</th><th>STATUS</th></tr></thead><tbody>
          {calibrations.map((record) => <tr key={record.id}><td><span className="axis-tag">{record.axisName}</span></td><td>{record.method}</td><td>{record.instrumentReference}</td><td>{record.performedBy}</td><td>{formatTime(record.performedAt)}</td><td>{new Date(record.dueAt).toLocaleDateString()}</td><td><StatusBadge label={record.status} tone={record.status === 'Current' ? 'success' : 'warning'} /></td></tr>)}
        </tbody></table></div> : <EmptyState title="No calibration records" message="Add measurement provenance and due dates after qualified metrology work has been performed." action={<button className="button button-primary" onClick={onCreate}><Plus size={15} /> Add record</button>} />}
        <div className="table-footer"><span>Records do not alter machine coordinates or controller settings</span><span>Use qualified measurement procedures</span></div>
      </div>
    </>
  );
}

function AlarmsPage({ events, search, onSearch, onAcknowledge }: {
  events: MachineEvent[]; search: string; onSearch: (value: string) => void; onAcknowledge: (id: string) => void;
}) {
  const filtered = events.filter((event) => `${event.eventCode} ${event.message} ${event.source} ${event.severity}`.toLowerCase().includes(search.toLowerCase()));
  const unacknowledged = events.filter((event) => !event.acknowledgedAt).length;
  return (
    <>
      <div className="callout callout-amber"><ShieldAlert size={18} /><div><strong>Application acknowledgement does not reset machine faults</strong><span>Safety and controller faults must be cleared only through the engineered, physical machine procedure.</span></div></div>
      <div className="panel table-panel">
        <div className="table-toolbar"><div><h2>Event log</h2><p>{unacknowledged} unacknowledged · latest {events.length} events</p></div><SearchBox value={search} onChange={onSearch} placeholder="Search events..." /></div>
        <div className="event-list full-event-list">
          {filtered.map((event) => <EventRow key={event.id} event={event} onAcknowledge={onAcknowledge} />)}
          {filtered.length === 0 && <EmptyState title="No matching events" message="Try a different search or wait for new local activity." />}
        </div>
      </div>
    </>
  );
}

function ReportsPage({ onExport }: { onExport: () => void }) {
  return (
    <>
      <section className="report-hero">
        <div className="report-hero-icon"><FileBarChart2 size={24} /></div>
        <div><span className="eyebrow">LOCAL DATA EXPORT</span><h2>Keep your production records close at hand.</h2><p>Export a JSON snapshot of jobs, diamond records, calibration history, events and audit activity from this workstation.</p></div>
        <button className="button button-primary" onClick={onExport}><Download size={16} /> Export JSON report</button>
      </section>
      <section className="report-info-grid">
        <InfoCard icon={<HardDrive size={19} />} title="Local-first storage" text="Workspace information is stored in a local SQLite database. No cloud account is required." />
        <InfoCard icon={<FileCheck2 size={19} />} title="Portable snapshot" text="The export contains a timestamped JSON view suitable for review or controlled record transfer." />
        <InfoCard icon={<ShieldAlert size={19} />} title="Backup is not restore" text="A validated backup/restore workflow and encrypted archives are not yet implemented." />
      </section>
      <div className="callout callout-blue"><CircleHelp size={17} /><div><strong>Protect exported records</strong><span>Reports may contain customer references and operator details. Store them in accordance with your site's data-handling policy.</span></div></div>
    </>
  );
}

function SettingsPage() {
  const checks = [
    { title: 'Machine drawings and axis travel', detail: 'No verified travel or accuracy targets supplied.', state: 'Required' },
    { title: 'Controller make, model and protocol', detail: 'No real controller adapter is configured.', state: 'Required' },
    { title: 'Safety architecture and risk assessment', detail: 'Independent safety design remains outside this software.', state: 'Engineering' },
    { title: 'Servo, spindle and sensor specifications', detail: 'Hardware integrations are intentionally unavailable.', state: 'Required' },
    { title: 'Qualified metrology and process validation', detail: 'No production geometry or recipes are approved.', state: 'Engineering' },
  ];
  return (
    <>
      <div className="panel profile-panel">
        <div className="profile-panel-heading"><div className="profile-emblem"><Gem size={22} /></div><div><span className="eyebrow">ACTIVE WORKSPACE</span><h2>ZYVORA · Development profile</h2><p>Version 0.1.0 · local-only simulation</p></div><StatusBadge label="NOT COMMISSIONED" tone="warning" /></div>
        <div className="profile-spec-grid"><div><span>Controller adapter</span><strong>Virtual controller</strong></div><div><span>Available axes</span><strong>X · Y · Z (simulated)</strong></div><div><span>Storage</span><strong>Local SQLite</strong></div><div><span>Network</span><strong>Offline capable</strong></div></div>
      </div>
      <div className="panel checklist-panel">
        <PanelHeading title="Engineering discovery checklist" subtitle="Complete these items before connecting real equipment." />
        <div className="prerequisite-list">{checks.map((item, index) => <div className="prerequisite-row" key={item.title}><div className="prerequisite-number">0{index + 1}</div><div className="prerequisite-copy"><strong>{item.title}</strong><span>{item.detail}</span></div><StatusBadge label={item.state} tone={item.state === 'Required' ? 'warning' : 'neutral'} /></div>)}</div>
        <div className="setup-note"><ShieldAlert size={15} /><span>Real machine connections, production motion, spindle commands and safety resets are not present in this build.</span></div>
      </div>
      <div className="panel future-panel"><div className="future-icon"><Command size={18} /></div><div><strong>Built for controlled expansion</strong><p>Controller adapters, capability-driven axis registration, versioned data contracts and role-based authorization remain planned before production integration.</p></div><span>ROADMAP</span></div>
    </>
  );
}

function JobRow({ job, onAction }: { job: Job; onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean> }) {
  const nextStatus: JobStatus = job.status === 'Queued' ? 'In progress' : job.status === 'In progress' ? 'On hold' : job.status === 'On hold' ? 'In progress' : 'Queued';
  const setStatus = () => void onAction(() => window.zyvora.updateJobStatus(job.id, nextStatus), `Job ${job.jobNumber} updated to ${nextStatus}.`);
  const remove = () => {
    if (window.confirm(`Delete job ${job.jobNumber}? This removes its local workflow record.`)) {
      void onAction(() => window.zyvora.deleteJob(job.id), `Job ${job.jobNumber} deleted.`);
    }
  };
  return (
    <tr>
      <td><div className="job-id-cell"><strong>{job.jobNumber}</strong><span>{job.assignedOperator}</span></div></td>
      <td><span className="table-primary">{job.customerReference || '—'}</span></td>
      <td><div className="job-id-cell"><span className="table-primary">{job.shape}</span><span>{job.operation}</span></div></td>
      <td><span className={`priority-tag ${job.priority === 'High' ? 'priority-high' : ''}`}><i />{job.priority}</span></td>
      <td><StatusBadge label={job.status} tone={job.status === 'Complete' ? 'success' : job.status === 'On hold' ? 'warning' : 'neutral'} /></td>
      <td><div className="table-progress"><div className="progress-track"><span style={{ width: `${job.progress}%` }} /></div><span>{job.progress}%</span></div></td>
      <td><div className="row-actions">{job.status !== 'Complete' && <button className="text-action" onClick={setStatus}>{job.status === 'Queued' ? 'Start workflow' : job.status === 'On hold' ? 'Resume' : 'Place on hold'}</button>}<button className="icon-button row-delete" aria-label={`Delete ${job.jobNumber}`} onClick={remove}><X size={15} /></button></div></td>
    </tr>
  );
}

function DiamondCard({ diamond }: { diamond: DiamondRecord }) {
  return (
    <article className="diamond-card">
      <div className="diamond-card-top"><div className="diamond-art"><DiamondGlyph /></div><StatusBadge label={diamond.approvalStatus} tone={diamond.approvalStatus === 'Approved' ? 'success' : diamond.approvalStatus === 'In review' ? 'warning' : 'neutral'} /></div>
      <div className="diamond-card-copy"><span className="eyebrow">{diamond.internalReference}</span><h3>{diamond.shape}</h3><span>{diamond.materialType}{diamond.carat ? ` · ${diamond.carat.toFixed(2)} ct` : ''}</span></div>
      <div className="diamond-card-meta"><span>Revision <strong>R{diamond.revision}</strong></span><span>Created <strong>{new Date(diamond.createdAt).toLocaleDateString()}</strong></span></div>
      <p className="diamond-notes">{diamond.notes || 'No notes added.'}</p>
      <div className="diamond-card-footer"><span><span className="draft-dot" /> Geometry not approved</span><ChevronRight size={16} /></div>
    </article>
  );
}

function AxisControlCard({ axis, increment, connected, busy, onAction }: {
  axis: AxisStatus; increment: number; connected: boolean; busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const canJog = connected && axis.homed && axis.statusQuality === 'valid' && !busy;
  return (
    <article className="axis-control-card">
      <div className="axis-control-top"><div className="axis-letter">{axis.axis}</div><div className="axis-control-name"><strong>{axis.axis} axis</strong><span>Linear · {axis.unit}</span></div><div className="axis-homed-label"><span className={`tiny-indicator ${axis.homed ? 'indicator-green' : ''}`} />{axis.homed ? 'Referenced' : 'Not referenced'}</div></div>
      <div className="axis-readings"><div><span>ACTUAL POSITION</span><strong>{axis.statusQuality === 'valid' ? formatNumber(axis.actualPosition) : '—'} <small>{axis.unit}</small></strong></div><div><span>COMMAND POSITION</span><strong>{axis.statusQuality === 'valid' ? formatNumber(axis.commandedPosition) : '—'} <small>{axis.unit}</small></strong></div><div><span>FOLLOWING ERROR</span><strong>{axis.statusQuality === 'valid' ? formatNumber(axis.followingError, 4) : '—'} <small>{axis.unit}</small></strong></div></div>
      <div className="jog-controls">
        <button className="jog-button" aria-label={`Jog ${axis.axis} negative ${increment} millimetres`} disabled={!canJog} onClick={() => void onAction(() => window.zyvora.jogAxis({ axis: axis.axis, direction: -1, distance: increment }), `${axis.axis} axis simulated jog completed.`)}><ArrowDownRight size={16} /> Jog −</button>
        <button className="home-button" disabled={!connected || busy} onClick={() => void onAction(() => window.zyvora.homeAxis(axis.axis), `${axis.axis} axis simulated reference completed.`)}><Home size={15} /> Reference axis</button>
        <button className="jog-button" aria-label={`Jog ${axis.axis} positive ${increment} millimetres`} disabled={!canJog} onClick={() => void onAction(() => window.zyvora.jogAxis({ axis: axis.axis, direction: 1, distance: increment }), `${axis.axis} axis simulated jog completed.`)}>Jog + <ArrowUpRight size={16} /></button>
      </div>
      <div className="axis-control-foot"><span>Servo: <strong>{axis.servoEnabled ? 'Enabled · virtual' : 'Disabled'}</strong></span><span>Data: <strong>{axis.statusQuality}</strong></span><button disabled={!connected || busy} onClick={() => void onAction(() => window.zyvora.stopAxis(axis.axis), `${axis.axis} simulated stop acknowledged.`)}><Zap size={13} /> Stop axis*</button></div>
    </article>
  );
}

function AxisSummary({ axis }: { axis: AxisStatus }) {
  return (
    <div className="axis-summary">
      <div className="axis-summary-label"><span className="axis-letter">{axis.axis}</span><div><strong>{axis.axis} axis</strong><span>{axis.homed ? 'Referenced' : 'Not referenced'}</span></div></div>
      <div className="axis-summary-reading"><span>ACTUAL</span><strong>{axis.statusQuality === 'valid' ? formatNumber(axis.actualPosition) : '—'} <small>{axis.unit}</small></strong></div>
      <div className="axis-summary-reading"><span>COMMANDED</span><strong>{axis.statusQuality === 'valid' ? formatNumber(axis.commandedPosition) : '—'} <small>{axis.unit}</small></strong></div>
      <div className="axis-summary-state"><span className={`tiny-indicator ${axis.statusQuality === 'valid' ? 'indicator-green' : ''}`} />{axis.statusQuality}</div>
    </div>
  );
}

function QueueJob({ job }: { job: Job }) {
  return (
    <div className="queue-job">
      <div className="queue-job-icon">{job.operation === 'Cutting' ? <Zap size={16} /> : job.operation === 'Polishing' ? <Sparkles size={16} /> : <Target size={16} />}</div>
      <div className="queue-job-copy"><strong>{job.jobNumber} <span>· {job.shape}</span></strong><span>{job.customerReference || 'No customer reference'}</span><div className="progress-track"><span style={{ width: `${job.progress}%` }} /></div></div>
      <StatusBadge label={job.status} tone={job.status === 'In progress' ? 'success' : job.status === 'On hold' ? 'warning' : 'neutral'} />
    </div>
  );
}

function EventRow({ event, onAcknowledge, compact = false }: { event: MachineEvent; onAcknowledge: (id: string) => void; compact?: boolean }) {
  return (
    <div className={`event-row ${compact ? 'event-row-compact' : ''}`}>
      <div className={`event-severity-icon severity-${event.severity.toLowerCase()}`}>{event.severity === 'Critical' ? <AlertCircle size={16} /> : event.severity === 'Warning' ? <AlarmClock size={16} /> : <Activity size={16} />}</div>
      <div className="event-row-copy"><div><strong>{event.eventCode}</strong><span className={`severity-text severity-text-${event.severity.toLowerCase()}`}>{event.severity}</span></div><p>{event.message}</p><span className="event-metadata">{event.source} <i>·</i> {formatTime(event.timestamp)}</span></div>
      {event.acknowledgedAt ? <span className="acknowledged-label"><Check size={14} /> Acknowledged</span> : <button className="text-action" onClick={() => onAcknowledge(event.id)}>Acknowledge</button>}
    </div>
  );
}

function MetricCard({ label, value, detail, icon, tone, trend, onClick }: {
  label: string; value: string; detail: string; icon: ReactNode; tone: string; trend: string; onClick?: () => void;
}) {
  const content = (
    <>
      <div className={`metric-icon metric-${tone}`}>{icon}</div><span className="metric-label">{label}</span><strong className="metric-value">{value}</strong><span className="metric-detail">{detail}</span><span className="metric-trend">{trend}</span>
    </>
  );
  return onClick
    ? <button className="metric-card metric-card-clickable" onClick={onClick}>{content}</button>
    : <div className="metric-card">{content}</div>;
}

function PanelHeading({ title, subtitle, action, onAction }: { title: string; subtitle: string; action?: string; onAction?: () => void }) {
  return <div className="panel-heading"><div><h2>{title}</h2><p>{subtitle}</p></div>{action && <button className="panel-heading-action" onClick={onAction}>{action} <ChevronRight size={14} /></button>}</div>;
}

function StatusBadge({ label, tone }: { label: string; tone: string }) {
  return <span className={`status-badge badge-${tone}`}><i />{label}</span>;
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  return <label className="search-box"><Search size={16} /><input aria-label={placeholder} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} /></label>;
}

function Field({ label, children, wide = false }: { label: string; children: ReactNode; wide?: boolean }) {
  return <label className={`form-field ${wide ? 'field-wide' : ''}`}><span>{label}</span>{children}</label>;
}

function FormActions({ onCancel, busy }: { onCancel: () => void; busy: boolean }) {
  return <div className="form-actions"><button type="button" className="button button-secondary" onClick={onCancel}>Cancel</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : 'Save record'}</button></div>;
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [onClose]);
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="modal-heading"><div className="modal-header"><div><span className="eyebrow">ZYVORA WORKSPACE</span><h2 id="modal-heading">{title}</h2></div><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={18} /></button></div>{children}</section></div>;
}

function InterlockRow({ label, value, tone }: { label: string; value: string; tone: string }) {
  return <div className="interlock-row"><div><span className={`tiny-indicator ${tone === 'success' ? 'indicator-green' : ''}`} /><strong>{label}</strong></div><StatusBadge label={value} tone={tone} /></div>;
}

function InfoCard({ icon, title, text }: { icon: ReactNode; title: string; text: string }) {
  return <article className="panel info-card"><div className="info-card-icon">{icon}</div><h3>{title}</h3><p>{text}</p></article>;
}

function EmptyState({ title, message, action }: { title: string; message: string; action?: ReactNode }) {
  return <div className="empty-state"><div className="empty-icon"><Boxes size={20} /></div><strong>{title}</strong><p>{message}</p>{action}</div>;
}

function ActivityChart() {
  return <div className="activity-chart"><svg viewBox="0 0 640 160" preserveAspectRatio="none" role="img" aria-label="Illustrative local activity trend">
    <defs><linearGradient id="activity-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#6386df" stopOpacity=".23" /><stop offset="100%" stopColor="#6386df" stopOpacity="0" /></linearGradient></defs>
    <path d="M0 126 C28 124, 32 108, 58 112 S94 128, 120 103 S156 92, 178 101 S214 114, 238 79 S270 87, 296 67 S330 77, 356 88 S394 102, 416 62 S454 66, 478 53 S518 79, 538 62 S574 32, 596 45 S620 41, 640 21 L640 160 L0 160 Z" fill="url(#activity-fill)" />
    <path d="M0 126 C28 124, 32 108, 58 112 S94 128, 120 103 S156 92, 178 101 S214 114, 238 79 S270 87, 296 67 S330 77, 356 88 S394 102, 416 62 S454 66, 478 53 S518 79, 538 62 S574 32, 596 45 S620 41, 640 21" fill="none" stroke="#6482d1" strokeWidth="2.6" vectorEffect="non-scaling-stroke" />
    {[32, 70, 108, 146].map((y) => <line key={y} x1="0" x2="640" y1={y} y2={y} stroke="#edf0f5" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />)}
    <circle cx="640" cy="21" r="4.3" fill="#ffffff" stroke="#5474c4" strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
  </svg></div>;
}

function DiamondGlyph() {
  return <svg viewBox="0 0 64 58" fill="none" aria-hidden="true"><path d="M12 8h40l8 13-28 31L4 21l8-13Z" stroke="currentColor" strokeWidth="1.5" /><path d="m12 8 8 13 12 31 12-31 8-13M4 21h56M20 21l12-13 12 13M20 21l12 12 12-12" stroke="currentColor" strokeWidth="1.15" /></svg>;
}

function LoadingState() {
  return <div className="panel loading-panel"><span className="loading-spinner" /><strong>Opening local workspace…</strong><span>Loading machine profile and records.</span></div>;
}

function value(form: FormData, key: string) {
  const result = form.get(key);
  return typeof result === 'string' ? result : '';
}

export default App;
