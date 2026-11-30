import {
  Activity,
  AlarmClock,
  AlertCircle,
  ArrowUpRight,
  Bell,
  Cable,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Cpu,
  Gauge,
  Gem,
  ShieldCheck,
  Sparkles,
  Target,
  Thermometer,
  Wifi,
  Zap,
} from 'lucide-react';
import type {
  AxisConfiguration,
  AxisStatus,
  DashboardSnapshot,
  Job,
  MachineEvent,
  TelemetrySample,
} from '../../../shared/contracts';
import {
  AXIS_LETTER_CLASS,
  Button,
  HERO_ICON_TONES,
  LINK_BUTTON_CLASS,
  MetricCard,
  PANEL_CLASS,
  PanelHeading,
  ProgressBar,
  StatusBadge,
  StatusDot,
  TEXT_ACTION_CLASS,
  EmptyState,
  formatNumber,
  formatTime,
  getStateLabel,
  getStateTone,
} from '../components/UiPrimitives';

export type PageId =
  | 'dashboard'
  | 'machine'
  | 'hardware'
  | 'diamonds'
  | 'cutting'
  | 'polishing'
  | 'vision'
  | 'calibration'
  | 'jobs'
  | 'alarms'
  | 'reports'
  | 'settings';

const EVENT_SEVERITIES: Record<MachineEvent['severity'], { icon: string; label: string }> = {
  Info: { icon: 'bg-[#eff3fa] text-[#667eac]', label: 'text-[#7689ad]' },
  Warning: { icon: 'bg-[#fff5e3] text-[#b17c29]', label: 'text-[#b27b29]' },
  Critical: { icon: 'bg-[#fff0ef] text-[#bf555d]', label: 'text-[#be555d]' },
};

export function DashboardPage({
  snapshot,
  busy,
  onNavigate,
  onAcknowledge,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  busy: boolean;
  onNavigate: (page: PageId) => void;
  onAcknowledge: (id: string) => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const activeJobs = snapshot.jobs.filter((job) => job.status !== 'Complete');
  const openEvents = snapshot.events.filter((event) => !event.acknowledgedAt);
  const completedJobs = snapshot.jobs.filter((job) => job.status === 'Complete').length;
  const machineTone = getStateTone(snapshot.machine.state);
  const safetyHealthy = snapshot.safety.overallStatus === 'healthy_simulated';
  const safetyTripped = snapshot.safety.overallStatus === 'tripped_simulated';
  const isSim = snapshot.machine.operatingMode === 'simulation';

  const allAxisRows: { config: AxisConfiguration; live: AxisStatus | undefined }[] = snapshot.axisConfigs.map((cfg) => ({
    config: cfg,
    live: snapshot.axes.find((a) => a.axis === cfg.axis),
  }));

  const enabledHardware = snapshot.hardwareDevices.filter((d) => d.enabled);

  return (
    <>
      <section className="relative flex min-h-[112px] flex-wrap items-center justify-between gap-[15px] overflow-hidden rounded-[10px] border border-[#e5eaf2] bg-[linear-gradient(110deg,#fff_25%,#f5f8ff)] p-4 shadow-card before:absolute before:-top-[54px] before:right-[125px] before:h-[210px] before:w-[210px] before:rounded-full before:border before:border-[#6884c6]/8 before:content-[''] after:absolute after:-top-[21px] after:right-[157px] after:h-[144px] after:w-[144px] after:rounded-full after:border after:border-[#6884c6]/7 after:content-[''] md:gap-6 md:px-[23px] md:py-[21px] lg:flex-nowrap">
        <div className="z-1 flex min-w-[230px] flex-1 items-center gap-[14px] lg:flex-initial">
          <div className={`grid h-[45px] w-[45px] shrink-0 place-items-center rounded-[11px] border ${HERO_ICON_TONES[machineTone]}`}>
            <Activity size={21} />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="text-[8px] font-bold tracking-[1.05px] text-[#909bae]">
                {isSim ? 'SIMULATION MODE' : 'PRODUCTION · REAL HARDWARE'}
              </span>
              <StatusBadge
                label={isSim ? 'Virtual' : snapshot.machine.connected ? 'Live' : 'Offline'}
                tone={isSim ? 'warning' : snapshot.machine.connected ? 'success' : 'neutral'}
              />
            </div>
            <strong className="text-[17px] leading-[1.2] font-bold text-[#303e54]">
              {getStateLabel(snapshot.machine.state, snapshot.machine.simulation)}
            </strong>
            <span className="text-[9px] text-[#8793a5]">
              {snapshot.machine.connected
                ? `${snapshot.machine.controllerName} · Port ${snapshot.machine.endpoint}`
                : `Configured port ${snapshot.machine.endpoint} (${snapshot.machine.adapterId}) · waiting for controller`}
            </span>
          </div>
        </div>

        <div className="z-1 flex basis-full flex-wrap justify-start gap-x-[19px] gap-y-3 pl-0 md:gap-[14px] md:pl-[59px] lg:flex-1 lg:basis-auto lg:flex-nowrap lg:justify-end lg:gap-[clamp(14px,2.2vw,32px)] lg:pr-1 lg:pl-0">
          <div className="flex flex-col gap-1 md:gap-[6px]">
            <span className="text-[7px] font-bold tracking-[0.8px] text-[#9aa5b5] md:text-[8px]">CONTROLLER PORT</span>
            <strong className="font-mono text-[8px] font-semibold text-[#4a5870] md:text-[9.5px]">{snapshot.machine.endpoint}</strong>
          </div>
          <div className="flex flex-col gap-1 md:gap-[6px]">
            <span className="text-[7px] font-bold tracking-[0.8px] text-[#9aa5b5] md:text-[8px]">SPINDLE</span>
            <strong className="text-[8px] font-semibold text-[#4a5870] tabular-nums md:text-[10px]">
              {snapshot.spindle.running ? `${snapshot.spindle.measuredRpm} RPM` : snapshot.machine.testRigMode ? 'Locked (Test Rig)' : '0 RPM · Idle'}
            </strong>
          </div>
          <div className="flex flex-col gap-1 md:gap-[6px]">
            <span className="text-[7px] font-bold tracking-[0.8px] text-[#9aa5b5] md:text-[8px]">TEMP / VIBRATION</span>
            <strong className="text-[8px] font-semibold text-[#4a5870] tabular-nums md:text-[10px]">
              {snapshot.sensors.spindleTempC.toFixed(1)} °C · {snapshot.sensors.vibrationMmS.toFixed(2)} mm/s
            </strong>
          </div>
          <div className="flex flex-col gap-1 md:gap-[6px]">
            <span className="text-[7px] font-bold tracking-[0.8px] text-[#9aa5b5] md:text-[8px]">SAFETY CHAIN</span>
            <strong className={`text-[8px] font-semibold md:text-[10px] ${safetyTripped ? 'text-[#b94c55]' : safetyHealthy ? 'text-[#2e7f63]' : 'text-[#ad7a2d]'}`}>
              {safetyTripped ? 'Tripped (STO)' : safetyHealthy ? (isSim ? 'Healthy · Sim' : 'Healthy · Live') : 'Unknown · Offline'}
            </strong>
          </div>
        </div>

        <div className="z-1 flex flex-wrap items-center gap-2 lg:flex-col lg:items-end">
          <div className="flex items-center gap-2">
            {!isSim && !snapshot.machine.connected && (
              <Button
                disabled={busy}
                onClick={() =>
                  void onAction(
                    () =>
                      window.zyvora.connectSimulation({
                        adapterId: snapshot.profile.realControllerAdapter,
                        endpoint: snapshot.profile.realControllerEndpoint,
                        testRigMode: snapshot.profile.testRigMode,
                        rotaryAxisEnabled: snapshot.profile.rotaryAxisEnabled,
                      }),
                    `Connected to ${snapshot.profile.realControllerEndpoint}.`,
                  )
                }
              >
                <Wifi size={13} /> Connect hardware
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void onAction(
                  () => window.zyvora.switchOperatingMode(isSim ? 'production' : 'simulation'),
                  isSim ? 'Switched to Production Real Hardware Mode.' : 'Switched to Simulation Mode.',
                )
              }
            >
              <Sparkles size={13} /> {isSim ? 'Real Mode' : 'Simulation Mode'}
            </Button>
          </div>
          <div className="flex items-center gap-3">
            <button type="button" className={`${LINK_BUTTON_CLASS} max-md:text-[8px]`} onClick={() => onNavigate('hardware')}>
              Hardware & ports <ArrowUpRight size={14} />
            </button>
            <button type="button" className={`${LINK_BUTTON_CLASS} max-md:text-[8px]`} onClick={() => onNavigate('machine')}>
              Axis control <ArrowUpRight size={14} />
            </button>
          </div>
        </div>
      </section>

      <section className="my-[11px] grid grid-cols-2 gap-[9px] md:my-[15px] md:grid-cols-4 md:gap-[13px]" aria-label="Workspace summary">
        <MetricCard
          label="Hardware nodes"
          value={`${enabledHardware.length.toString().padStart(2, '0')} / ${snapshot.hardwareDevices.length.toString().padStart(2, '0')}`}
          detail={snapshot.machine.connected ? `${snapshot.machine.adapterId} online @ ${snapshot.machine.endpoint}` : `Offline · ${snapshot.machine.endpoint}`}
          icon={<Cpu size={18} />}
          tone={snapshot.machine.connected ? 'green' : 'blue'}
          trend="Hardware manager"
          onClick={() => onNavigate('hardware')}
        />
        <MetricCard
          label="Open jobs"
          value={activeJobs.length.toString().padStart(2, '0')}
          detail={`${completedJobs} completed · ${snapshot.executionRuns.length} runs`}
          icon={<ClipboardCheck size={18} />}
          tone="blue"
          trend="Production queue"
          onClick={() => onNavigate('jobs')}
        />
        <MetricCard
          label="Diamonds tracked"
          value={snapshot.diamonds.length.toString().padStart(2, '0')}
          detail={`${snapshot.diamonds.filter((d) => d.approvalStatus === 'Approved').length} approved geometries`}
          icon={<Gem size={18} />}
          tone="purple"
          trend="3D & Facets"
          onClick={() => onNavigate('diamonds')}
        />
        <MetricCard
          label="Events to review"
          value={openEvents.length.toString().padStart(2, '0')}
          detail={`±${snapshot.profile.positioningTargetUm} µm target · ${snapshot.calibrations.length} cal records`}
          icon={<Bell size={18} />}
          tone={openEvents.some((event) => event.severity !== 'Info') ? 'amber' : 'green'}
          trend="Event center"
          onClick={() => onNavigate('alarms')}
        />
      </section>

      <section className="grid grid-cols-1 gap-[14px] lg:grid-cols-[minmax(0,1.08fr)_minmax(330px,0.92fr)]">
        <div className={`${PANEL_CLASS} px-[17px] pt-[17px] pb-[14px]`}>
          <PanelHeading
            title="All axis positions (X · Y · Z · A)"
            subtitle="Live machine coordinates, commanded/work offsets, following error & encoder status"
            action="Axis controls"
            onAction={() => onNavigate('machine')}
          />
          <div className="flex flex-col">
            {allAxisRows.map(({ config, live }) => (
              <AxisSummary key={config.axis} config={config} axis={live} />
            ))}
          </div>
          <div className="mt-[10px] flex items-center justify-between gap-2 border-t border-[#f0f2f6] pt-[11px] text-[8px] text-[#9aa5b4]">
            <span className="flex items-center gap-[7px]">
              <span className="h-[6px] w-[6px] rounded-full bg-[#91a0b7]" /> Target tolerance: ±{snapshot.profile.positioningTargetUm} µm
            </span>
            <span>{isSim ? 'Simulated encoder feedback' : snapshot.machine.connected ? 'Live controller feedback' : 'Offline — connect hardware or switch to Simulation'}</span>
          </div>
        </div>

        <div className={`${PANEL_CLASS} px-[17px] pt-[17px] pb-[14px]`}>
          <PanelHeading
            title="Hardware connections & ports"
            subtitle="Configured controller, servo buses, spindle, camera & independent safety"
            action="Manage hardware"
            onAction={() => onNavigate('hardware')}
          />
          <div className="flex flex-col">
            {snapshot.hardwareDevices.slice(0, 6).map((device) => {
              const isPrimaryOnline = device.isPrimaryController && snapshot.machine.connected;
              const isProbeOnline = device.lastProbeOk === true;
              const isActive = device.enabled && (isPrimaryOnline || isProbeOnline || (isSim && snapshot.machine.connected));
              const badgeTone = !device.enabled
                ? 'neutral'
                : isPrimaryOnline || isProbeOnline
                  ? 'success'
                  : device.lastProbeOk === false
                    ? 'danger'
                    : isSim && snapshot.machine.connected
                      ? 'warning'
                      : 'neutral';
              const badgeLabel = !device.enabled
                ? 'Disabled'
                : isPrimaryOnline
                  ? isSim
                    ? 'Online (Sim)'
                    : 'Online (Live)'
                  : isProbeOnline
                    ? `OK (${device.lastLatencyMs ?? 0} ms)`
                    : device.lastProbeOk === false
                      ? 'Unreachable'
                      : isSim && snapshot.machine.connected
                        ? 'Simulated'
                        : 'Offline';

              return (
                <div key={device.id} className="flex items-center justify-between gap-2 border-t border-[#f0f2f6] py-2 first:border-t-0">
                  <div className="flex min-w-0 items-center gap-2">
                    <StatusDot active={isActive} />
                    <div className="min-w-0">
                      <div className="truncate text-[9px] font-semibold text-[#3e4c63]">{device.name}</div>
                      <div className="flex items-center gap-1.5 text-[7.5px] text-[#8d99a9]">
                        <code className="rounded bg-[#f4f6fa] px-1 py-0.5 font-mono text-[#465772]">{device.port}</code>
                        <span>· {device.baudOrRate}</span>
                      </div>
                    </div>
                  </div>
                  <StatusBadge label={badgeLabel} tone={badgeTone} />
                </div>
              );
            })}
          </div>
          <button
            type="button"
            className="mt-1 flex w-full cursor-pointer items-center justify-center gap-1 border-0 border-t border-[#f0f2f6] bg-transparent pt-3 text-[9px] font-semibold text-[#687eaf]"
            onClick={() => onNavigate('hardware')}
          >
            <Cable size={13} /> Open Hardware & Port Manager <ChevronRight size={14} />
          </button>
        </div>

        <div className={`${PANEL_CLASS} px-[17px] pt-[17px] pb-[14px]`}>
          <PanelHeading title="Motors, spindle & independent safety" subtitle="Process sensors & hardware safety chain (IEC 60204-1 / ISO 13849-1)" action="Polishing & Sensors" onAction={() => onNavigate('polishing')} />
          <div className="grid grid-cols-2 gap-2.5">
            <TelemetryBox icon={<Gauge size={14} />} label="Spindle speed" value={`${snapshot.spindle.measuredRpm} / ${snapshot.spindle.requestedRpm} RPM`} sub={`Load ${snapshot.spindle.loadPercent.toFixed(1)}% · ${snapshot.spindle.toolType}`} />
            <TelemetryBox icon={<Thermometer size={14} />} label="Spindle / Drive temp" value={`${snapshot.sensors.spindleTempC.toFixed(1)} °C`} sub={`Drive ${snapshot.sensors.driveTempC.toFixed(1)} °C · Amb ${snapshot.sensors.ambientTempC.toFixed(1)} °C`} />
            <TelemetryBox icon={<Activity size={14} />} label="Vibration & Pressure" value={`${snapshot.sensors.vibrationMmS.toFixed(2)} mm/s`} sub={`Force ${snapshot.sensors.polishingPressureN.toFixed(1)} N · Coolant ${snapshot.sensors.coolantFlowLpm.toFixed(1)} L/m`} />
            <TelemetryBox
              icon={<ShieldCheck size={14} />}
              label="Independent safety"
              value={snapshot.safety.overallStatus === 'healthy_simulated' ? (isSim ? 'E-Stop / STO OK (Sim)' : 'E-Stop / STO OK') : snapshot.safety.overallStatus === 'tripped_simulated' ? 'TRIPPED (STO Active)' : 'Unknown · Offline'}
              sub="Does not depend on Electron / OS"
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2 border-t border-[#f0f2f6] pt-2.5 text-[8px]">
            <StatusBadge label={`E-Stop: ${snapshot.safety.estopHealthy === null ? 'Unknown' : snapshot.safety.estopHealthy ? 'Closed' : 'TRIPPED'}`} tone={snapshot.safety.estopHealthy === false ? 'danger' : snapshot.safety.estopHealthy ? 'success' : 'warning'} />
            <StatusBadge label={`Door Interlock: ${snapshot.safety.guardDoorClosed === null ? 'Unknown' : snapshot.safety.guardDoorClosed ? 'Latched' : 'OPEN'}`} tone={snapshot.safety.guardDoorClosed === false ? 'danger' : snapshot.safety.guardDoorClosed ? 'success' : 'warning'} />
            <StatusBadge label={`STO: ${snapshot.safety.stoActive === null ? 'Unknown' : snapshot.safety.stoActive ? 'ENGAGED' : 'Released'}`} tone={snapshot.safety.stoActive ? 'danger' : snapshot.safety.stoActive === false ? 'success' : 'warning'} />
          </div>
        </div>

        <div className={`${PANEL_CLASS} px-[17px] pt-[17px] pb-[14px]`}>
          <PanelHeading title="Production queue & recent events" subtitle="Active orders & latest telemetry pulse" action="All jobs" onAction={() => onNavigate('jobs')} />
          <div className="mb-3 flex flex-col">
            {activeJobs.slice(0, 2).map((job) => (
              <QueueJob key={job.id} job={job} />
            ))}
            {activeJobs.length === 0 && <EmptyState title="Queue is clear" message="Create a job to begin organizing work." />}
          </div>
          <TelemetrySparkline samples={snapshot.telemetryHistory} />
          <div className="mt-2 flex flex-col border-t border-[#f0f2f6] pt-1">
            {snapshot.events.slice(0, 2).map((event) => (
              <EventRow key={event.id} event={event} onAcknowledge={onAcknowledge} compact />
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

function TelemetryBox({ icon, label, value, sub }: { icon: React.ReactNode; label: string; value: string; sub: string }) {
  return (
    <div className="rounded-[7px] border border-[#edf0f5] bg-[#fafbfd] p-2.5">
      <div className="flex items-center gap-1.5 text-[8px] font-bold text-[#8895a9]">
        {icon}
        <span>{label}</span>
      </div>
      <div className="mt-1 text-[11px] font-bold text-[#35435a] tabular-nums">{value}</div>
      <div className="mt-0.5 truncate text-[8px] text-[#929eaf]">{sub}</div>
    </div>
  );
}

function TelemetrySparkline({ samples }: { samples: TelemetrySample[] }) {
  const points = samples.length >= 2 ? samples : [
    { timestamp: '', spindleRpm: 0, pressureN: 0, tempC: 0, vibrationMmS: 0, maxFollowingErrorUm: 0 },
    { timestamp: '', spindleRpm: 0, pressureN: 0, tempC: 0, vibrationMmS: 0, maxFollowingErrorUm: 0 },
  ];
  const width = 460;
  const height = 64;
  const maxRpm = Math.max(4000, ...points.map((p) => p.spindleRpm));
  const path = points
    .map((p, idx) => {
      const x = (idx / Math.max(1, points.length - 1)) * width;
      const y = height - 8 - (p.spindleRpm / maxRpm) * (height - 18);
      return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="rounded-[6px] border border-[#eef1f6] bg-[#fafbfd] p-2">
      <div className="mb-1 flex items-center justify-between text-[8px] text-[#8895a9]">
        <span>Spindle & Motion Telemetry ({samples.length} buffered samples)</span>
        <span className="font-semibold text-[#536eae] tabular-nums">
          Latest: {points[points.length - 1].spindleRpm} RPM · {points[points.length - 1].tempC.toFixed(1)} °C
        </span>
      </div>
      <svg className="h-[52px] w-full overflow-visible" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Live telemetry history">
        <line x1="0" x2={width} y1={height - 8} y2={height - 8} stroke="#e8ecf2" strokeDasharray="3 4" />
        <line x1="0" x2={width} y1={14} y2={14} stroke="#e8ecf2" strokeDasharray="3 4" />
        <path d={path} fill="none" stroke="#4968b6" strokeWidth="2.2" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

function AxisSummary({ config, axis }: { config: AxisConfiguration; axis: AxisStatus | undefined }) {
  const valid = Boolean(config.enabled && axis && axis.statusQuality === 'valid');
  return (
    <div className="grid grid-cols-[minmax(95px,1fr)_minmax(75px,0.8fr)_minmax(75px,0.8fr)_minmax(65px,0.7fr)_68px] items-center gap-2 border-t border-[#f0f2f6] py-[9px] first:border-t-0">
      <div className="flex items-center gap-[9px]">
        <span className={AXIS_LETTER_CLASS}>{config.axis}</span>
        <div className="flex flex-col gap-[2px]">
          <strong className="text-[9px] font-semibold text-[#47546b]">{config.axis} axis</strong>
          <span className="text-[7.5px] text-[#9ba6b5]">
            {!config.enabled ? 'Disabled' : axis?.homed ? 'Referenced' : 'Not referenced'}
          </span>
        </div>
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="text-[7px] font-bold tracking-[0.5px] text-[#9aa5b4]">MACHINE</span>
        <strong className="text-[10.5px] font-semibold text-[#43516a] tabular-nums">
          {valid && axis ? formatNumber(axis.actualPosition) : '—'} <small className="text-[8px] font-normal text-[#98a2b1]">{config.unit}</small>
        </strong>
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="text-[7px] font-bold tracking-[0.5px] text-[#9aa5b4]">WORK (WCO)</span>
        <strong className="text-[10.5px] font-semibold text-[#43516a] tabular-nums">
          {valid && axis ? formatNumber(axis.workPosition) : '—'} <small className="text-[8px] font-normal text-[#98a2b1]">{config.unit}</small>
        </strong>
      </div>
      <div className="flex flex-col gap-0.5">
        <span className="text-[7px] font-bold tracking-[0.5px] text-[#9aa5b4]">ERR</span>
        <strong className="text-[9.5px] font-semibold text-[#55637a] tabular-nums">
          {valid && axis && axis.followingError !== null ? `${(axis.followingError * 1000).toFixed(1)} µm` : '—'}
        </strong>
      </div>
      <div className="flex items-center gap-[5px] text-[8px] text-[#8d99a9]">
        <StatusDot active={valid} />
        {!config.enabled ? 'disabled' : axis?.statusQuality ?? 'unknown'}
      </div>
    </div>
  );
}

function QueueJob({ job }: { job: Job }) {
  return (
    <div className="flex items-center gap-[9px] border-t border-[#f0f2f6] py-[9px] first:border-t-0">
      <div className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-lg bg-[#f0f3fa] text-[#647ab4]">
        {job.operation === 'Cutting' ? <Zap size={16} /> : job.operation === 'Polishing' ? <Sparkles size={16} /> : <Target size={16} />}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-[3px]">
        <strong className="truncate text-[9px] font-semibold text-[#4d5a70]">
          {job.jobNumber} <span className="font-normal text-[#7e8ba0]">· {job.shape}</span>
        </strong>
        <span className="truncate text-[8px] text-[#9ba5b4]">{job.customerReference || 'No customer reference'}</span>
        <ProgressBar progress={job.progress} className="mt-[3px]" />
      </div>
      <StatusBadge label={job.status} tone={job.status === 'In progress' ? 'success' : job.status === 'On hold' ? 'warning' : 'neutral'} />
    </div>
  );
}

export function EventRow({
  event,
  onAcknowledge,
  compact = false,
}: {
  event: MachineEvent;
  onAcknowledge: (id: string) => void;
  compact?: boolean;
}) {
  const severityStyle = EVENT_SEVERITIES[event.severity];
  return (
    <div className={`flex items-start gap-[10px] border-b border-[#f0f2f6] last:border-b-0 ${compact ? 'px-0 py-[8px]' : 'px-4 py-[13px]'}`}>
      <div className={`grid h-[29px] w-[29px] shrink-0 place-items-center rounded-lg ${severityStyle.icon}`}>
        {event.severity === 'Critical' ? <AlertCircle size={16} /> : event.severity === 'Warning' ? <AlarmClock size={16} /> : <Activity size={16} />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-[7px]">
          <strong className="text-[9px] text-[#48566c]">{event.eventCode}</strong>
          <span className={`text-[8px] font-semibold ${severityStyle.label}`}>{event.severity}</span>
          <span className="rounded bg-[#f1f4f9] px-1.5 py-0.5 text-[7px] font-semibold text-[#6f7e98]">{event.category}</span>
        </div>
        <p className="my-1 text-[9px] leading-[1.5] text-[#748196]">{event.message}</p>
        {!compact && event.recommendedAction && (
          <p className="mt-0 mb-1 text-[8px] text-[#556d9c]">Action: {event.recommendedAction}</p>
        )}
        <span className="text-[8px] text-[#a0aab8]">
          {event.source} · State: {event.machineStateAtEvent} · {formatTime(event.timestamp)}
        </span>
      </div>
      {event.acknowledgedAt ? (
        <span className="inline-flex items-center gap-[3px] self-center text-[8px] whitespace-nowrap text-[#38866d]">
          <Check size={14} /> Acknowledged
        </span>
      ) : (
        <button type="button" className={`${TEXT_ACTION_CLASS} self-center`} onClick={() => onAcknowledge(event.id)}>
          Acknowledge
        </button>
      )}
    </div>
  );
}
