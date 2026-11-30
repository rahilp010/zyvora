import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Axis3D,
  Bell,
  Boxes,
  Camera,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Cpu,
  Ellipsis,
  FileBarChart2,
  Gem,
  LayoutDashboard,
  Menu,
  Plus,
  Settings2,
  Sparkles,
  Target,
  X,
  Zap,
} from 'lucide-react';
import type { DashboardSnapshot, Job } from '../../shared/contracts';
import {
  Button,
  EYEBROW_CLASS,
  Field,
  FormActions,
  FormNote,
  ICON_BUTTON_CLASS,
  INPUT_CLASS,
  LoadingState,
  Modal,
  NoticeBanner,
  PILL_CLASS,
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

const navigation: { id: PageId; label: string; icon: typeof LayoutDashboard; group: string }[] = [
  { id: 'dashboard', label: 'Machine dashboard', icon: LayoutDashboard, group: 'WORKSPACE' },
  { id: 'machine', label: 'Axis & 3D control', icon: Axis3D, group: 'WORKSPACE' },
  { id: 'hardware', label: 'Hardware manager', icon: Cpu, group: 'WORKSPACE' },
  { id: 'diamonds', label: 'Diamond & geometry', icon: Gem, group: 'DESIGN & PROCESS' },
  { id: 'cutting', label: 'Automatic cutting', icon: Zap, group: 'DESIGN & PROCESS' },
  { id: 'polishing', label: 'Automatic polishing', icon: Sparkles, group: 'DESIGN & PROCESS' },
  { id: 'vision', label: 'Camera & vision', icon: Camera, group: 'QUALITY & JOBS' },
  { id: 'calibration', label: 'Calibration', icon: Target, group: 'QUALITY & JOBS' },
  { id: 'jobs', label: 'Job management', icon: Boxes, group: 'QUALITY & JOBS' },
  { id: 'alarms', label: 'Events & alarms', icon: Bell, group: 'SYSTEM' },
  { id: 'reports', label: 'Reports & PDF', icon: FileBarChart2, group: 'SYSTEM' },
  { id: 'settings', label: 'Settings & safety', icon: Settings2, group: 'SYSTEM' },
];

const pageTitles: Record<PageId, { title: string; subtitle: string }> = {
  dashboard: { title: 'Machine dashboard', subtitle: 'Live machine status, axis feedback, spindle speed, temperature, alarms and job progress.' },
  machine: { title: 'Axis control & 3D view', subtitle: 'Manual X/Y/Z/(A) movement, jog controls, homing, work zeroing, limits & controller adapters.' },
  hardware: { title: 'Hardware manager', subtitle: 'Inspect hardware status, device names, ports, protocols, live telemetry & host port discovery.' },
  diamonds: { title: 'Diamond design & geometry', subtitle: 'Diamond shape, 3D parametric preview, dimensions, facet angles & polishing parameters.' },
  cutting: { title: 'Automatic cutting', subtitle: 'Load verified cutting programs, simulate 3D toolpaths, execute operations and monitor feedback.' },
  polishing: { title: 'Automatic polishing', subtitle: 'Polishing sequences, controlled pressure, spindle speed and real-time process monitoring.' },
  vision: { title: 'Camera & vision system', subtitle: 'Coaxial camera alignment, diamond orientation detection and optical dimension measurement.' },
  calibration: { title: 'Calibration & metrology', subtitle: 'Axis calibration, encoder verification, backlash compensation and ±5 µm accuracy testing.' },
  jobs: { title: 'Job management', subtitle: 'Diamond records, operator details, process history, measurements and PDF job sheets.' },
  alarms: { title: 'Events & alarms', subtitle: 'Categorized system faults, safety trips and operator acknowledgement log.' },
  reports: { title: 'Reports & PDF export', subtitle: 'Generate printable PDF production, job sheet & calibration reports or JSON exports.' },
  settings: { title: 'System settings & discovery', subtitle: 'Hardware discovery worksheet, axis limits, safety checklist (IEC 60204-1 / ISO 13849-1) & backups.' },
};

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
    const timer = window.setInterval(() => void refresh(), 1200);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const runAction = useCallback(
    async (action: () => Promise<unknown>, successMessage: string): Promise<boolean> => {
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
    },
    [refresh],
  );

  const activePage = pageTitles[page];
  const openPage = (nextPage: PageId) => {
    setPage(nextPage);
    setMobileNavOpen(false);
    setSearch('');
  };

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
    <div className="flex min-h-screen w-full">
      <aside
        className={`fixed inset-y-0 left-0 z-20 flex w-[252px] flex-col bg-navy px-[14px] pt-[21px] pb-[14px] text-[#d7ddea] max-md:transition-transform max-md:duration-200 max-md:ease-out md:w-[220px] xl:w-[252px] ${
          mobileNavOpen ? 'max-md:translate-x-0' : 'max-md:-translate-x-full'
        }`}
      >
        <div className="flex h-[45px] items-center gap-[11px] px-2">
          <img className="block h-9 w-9 shrink-0 rounded-[10px] shadow-[0_4px_12px_rgba(5,12,24,0.24)]" src="./zyvora-mark.svg" alt="" />
          <div className="flex flex-col gap-[3px]">
            <span className="text-[14px] leading-none font-extrabold tracking-[1.65px] text-white">ZYVORA</span>
            <span className="text-[8px] font-bold tracking-[1.34px] text-[#8d9bb2]">BY ENVY GROUP</span>
          </div>
          <button
            type="button"
            className={`${ICON_BUTTON_CLASS} ml-auto md:hidden`}
            aria-label="Close navigation"
            onClick={() => setMobileNavOpen(false)}
          >
            <X size={18} />
          </button>
        </div>

        <div className="mx-[2px] mt-[22px] mb-[18px] flex items-center gap-[9px] rounded-[9px] border border-[#2d3b52] bg-[#212f46] px-[9px] py-[10px]">
          <div className="grid h-[31px] w-[31px] shrink-0 place-items-center rounded-lg border border-white/12 bg-[linear-gradient(145deg,#657cbd,#435783)] text-[12px] font-bold text-[#e8eeff]">
            Z
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <strong className="truncate text-[11px] font-semibold text-[#f1f3f8]">
              {snapshot?.profile.machineModel ?? 'Diamond cell'}
            </strong>
            <span className="truncate text-[10px] text-[#8e9bb0]">
              {snapshot?.machine.operatingMode === 'simulation' ? 'SIM' : 'REAL'} · {snapshot?.machine.adapterId ?? 'modbus-tcp'} ·{' '}
              {snapshot?.machine.rotaryAxisEnabled ? 'X/Y/Z/A' : 'X/Y/Z'}
            </span>
          </div>
          <ChevronDown size={15} className="text-[#78879e]" />
        </div>

        <nav className="scrollbar-navy flex-1 overflow-auto" aria-label="Main navigation">
          {['WORKSPACE', 'DESIGN & PROCESS', 'QUALITY & JOBS', 'SYSTEM'].map((group) => (
            <div className="mb-[17px]" key={group}>
              <span className="mx-[10px] mb-1.5 block text-[9px] font-bold tracking-[1.16px] text-[#728198]">{group}</span>
              {navigation
                .filter((item) => item.group === group)
                .map(({ id, label, icon: Icon }) => {
                  const active = page === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`relative my-[2px] flex w-full cursor-pointer items-center gap-[11px] rounded-[7px] border-0 px-[11px] py-[9px] text-left text-[11px] font-medium transition-[background-color,color] duration-150 ease-out ${
                        active
                          ? 'bg-[#2a3952] text-white shadow-[inset_2px_0_#91a7ed]'
                          : 'bg-transparent text-[#a7b2c4] hover:bg-white/[0.055] hover:text-white'
                      }`}
                      onClick={() => openPage(id)}
                    >
                      <Icon size={16} strokeWidth={1.9} className={active ? 'text-[#a3b6ff]' : undefined} />
                      <span>{label}</span>
                      {id === 'alarms' &&
                        snapshot?.events.some((item) => !item.acknowledgedAt && item.severity !== 'Info') && (
                          <span aria-hidden="true" className="ml-auto h-[6px] w-[6px] rounded-full bg-[#efa851]" />
                        )}
                    </button>
                  );
                })}
            </div>
          ))}
        </nav>

        <div className="mt-2">
          <div className="rounded-[9px] border border-[#2b3b53] bg-[#202f46] px-3 pt-2.5 pb-[10px]">
            <div className="mb-[8px] grid h-[25px] w-[25px] place-items-center rounded-[7px] bg-[#2b3d5a] text-[#a7b9f1]">
              <CircleHelp size={15} />
            </div>
            <strong className="text-[10px] text-[#e3e8f0]">Independent safety</strong>
            <p className="mt-[4px] mb-1.5 text-[9px] leading-[1.45] text-[#8795aa]">
              E-stop, limits, interlocks & STO remain independent of Electron.
            </p>
            <button
              type="button"
              className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-[9px] font-semibold text-[#a9bbf0]"
              onClick={() => openPage('settings')}
            >
              Safety & discovery <ChevronRight size={14} />
            </button>
          </div>
          <div className="mt-[11px] flex items-center gap-[9px] border-t border-[#2c394e] px-[5px] pt-[10px] pb-[3px]">
            <div className="grid h-[31px] w-[31px] shrink-0 place-items-center rounded-full border border-white/12 bg-[#364966] text-[9px] font-bold text-[#d9e7ff]">
              {(snapshot?.profile.activeOperator ?? 'AM').slice(0, 2).toUpperCase()}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <strong className="truncate text-[11px] font-semibold text-[#f1f3f8]">
                {snapshot?.profile.activeOperator ?? 'A. Morgan'}
              </strong>
              <span className="truncate text-[10px] text-[#8e9bb0]">
                {snapshot?.profile.activeRole ?? 'Administrator'}
              </span>
            </div>
            <Ellipsis size={18} className="text-[#78879e]" />
          </div>
        </div>
      </aside>

      {mobileNavOpen && (
        <button
          type="button"
          className="fixed inset-0 z-15 block border-0 bg-[#111a2a]/35 md:hidden"
          aria-label="Close navigation overlay"
          onClick={() => setMobileNavOpen(false)}
        />
      )}

      <main className="ml-0 min-h-screen w-full min-w-0 md:ml-[220px] md:w-[calc(100%-220px)] xl:ml-[252px] xl:w-[calc(100%-252px)]">
        <header className="sticky top-0 z-10 flex h-[56px] items-center justify-between border-b border-[#e9edf3] bg-white/92 px-[14px] backdrop-blur-md md:h-[62px] md:px-[23px] xl:px-[35px] 2xl:px-12">
          <div className="flex items-center max-md:gap-[7px]">
            <button
              type="button"
              className={`${ICON_BUTTON_CLASS} md:hidden`}
              aria-label="Open navigation"
              onClick={() => setMobileNavOpen(true)}
            >
              <Menu size={19} />
            </button>
            <div className="flex items-center gap-[6px] text-[10px] text-[#a2adbd] md:gap-[10px]">
              <img className="h-[18px] w-[18px] rounded-[5px]" src="./zyvora-mark.svg" alt="" />
              <span className="text-[9px] font-bold tracking-[0.8px] text-[#8b97a9] max-md:hidden">ZYVORA</span>
              <ChevronRight size={14} />
              <strong className="text-[11px] font-semibold text-[#34425a]">{activePage.title}</strong>
            </div>
          </div>

          <div className="flex items-center gap-2 md:gap-[12px]">
            <div
              className={`inline-flex items-center gap-[7px] rounded-[5px] border px-[7px] py-[5px] text-[7.5px] font-bold tracking-[0.7px] whitespace-nowrap md:px-[9px] md:text-[8px] ${
                snapshot?.machine.operatingMode === 'simulation'
                  ? 'border-[#f3e8cf] bg-[#fff8e9] text-[#a56d1c]'
                  : snapshot?.machine.connected
                    ? 'border-[#ccebd9] bg-[#ecf9f2] text-[#267b5d]'
                    : 'border-[#dfe5ef] bg-[#f5f7fb] text-[#4e5d75]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`h-[6px] w-[6px] rounded-full ${
                  snapshot?.machine.operatingMode === 'simulation'
                    ? 'bg-[#d39a3c] shadow-[0_0_0_3px_rgba(211,154,60,0.13)]'
                    : snapshot?.machine.connected
                      ? 'bg-[#349b72] shadow-[0_0_0_3px_#dff4e9]'
                      : 'bg-[#8d99a9]'
                }`}
              />
              {snapshot?.machine.operatingMode === 'simulation'
                ? snapshot?.machine.testRigMode
                  ? 'SIMULATION · TEST RIG'
                  : 'SIMULATION MODE'
                : snapshot?.machine.connected
                  ? 'PRODUCTION · ONLINE'
                  : 'PRODUCTION · REAL MODE'}
            </div>

            <button
              type="button"
              disabled={busy || !snapshot}
              onClick={() => {
                const nextMode = snapshot?.machine.operatingMode === 'simulation' ? 'production' : 'simulation';
                void runAction(
                  () => window.zyvora.switchOperatingMode(nextMode),
                  nextMode === 'simulation'
                    ? 'Switched to Simulation Mode (virtual controller connected).'
                    : 'Switched to Production Real Hardware Mode.',
                );
              }}
              className={`inline-flex h-[28px] cursor-pointer items-center gap-1.5 rounded-[5px] border px-2.5 text-[8.5px] font-semibold whitespace-nowrap transition-colors ${
                snapshot?.machine.operatingMode === 'simulation'
                  ? 'border-[#cce3d6] bg-[#f1faf5] text-[#267658] hover:not-disabled:bg-[#e3f5eb]'
                  : 'border-[#f0dec0] bg-[#fffaf0] text-[#9b6618] hover:not-disabled:bg-[#fef2d9]'
              }`}
              title={
                snapshot?.machine.operatingMode === 'simulation'
                  ? 'Return to Production Real Hardware Mode'
                  : 'Switch to Simulation Mode for virtual dry-runs'
              }
            >
              <Sparkles size={12} />
              <span>{snapshot?.machine.operatingMode === 'simulation' ? 'Switch to Real Mode' : 'Switch to Simulation'}</span>
            </button>

            <button
              type="button"
              className={`${ICON_BUTTON_CLASS} relative`}
              aria-label="View events"
              onClick={() => openPage('alarms')}
            >
              <Bell size={18} />
              {snapshot?.events.some((event) => !event.acknowledgedAt && event.severity !== 'Info') && (
                <span aria-hidden="true" className="absolute top-[5px] right-[6px] h-[6px] w-[6px] rounded-full border border-white bg-[#d77b61]" />
              )}
            </button>
            <div className="hidden h-[22px] w-px bg-[#e9edf2] md:block" />
            <span className="hidden text-[10px] text-[#8b97a9] md:inline">
              {new Date().toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}
            </span>
          </div>
        </header>

        <div className="mx-auto w-full max-w-[1500px] px-[14px] pt-[19px] pb-[56px] md:px-[23px] md:pt-[26px] xl:px-[35px] 2xl:px-12">
          <div className="mb-[17px] flex items-start justify-between gap-5 md:mb-[23px] md:items-end">
            <div>
              <div className={EYEBROW_CLASS}>
                {snapshot?.machine.operatingMode === 'simulation' ? 'SIMULATION WORKSPACE' : 'PRODUCTION WORKSPACE'}{' '}
                <span className="px-[5px] text-[#9cabc0]">•</span> {snapshot?.machine.adapterId ?? 'modbus-tcp'}{' '}
                <span className="px-[5px] text-[#9cabc0]">•</span> {snapshot?.machine.endpoint ?? '192.168.10.50:502'}
              </div>
              <h1 className="mt-[7px] mb-[5px] text-[21px] leading-[1.2] font-bold tracking-[-0.5px] text-[#26344b] md:text-[24px]">
                {activePage.title}
              </h1>
              <p className="m-0 text-[10px] text-[#8692a4] max-md:max-w-[300px] max-md:leading-[1.5] md:text-[11px]">
                {activePage.subtitle}
              </p>
            </div>
            {page === 'calibration' && (
              <Button className="max-md:mt-[15px]" onClick={() => setDialog('calibration')}>
                <Plus size={16} /> Add record
              </Button>
            )}
          </div>

          {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError('')} />}
          {notice && <NoticeBanner tone="success" message={notice} onDismiss={() => setNotice('')} />}

          {renderPage()}

          <footer className="mt-[25px] flex justify-between border-t border-[#e8ecf1] pt-[13px] text-[7px] text-[#a0a9b7] md:text-[9px]">
            <span>ZYVORA • Local machine workspace</span>
            <span>Precision diamond control platform v0.1.0</span>
          </footer>
        </div>
      </main>

      <footer
        className="fixed right-0 bottom-0 left-0 z-12 flex h-[30px] items-center justify-between gap-2 border-t border-[#e5e9f0] bg-white/97 px-3 text-[9px] text-[#64728a] shadow-statusbar md:left-[220px] md:h-8 md:gap-[14px] md:px-5 xl:left-[252px]"
        aria-label="Application status"
      >
        <div className="flex min-w-0 items-center gap-[7px] whitespace-nowrap">
          <img className="h-[18px] w-[18px] rounded-[5px]" src="./zyvora-mark.svg" alt="" />
          <strong className="text-[9px] tracking-[1px] text-[#33425a]">ZYVORA</strong>
          <span className="hidden text-[8px] font-bold tracking-[0.8px] text-[#9aa4b3] md:inline">WORKSPACE</span>
        </div>
        <div className="flex min-w-0 items-center gap-[6px] whitespace-nowrap text-[#8d98a9] md:gap-[7px]">
          <span
            aria-hidden="true"
            className={`h-[6px] w-[6px] shrink-0 rounded-full ${
              snapshot?.machine.operatingMode === 'simulation'
                ? 'bg-[#d39a3c] shadow-[0_0_0_3px_rgba(211,154,60,0.13)]'
                : snapshot?.machine.connected
                  ? 'bg-[#349b72] shadow-[0_0_0_3px_#dff4e9]'
                  : 'bg-[#8d99a9]'
            }`}
          />
          <strong
            className={`text-[7px] tracking-[0.6px] md:text-[8px] ${
              snapshot?.machine.operatingMode === 'simulation'
                ? 'text-[#a56d1c]'
                : snapshot?.machine.connected
                  ? 'text-[#267b5d]'
                  : 'text-[#55637a]'
            }`}
          >
            {snapshot?.machine.operatingMode === 'simulation'
              ? snapshot?.machine.testRigMode
                ? 'SIMULATION · TEST-RIG'
                : 'SIMULATION MODE'
              : snapshot?.machine.connected
                ? 'PRODUCTION · HARDWARE ONLINE'
                : 'PRODUCTION · REAL MODE'}
          </strong>
          <span className="h-[13px] w-px bg-[#e4e8ef]" />
          <span className="hidden lg:inline">
            {snapshot?.machine.connected
              ? `${snapshot.machine.controllerName} (${snapshot.machine.endpoint})`
              : `Offline · ${snapshot?.machine.adapterId ?? 'modbus-tcp'} @ ${snapshot?.machine.endpoint ?? '192.168.10.50:502'}`}
          </span>
        </div>
        <span className="text-[8px] whitespace-nowrap text-[#98a2b1] tabular-nums md:text-[9px]">v0.1.0</span>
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
            <form className="grid grid-cols-1 gap-[13px] md:grid-cols-2" onSubmit={(event) => void handleCreateJob(event)}>
              <Field label="Job number">
                <input className={INPUT_CLASS} name="jobNumber" required maxLength={40} placeholder="e.g. JOB-2410" autoFocus />
              </Field>
              <Field label="Customer reference">
                <input className={INPUT_CLASS} name="customerReference" maxLength={120} placeholder="Customer / work order" />
              </Field>
              <Field label="Linked Diamond">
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
            <form className="grid grid-cols-1 gap-[13px] md:grid-cols-2" onSubmit={(event) => void handleCreateDiamond(event)}>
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
            <form className="grid grid-cols-1 gap-[13px] md:grid-cols-2" onSubmit={(event) => void handleCreateCalibration(event)}>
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
