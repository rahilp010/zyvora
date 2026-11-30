import {
  Activity,
  AlertCircle,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  Cable,
  Check,
  ChevronRight,
  ClipboardList,
  Clock,
  Cpu,
  Crosshair,
  Diamond,
  Disc3,
  Gauge,
  ShieldCheck,
  Slice,
  Thermometer,
  Wifi,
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
  EmptyState,
  HERO_ICON_TONES,
  LINK_BUTTON_CLASS,
  MetricCard,
  PANEL_CLASS,
  PanelHeading,
  ProgressBar,
  StatusBadge,
  StatusDot,
  TEXT_ACTION_CLASS,
  VernierToleranceBar,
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
  Info: { icon: 'border-line bg-surface-subtle text-brand', label: 'text-brand' },
  Warning: { icon: 'border-[#F3DFB8] bg-[#FEF7EA] text-warn', label: 'text-warn' },
  Critical: { icon: 'border-[#F3C5C5] bg-[#FEF2F2] text-danger', label: 'text-danger' },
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
      <section className={`${PANEL_CLASS} flex flex-col gap-4 p-5`}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 basis-[280px] items-center gap-3.5">
            <div className={`grid h-11 w-11 shrink-0 place-items-center rounded-[8px] border ${HERO_ICON_TONES[machineTone]}`}>
              <Activity size={20} strokeWidth={1.65} />
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-medium text-muted">
                  {isSim ? 'Simulation mode' : 'Production hardware'}
                </span>
                <StatusBadge
                  label={isSim ? 'Virtual' : snapshot.machine.connected ? 'Live' : 'Offline'}
                  tone={isSim ? 'warning' : snapshot.machine.connected ? 'success' : 'neutral'}
                />
              </div>
              <strong className="text-[19px] leading-tight font-semibold tracking-[-0.015em] text-ink">
                {getStateLabel(snapshot.machine.state, snapshot.machine.simulation)}
              </strong>
              <span className="text-[12.5px] leading-[1.4] text-muted">
                {snapshot.machine.connected
                  ? `${snapshot.machine.controllerName} · ${snapshot.machine.endpoint}`
                  : `Configured ${snapshot.machine.endpoint} (${snapshot.machine.adapterId}) · waiting for controller`}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
            <div className="flex flex-wrap items-center gap-2">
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
                  <Wifi size={15} strokeWidth={1.65} /> Connect hardware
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
                <ArrowLeftRight size={15} strokeWidth={1.65} /> {isSim ? 'Real mode' : 'Simulation mode'}
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-4">
              <button type="button" className={LINK_BUTTON_CLASS} onClick={() => onNavigate('hardware')}>
                Hardware &amp; ports <ArrowUpRight size={14} strokeWidth={1.65} />
              </button>
              <button type="button" className={LINK_BUTTON_CLASS} onClick={() => onNavigate('machine')}>
                Axis control <ArrowUpRight size={14} strokeWidth={1.65} />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-line-subtle pt-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="flex min-w-0 flex-col gap-1 rounded-[6px] border border-line-subtle bg-surface-subtle px-3.5 py-2.5">
            <span className="text-[12px] text-muted">Controller port</span>
            <strong className="truncate font-mono text-[13px] font-medium text-ink" title={snapshot.machine.endpoint}>
              {snapshot.machine.endpoint}
            </strong>
          </div>
          <div className="flex min-w-0 flex-col gap-1 rounded-[6px] border border-line-subtle bg-surface-subtle px-3.5 py-2.5">
            <span className="text-[12px] text-muted">Spindle</span>
            <strong className="truncate font-mono text-[13px] font-medium text-ink tabular-nums">
              {snapshot.spindle.running ? `${snapshot.spindle.measuredRpm} RPM` : snapshot.machine.testRigMode ? 'Locked (Test Rig)' : '0 RPM · Idle'}
            </strong>
          </div>
          <div className="flex min-w-0 flex-col gap-1 rounded-[6px] border border-line-subtle bg-surface-subtle px-3.5 py-2.5">
            <span className="text-[12px] text-muted">Temp / vibration</span>
            <strong className="truncate font-mono text-[13px] font-medium text-ink tabular-nums">
              {snapshot.sensors.spindleTempC.toFixed(1)} °C · {snapshot.sensors.vibrationMmS.toFixed(2)} mm/s
            </strong>
          </div>
          <div className="flex min-w-0 flex-col gap-1 rounded-[6px] border border-line-subtle bg-surface-subtle px-3.5 py-2.5">
            <span className="text-[12px] text-muted">Safety chain</span>
            <strong className={`truncate text-[13px] font-semibold ${safetyTripped ? 'text-danger' : safetyHealthy ? 'text-ok' : 'text-warn'}`}>
              {safetyTripped ? 'Tripped (STO)' : safetyHealthy ? (isSim ? 'Healthy · Sim' : 'Healthy · Live') : 'Unknown · Offline'}
            </strong>
          </div>
        </div>
      </section>

      <section className="my-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4" aria-label="Workspace summary">
        <MetricCard
          label="Hardware nodes"
          value={`${enabledHardware.length.toString().padStart(2, '0')} / ${snapshot.hardwareDevices.length.toString().padStart(2, '0')}`}
          detail={snapshot.machine.connected ? `${snapshot.machine.adapterId} online` : `Offline · ${snapshot.machine.endpoint}`}
          icon={<Cpu size={16} strokeWidth={1.65} />}
          tone={snapshot.machine.connected ? 'success' : 'neutral'}
          trend="Manage"
          onClick={() => onNavigate('hardware')}
        />
        <MetricCard
          label="Open jobs"
          value={activeJobs.length.toString().padStart(2, '0')}
          detail={`${completedJobs} completed · ${snapshot.executionRuns.length} runs`}
          icon={<ClipboardList size={16} strokeWidth={1.65} />}
          tone="brand"
          trend="Queue"
          onClick={() => onNavigate('jobs')}
        />
        <MetricCard
          label="Diamonds tracked"
          value={snapshot.diamonds.length.toString().padStart(2, '0')}
          detail={`${snapshot.diamonds.filter((d) => d.approvalStatus === 'Approved').length} approved geometries`}
          icon={<Diamond size={16} strokeWidth={1.65} />}
          tone="neutral"
          trend="3D & facets"
          onClick={() => onNavigate('diamonds')}
        />
        <MetricCard
          label="Events to review"
          value={openEvents.length.toString().padStart(2, '0')}
          detail={`±${snapshot.profile.positioningTargetUm} µm target · ${snapshot.calibrations.length} cal records`}
          icon={<Bell size={16} strokeWidth={1.65} />}
          tone={openEvents.some((event) => event.severity !== 'Info') ? 'warning' : 'success'}
          trend="Events"
          onClick={() => onNavigate('alarms')}
        />
      </section>

      <section className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.12fr)_minmax(340px,0.88fr)]">
        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading
            title="All axis positions (X · Y · Z · A)"
            subtitle="Machine coordinates, work offsets (WCO), following error against tolerance & encoder status"
            action="Axis controls"
            onAction={() => onNavigate('machine')}
          />
          <div className="flex flex-col">
            {allAxisRows.map(({ config, live }) => (
              <AxisSummary
                key={config.axis}
                config={config}
                axis={live}
                toleranceUm={snapshot.profile.positioningTargetUm || 5}
              />
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3 text-[12px] text-muted">
            <span className="flex items-center gap-2">
              <StatusDot tone="success" /> Target tolerance: ±{snapshot.profile.positioningTargetUm} µm
            </span>
            <span>{isSim ? 'Simulated encoder feedback' : snapshot.machine.connected ? 'Live controller feedback' : 'Offline — connect hardware or switch to Simulation'}</span>
          </div>
        </div>

        <div className={`${PANEL_CLASS} flex flex-col p-5`}>
          <PanelHeading
            title="Hardware connections & ports"
            subtitle="Configured controller, servo buses, spindle, camera & independent safety"
            action="Manage hardware"
            onAction={() => onNavigate('hardware')}
          />
          <div className="flex flex-1 flex-col">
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
                <div key={device.id} className="flex items-center justify-between gap-3 border-t border-line-subtle py-2.5 first:border-t-0">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <StatusDot active={isActive} />
                    <div className="min-w-0">
                      <div className="truncate text-[13px] font-medium text-ink">{device.name}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[12px] text-muted">
                        <code className="rounded bg-surface-subtle px-1.5 py-0.5 font-mono text-[11.5px] text-ink-secondary">{device.port}</code>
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
            className="mt-2 flex w-full cursor-pointer items-center justify-center gap-1.5 border-0 border-t border-line-subtle bg-transparent pt-3 text-[12.5px] font-medium text-brand hover:text-brand-dark"
            onClick={() => onNavigate('hardware')}
          >
            <Cable size={14} strokeWidth={1.65} /> Open Hardware &amp; Port Manager <ChevronRight size={14} strokeWidth={1.65} />
          </button>
        </div>

        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading
            title="Motors, spindle & independent safety"
            subtitle="Process sensors & hardware safety chain (IEC 60204-1 / ISO 13849-1)"
            action="Polishing & sensors"
            onAction={() => onNavigate('polishing')}
          />
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <TelemetryBox
              icon={<Gauge size={15} strokeWidth={1.65} />}
              label="Spindle speed"
              value={`${snapshot.spindle.measuredRpm} / ${snapshot.spindle.requestedRpm} RPM`}
              sub={`Load ${snapshot.spindle.loadPercent.toFixed(1)}% · ${snapshot.spindle.toolType}`}
            />
            <TelemetryBox
              icon={<Thermometer size={15} strokeWidth={1.65} />}
              label="Spindle / drive temp"
              value={`${snapshot.sensors.spindleTempC.toFixed(1)} °C`}
              sub={`Drive ${snapshot.sensors.driveTempC.toFixed(1)} °C · Amb ${snapshot.sensors.ambientTempC.toFixed(1)} °C`}
            />
            <TelemetryBox
              icon={<Activity size={15} strokeWidth={1.65} />}
              label="Vibration & pressure"
              value={`${snapshot.sensors.vibrationMmS.toFixed(2)} mm/s`}
              sub={`Force ${snapshot.sensors.polishingPressureN.toFixed(1)} N · Coolant ${snapshot.sensors.coolantFlowLpm.toFixed(1)} L/m`}
            />
            <TelemetryBox
              icon={<ShieldCheck size={15} strokeWidth={1.65} />}
              label="Independent safety"
              value={
                snapshot.safety.overallStatus === 'healthy_simulated'
                  ? isSim
                    ? 'E-Stop / STO OK (Sim)'
                    : 'E-Stop / STO OK'
                  : snapshot.safety.overallStatus === 'tripped_simulated'
                    ? 'TRIPPED (STO Active)'
                    : 'Unknown · Offline'
              }
              sub="Does not depend on Electron / OS"
            />
          </div>
          <div className="mt-3.5 flex flex-wrap gap-2 border-t border-line-subtle pt-3">
            <StatusBadge
              label={`E-Stop: ${snapshot.safety.estopHealthy === null ? 'Unknown' : snapshot.safety.estopHealthy ? 'Closed' : 'TRIPPED'}`}
              tone={snapshot.safety.estopHealthy === false ? 'danger' : snapshot.safety.estopHealthy ? 'success' : 'warning'}
            />
            <StatusBadge
              label={`Door Interlock: ${snapshot.safety.guardDoorClosed === null ? 'Unknown' : snapshot.safety.guardDoorClosed ? 'Latched' : 'OPEN'}`}
              tone={snapshot.safety.guardDoorClosed === false ? 'danger' : snapshot.safety.guardDoorClosed ? 'success' : 'warning'}
            />
            <StatusBadge
              label={`STO: ${snapshot.safety.stoActive === null ? 'Unknown' : snapshot.safety.stoActive ? 'ENGAGED' : 'Released'}`}
              tone={snapshot.safety.stoActive ? 'danger' : snapshot.safety.stoActive === false ? 'success' : 'warning'}
            />
          </div>
        </div>

        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Production queue & recent events" subtitle="Active orders & latest telemetry pulse" action="All jobs" onAction={() => onNavigate('jobs')} />
          <div className="mb-3 flex flex-col">
            {activeJobs.slice(0, 2).map((job) => (
              <QueueJob key={job.id} job={job} />
            ))}
            {activeJobs.length === 0 && <EmptyState title="Queue is clear" message="Create a job to begin organizing work." />}
          </div>
          <TelemetrySparkline samples={snapshot.telemetryHistory} />
          <div className="mt-3 flex flex-col border-t border-line-subtle pt-1">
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
    <div className="rounded-[6px] border border-line bg-surface-subtle p-3">
      <div className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
        <span className="text-brand">{icon}</span>
        <span>{label}</span>
      </div>
      <div className="mt-1.5 font-mono text-[14px] font-semibold text-ink tabular-nums">{value}</div>
      <div className="mt-0.5 truncate text-[12px] text-ink-secondary">{sub}</div>
    </div>
  );
}

function TelemetrySparkline({ samples }: { samples: TelemetrySample[] }) {
  const points =
    samples.length >= 2
      ? samples
      : [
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
    <div className="rounded-[6px] border border-line bg-surface-subtle p-3">
      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted">
        <span>Spindle &amp; motion telemetry ({samples.length} samples)</span>
        <span className="font-mono font-medium text-brand tabular-nums">
          {points[points.length - 1].spindleRpm} RPM · {points[points.length - 1].tempC.toFixed(1)} °C
        </span>
      </div>
      <svg className="h-[52px] w-full overflow-visible" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role="img" aria-label="Live telemetry history">
        <line x1="0" x2={width} y1={height - 8} y2={height - 8} stroke="#E3E4DF" strokeDasharray="3 4" />
        <line x1="0" x2={width} y1={14} y2={14} stroke="#E3E4DF" strokeDasharray="3 4" />
        <path d={path} fill="none" stroke="#234B82" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  );
}

function AxisSummary({
  config,
  axis,
  toleranceUm,
}: {
  config: AxisConfiguration;
  axis: AxisStatus | undefined;
  toleranceUm: number;
}) {
  const valid = Boolean(config.enabled && axis && axis.statusQuality === 'valid');
  const errUm = valid && axis && axis.followingError !== null ? axis.followingError * 1000 : null;
  return (
    <div className="grid grid-cols-2 items-center gap-x-4 gap-y-2.5 border-t border-line-subtle py-3 first:border-t-0 sm:grid-cols-[minmax(100px,1.1fr)_minmax(88px,0.9fr)_minmax(88px,0.9fr)_minmax(88px,0.9fr)_76px]">
      <div className="flex min-w-0 items-center gap-2.5">
        <span className={AXIS_LETTER_CLASS}>{config.axis}</span>
        <div className="flex min-w-0 flex-col">
          <strong className="truncate text-[13px] font-semibold text-ink">{config.axis} axis</strong>
          <span className="truncate text-[11.5px] text-muted">
            {!config.enabled ? 'Disabled' : axis?.homed ? 'Referenced' : 'Unreferenced'}
          </span>
        </div>
      </div>
      <div className="flex min-w-0 flex-col">
        <span className="text-[11px] text-muted">Machine</span>
        <strong className="truncate font-mono text-[13px] font-medium text-ink tabular-nums">
          {valid && axis ? formatNumber(axis.actualPosition) : '—'}{' '}
          <small className="text-[11px] font-normal text-muted">{config.unit}</small>
        </strong>
      </div>
      <div className="flex min-w-0 flex-col">
        <span className="text-[11px] text-muted">Work (WCO)</span>
        <strong className="truncate font-mono text-[13px] font-medium text-ink tabular-nums">
          {valid && axis ? formatNumber(axis.workPosition) : '—'}{' '}
          <small className="text-[11px] font-normal text-muted">{config.unit}</small>
        </strong>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="text-muted">Err</span>
          <strong className="font-mono font-medium text-ink tabular-nums">
            {errUm !== null ? `${errUm.toFixed(1)} µm` : '—'}
          </strong>
        </div>
        <VernierToleranceBar errorUm={errUm} toleranceUm={toleranceUm} />
      </div>
      <div className="col-span-2 flex items-center justify-start gap-1.5 text-[12px] text-muted sm:col-span-1 sm:justify-end">
        <StatusDot active={valid} />
        <span className="capitalize">{!config.enabled ? 'disabled' : axis?.statusQuality ?? 'unknown'}</span>
      </div>
    </div>
  );
}

function QueueJob({ job }: { job: Job }) {
  return (
    <div className="flex items-center gap-3 border-t border-line-subtle py-2.5 first:border-t-0">
      <div className="grid h-8 w-8 shrink-0 place-items-center rounded-[6px] border border-line bg-surface-subtle text-brand">
        {job.operation === 'Cutting' ? (
          <Slice size={16} strokeWidth={1.65} />
        ) : job.operation === 'Polishing' ? (
          <Disc3 size={16} strokeWidth={1.65} />
        ) : (
          <Crosshair size={16} strokeWidth={1.65} />
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <strong className="truncate text-[13px] font-semibold text-ink">
          {job.jobNumber} <span className="font-normal text-muted">· {job.shape}</span>
        </strong>
        <span className="truncate text-[12px] text-muted">{job.customerReference || 'No customer reference'}</span>
        <ProgressBar progress={job.progress} className="mt-0.5" />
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
    <div className={`flex items-start gap-3 border-b border-line-subtle last:border-b-0 ${compact ? 'px-0 py-2.5' : 'px-4 py-3.5'}`}>
      <div className={`grid h-8 w-8 shrink-0 place-items-center rounded-[6px] border ${severityStyle.icon}`}>
        {event.severity === 'Critical' ? (
          <AlertCircle size={16} strokeWidth={1.65} />
        ) : event.severity === 'Warning' ? (
          <Clock size={16} strokeWidth={1.65} />
        ) : (
          <Activity size={16} strokeWidth={1.65} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="font-mono text-[12.5px] font-semibold text-ink">{event.eventCode}</strong>
          <span className={`text-[12px] font-medium ${severityStyle.label}`}>{event.severity}</span>
          <span className="rounded-[4px] border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary">
            {event.category}
          </span>
        </div>
        <p className="my-1 text-[13px] leading-[1.45] text-ink-secondary">{event.message}</p>
        {!compact && event.recommendedAction && (
          <p className="mt-0 mb-1 text-[12px] text-brand">Action: {event.recommendedAction}</p>
        )}
        <span className="text-[11.5px] text-muted">
          {event.source} · State: {event.machineStateAtEvent} · {formatTime(event.timestamp)}
        </span>
      </div>
      {event.acknowledgedAt ? (
        <span className="inline-flex items-center gap-1 self-center text-[12px] font-medium whitespace-nowrap text-ok">
          <Check size={14} strokeWidth={1.75} /> Acknowledged
        </span>
      ) : (
        <button type="button" className={`${TEXT_ACTION_CLASS} self-center`} onClick={() => onAcknowledge(event.id)}>
          Acknowledge
        </button>
      )}
    </div>
  );
}
