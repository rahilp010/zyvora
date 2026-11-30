import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeftRight,
  Cable,
  Camera,
  CheckCircle2,
  Cpu,
  Edit3,
  Gauge,
  Network,
  Plus,
  Power,
  Radar,
  RefreshCw,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  Thermometer,
  Trash2,
  Usb,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  ControllerAdapterId,
  DashboardSnapshot,
  HardwareCategory,
  HardwareDevice,
  HardwareTransportType,
  HostPortScanResult,
  NewHardwareDeviceInput,
} from '../../../shared/contracts';
import {
  Button,
  Callout,
  EmptyState,
  Field,
  FormActions,
  FormNote,
  INPUT_CLASS,
  MetricCard,
  Modal,
  PANEL_CLASS,
  PILL_CLASS,
  PanelHeading,
  SearchBox,
  SetupNote,
  StatusBadge,
  StatusDot,
  TD_CLASS,
  TEXTAREA_CLASS,
  TH_CLASS,
  TableFooter,
  TableToolbar,
  formatNumber,
  formatTime,
  getStateLabel,
  type StatusTone,
} from '../components/UiPrimitives';
import { formatErrorMessage, useToast } from '../components/ToastBar';

type CategoryFilter = 'all' | HardwareCategory;

const CATEGORY_META: Record<
  HardwareCategory,
  { label: string; plural: string; icon: typeof Cpu }
> = {
  controller: { label: 'Controller', plural: 'Controllers', icon: Cpu },
  servo: { label: 'Servo / axis', plural: 'Axes & drives', icon: SlidersHorizontal },
  spindle: { label: 'Spindle VFD', plural: 'Spindle', icon: Gauge },
  camera: { label: 'Vision camera', plural: 'Camera', icon: Camera },
  safety: { label: 'Safety PLC', plural: 'Safety', icon: ShieldCheck },
  sensor: { label: 'Sensor / DAQ', plural: 'Sensors', icon: Thermometer },
};

const TRANSPORT_LABELS: Record<HardwareTransportType, string> = {
  simulation: 'Simulation bus',
  ethercat: 'EtherCAT DC',
  'modbus-tcp': 'Modbus TCP',
  serial: 'USB / Serial COM',
  canopen: 'CANopen CiA 402',
  ethernet: 'Industrial Ethernet',
  usb: 'USB3 / UVC',
  hardwired: '24V Hardwired Loop',
};

interface DerivedIndication {
  label: string;
  tone: StatusTone;
  summary: string;
  metrics: { label: string; value: string; tone?: StatusTone }[];
}

function deriveHardwareIndication(device: HardwareDevice, snapshot: DashboardSnapshot): DerivedIndication {
  if (!device.enabled) {
    return {
      label: 'Disabled',
      tone: 'neutral',
      summary: 'Disabled in hardware configuration',
      metrics: [
        { label: 'Port', value: device.port },
        { label: 'Mode', value: device.isSimulated ? 'Simulated' : 'Physical' },
      ],
    };
  }

  if (device.category === 'controller') {
    if (device.isPrimaryController) {
      const m = snapshot.machine;
      const tone: StatusTone =
        m.state === 'READY' || m.state === 'RUNNING'
          ? 'success'
          : ['FAULT', 'SAFETY_STOP', 'COMMUNICATION_LOST'].includes(m.state)
            ? 'danger'
            : m.connected
              ? 'warning'
              : 'neutral';
      const label =
        m.state === 'READY'
          ? m.simulation
            ? 'Online · Ready (Sim)'
            : 'Online · Ready'
          : getStateLabel(m.state, m.simulation);
      return {
        label,
        tone,
        summary: m.connected
          ? `Heartbeat ${m.heartbeatHealthy ? 'OK' : 'TIMEOUT'} (${m.heartbeatAgeMs} ms) · ${snapshot.capabilities.maxCommandRateHz} Hz`
          : `Adapter ${m.adapterId} disconnected · ready to connect`,
        metrics: [
          { label: 'Machine state', value: getStateLabel(m.state, m.simulation), tone },
          { label: 'Heartbeat', value: m.connected ? `${m.heartbeatAgeMs} ms` : 'Offline', tone: m.heartbeatHealthy ? 'success' : 'neutral' },
          { label: 'Axes', value: snapshot.capabilities.supportedAxes.join(' · ') || 'None' },
          { label: 'Mode', value: m.testRigMode ? 'Test-Rig (Spindle Locked)' : m.simulation ? 'Simulation' : 'Read-Only' },
        ],
      };
    }

    const probeTone: StatusTone = device.lastProbeOk === true ? 'success' : device.lastProbeOk === false ? 'danger' : 'neutral';
    return {
      label: device.lastProbeOk === true ? 'Reachable' : device.lastProbeOk === false ? 'Unreachable' : 'Standby',
      tone: probeTone,
      summary: device.lastProbeMessage ?? 'Standby controller profile · click Probe or Set Active',
      metrics: [
        { label: 'Adapter', value: device.adapterId ?? device.transport },
        { label: 'Last latency', value: device.lastLatencyMs !== null ? `${device.lastLatencyMs} ms` : 'Not probed' },
      ],
    };
  }

  if (device.category === 'servo') {
    const axis = snapshot.axes.find((a) => a.axis === device.axisId);
    const cfg = snapshot.axisConfigs.find((c) => c.axis === device.axisId);
    const errUm = axis?.followingError !== null && axis?.followingError !== undefined ? Math.abs(axis.followingError) * 1000 : null;
    const limitErrMm = cfg?.followingErrorLimit ?? 0.015;
    const faulted =
      Boolean(axis?.positiveLimit || axis?.negativeLimit) ||
      (axis?.followingError !== null && axis?.followingError !== undefined && Math.abs(axis.followingError) > limitErrMm);

    const tone: StatusTone = faulted
      ? 'danger'
      : !snapshot.machine.connected
        ? 'neutral'
        : axis?.homed && axis?.servoEnabled
          ? 'success'
          : 'warning';
    const label = faulted
      ? 'Limit / Err Trip'
      : !snapshot.machine.connected
        ? 'Offline'
        : axis?.homed
          ? device.isSimulated
            ? 'Online · Homed (Sim)'
            : 'Online · Homed'
          : 'Connected · Unref';

    return {
      label,
      tone,
      summary: axis
        ? `Pos ${axis.statusQuality === 'valid' ? `${formatNumber(axis.actualPosition)} ${axis.unit}` : '—'} · Err ${errUm !== null ? `${errUm.toFixed(1)} µm` : '—'} · Drive ${snapshot.sensors.driveTempC.toFixed(1)} °C`
        : 'Axis telemetry unavailable',
      metrics: [
        { label: 'Actual pos', value: axis && axis.statusQuality === 'valid' ? `${formatNumber(axis.actualPosition)} ${axis.unit}` : '—' },
        { label: 'Following err', value: errUm !== null && axis?.statusQuality === 'valid' ? `${errUm.toFixed(1)} µm` : '—' },
        { label: 'Encoder', value: cfg ? `${cfg.encoderType} (${cfg.encoderResolutionUm} µm)` : '—' },
        { label: 'Servo loop', value: axis?.servoEnabled ? 'Enabled' : 'Disabled', tone: axis?.servoEnabled ? 'success' : 'neutral' },
      ],
    };
  }

  if (device.category === 'spindle') {
    const sp = snapshot.spindle;
    const temp = snapshot.sensors.spindleTempC;
    const tone: StatusTone = sp.overloadTripped
      ? 'danger'
      : sp.lockedByTestRig
        ? 'warning'
        : !snapshot.machine.connected
          ? 'neutral'
          : 'success';
    const label = sp.overloadTripped
      ? 'Fault · Overload'
      : sp.lockedByTestRig
        ? 'Locked · Test-Rig'
        : !snapshot.machine.connected
          ? 'Offline'
          : sp.running
            ? `Running · ${sp.measuredRpm} RPM`
            : 'Ready · Idle';
    return {
      label,
      tone,
      summary: `${sp.measuredRpm} / ${sp.requestedRpm} RPM · Load ${sp.loadPercent.toFixed(1)}% · ${temp.toFixed(1)} °C · ${sp.toolType}`,
      metrics: [
        { label: 'Measured speed', value: `${sp.measuredRpm} RPM (${sp.direction})` },
        { label: 'Drive load', value: `${sp.loadPercent.toFixed(1)} %` },
        { label: 'Spindle temp', value: `${temp.toFixed(1)} °C`, tone: temp > 48 ? 'warning' : 'success' },
        { label: 'Tooling', value: `${sp.toolId} · ${sp.toolType}` },
      ],
    };
  }

  if (device.category === 'camera') {
    const cal = snapshot.cameraCalibration;
    const latest = snapshot.inspections[0];
    const tone: StatusTone = device.lastProbeOk === false ? 'danger' : 'success';
    return {
      label: device.lastProbeOk === false ? 'Offline' : device.isSimulated ? 'Ready · Simulated/USB' : 'Ready',
      tone,
      summary: `${cal.version} · ${cal.pixelToMmScale} mm/px · ±${cal.repeatabilityUm} µm · ${snapshot.inspections.length} captures`,
      metrics: [
        { label: 'Calibration', value: cal.version },
        { label: 'Scale', value: `${cal.pixelToMmScale} mm/px` },
        { label: 'Repeatability', value: `±${cal.repeatabilityUm} µm` },
        { label: 'Latest inspection', value: latest ? `${latest.result} (${latest.confidenceScore.toFixed(1)}%)` : 'None yet' },
      ],
    };
  }

  if (device.category === 'safety') {
    const saf = snapshot.safety;
    const tone: StatusTone =
      saf.overallStatus === 'tripped_simulated'
        ? 'danger'
        : saf.overallStatus === 'healthy_simulated'
          ? 'success'
          : 'warning';
    const label =
      saf.overallStatus === 'tripped_simulated'
        ? 'TRIPPED · STO Active'
        : saf.overallStatus === 'healthy_simulated'
          ? 'Healthy · Simulated'
          : 'Unknown · Offline';
    return {
      label,
      tone,
      summary: `E-Stop: ${saf.estopHealthy === null ? 'Unknown' : saf.estopHealthy ? 'OK' : 'TRIP'} · Door: ${saf.guardDoorClosed === null ? 'Unknown' : saf.guardDoorClosed ? 'Closed' : 'OPEN'} · STO: ${saf.stoActive === null ? 'Unknown' : saf.stoActive ? 'ACTIVE' : 'Off'}`,
      metrics: [
        { label: 'E-Stop circuit', value: saf.estopHealthy === null ? 'Unknown' : saf.estopHealthy ? 'Closed' : 'TRIPPED', tone: saf.estopHealthy === false ? 'danger' : saf.estopHealthy ? 'success' : 'warning' },
        { label: 'Door interlock', value: saf.guardDoorClosed === null ? 'Unknown' : saf.guardDoorClosed ? 'Latched' : 'OPEN', tone: saf.guardDoorClosed === false ? 'danger' : saf.guardDoorClosed ? 'success' : 'warning' },
        { label: 'Safe Torque Off', value: saf.stoActive === null ? 'Unknown' : saf.stoActive ? 'ENGAGED' : 'Released', tone: saf.stoActive ? 'danger' : saf.stoActive === false ? 'success' : 'warning' },
        { label: 'Architecture', value: 'Independent of Electron/OS' },
      ],
    };
  }

  const s = snapshot.sensors;
  const elevated = s.spindleTempC > 48 || s.vibrationMmS > 1.5;
  const tone: StatusTone = !snapshot.machine.connected
    ? device.lastProbeOk === true
      ? 'success'
      : 'neutral'
    : elevated
      ? 'warning'
      : 'success';
  const label = !snapshot.machine.connected
    ? device.lastProbeOk === true
      ? 'Reachable'
      : 'Standby'
    : elevated
      ? 'Elevated Telemetry'
      : device.isSimulated
        ? 'Streaming (Sim)'
        : 'Streaming';
  return {
    label,
    tone,
    summary: `Spindle ${s.spindleTempC.toFixed(1)} °C · Vib ${s.vibrationMmS.toFixed(2)} mm/s · Force ${s.polishingPressureN.toFixed(1)} N · Coolant ${s.coolantFlowLpm.toFixed(1)} L/m`,
    metrics: [
      { label: 'Thermal', value: `${s.spindleTempC.toFixed(1)} °C / ${s.driveTempC.toFixed(1)} °C`, tone: s.spindleTempC > 48 ? 'warning' : 'success' },
      { label: 'Vibration', value: `${s.vibrationMmS.toFixed(2)} mm/s`, tone: s.vibrationMmS > 1.5 ? 'warning' : 'success' },
      { label: 'Polishing force', value: `${s.polishingPressureN.toFixed(1)} / ${s.targetPressureN.toFixed(1)} N` },
      { label: 'Coolant flow', value: `${s.coolantFlowLpm.toFixed(1)} L/min` },
    ],
  };
}

export function HardwarePage({
  snapshot,
  busy,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const toast = useToast();
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<string>(snapshot.hardwareDevices[0]?.id ?? '');
  const [hostScan, setHostScan] = useState<HostPortScanResult | null>(null);
  const [scanningPorts, setScanningPorts] = useState(false);
  const [editingDevice, setEditingDevice] = useState<HardwareDevice | 'new' | null>(null);
  const [prefillPort, setPrefillPort] = useState('');

  const scanPorts = useCallback(async () => {
    setScanningPorts(true);
    try {
      const result = await window.zyvora.scanHostPorts();
      setHostScan(result);
    } catch (reason) {
      toast.error(formatErrorMessage(reason, 'Host port scan failed.'), {
        title: 'Port discovery failed',
        dedupeKey: 'host-port-scan',
      });
    } finally {
      setScanningPorts(false);
    }
  }, [toast]);

  useEffect(() => {
    void scanPorts();
  }, [scanPorts]);

  const devices = snapshot.hardwareDevices;
  const enriched = devices.map((device) => ({
    device,
    indication: deriveHardwareIndication(device, snapshot),
  }));

  const filtered = enriched.filter(({ device, indication }) => {
    const matchesCat = categoryFilter === 'all' || device.category === categoryFilter;
    const hay = `${device.name} ${device.vendorModel} ${device.port} ${device.transport} ${device.unitOrNodeId} ${device.firmwareOrRev} ${indication.label}`.toLowerCase();
    return matchesCat && hay.includes(search.toLowerCase());
  });

  const selectedEntry = enriched.find((e) => e.device.id === selectedId) ?? enriched[0] ?? null;

  const onlineCount = enriched.filter((e) => e.indication.tone === 'success').length;
  const faultOrAlertCount = enriched.filter(
    (e) => e.indication.tone === 'danger' || e.indication.tone === 'warning',
  ).length;
  const primaryController = devices.find((d) => d.isPrimaryController);
  const externalNics = hostScan?.networkInterfaces.filter((n) => !n.internal && n.family === 'IPv4') ?? [];

  const handleProbeAll = () => {
    void onAction(async () => {
      const targets = devices.filter((d) => d.enabled);
      let passed = 0;
      for (const d of targets) {
        const res = await window.zyvora.probeHardwareDevice(d.id);
        if (res.ok) passed += 1;
      }
      return `Hardware probe complete: ${passed}/${targets.length} enabled device(s) responded.`;
    }, 'Hardware probe complete.');
  };

  return (
    <>
      <Callout
        tone="neutral"
        icon={<Cable size={18} strokeWidth={1.65} />}
        title={
          snapshot.machine.operatingMode === 'simulation'
            ? 'Hardware manager — Simulation mode active'
            : 'Hardware manager — Production real hardware mode'
        }
        message={
          snapshot.machine.operatingMode === 'simulation'
            ? 'Running on virtual simulation hardware. Switch to Real Mode to inspect and connect physical controller ports, OS COM devices, and live fieldbus endpoints.'
            : 'Default Production Real Mode: manage physical controller connections, ports, live axis positions, spindle VFD, optical camera, and independent safety inputs.'
        }
        trailing={
          <>
            <span className={PILL_CLASS}>
              {snapshot.machine.operatingMode === 'simulation'
                ? snapshot.machine.testRigMode
                  ? 'Sim · Test rig'
                  : 'Simulation'
                : snapshot.machine.connected
                  ? 'Real · Online'
                  : 'Real · Offline'}
            </span>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void onAction(
                  () =>
                    window.zyvora.switchOperatingMode(
                      snapshot.machine.operatingMode === 'simulation' ? 'production' : 'simulation',
                    ),
                  snapshot.machine.operatingMode === 'simulation'
                    ? 'Switched to Production Real Hardware Mode.'
                    : 'Switched to Simulation Mode.',
                )
              }
            >
              <ArrowLeftRight size={14} strokeWidth={1.65} />
              {snapshot.machine.operatingMode === 'simulation' ? 'Switch to Real Mode' : 'Switch to Simulation'}
            </Button>
          </>
        }
      />

      <section className="my-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          label="Online / ready hardware"
          value={`${onlineCount.toString().padStart(2, '0')} / ${devices.length.toString().padStart(2, '0')}`}
          detail={`${devices.filter((d) => d.enabled).length} enabled · ${devices.filter((d) => !d.enabled).length} disabled`}
          icon={<CheckCircle2 size={16} strokeWidth={1.65} />}
          tone="success"
          trend="Device health"
        />
        <MetricCard
          label="Active controller port"
          value={snapshot.machine.adapterId.toUpperCase()}
          detail={primaryController?.port ?? snapshot.profile.controllerEndpoint}
          icon={<Cpu size={16} strokeWidth={1.65} />}
          tone="brand"
          trend={snapshot.machine.connected ? `${snapshot.machine.heartbeatAgeMs} ms` : 'Disconnected'}
        />
        <MetricCard
          label="Detected host ports"
          value={((hostScan?.serialPorts.length ?? 0) + externalNics.length).toString().padStart(2, '0')}
          detail={`${hostScan?.serialPorts.length ?? 0} COM serial · ${externalNics.length} external NIC(s)`}
          icon={<Radar size={16} strokeWidth={1.65} />}
          tone="neutral"
          trend={scanningPorts ? 'Scanning…' : 'Rescan'}
          onClick={() => void scanPorts()}
        />
        <MetricCard
          label="Warnings / faults"
          value={faultOrAlertCount.toString().padStart(2, '0')}
          detail={snapshot.safety.overallStatus === 'tripped_simulated' ? 'Safety STO tripped' : 'Review unreferenced or offline nodes'}
          icon={<AlertTriangle size={16} strokeWidth={1.65} />}
          tone={faultOrAlertCount > 0 ? 'warning' : 'success'}
          trend="Summary"
        />
      </section>

      <div className={`${PANEL_CLASS} mb-4 overflow-hidden`}>
        <TableToolbar
          title="Configured hardware & port inventory"
          subtitle="Select a device row to inspect telemetry & diagnostics, probe its port, or edit configuration"
        >
          <SearchBox value={search} onChange={setSearch} placeholder="Search name, port, model..." />
          <Button variant="secondary" disabled={scanningPorts || busy} onClick={() => void scanPorts()}>
            <RefreshCw size={14} strokeWidth={1.65} className={scanningPorts ? 'animate-spin' : undefined} /> Scan ports
          </Button>
          <Button variant="secondary" disabled={busy || devices.length === 0} onClick={handleProbeAll}>
            <Activity size={14} strokeWidth={1.65} /> Probe all
          </Button>
          <Button
            onClick={() => {
              setPrefillPort('');
              setEditingDevice('new');
            }}
          >
            <Plus size={15} strokeWidth={1.75} /> Add hardware
          </Button>
        </TableToolbar>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-line-subtle px-4 py-2.5">
          {(['all', 'controller', 'servo', 'spindle', 'camera', 'safety', 'sensor'] as CategoryFilter[]).map((cat) => {
            const count = cat === 'all' ? devices.length : devices.filter((d) => d.category === cat).length;
            const active = categoryFilter === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`cursor-pointer rounded-[6px] border px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  active
                    ? 'border-brand bg-brand-soft text-brand'
                    : 'border-line bg-surface text-ink-secondary hover:bg-surface-subtle'
                }`}
              >
                {cat === 'all' ? 'All hardware' : CATEGORY_META[cat].plural} ({count})
              </button>
            );
          })}
        </div>

        <div className="w-full overflow-x-auto">
          <table className="w-full min-w-[920px] border-collapse text-left">
            <thead>
              <tr>
                <th className={TH_CLASS}>Status indication</th>
                <th className={TH_CLASS}>Hardware name &amp; model</th>
                <th className={TH_CLASS}>Port / endpoint</th>
                <th className={TH_CLASS}>Rate / node / rev</th>
                <th className={TH_CLASS}>Live telemetry &amp; health</th>
                <th className={`${TH_CLASS} text-right`}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(({ device, indication }) => {
                const meta = CATEGORY_META[device.category];
                const Icon = meta.icon;
                const isSelected = selectedEntry?.device.id === device.id;
                return (
                  <tr
                    key={device.id}
                    onClick={() => setSelectedId(device.id)}
                    className={`group cursor-pointer transition-colors ${
                      isSelected ? 'bg-brand-soft/60' : 'hover:bg-surface-subtle/60'
                    }`}
                  >
                    <td className={TD_CLASS}>
                      <div className="flex flex-col gap-1">
                        <div className="flex items-center gap-2">
                          <StatusDot tone={indication.tone} />
                          <StatusBadge label={indication.label} tone={indication.tone} />
                        </div>
                        {device.lastCheckedAt && (
                          <span className="font-mono text-[11px] text-muted">
                            Probe: {device.lastProbeOk ? `OK (${device.lastLatencyMs ?? 0} ms)` : 'Failed'}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className={TD_CLASS}>
                      <div className="flex items-center gap-2.5">
                        <div className="grid h-8 w-8 shrink-0 place-items-center rounded-[6px] border border-line bg-surface-subtle text-brand">
                          <Icon size={16} strokeWidth={1.65} />
                        </div>
                        <div className="flex min-w-0 flex-col gap-0.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <strong className="text-[13px] font-semibold text-ink">{device.name}</strong>
                            {device.isPrimaryController && (
                              <span className="rounded-[4px] border border-brand/25 bg-brand-soft px-1.5 py-0.5 text-[11px] font-medium text-brand">
                                Primary
                              </span>
                            )}
                            {device.axisId && (
                              <span className="rounded-[4px] border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-secondary">
                                Axis {device.axisId}
                              </span>
                            )}
                            <span className="rounded-[4px] border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-muted">
                              {device.isSimulated ? 'Sim' : 'Physical'}
                            </span>
                          </div>
                          <span className="max-w-[260px] truncate text-[12px] text-muted">{device.vendorModel}</span>
                        </div>
                      </div>
                    </td>

                    <td className={TD_CLASS}>
                      <div className="flex flex-col gap-1">
                        <code className="inline-block w-fit rounded-[4px] border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[12px] font-medium text-ink">
                          {device.port}
                        </code>
                        <span className="text-[11.5px] text-muted">{TRANSPORT_LABELS[device.transport]}</span>
                      </div>
                    </td>

                    <td className={TD_CLASS}>
                      <div className="flex flex-col gap-0.5">
                        <span className="font-mono text-[12.5px] font-medium text-ink">{device.baudOrRate}</span>
                        <span className="text-[11.5px] text-muted">
                          {device.unitOrNodeId} · {device.firmwareOrRev}
                        </span>
                      </div>
                    </td>

                    <td className={TD_CLASS}>
                      <span className="block max-w-[290px] truncate text-[12.5px] text-ink-secondary" title={indication.summary}>
                        {indication.summary}
                      </span>
                    </td>

                    <td className={TD_CLASS} onClick={(e) => e.stopPropagation()}>
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void onAction(async () => {
                              const res = await window.zyvora.probeHardwareDevice(device.id);
                              return `${device.name}: ${res.message}`;
                            }, 'Hardware probe complete.')
                          }
                          className="cursor-pointer rounded-[5px] border border-brand/30 bg-brand-soft px-2.5 py-1 text-[12px] font-medium text-brand hover:not-disabled:bg-brand/15"
                          title="Test port / probe hardware reachability"
                        >
                          Probe
                        </button>

                        {device.category === 'controller' &&
                          (device.isPrimaryController ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() =>
                                void onAction(
                                  () =>
                                    snapshot.machine.connected
                                      ? window.zyvora.disconnectSimulation()
                                      : window.zyvora.connectSimulation({
                                          adapterId: device.adapterId ?? snapshot.profile.controllerAdapter,
                                          endpoint: device.port,
                                          testRigMode: snapshot.profile.testRigMode,
                                          rotaryAxisEnabled: snapshot.profile.rotaryAxisEnabled,
                                        }),
                                  snapshot.machine.connected ? 'Controller disconnected.' : `Connected ${device.name}.`,
                                )
                              }
                              className="cursor-pointer rounded-[5px] border border-line-strong bg-surface px-2.5 py-1 text-[12px] font-medium text-ink hover:not-disabled:bg-surface-subtle"
                            >
                              {snapshot.machine.connected ? 'Disconnect' : 'Connect'}
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy || snapshot.machine.connected}
                              onClick={() =>
                                void onAction(
                                  () => window.zyvora.activateControllerDevice(device.id),
                                  `Set ${device.name} (${device.port}) as active controller.`,
                                )
                              }
                              className="cursor-pointer rounded-[5px] border border-line-strong bg-surface px-2.5 py-1 text-[12px] font-medium text-ink hover:not-disabled:bg-surface-subtle"
                              title={snapshot.machine.connected ? 'Disconnect current controller before switching' : 'Assign as active motion controller'}
                            >
                              Set active
                            </button>
                          ))}

                        <button
                          type="button"
                          disabled={busy || (device.isPrimaryController && snapshot.machine.connected)}
                          onClick={() =>
                            void onAction(
                              () => window.zyvora.updateHardwareDevice({ ...device, enabled: !device.enabled }),
                              `${device.name} ${device.enabled ? 'disabled' : 'enabled'}.`,
                            )
                          }
                          className="grid h-7 w-7 cursor-pointer place-items-center rounded-[5px] border border-line-strong bg-surface text-ink-secondary hover:not-disabled:bg-surface-subtle hover:not-disabled:text-ink"
                          title={device.enabled ? 'Disable device' : 'Enable device'}
                          aria-label={`${device.enabled ? 'Disable' : 'Enable'} ${device.name}`}
                        >
                          <Power size={13} strokeWidth={1.65} />
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setEditingDevice(device)}
                          className="grid h-7 w-7 cursor-pointer place-items-center rounded-[5px] border border-line-strong bg-surface text-ink-secondary hover:not-disabled:bg-surface-subtle hover:not-disabled:text-ink"
                          title="Edit hardware settings & port"
                          aria-label={`Edit ${device.name}`}
                        >
                          <Edit3 size={13} strokeWidth={1.65} />
                        </button>

                        {!device.isPrimaryController && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              if (window.confirm(`Remove hardware device "${device.name}"?`)) {
                                void onAction(() => window.zyvora.deleteHardwareDevice(device.id), `${device.name} removed.`);
                              }
                            }}
                            className="grid h-7 w-7 cursor-pointer place-items-center rounded-[5px] border border-[#E5B4B4] bg-surface text-danger hover:not-disabled:bg-[#FEF2F2]"
                            title="Delete device"
                            aria-label={`Delete ${device.name}`}
                          >
                            <Trash2 size={13} strokeWidth={1.65} />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr className="group">
                  <td className={TD_CLASS} colSpan={6}>
                    <EmptyState
                      title="No matching hardware devices"
                      message="Adjust the category filter or search text, or register a new hardware device."
                      action={
                        <Button
                          onClick={() => {
                            setPrefillPort('');
                            setEditingDevice('new');
                          }}
                        >
                          <Plus size={15} strokeWidth={1.75} /> Add hardware
                        </Button>
                      }
                    />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TableFooter
          left={`Showing ${filtered.length} of ${devices.length} hardware node(s)`}
          right="Port probes check real host COM/TCP availability when physical adapters are selected"
        />
      </div>

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading
            title={selectedEntry ? `Selected device · ${selectedEntry.device.name}` : 'Hardware inspector'}
            subtitle={selectedEntry ? `${CATEGORY_META[selectedEntry.device.category].label} · ${selectedEntry.device.vendorModel}` : 'Select a row above to view diagnostics'}
            action={selectedEntry ? 'Edit device' : undefined}
            onAction={selectedEntry ? () => setEditingDevice(selectedEntry.device) : undefined}
          />

          {selectedEntry ? (
            <>
              <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5 rounded-[6px] border border-line bg-surface-subtle px-3.5 py-3">
                <div className="flex items-center gap-2.5">
                  <StatusDot tone={selectedEntry.indication.tone} />
                  <div>
                    <div className="flex items-center gap-2">
                      <strong className="text-[13px] font-semibold text-ink">{selectedEntry.indication.label}</strong>
                      <code className="rounded-[4px] border border-line bg-surface px-1.5 py-0.5 font-mono text-[12px] font-medium text-ink">
                        {selectedEntry.device.port}
                      </code>
                    </div>
                    <span className="text-[12px] text-muted">
                      {TRANSPORT_LABELS[selectedEntry.device.transport]} · {selectedEntry.device.baudOrRate} · {selectedEntry.device.unitOrNodeId}
                    </span>
                  </div>
                </div>
                <StatusBadge
                  label={selectedEntry.device.isSimulated ? 'Simulated' : 'Physical target'}
                  tone={selectedEntry.device.isSimulated ? 'warning' : 'success'}
                />
              </div>

              <div className="mb-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {selectedEntry.indication.metrics.map((metric) => (
                  <div key={metric.label} className="min-w-0 rounded-[6px] border border-line bg-surface-subtle p-3">
                    <span className="block text-[11.5px] font-medium text-muted">
                      {metric.label}
                    </span>
                    <strong className="mt-1 block truncate font-mono text-[13px] font-semibold text-ink tabular-nums" title={metric.value}>
                      {metric.value}
                    </strong>
                  </div>
                ))}
              </div>

              <div className="rounded-[6px] border border-line bg-surface-subtle p-3 text-[12.5px] text-ink-secondary">
                <div className="flex items-center justify-between gap-2">
                  <strong className="font-semibold text-ink">Last port probe diagnostic</strong>
                  <span className="text-[11.5px] text-muted">
                    {selectedEntry.device.lastCheckedAt ? formatTime(selectedEntry.device.lastCheckedAt) : 'Not probed yet'}
                  </span>
                </div>
                <p className="mt-1 mb-0">
                  {selectedEntry.device.lastProbeMessage ?? 'Run "Probe" to verify OS serial port presence, TCP socket reachability, or virtual bus heartbeat.'}
                </p>
                {selectedEntry.device.notes && (
                  <p className="mt-2 mb-0 border-t border-line-subtle pt-2 text-[12px] text-muted">
                    Notes: {selectedEntry.device.notes}
                  </p>
                )}
              </div>

              <div className="mt-3.5 flex flex-wrap gap-2">
                <Button
                  disabled={busy}
                  onClick={() =>
                    void onAction(async () => {
                      const res = await window.zyvora.probeHardwareDevice(selectedEntry.device.id);
                      return `${selectedEntry.device.name}: ${res.message}`;
                    }, 'Hardware probe complete.')
                  }
                >
                  <Activity size={14} strokeWidth={1.65} /> Probe port now
                </Button>
                {selectedEntry.device.category === 'controller' && selectedEntry.device.isPrimaryController && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void onAction(
                        () =>
                          snapshot.machine.connected
                            ? window.zyvora.disconnectSimulation()
                            : window.zyvora.connectSimulation({
                                adapterId: selectedEntry.device.adapterId ?? snapshot.profile.controllerAdapter,
                                endpoint: selectedEntry.device.port,
                              }),
                        snapshot.machine.connected ? 'Controller disconnected.' : 'Controller connected.',
                      )
                    }
                  >
                    {snapshot.machine.connected ? <WifiOff size={14} strokeWidth={1.65} /> : <Wifi size={14} strokeWidth={1.65} />}
                    {snapshot.machine.connected ? 'Disconnect controller' : 'Connect controller'}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <EmptyState title="No hardware selected" message="Select a device row to inspect its diagnostics." />
          )}
        </div>

        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading
            title="Host OS ports & network interfaces"
            subtitle={hostScan ? `${hostScan.platform} · scanned ${formatTime(hostScan.scannedAt)}` : 'Scanning local machine ports…'}
            action={scanningPorts ? 'Scanning…' : 'Rescan ports'}
            onAction={() => void scanPorts()}
          />

          <div className="mb-4">
            <div className="mb-2 flex items-center justify-between text-[12px] font-medium text-ink-secondary">
              <span className="flex items-center gap-1.5"><Usb size={14} strokeWidth={1.65} className="text-brand" /> Detected serial / COM ports</span>
              <span className="font-mono text-muted">{hostScan?.serialPorts.length ?? 0} found</span>
            </div>
            {hostScan && hostScan.serialPorts.length > 0 ? (
              <div className="flex flex-col gap-2">
                {hostScan.serialPorts.map((sp) => (
                  <div key={sp.port} className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-line bg-surface-subtle px-3 py-2">
                    <div className="min-w-0">
                      <code className="font-mono text-[12.5px] font-semibold text-ink">{sp.port}</code>
                      <span className="ml-2 text-[12px] text-muted">{sp.label}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPrefillPort(sp.port);
                        setEditingDevice('new');
                      }}
                      className="cursor-pointer rounded-[5px] border border-brand/30 bg-brand-soft px-2.5 py-1 text-[12px] font-medium text-brand hover:bg-brand/15"
                    >
                      Bind port
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-[6px] border border-dashed border-line-strong bg-surface-subtle px-3.5 py-3 text-[12.5px] text-muted">
                No physical USB-Serial / RS-232 COM ports detected on this workstation. Attach a USB-to-Serial adapter or Arduino/GRBL controller and click Rescan.
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between text-[12px] font-medium text-ink-secondary">
              <span className="flex items-center gap-1.5"><Network size={14} strokeWidth={1.65} className="text-brand" /> Host network interfaces (EtherCAT / Modbus TCP)</span>
              <span className="font-mono text-muted">{hostScan?.networkInterfaces.length ?? 0} interfaces</span>
            </div>
            <div className="max-h-[200px] overflow-auto rounded-[6px] border border-line">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr>
                    <th className={TH_CLASS}>Interface</th>
                    <th className={TH_CLASS}>Address</th>
                    <th className={TH_CLASS}>MAC</th>
                    <th className={TH_CLASS}>Scope</th>
                  </tr>
                </thead>
                <tbody>
                  {(hostScan?.networkInterfaces ?? []).map((nic, idx) => (
                    <tr key={`${nic.name}-${nic.address}-${idx}`} className="group">
                      <td className={TD_CLASS}><strong className="font-medium text-ink">{nic.name}</strong></td>
                      <td className={TD_CLASS}><code className="font-mono text-[12px] text-brand">{nic.address}</code></td>
                      <td className={TD_CLASS}><span className="font-mono text-[12px] text-muted">{nic.mac}</span></td>
                      <td className={TD_CLASS}>
                        <StatusBadge
                          label={nic.internal ? `Loopback ${nic.family}` : `${nic.family} External`}
                          tone={nic.internal ? 'neutral' : 'success'}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <SetupNote text={hostScan?.note ?? 'Host port scanning inspects OS serial device map and network interfaces without altering live machine hardware.'} />
        </div>
      </section>

      {editingDevice && (
        <HardwareDeviceModal
          initial={editingDevice === 'new' ? null : editingDevice}
          prefillPort={prefillPort}
          hostScan={hostScan}
          busy={busy}
          onClose={() => setEditingDevice(null)}
          onSubmit={async (payload) => {
            if (editingDevice === 'new') {
              const ok = await onAction(
                () => window.zyvora.createHardwareDevice(payload),
                `Added hardware device ${payload.name}.`,
              );
              if (ok) setEditingDevice(null);
            } else {
              const ok = await onAction(
                () => window.zyvora.updateHardwareDevice({ ...payload, id: editingDevice.id }),
                `Updated ${payload.name}.`,
              );
              if (ok) setEditingDevice(null);
            }
          }}
        />
      )}
    </>
  );
}

function HardwareDeviceModal({
  initial,
  prefillPort,
  hostScan,
  busy,
  onClose,
  onSubmit,
}: {
  initial: HardwareDevice | null;
  prefillPort: string;
  hostScan: HostPortScanResult | null;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: NewHardwareDeviceInput) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [category, setCategory] = useState<HardwareCategory>(
    initial?.category ?? (prefillPort ? 'controller' : 'sensor'),
  );
  const [vendorModel, setVendorModel] = useState(initial?.vendorModel ?? '');
  const [transport, setTransport] = useState<HardwareTransportType>(
    initial?.transport ?? (prefillPort ? 'serial' : 'modbus-tcp'),
  );
  const [port, setPort] = useState(initial?.port ?? (prefillPort || '192.168.10.50:502'));
  const [baudOrRate, setBaudOrRate] = useState(
    initial?.baudOrRate ?? (prefillPort ? '115200 baud' : '50 Hz'),
  );
  const [unitOrNodeId, setUnitOrNodeId] = useState(initial?.unitOrNodeId ?? 'Unit #1');
  const [firmwareOrRev, setFirmwareOrRev] = useState(initial?.firmwareOrRev ?? 'Rev 1.0');
  const [adapterId, setAdapterId] = useState<ControllerAdapterId>(initial?.adapterId ?? 'modbus-tcp');
  const [axisId, setAxisId] = useState<string>(initial?.axisId ?? 'X');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [isSimulated, setIsSimulated] = useState(initial?.isSimulated ?? false);
  const [notes, setNotes] = useState(initial?.notes ?? '');

  const handleTransportChange = (nextTransport: HardwareTransportType) => {
    setTransport(nextTransport);
    const transportToAdapter: Partial<Record<HardwareTransportType, ControllerAdapterId>> = {
      simulation: 'simulation',
      ethercat: 'ethercat',
      'modbus-tcp': 'modbus-tcp',
      serial: 'serial-grbl',
      canopen: 'canopen',
      ethernet: 'vendor-ethernet',
    };
    const mapped = transportToAdapter[nextTransport];
    if (mapped) setAdapterId(mapped);
    if (!initial && !prefillPort) {
      const defaults: Record<HardwareTransportType, { port: string; rate: string }> = {
        simulation: { port: 'virtual://local-sim', rate: '1000 Hz Cycle' },
        ethercat: { port: 'ethercat://nic0:master0', rate: '1000 Hz DC' },
        'modbus-tcp': { port: '192.168.10.50:502', rate: '20 Hz Poll' },
        serial: { port: 'COM3', rate: '115200 baud' },
        canopen: { port: 'can0@1000000', rate: '1 Mbps' },
        ethernet: { port: '192.168.10.20:9000', rate: '100 Hz TCP' },
        usb: { port: 'USB3-CAM0', rate: '5 Gbps USB3' },
        hardwired: { port: 'HARDWIRED-STO', rate: '24 VDC Dual-Ch' },
      };
      setPort(defaults[nextTransport].port);
      setBaudOrRate(defaults[nextTransport].rate);
    }
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    void onSubmit({
      name,
      category,
      vendorModel,
      transport,
      port,
      baudOrRate,
      unitOrNodeId,
      firmwareOrRev,
      adapterId: category === 'controller' ? adapterId : null,
      axisId: category === 'servo' ? axisId : null,
      enabled,
      isSimulated,
      notes,
    });
  };

  return (
    <Modal
      title={initial ? `Edit hardware · ${initial.name}` : 'Add hardware device'}
      onClose={onClose}
      maxWidth="max-w-[640px]"
    >
      <form className="grid grid-cols-1 gap-3.5 md:grid-cols-2" onSubmit={handleSubmit}>
        <Field label="Hardware name">
          <input
            className={INPUT_CLASS}
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Secondary PLC / GRBL Bench Rig"
            autoFocus
          />
        </Field>
        <Field label="Category">
          <select
            className={INPUT_CLASS}
            value={category}
            onChange={(e) => setCategory(e.target.value as HardwareCategory)}
            disabled={initial?.isPrimaryController}
          >
            <option value="controller">Motion Controller</option>
            <option value="servo">Servo Drive / Axis</option>
            <option value="spindle">Spindle VFD</option>
            <option value="camera">Vision Camera</option>
            <option value="safety">Safety PLC / Interlock</option>
            <option value="sensor">Sensor / DAQ</option>
          </select>
        </Field>
        <Field label="Vendor & model" wide>
          <input
            className={INPUT_CLASS}
            required
            maxLength={140}
            value={vendorModel}
            onChange={(e) => setVendorModel(e.target.value)}
            placeholder="e.g. Beckhoff TwinCAT EtherCAT Master / Delta ASDA-A3"
          />
        </Field>
        <Field label="Transport protocol">
          <select
            className={INPUT_CLASS}
            value={transport}
            onChange={(e) => handleTransportChange(e.target.value as HardwareTransportType)}
          >
            <option value="simulation">Simulation Bus</option>
            <option value="ethercat">EtherCAT DC</option>
            <option value="modbus-tcp">Modbus TCP</option>
            <option value="serial">USB / Serial COM</option>
            <option value="canopen">CANopen CiA 402</option>
            <option value="ethernet">Industrial Ethernet TCP</option>
            <option value="usb">USB3 / UVC</option>
            <option value="hardwired">24V Hardwired Loop</option>
          </select>
        </Field>
        <Field label="Port / IP endpoint">
          <input
            className={`${INPUT_CLASS} font-mono`}
            required
            maxLength={120}
            value={port}
            onChange={(e) => setPort(e.target.value)}
            placeholder="COM3, 192.168.10.50:502, ethercat://nic0"
          />
        </Field>

        {hostScan && (hostScan.serialPorts.length > 0 || hostScan.networkInterfaces.some((n) => !n.internal && n.family === 'IPv4')) && (
          <div className="col-span-full flex flex-wrap items-center gap-2 rounded-[6px] border border-line bg-surface-subtle px-3 py-2 text-[12px] text-ink-secondary">
            <Server size={14} strokeWidth={1.65} className="text-brand" />
            <span className="font-medium">Quick fill port:</span>
            {hostScan.serialPorts.map((sp) => (
              <button
                key={sp.port}
                type="button"
                onClick={() => {
                  setTransport('serial');
                  setPort(sp.port);
                  setBaudOrRate('115200 baud');
                }}
                className="cursor-pointer rounded-[4px] border border-line-strong bg-surface px-2 py-0.5 font-mono text-[11.5px] text-brand hover:bg-brand-soft"
              >
                {sp.port}
              </button>
            ))}
            {hostScan.networkInterfaces
              .filter((n) => !n.internal && n.family === 'IPv4')
              .slice(0, 3)
              .map((nic) => (
                <button
                  key={`${nic.name}-${nic.address}`}
                  type="button"
                  onClick={() => {
                    setTransport('modbus-tcp');
                    setPort(`${nic.address}:502`);
                  }}
                  className="cursor-pointer rounded-[4px] border border-line-strong bg-surface px-2 py-0.5 font-mono text-[11.5px] text-brand hover:bg-brand-soft"
                >
                  {nic.address}:502
                </button>
              ))}
          </div>
        )}

        <Field label="Baud / poll rate">
          <input
            className={INPUT_CLASS}
            required
            maxLength={60}
            value={baudOrRate}
            onChange={(e) => setBaudOrRate(e.target.value)}
            placeholder="1000 Hz DC / 115200 baud"
          />
        </Field>
        <Field label="Node / unit ID">
          <input
            className={INPUT_CLASS}
            required
            maxLength={60}
            value={unitOrNodeId}
            onChange={(e) => setUnitOrNodeId(e.target.value)}
            placeholder="Slave #1 / Unit #2"
          />
        </Field>
        <Field label="Firmware / calibration rev">
          <input
            className={INPUT_CLASS}
            required
            maxLength={60}
            value={firmwareOrRev}
            onChange={(e) => setFirmwareOrRev(e.target.value)}
          />
        </Field>

        {category === 'controller' && (
          <Field label="Gateway adapter binding">
            <select
              className={INPUT_CLASS}
              value={adapterId}
              onChange={(e) => setAdapterId(e.target.value as ControllerAdapterId)}
            >
              <option value="simulation">Simulation Virtual Controller</option>
              <option value="ethercat">EtherCAT Motion Controller</option>
              <option value="modbus-tcp">Modbus TCP PLC Gateway</option>
              <option value="serial-grbl">Arduino / GRBL USB-Serial</option>
              <option value="canopen">CAN / CANopen CiA 402</option>
              <option value="vendor-ethernet">Vendor Industrial Ethernet</option>
            </select>
          </Field>
        )}

        {category === 'servo' && (
          <Field label="Linked axis">
            <select className={INPUT_CLASS} value={axisId} onChange={(e) => setAxisId(e.target.value)}>
              <option value="X">X Axis</option>
              <option value="Y">Y Axis</option>
              <option value="Z">Z Axis</option>
              <option value="A">A Rotary Axis</option>
            </select>
          </Field>
        )}

        <div className="col-span-full flex flex-wrap gap-5 pt-1">
          <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-ink">
            <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
            <span>Enabled in active hardware registry</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-[13px] font-medium text-ink">
            <input type="checkbox" checked={isSimulated} onChange={(e) => setIsSimulated(e.target.checked)} />
            <span>Simulated / virtual device</span>
          </label>
        </div>

        <Field label="Notes" wide>
          <textarea
            className={TEXTAREA_CLASS}
            rows={2}
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Wiring reference, safety interlock notes, commissioning status..."
          />
        </Field>

        <FormNote text="Registering or probing a port records local device metadata and read-only reachability only; physical commissioning and safety verification remain required before production." />
        <FormActions onCancel={onClose} busy={busy} submitLabel={initial ? 'Update hardware' : 'Save hardware'} />
      </form>
    </Modal>
  );
}
