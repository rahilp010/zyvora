import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowLeftRight,
  Axis3d,
  Bell,
  Camera,
  ChevronRight,
  ClipboardList,
  Cpu,
  Crosshair,
  Diamond,
  Disc3,
  FileText,
  LayoutGrid,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Slice,
  X,
} from 'lucide-react';
import type { DashboardSnapshot, Job } from '../../shared/contracts';
import { ErrorBoundary } from './components/ErrorBoundary';
import { formatErrorMessage, useToast } from './components/ToastBar';
import {
  Button,
  Field,
  FormActions,
  FormNote,
  ICON_BUTTON_CLASS,
  INPUT_CLASS,
  LoadingState,
  Modal,
  StatusDot,
  TEXTAREA_CLASS,
} from './components/UiPrimitives';
import { DashboardPage, type PageId } from './features/DashboardPage';
import { MachineControlPage } from './features/MachineControlPage';
import { HardwarePage } from './features/HardwarePage';
import { DiamondsPage } from './features/DiamondsPage';
import { CuttingPage } from './features/CuttingPage';
import { PolishingPage } from './features/PolishingPage';
import { VisionPage } from './features/VisionPage';
import { CalibrationPage } from './features/CalibrationPage';
import { JobsPage } from './features/JobsPage';
import { AlarmsPage, ReportsPage, SettingsPage } from './features/SystemPages';

type DialogId = 'job' | 'diamond' | 'calibration' | null;

const navigation: { id: PageId; label: string; icon: typeof LayoutGrid; group: string }[] = [
  { id: 'dashboard', label: 'Machine dashboard', icon: LayoutGrid, group: 'Workspace' },
  { id: 'machine', label: 'Axis & 3D control', icon: Axis3d, group: 'Workspace' },
  { id: 'hardware', label: 'Hardware manager', icon: Cpu, group: 'Workspace' },
  { id: 'diamonds', label: 'Diamond & geometry', icon: Diamond, group: 'Design & process' },
  { id: 'cutting', label: 'Automatic cutting', icon: Slice, group: 'Design & process' },
  { id: 'polishing', label: 'Automatic polishing', icon: Disc3, group: 'Design & process' },
  { id: 'vision', label: 'Camera & vision', icon: Camera, group: 'Quality & jobs' },
  { id: 'calibration', label: 'Calibration', icon: Crosshair, group: 'Quality & jobs' },
  { id: 'jobs', label: 'Job management', icon: ClipboardList, group: 'Quality & jobs' },
  { id: 'alarms', label: 'Events & alarms', icon: Bell, group: 'System' },
  { id: 'reports', label: 'Reports & PDF', icon: FileText, group: 'System' },
  { id: 'settings', label: 'Settings & safety', icon: Settings, group: 'System' },
];

const NAV_GROUPS = ['Workspace', 'Design & process', 'Quality & jobs', 'System'] as const;

const pageTitles: Record<PageId, { title: string; subtitle: string }> = {
  dashboard: { title: 'Machine dashboard', subtitle: 'Live machine status, axis feedback, spindle speed, temperature, alarms, and job progress.' },
  machine: { title: 'Axis control & 3D view', subtitle: 'Manual X/Y/Z/(A) movement, jog controls, homing, work zeroing, limits, and controller adapters.' },
  hardware: { title: 'Hardware manager', subtitle: 'Inspect hardware status, device names, ports, protocols, live telemetry, and host port discovery.' },
  diamonds: { title: 'Diamond design & geometry', subtitle: 'Diamond shape, 3D parametric preview, dimensions, facet angles, and polishing parameters.' },
  cutting: { title: 'Automatic cutting', subtitle: 'Load verified cutting programs, simulate 3D toolpaths, execute operations, and monitor feedback.' },
  polishing: { title: 'Automatic polishing', subtitle: 'Polishing sequences, controlled pressure, spindle speed, and real-time process monitoring.' },
  vision: { title: 'Camera & vision system', subtitle: 'Coaxial camera alignment, diamond orientation detection, and optical dimension measurement.' },
  calibration: { title: 'Calibration & metrology', subtitle: 'Axis calibration, encoder verification, backlash compensation, and ±5 µm accuracy testing.' },
  jobs: { title: 'Job management', subtitle: 'Diamond records, operator details, process history, measurements, and PDF job sheets.' },
  alarms: { title: 'Events & alarms', subtitle: 'Categorized system faults, safety trips, and operator acknowledgement log.' },
  reports: { title: 'Reports & PDF export', subtitle: 'Generate printable PDF production, job sheet, and calibration reports or JSON exports.' },
  settings: { title: 'System settings & discovery', subtitle: 'Hardware discovery worksheet, axis limits, safety checklist (IEC 60204-1 / ISO 13849-1), and backups.' },
};

function App() {
  const toast = useToast();
  const [snapshot, setSnapshot] = useState<DashboardSnapshot | null>(null);
  const [page, setPage] = useState<PageId>('dashboard');
  const [dialog, setDialog] = useState<DialogId>(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const lastPollErrorRef = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const current = await window.zyvora.getSnapshot();
      setSnapshot(current);
      if (lastPollErrorRef.current !== null) {
        lastPollErrorRef.current = null;
        toast.dismissByKey('snapshot-poll');
      }
    } catch (reason) {
      const message = formatErrorMessage(reason, 'Unable to load local machine data.');
      if (lastPollErrorRef.current !== message) {
        lastPollErrorRef.current = message;
        toast.error(message, {
          title: 'Workspace sync failed',
          dedupeKey: 'snapshot-poll',
          durationMs: 0,
        });
      }
    }
  }, [toast]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 1200);
    return () => window.clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    const onUnhandledRejection = (event: PromiseRejectionEvent) => {
      event.preventDefault();
      toast.error(formatErrorMessage(event.reason, 'An unexpected asynchronous error occurred.'), {
        title: 'Unhandled error',
      });
    };
    const onWindowError = (event: ErrorEvent) => {
      toast.error(formatErrorMessage(event.error ?? event.message, 'An unexpected application error occurred.'), {
        title: 'Application error',
      });
    };
    window.addEventListener('unhandledrejection', onUnhandledRejection);
    window.addEventListener('error', onWindowError);
    return () => {
      window.removeEventListener('unhandledrejection', onUnhandledRejection);
      window.removeEventListener('error', onWindowError);
    };
  }, [toast]);

  const runAction = useCallback(
    async (action: () => Promise<unknown>, successMessage: string): Promise<boolean> => {
      setBusy(true);
      try {
        const result = await action();
        await refresh();
        const resolvedMessage = typeof result === 'string' ? result : successMessage;
        if (resolvedMessage.toLowerCase().includes('cancelled')) {
          toast.info(resolvedMessage, { title: 'Cancelled' });
        } else {
          toast.success(resolvedMessage);
        }
        return true;
      } catch (reason) {
        const message = formatErrorMessage(reason, 'The requested action could not be completed.');
        const offerSimSwitch =
          snapshot?.machine.operatingMode === 'production' && message.includes('Simulation Mode');
        toast.error(message, {
          title: 'Operation failed',
          ...(offerSimSwitch
            ? {
                actionLabel: 'Switch to Simulation',
                onAction: () =>
                  void runAction(
                    () => window.zyvora.switchOperatingMode('simulation'),
                    'Switched to Simulation Mode (virtual controller connected).',
                  ),
              }
            : {}),
        });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [refresh, snapshot?.machine.operatingMode, toast],
  );

  const activePage = pageTitles[page];
  const openPage = (nextPage: PageId) => {
    setPage(nextPage);
    setMobileNavOpen(false);
    setSearch('');
  };

  const isSim = snapshot?.machine.operatingMode === 'simulation';
  const isConnected = Boolean(snapshot?.machine.connected);
  const hasActiveAlarms = Boolean(
    snapshot?.events.some((item) => !item.acknowledgedAt && item.severity !== 'Info'),
  );

  const handleCreateJob = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const saved = await runAction(
      () =>
        window.zyvora.createJob({
          jobNumber: value(form, 'jobNumber'),
          customerReference: value(form, 'customerReference'),
          diamondId: value(form, 'diamondId') || null,
          shape: value(form, 'shape'),
          operation: value(form, 'operation') as Job['operation'],
          priority: value(form, 'priority') as Job['priority'],
          assignedOperator: value(form, 'assignedOperator'),
        }),
      'Job added to the local queue.',
    );
    if (saved) setDialog(null);
  };

  const handleCreateDiamond = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const caratInput = value(form, 'carat');
    const saved = await runAction(
      () =>
        window.zyvora.createDiamond({
          internalReference: value(form, 'internalReference'),
          shape: value(form, 'shape'),
          materialType: value(form, 'materialType'),
          carat: caratInput ? Number(caratInput) : null,
          notes: value(form, 'notes'),
        }),
      'Diamond record created with parametric 3D geometry & facets (Draft).',
    );
    if (saved) setDialog(null);
  };

  const handleCreateCalibration = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const saved = await runAction(
      () =>
        window.zyvora.createCalibration({
          axisName: value(form, 'axisName'),
          method: value(form, 'method'),
          instrumentReference: value(form, 'instrumentReference'),
          performedBy: value(form, 'performedBy'),
          dueAt: new Date(value(form, 'dueAt')).toISOString(),
          note: value(form, 'note'),
        }),
      'Calibration record saved.',
    );
    if (saved) setDialog(null);
  };

  const renderPage = () => {
    if (!snapshot) return <LoadingState />;
    switch (page) {
      case 'dashboard':
        return (
          <DashboardPage
            snapshot={snapshot}
            busy={busy}
            onNavigate={openPage}
            onAcknowledge={(id) => void runAction(() => window.zyvora.acknowledgeEvent(id), 'Event acknowledged.')}
            onAction={runAction}
          />
        );
      case 'machine':
        return <MachineControlPage snapshot={snapshot} busy={busy} onAction={runAction} />;
      case 'hardware':
        return <HardwarePage snapshot={snapshot} busy={busy} onAction={runAction} />;
      case 'diamonds':
        return (
          <DiamondsPage
            snapshot={snapshot}
            search={search}
            onSearch={setSearch}
            onCreate={() => setDialog('diamond')}
            busy={busy}
            onAction={runAction}
          />
        );
      case 'cutting':
        return <CuttingPage snapshot={snapshot} busy={busy} onAction={runAction} />;
      case 'polishing':
        return <PolishingPage snapshot={snapshot} busy={busy} onAction={runAction} />;
      case 'vision':
        return <VisionPage snapshot={snapshot} busy={busy} onAction={runAction} />;
      case 'calibration':
        return (
          <CalibrationPage
            snapshot={snapshot}
            busy={busy}
            onCreate={() => setDialog('calibration')}
            onAction={runAction}
          />
        );
      case 'jobs':
        return (
          <JobsPage
            snapshot={snapshot}
            search={search}
            onSearch={setSearch}
            onCreate={() => setDialog('job')}
            onAction={runAction}
          />
        );
      case 'alarms':
        return (
          <AlarmsPage
            snapshot={snapshot}
            search={search}
            onSearch={setSearch}
            onAcknowledge={(id) => void runAction(() => window.zyvora.acknowledgeEvent(id), 'Event acknowledged.')}
          />
        );
      case 'reports':
        return (
          <ReportsPage
            snapshot={snapshot}
            busy={busy}
            onExportJson={() => void runAction(() => window.zyvora.exportReport(), 'JSON report export complete.')}
            onAction={runAction}
          />
        );
      case 'settings':
        return <SettingsPage snapshot={snapshot} busy={busy} onAction={runAction} />;
    }
  };

  return (
    <div className="flex min-h-screen w-full bg-ground text-ink">
      <aside
        className={`fixed inset-y-0 left-0 z-20 flex w-[240px] flex-col border-r border-rail-line bg-rail px-3.5 pt-5 pb-3.5 text-[#D5DAE3] max-md:transition-transform max-md:duration-200 max-md:ease-out ${
          mobileNavOpen ? 'max-md:translate-x-0' : 'max-md:-translate-x-full'
        }`}
      >
        <div className="flex items-center gap-3 px-2 pb-4 border-b border-rail-line">
          <img className="block h-8 w-8 shrink-0 object-contain" src="./zyvora-mark.svg" alt="ZYVORA" />
          <div className="flex flex-col">
            <span className="text-[14px] leading-tight font-semibold tracking-[0.14em] text-white">ZYVORA</span>
            <span className="text-[11px] leading-tight text-[#8A919E]">Envy Group</span>
          </div>
          <button
            type="button"
            className="ml-auto grid h-8 w-8 cursor-pointer place-items-center rounded-[6px] text-[#9BA3B1] hover:bg-rail-raised hover:text-white md:hidden"
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={16} strokeWidth={1.65} />
          </button>
        </div>

        <div className="mt-4 mb-2 flex items-center gap-2.5 rounded-[6px] border border-rail-line bg-rail-raised px-2.5 py-2.5">
          <div className="grid h-7 w-7 shrink-0 place-items-center rounded-[5px] border border-[#343A46] bg-[#242933] text-[#8FB4E8]">
            <Diamond size={14} strokeWidth={1.75} />
          </div>
          <div className="flex min-w-0 flex-1 flex-col">
            <strong className="truncate text-[12.5px] font-medium text-[#F3F4F6]">
              {snapshot?.profile.machineModel ?? 'Diamond cell'}
            </strong>
            <span className="truncate font-mono text-[11px] text-[#8A919E]">
              {isSim ? 'SIM' : 'REAL'} · {snapshot?.machine.adapterId ?? 'modbus-tcp'} ·{' '}
              {snapshot?.machine.rotaryAxisEnabled ? 'X/Y/Z/A' : 'X/Y/Z'}
            </span>
          </div>
        </div>

        <nav className="scrollbar-rail flex-1 overflow-auto pr-1" aria-label="Main navigation">
          {NAV_GROUPS.map((group) => (
            <div className="mt-4 first:mt-2" key={group}>
              <span className="mx-2.5 mb-1.5 block text-[11px] font-medium text-[#7C8390]">{group}</span>
              <div className="flex flex-col gap-0.5">
                {navigation
                  .filter((item) => item.group === group)
                  .map(({ id, label, icon: Icon }) => {
                    const active = page === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        className={`flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-[6px] border px-2.5 text-left text-[13px] font-medium transition-colors duration-150 ${
                          active
                            ? 'border-[#333946] bg-rail-raised text-white'
                            : 'border-transparent bg-transparent text-[#A8AFB9] hover:bg-white/[0.05] hover:text-white'
                        }`}
                        onClick={() => openPage(id)}
                      >
                        <span className="grid w-4 shrink-0 place-items-center">
                          <Icon size={16} strokeWidth={1.65} className={active ? 'text-[#89B0E6]' : undefined} />
                        </span>
                        <span className="truncate">{label}</span>
                        {id === 'alarms' && hasActiveAlarms && (
                          <span aria-hidden="true" className="ml-auto h-2 w-2 rounded-full bg-[#D97706]" />
                        )}
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>

        <div className="mt-3 flex flex-col gap-2.5">
          <div className="rounded-[6px] border border-rail-line bg-rail-raised p-3">
            <div className="flex items-center gap-2 text-[#D5DAE3]">
              <ShieldCheck size={15} strokeWidth={1.65} className="shrink-0 text-[#6EA58C]" />
              <strong className="text-[12px] font-medium text-white">Independent safety</strong>
            </div>
            <p className="mt-1.5 mb-2 text-[11.5px] leading-[1.45] text-[#8E95A3]">
              E-stop, limits, interlocks, and STO remain independent of Electron.
            </p>
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[12px] font-medium text-[#93B4E2] hover:text-white"
              onClick={() => openPage('settings')}
            >
              Safety &amp; discovery <ChevronRight size={13} strokeWidth={1.65} />
            </button>
          </div>

          <div className="flex items-center gap-2.5 border-t border-rail-line px-1.5 pt-2.5">
            <div className="grid h-8 w-8 shrink-0 place-items-center rounded-full border border-[#353B47] bg-[#232832] font-mono text-[11px] font-semibold text-[#E5E8EE]">
              {(snapshot?.profile.activeOperator ?? 'AM').slice(0, 2).toUpperCase()}
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <strong className="truncate text-[12.5px] font-medium text-white">
                {snapshot?.profile.activeOperator ?? 'A. Morgan'}
              </strong>
              <span className="truncate text-[11.5px] text-[#8A919E]">
                {snapshot?.profile.activeRole ?? 'Administrator'}
              </span>
            </div>
          </div>
        </div>
      </aside>

      {mobileNavOpen && (
        <button
          type="button"
          className="fixed inset-0 z-15 block border-0 bg-[#15171B]/40 md:hidden"
          aria-label="Close navigation overlay"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <main className="ml-0 min-h-screen w-full min-w-0 md:ml-[240px] md:w-[calc(100%-240px)]">
        <header className="sticky top-0 z-10 flex h-14 items-center justify-between gap-2 border-b border-line bg-surface/95 px-3 backdrop-blur-sm md:px-7">
          <div className="flex min-w-0 items-center gap-2">
            <button
              type="button"
              className={`${ICON_BUTTON_CLASS} md:hidden`}
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={18} strokeWidth={1.65} />
            </button>
            <div className="flex min-w-0 items-center gap-2 text-[13px]">
              <img className="h-4 w-4 shrink-0 object-contain max-md:hidden" src="./zyvora-mark.svg" alt="" />
              <span className="font-medium text-muted max-md:hidden">ZYVORA</span>
              <ChevronRight size={14} strokeWidth={1.65} className="shrink-0 text-muted max-md:hidden" />
              <strong className="truncate font-semibold text-ink">{activePage.title}</strong>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <div
              className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2 text-[12px] font-medium whitespace-nowrap sm:gap-2 sm:px-2.5 ${
                isSim
                  ? 'border-[#F3DFB8] bg-[#FEF7EA] text-warn'
                  : isConnected
                    ? 'border-[#CBE8DB] bg-[#ECF7F2] text-ok'
                    : 'border-line bg-surface-subtle text-ink-secondary'
              }`}
            >
              <StatusDot tone={isSim ? 'warning' : isConnected ? 'success' : 'neutral'} />
              <span className="hidden sm:inline">
                {isSim
                  ? snapshot?.machine.testRigMode
                    ? 'Simulation · Test rig'
                    : 'Simulation mode'
                  : isConnected
                    ? 'Production · Online'
                    : 'Production · Real mode'}
              </span>
              <span className="sm:hidden">
                {isSim ? 'Simulation' : isConnected ? 'Online' : 'Real mode'}
              </span>
            </div>

            <button
              type="button"
              disabled={busy || !snapshot}
              onClick={() => {
                const nextMode = isSim ? 'production' : 'simulation';
                void runAction(
                  () => window.zyvora.switchOperatingMode(nextMode),
                  nextMode === 'simulation'
                    ? 'Switched to Simulation Mode (virtual controller connected).'
                    : 'Switched to Production Real Hardware Mode.',
                );
              }}
              className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[6px] border border-line-strong bg-surface px-2 text-[12px] font-medium whitespace-nowrap text-ink transition-colors hover:not-disabled:border-ink/30 hover:not-disabled:bg-surface-subtle sm:px-2.5"
              title={
                isSim
                  ? 'Return to Production Real Hardware Mode'
                  : 'Switch to Simulation Mode for virtual dry-runs'
              }
            >
              <ArrowLeftRight size={14} strokeWidth={1.65} className="text-muted" />
              <span className="hidden sm:inline">{isSim ? 'Switch to Real Mode' : 'Switch to Simulation'}</span>
              <span className="sm:hidden">{isSim ? 'Real' : 'Sim'}</span>
            </button>

            <button
              type="button"
              className={`${ICON_BUTTON_CLASS} relative`}
              aria-label="View events"
              onClick={() => openPage('alarms')}
            >
              <Bell size={17} strokeWidth={1.65} />
              {hasActiveAlarms && (
                <span aria-hidden="true" className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full border border-white bg-[#D97706]" />
              )}
            </button>

            <div className="hidden h-5 w-px bg-line md:block" />
            <span className="hidden text-[12.5px] text-muted tabular-nums md:inline">
              {new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
            </span>
          </div>
        </header>

        <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-16 md:px-7">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h1 className="heading-tricolor m-0 inline-block text-[24px] leading-[1.2] font-semibold tracking-[-0.025em]">
                {activePage.title}
              </h1>
              <div className="mt-1.5 flex items-center gap-1" aria-hidden="true">
                <span className="h-[2.5px] w-4 rounded-full bg-ink" />
                <span className="h-[2.5px] w-3 rounded-full bg-brand" />
                <span className="h-[2.5px] w-2 rounded-full bg-gem-teal" />
              </div>
              <p className="mt-1.5 mb-0 text-[13px] leading-[1.45] text-muted">
                {activePage.subtitle}
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="hidden rounded-[6px] border border-line bg-surface px-2.5 py-1 font-mono text-[12px] text-ink-secondary sm:inline-flex">
                {snapshot?.machine.adapterId ?? 'modbus-tcp'} · {snapshot?.machine.endpoint ?? '192.168.10.50:502'}
              </span>
              {page === 'calibration' && (
                <Button onClick={() => setDialog('calibration')}>
                  <Plus size={15} strokeWidth={1.75} /> Add record
                </Button>
              )}
            </div>
          </div>

          <ErrorBoundary
            resetKey={page}
            fallbackTitle={`Unable to render ${activePage.title}`}
            onError={(err) => toast.error(formatErrorMessage(err), { title: 'View render error' })}
          >
            {renderPage()}
          </ErrorBoundary>

          <footer className="mt-8 flex flex-wrap justify-between gap-2 border-t border-line pt-4 text-[12px] text-muted">
            <span>ZYVORA · Local machine workspace</span>
            <span>Precision diamond control platform v0.1.0</span>
          </footer>
        </div>
      </main>

      <footer
        className="fixed right-0 bottom-0 left-0 z-12 flex h-8 items-center justify-between gap-3 border-t border-line bg-surface px-4 text-[12px] text-ink-secondary md:left-[240px] md:px-7"
        aria-label="Application status"
      >
        <div className="flex min-w-0 items-center gap-2 whitespace-nowrap">
          <img className="h-4 w-4 shrink-0 object-contain" src="./zyvora-mark.svg" alt="" />
          <strong className="text-[12px] font-semibold tracking-[0.06em] text-ink">ZYVORA</strong>
          <span className="hidden text-muted md:inline">Local workspace</span>
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 whitespace-nowrap text-muted">
          <StatusDot tone={isSim ? 'warning' : isConnected ? 'success' : 'neutral'} />
          <span
            className={`truncate font-medium ${
              isSim ? 'text-warn' : isConnected ? 'text-ok' : 'text-ink-secondary'
            }`}
          >
            {isSim
              ? snapshot?.machine.testRigMode
                ? 'Simulation · Test rig'
                : 'Simulation mode'
              : isConnected
                ? 'Production · Online'
                : 'Production · Real mode'}
          </span>
          <span className="hidden h-3.5 w-px bg-line lg:inline" />
          <span className="hidden font-mono text-[11.5px] lg:inline">
            {isConnected
              ? `${snapshot?.machine.controllerName} (${snapshot?.machine.endpoint})`
              : `Offline · ${snapshot?.machine.adapterId ?? 'modbus-tcp'} @ ${snapshot?.machine.endpoint ?? '192.168.10.50:502'}`}
          </span>
        </div>
        <span className="font-mono text-[11.5px] whitespace-nowrap text-muted tabular-nums">v0.1.0</span>
      </footer>

      {dialog && (
        <Modal
          title={
            dialog === 'job'
              ? 'Create production job'
              : dialog === 'diamond'
                ? 'Add diamond record'
                : 'Add calibration record'
          }
          onClose={() => setDialog(null)}
        >
          {dialog === 'job' && (
            <form className="grid grid-cols-1 gap-3.5 md:grid-cols-2" onSubmit={(event) => void handleCreateJob(event)}>
              <Field label="Job number">
                <input className={INPUT_CLASS} name="jobNumber" required maxLength={40} placeholder="e.g. JOB-2410" autoFocus />
              </Field>
              <Field label="Customer reference">
                <input className={INPUT_CLASS} name="customerReference" maxLength={120} placeholder="Customer / work order" />
              </Field>
              <Field label="Linked diamond">
                <select className={INPUT_CLASS} name="diamondId" defaultValue={snapshot?.diamonds[0]?.id ?? ''}>
                  <option value="">None</option>
                  {snapshot?.diamonds.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.internalReference} ({d.shape})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Shape">
                <select className={INPUT_CLASS} name="shape">
                  <option>Round brilliant</option>
                  <option>Oval</option>
                  <option>Princess</option>
                  <option>Cushion</option>
                  <option>Emerald</option>
                </select>
              </Field>
              <Field label="Operation">
                <select className={INPUT_CLASS} name="operation">
                  <option>Cutting</option>
                  <option>Polishing</option>
                  <option>Inspection</option>
                </select>
              </Field>
              <Field label="Priority">
                <select className={INPUT_CLASS} name="priority">
                  <option>Normal</option>
                  <option>High</option>
                </select>
              </Field>
              <Field label="Assigned operator" wide>
                <input
                  className={INPUT_CLASS}
                  name="assignedOperator"
                  required
                  maxLength={80}
                  defaultValue={snapshot?.profile.activeOperator ?? 'A. Morgan'}
                />
              </Field>
              <FormNote text="Adding a job records workflow metadata only. Execution is started through Automatic Cutting or Polishing." />
              <FormActions onCancel={() => setDialog(null)} busy={busy} />
            </form>
          )}
          {dialog === 'diamond' && (
            <form className="grid grid-cols-1 gap-3.5 md:grid-cols-2" onSubmit={(event) => void handleCreateDiamond(event)}>
              <Field label="Internal reference">
                <input className={INPUT_CLASS} name="internalReference" required maxLength={40} placeholder="e.g. DIA-2026-043" autoFocus />
              </Field>
              <Field label="Shape">
                <select className={INPUT_CLASS} name="shape">
                  <option>Round brilliant</option>
                  <option>Oval</option>
                  <option>Princess</option>
                  <option>Cushion</option>
                  <option>Emerald</option>
                </select>
              </Field>
              <Field label="Material type">
                <select className={INPUT_CLASS} name="materialType">
                  <option>Natural diamond</option>
                  <option>Lab-grown diamond</option>
                </select>
              </Field>
              <Field label="Carat (optional)">
                <input className={INPUT_CLASS} name="carat" type="number" step="0.001" min="0.001" max="100" placeholder="1.000" />
              </Field>
              <Field label="Notes" wide>
                <textarea className={TEXTAREA_CLASS} name="notes" rows={3} maxLength={1000} placeholder="Measurement provenance, review notes..." />
              </Field>
              <FormNote text="New records generate parametric 3D facet geometry as Draft and require review/approval before production." />
              <FormActions onCancel={() => setDialog(null)} busy={busy} />
            </form>
          )}
          {dialog === 'calibration' && (
            <form className="grid grid-cols-1 gap-3.5 md:grid-cols-2" onSubmit={(event) => void handleCreateCalibration(event)}>
              <Field label="Axis">
                <select className={INPUT_CLASS} name="axisName">
                  <option>X</option>
                  <option>Y</option>
                  <option>Z</option>
                  {snapshot?.machine.rotaryAxisEnabled && <option>A</option>}
                </select>
              </Field>
              <Field label="Method">
                <input className={INPUT_CLASS} name="method" required maxLength={120} placeholder="Documented measurement method" autoFocus />
              </Field>
              <Field label="Instrument / certificate">
                <input className={INPUT_CLASS} name="instrumentReference" required maxLength={120} placeholder="Instrument ID and certificate" />
              </Field>
              <Field label="Performed by">
                <input
                  className={INPUT_CLASS}
                  name="performedBy"
                  required
                  maxLength={80}
                  defaultValue={snapshot?.profile.activeOperator ?? 'A. Morgan'}
                />
              </Field>
              <Field label="Next due date">
                <input
                  className={INPUT_CLASS}
                  name="dueAt"
                  type="date"
                  required
                  min={new Date().toISOString().slice(0, 10)}
                  defaultValue={new Date(Date.now() + 90 * 86400000).toISOString().slice(0, 10)}
                />
              </Field>
              <Field label="Notes" wide>
                <textarea className={TEXTAREA_CLASS} name="note" rows={3} maxLength={1000} placeholder="Method and verification notes..." />
              </Field>
              <FormNote text="Manual certificates complement automated ±5 µm accuracy & backlash probes in the Calibration module." />
              <FormActions onCancel={() => setDialog(null)} busy={busy} />
            </form>
          )}
        </Modal>
      )}
    </div>
  );
}

function value(form: FormData, key: string) {
  const result = form.get(key);
  return typeof result === 'string' ? result : '';
}

export default App;
