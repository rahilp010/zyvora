import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowLeftRight,
  ArrowUpRight,
  Crosshair,
  Home,
  RotateCcw,
  ShieldAlert,
  Square,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  AxisStatus,
  ControllerAdapterId,
  DashboardSnapshot,
  FaultScenarioId,
} from '../../../shared/contracts';
import { Machine3DView } from '../components/Machine3DView';
import {
  AXIS_LETTER_CLASS,
  Button,
  Callout,
  INPUT_CLASS,
  InterlockRow,
  PANEL_CLASS,
  PILL_CLASS,
  PanelHeading,
  SetupNote,
  StatusBadge,
  StatusDot,
  TD_CLASS,
  TH_CLASS,
  VernierToleranceBar,
  formatNumber,
  getStateLabel,
  getStateTone,
} from '../components/UiPrimitives';

const ADAPTER_OPTIONS: { id: ControllerAdapterId; label: string; defaultEndpoint: string; tier: string }[] = [
  { id: 'simulation', label: 'ZYVORA Virtual Controller (Simulation)', defaultEndpoint: 'virtual://local-sim', tier: 'Development / Dry-Run' },
  { id: 'ethercat', label: 'Industrial Motion Controller (EtherCAT)', defaultEndpoint: 'ethercat://nic0:master0', tier: 'Option A · Production Recommended' },
  { id: 'modbus-tcp', label: 'Modbus TCP PLC Gateway', defaultEndpoint: '192.168.10.50:502', tier: 'Supervisory / PLC I/O' },
  { id: 'serial-grbl', label: 'Arduino / GRBL USB-Serial', defaultEndpoint: 'COM3', tier: 'Option B · Experimental Only' },
  { id: 'canopen', label: 'CAN / CANopen CiA 402 Servo Bus', defaultEndpoint: 'can0@1000000', tier: 'Fieldbus Option' },
  { id: 'vendor-ethernet', label: 'Vendor Industrial Ethernet API', defaultEndpoint: '192.168.10.20:9000', tier: 'Vendor SDK' },
];

export function MachineControlPage({
  snapshot,
  busy,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const [increment, setIncrement] = useState(0.1);
  const [degIncrement, setDegIncrement] = useState(5);
  const [speedMmS, setSpeedMmS] = useState(10);
  const [selectedAdapter, setSelectedAdapter] = useState<ControllerAdapterId>(snapshot.profile.controllerAdapter);
  const [endpoint, setEndpoint] = useState(snapshot.profile.controllerEndpoint);
  const [spindleRpm, setSpindleRpm] = useState(3400);
  const [recoveryConfirmed, setRecoveryConfirmed] = useState(false);

  useEffect(() => {
    setSelectedAdapter(snapshot.profile.controllerAdapter);
    setEndpoint(snapshot.profile.controllerEndpoint);
  }, [snapshot.profile.controllerAdapter, snapshot.profile.controllerEndpoint]);

  const connected = snapshot.machine.connected;
  const isSim = snapshot.machine.operatingMode === 'simulation';
  const isFaulted = ['FAULT', 'SAFETY_STOP', 'COMMUNICATION_LOST'].includes(snapshot.machine.state);

  return (
    <>
      <Callout
        tone="neutral"
        icon={<ArrowLeftRight size={18} strokeWidth={1.65} />}
        title={isSim ? 'Simulation mode active — virtual controller' : 'Production real hardware mode — vendor-agnostic gateway'}
        message={
          isSim
            ? 'Running on virtual simulation controller. All axis positions, spindle RPM, and safety trips are simulated. Switch to Real Mode to connect physical hardware.'
            : 'Default Production Real Mode reads live positions, ports, spindle, and safety state from physical hardware adapters (Modbus TCP, EtherCAT, USB-Serial/GRBL, CANopen, Vendor Ethernet).'
        }
        trailing={
          <>
            <span className={PILL_CLASS}>
              {isSim ? (snapshot.machine.testRigMode ? 'Sim · Test rig' : 'Simulation') : connected ? 'Real · Online' : 'Real · Offline'}
            </span>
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
              {isSim ? 'Switch to Real Mode' : 'Switch to Simulation'}
            </Button>
          </>
        }
      />

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(300px,0.75fr)]">
        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Controller adapter & connection" subtitle="Hardware abstraction gateway · protocol handshake & heartbeat" />
          <div className="mb-3.5 grid grid-cols-1 gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-ink-secondary">
              <span>Motion controller adapter</span>
              <select
                className={INPUT_CLASS}
                value={selectedAdapter}
                disabled={connected || busy}
                onChange={(e) => {
                  const id = e.target.value as ControllerAdapterId;
                  setSelectedAdapter(id);
                  const found = ADAPTER_OPTIONS.find((o) => o.id === id);
                  if (found) setEndpoint(found.defaultEndpoint);
                  void onAction(
                    () => window.zyvora.updateDiscoveryProfile({ controllerAdapter: id, controllerEndpoint: found?.defaultEndpoint ?? endpoint }),
                    `Selected ${id} controller adapter.`,
                  );
                }}
              >
                {ADAPTER_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label} — {opt.tier}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1.5 text-[12.5px] font-medium text-ink-secondary">
              <span>Endpoint / bus address</span>
              <input
                className={`${INPUT_CLASS} font-mono`}
                value={endpoint}
                disabled={connected || busy}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder="virtual://local-sim or 192.168.10.50:502"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3 rounded-[6px] border border-line bg-surface-subtle px-3.5 py-3">
            <div
              className={`grid h-9 w-9 shrink-0 place-items-center rounded-[6px] border ${
                connected ? 'border-[#CBE8DB] bg-[#ECF7F2] text-ok' : 'border-line bg-surface text-muted'
              }`}
            >
              {connected ? <Wifi size={18} strokeWidth={1.65} /> : <WifiOff size={18} strokeWidth={1.65} />}
            </div>
            <div className="flex min-w-0 flex-1 flex-col">
              <strong className="text-[13.5px] font-semibold text-ink">
                {connected ? `${snapshot.machine.controllerName} online` : 'Disconnected'}
              </strong>
              <span className="text-[12px] text-muted">
                Transport: {snapshot.capabilities.transport} · Max rate {snapshot.capabilities.maxCommandRateHz} Hz
              </span>
            </div>
            <StatusBadge
              label={getStateLabel(snapshot.machine.state, snapshot.machine.simulation)}
              tone={getStateTone(snapshot.machine.state)}
            />
          </div>

          <div className="mt-3.5 flex flex-wrap items-center gap-2 border-t border-line-subtle pt-3.5">
            {connected ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void onAction(() => window.zyvora.disconnectSimulation(), 'Controller disconnected.')}
              >
                <WifiOff size={15} strokeWidth={1.65} /> Disconnect
              </Button>
            ) : (
              <Button
                disabled={busy}
                onClick={() =>
                  void onAction(
                    () =>
                      window.zyvora.connectSimulation({
                        adapterId: selectedAdapter,
                        endpoint,
                        testRigMode: snapshot.profile.testRigMode,
                        rotaryAxisEnabled: snapshot.profile.rotaryAxisEnabled,
                      }),
                    `Connected via ${selectedAdapter} adapter.`,
                  )
                }
              >
                <Wifi size={15} strokeWidth={1.65} /> Connect controller
              </Button>
            )}
            <Button
              variant="secondary"
              disabled={!connected || busy}
              onClick={() =>
                void onAction(async () => {
                  const res = await window.zyvora.pingController();
                  return `${res.message} (seq #${res.seq}, ${res.latencyMs} ms)`;
                }, 'Heartbeat verified.')
              }
            >
              <Activity size={15} strokeWidth={1.65} /> Ping heartbeat
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void onAction(
                  () => window.zyvora.updateDiscoveryProfile({ testRigMode: !snapshot.profile.testRigMode }),
                  `Test-Rig Mode ${!snapshot.profile.testRigMode ? 'enabled (spindle locked)' : 'disabled'}.`,
                )
              }
            >
              {snapshot.profile.testRigMode ? 'Test-rig: ON (no spindle)' : 'Test-rig: OFF'}
            </Button>
            <Button
              variant="secondary"
              disabled={busy}
              onClick={() =>
                void onAction(
                  () => window.zyvora.updateDiscoveryProfile({ rotaryAxisEnabled: !snapshot.profile.rotaryAxisEnabled }),
                  `Rotary Axis A ${!snapshot.profile.rotaryAxisEnabled ? 'enabled' : 'disabled'}.`,
                )
              }
            >
              {snapshot.profile.rotaryAxisEnabled ? 'Rotary A: Enabled' : 'Rotary A: Disabled'}
            </Button>
          </div>
        </div>

        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Safety chain & interlocks" subtitle="Independent hardware safety inputs (IEC 60204-1 / ISO 13849-1)" />
          <div className="flex flex-col">
            <InterlockRow
              label="Emergency stop (hardware)"
              value={snapshot.safety.estopHealthy === null ? 'Unknown' : snapshot.safety.estopHealthy ? 'Healthy (Sim)' : 'TRIPPED'}
              tone={snapshot.safety.estopHealthy === false ? 'danger' : snapshot.safety.estopHealthy ? 'success' : 'warning'}
            />
            <InterlockRow
              label="Guard door interlocks"
              value={snapshot.safety.guardDoorClosed === null ? 'Unknown' : snapshot.safety.guardDoorClosed ? 'Closed' : 'OPEN'}
              tone={snapshot.safety.guardDoorClosed === false ? 'danger' : snapshot.safety.guardDoorClosed ? 'success' : 'warning'}
            />
            <InterlockRow
              label="Safe Torque Off (STO)"
              value={snapshot.safety.stoActive === null ? 'Unknown' : snapshot.safety.stoActive ? 'ENGAGED' : 'Released'}
              tone={snapshot.safety.stoActive ? 'danger' : snapshot.safety.stoActive === false ? 'success' : 'warning'}
            />
            <InterlockRow
              label="Limit & overload chain"
              value={snapshot.safety.limitChainHealthy === null ? 'Unknown' : snapshot.safety.limitChainHealthy ? 'Clear' : 'TRIPPED'}
              tone={snapshot.safety.limitChainHealthy === false ? 'danger' : snapshot.safety.limitChainHealthy ? 'success' : 'warning'}
            />
          </div>
          <SetupNote text={snapshot.safety.note} />
        </div>
      </section>

      <section className="mb-4">
        <Machine3DView
          axes={snapshot.axes}
          spindle={snapshot.spindle}
          connected={connected}
          testRigMode={snapshot.machine.testRigMode}
          rotaryAxisEnabled={snapshot.machine.rotaryAxisEnabled}
          heightClass="h-[320px]"
        />
      </section>

      {isFaulted && (
        <div className={`${PANEL_CLASS} mb-4 border-[#F3C5C5] bg-[#FFF9F9] p-5`}>
          <PanelHeading
            title={`Recovery required — ${getStateLabel(snapshot.machine.state)}`}
            subtitle={snapshot.safety.activeTripReason ?? 'Fault or communication loss occurred; complete physical inspection before clearing.'}
          />
          <label className="mb-3.5 flex items-center gap-2.5 text-[13px] text-[#7F1D1D]">
            <input
              type="checkbox"
              checked={recoveryConfirmed}
              onChange={(e) => setRecoveryConfirmed(e.target.checked)}
            />
            <span>
              I confirm physical inspection of the diamond, spindle, guard door, and E-stop relay has been completed. Axes must be re-referenced after recovery.
            </span>
          </label>
          <Button
            variant="danger"
            disabled={!recoveryConfirmed || busy}
            onClick={() =>
              void onAction(() => window.zyvora.recoverFault(recoveryConfirmed), 'Fault cleared to CONNECTED_NOT_REFERENCED. Re-home axes before motion.')
            }
          >
            <RotateCcw size={15} strokeWidth={1.65} /> Complete recovery &amp; re-enable reference
          </Button>
        </div>
      )}

      <section className={`${PANEL_CLASS} mb-4 p-5`}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="m-0 text-[15px] font-semibold text-ink">Manual axis control &amp; work zeroing</h2>
            <p className="mt-0.5 mb-0 text-[12px] text-muted">
              Closed-loop position feedback, soft travel limits &amp; work coordinate offset (WCO)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <label className="flex items-center gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Linear step</span>
              <select
                className="h-9 rounded-[6px] border border-line-strong bg-surface px-2.5 text-[12.5px] text-ink"
                value={increment}
                onChange={(e) => setIncrement(Number(e.target.value))}
              >
                <option value={0.001}>0.001 mm (1 µm)</option>
                <option value={0.01}>0.01 mm (10 µm)</option>
                <option value={0.1}>0.1 mm</option>
                <option value={1}>1.0 mm</option>
                <option value={5}>5.0 mm</option>
              </select>
            </label>
            {snapshot.machine.rotaryAxisEnabled && (
              <label className="flex items-center gap-1.5 text-[12px] font-medium text-ink-secondary">
                <span>Rotary step</span>
                <select
                  className="h-9 rounded-[6px] border border-line-strong bg-surface px-2.5 text-[12.5px] text-ink"
                  value={degIncrement}
                  onChange={(e) => setDegIncrement(Number(e.target.value))}
                >
                  <option value={0.1}>0.1°</option>
                  <option value={1}>1°</option>
                  <option value={5}>5°</option>
                  <option value={15}>15°</option>
                </select>
              </label>
            )}
            <label className="flex items-center gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span>Jog speed</span>
              <select
                className="h-9 rounded-[6px] border border-line-strong bg-surface px-2.5 text-[12.5px] text-ink"
                value={speedMmS}
                onChange={(e) => setSpeedMmS(Number(e.target.value))}
              >
                <option value={1}>Creep (1 mm/s)</option>
                <option value={10}>Setup (10 mm/s)</option>
                <option value={25}>Traverse (25 mm/s)</option>
              </select>
            </label>
            <Button
              variant="secondary"
              disabled={!connected || busy}
              onClick={() => void onAction(() => window.zyvora.homeAllAxes(), 'All enabled axes referenced to home.')}
            >
              <Home size={15} strokeWidth={1.65} /> Home all
            </Button>
            <div className="sm:border-l sm:border-line sm:pl-2">
              <Button
                variant="danger"
                disabled={!connected || busy}
                onClick={() => void onAction(() => window.zyvora.controlledStop(), 'Controlled stop executed across all axes & spindle.')}
              >
                <Square size={14} strokeWidth={1.75} /> Controlled stop
              </Button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 2xl:grid-cols-4">
          {snapshot.axisConfigs.map((cfg) => {
            const liveAxis = snapshot.axes.find((a) => a.axis === cfg.axis);
            if (!cfg.enabled || !liveAxis) {
              return (
                <article key={cfg.axis} className="flex min-w-0 flex-col justify-between rounded-[8px] border border-dashed border-line-strong bg-surface-subtle p-4">
                  <div className="flex items-center gap-2.5">
                    <div className={AXIS_LETTER_CLASS}>{cfg.axis}</div>
                    <div className="flex flex-1 flex-col">
                      <strong className="text-[13.5px] font-semibold text-ink">{cfg.axis} axis</strong>
                      <span className="font-mono text-[11.5px] text-muted">
                        {cfg.unit === 'deg' ? 'Rotary' : 'Linear'} · [{cfg.travelMin}, +{cfg.travelMax}] {cfg.unit}
                      </span>
                    </div>
                    <StatusBadge label="Disabled" tone="neutral" />
                  </div>
                  <div className="my-4 rounded-[6px] border border-line bg-surface px-3 py-4 text-center text-[12.5px] text-muted">
                    Axis {cfg.axis} is currently disabled in the hardware profile.
                  </div>
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() =>
                      void onAction(
                        () =>
                          cfg.axis === 'A'
                            ? window.zyvora.updateDiscoveryProfile({ rotaryAxisEnabled: true })
                            : window.zyvora.saveAxisConfiguration({ ...cfg, enabled: true }),
                        `Enabled ${cfg.axis} axis.`,
                      )
                    }
                  >
                    Enable {cfg.axis} axis
                  </Button>
                </article>
              );
            }
            return (
              <AxisControlCard
                key={cfg.axis}
                axis={liveAxis}
                increment={liveAxis.unit === 'deg' ? degIncrement : increment}
                speedMmS={speedMmS}
                toleranceUm={snapshot.profile.positioningTargetUm || 5}
                connected={connected}
                busy={busy}
                onAction={onAction}
              />
            );
          })}
        </div>
      </section>

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className={`${PANEL_CLASS} p-5`}>
          <PanelHeading title="Spindle & fault-injection test rig" subtitle="Verify spindle lockout in Test-Rig mode and test failure responses (§13)" />
          <div className="mb-4 flex flex-wrap items-center gap-2.5">
            <input
              type="number"
              className="h-9 w-[120px] rounded-[6px] border border-line-strong bg-surface px-3 font-mono text-[13px] text-ink tabular-nums"
              min={100}
              max={24000}
              step={100}
              value={spindleRpm}
              onChange={(e) => setSpindleRpm(Number(e.target.value))}
            />
            <Button
              disabled={!connected || busy || snapshot.machine.testRigMode}
              onClick={() =>
                void onAction(
                  () => window.zyvora.startSpindle({ targetRpm: spindleRpm, direction: 'CW' }),
                  `Spindle started at ${spindleRpm} RPM CW.`,
                )
              }
            >
              Start spindle CW
            </Button>
            <Button
              variant="secondary"
              disabled={!connected || busy || !snapshot.spindle.running}
              onClick={() => void onAction(() => window.zyvora.stopSpindle(), 'Spindle stopped.')}
            >
              Stop spindle
            </Button>
          </div>
          <div className="border-t border-line-subtle pt-3.5">
            <span className="mb-2.5 block text-[12px] font-medium text-muted">
              Simulate failure scenarios (HIL / software test)
            </span>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['ESTOP_TRIP', 'E-Stop trip'],
                  ['DOOR_OPEN', 'Door open'],
                  ['FOLLOWING_ERROR', 'Following error'],
                  ['LIMIT_TRIP', 'Limit switch'],
                  ['COMM_LOSS', 'Comm loss'],
                  ['SPINDLE_OVERLOAD', 'Spindle overload'],
                ] as [FaultScenarioId, string][]
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  disabled={!connected || busy}
                  onClick={() =>
                    void onAction(() => window.zyvora.injectFaultScenario(code), `Simulated fault ${label} triggered.`)
                  }
                  className="cursor-pointer rounded-[6px] border border-[#E5B4B4] bg-surface px-2.5 py-1.5 text-[12px] font-medium text-danger transition-colors hover:not-disabled:bg-[#FEF2F2]"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`${PANEL_CLASS} overflow-hidden p-5`}>
          <PanelHeading title="Communication protocol trace" subtitle="TX / RX frames, sequence IDs & adapter roundtrip latency" />
          <div className="max-h-[220px] overflow-auto rounded-[6px] border border-line">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={TH_CLASS}>Seq</th>
                  <th className={TH_CLASS}>Dir</th>
                  <th className={TH_CLASS}>Summary</th>
                  <th className={TH_CLASS}>Frame</th>
                  <th className={TH_CLASS}>ms</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.protocolTrace.slice(0, 12).map((row) => (
                  <tr key={row.id} className="group">
                    <td className={`${TD_CLASS} font-mono text-[12px]`}>#{row.seq}</td>
                    <td className={TD_CLASS}>
                      <span className={`font-mono text-[12px] font-semibold ${row.direction === 'TX' ? 'text-brand' : row.ok ? 'text-ok' : 'text-danger'}`}>
                        {row.direction}
                      </span>
                    </td>
                    <td className={TD_CLASS}>{row.summary}</td>
                    <td className={`${TD_CLASS} font-mono text-[12px]`}>{row.frameHexOrText}</td>
                    <td className={`${TD_CLASS} font-mono text-[12px] tabular-nums`}>{row.latencyMs}</td>
                  </tr>
                ))}
                {snapshot.protocolTrace.length === 0 && (
                  <tr>
                    <td className={TD_CLASS} colSpan={5}>
                      Connect a controller adapter to observe protocol frames.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <Callout
        tone="amber"
        icon={<ShieldAlert size={18} strokeWidth={1.65} />}
        title="Software stop is not an emergency stop"
        message="Controlled stop and axis stop are software motion commands only. Physical E-stop, limit switches, door interlocks, and Safe Torque Off (STO) remain independent of Electron and Windows."
      />
    </>
  );
}

function AxisControlCard({
  axis,
  increment,
  speedMmS,
  toleranceUm,
  connected,
  busy,
  onAction,
}: {
  axis: AxisStatus;
  increment: number;
  speedMmS: number;
  toleranceUm: number;
  connected: boolean;
  busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const canJog = connected && axis.homed && axis.statusQuality === 'valid' && !busy;
  const jogButtonClass =
    'inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[6px] border border-line-strong bg-surface px-2 text-[12px] font-medium whitespace-nowrap text-ink transition-colors hover:not-disabled:border-brand/40 hover:not-disabled:bg-brand-soft hover:not-disabled:text-brand';
  const span = Math.max(1, axis.travelMax - axis.travelMin);
  const pct = Math.max(0, Math.min(100, (((axis.actualPosition ?? 0) - axis.travelMin) / span) * 100));
  const errUm = axis.statusQuality === 'valid' && axis.followingError !== null ? axis.followingError * 1000 : null;

  return (
    <article className="flex min-w-0 flex-col rounded-[8px] border border-line bg-surface-subtle p-3.5">
      <div className="flex items-center gap-2.5">
        <div className={AXIS_LETTER_CLASS}>{axis.axis}</div>
        <div className="flex min-w-0 flex-1 flex-col">
          <strong className="text-[13.5px] font-semibold text-ink">{axis.axis} axis</strong>
          <span className="font-mono text-[11.5px] text-muted">
            {axis.unit === 'deg' ? 'Rotary' : 'Linear'} · [{axis.travelMin}, +{axis.travelMax}] {axis.unit}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-ink-secondary">
          <StatusDot active={axis.homed} />
          {axis.homed ? 'Referenced' : 'Unref'}
        </div>
      </div>

      <div className="mt-3 mb-2.5 grid grid-cols-1 gap-2 rounded-[6px] border border-line bg-surface px-2.5 py-2.5 sm:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[11px] text-muted">Machine</span>
          <strong className="truncate font-mono text-[12.5px] font-semibold text-ink tabular-nums">
            {axis.statusQuality === 'valid' ? formatNumber(axis.actualPosition) : '—'}{' '}
            <small className="text-[10.5px] font-normal text-muted">{axis.unit}</small>
          </strong>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[11px] text-muted">Work (WCO)</span>
          <strong className="truncate font-mono text-[12.5px] font-semibold text-brand tabular-nums">
            {axis.statusQuality === 'valid' ? formatNumber(axis.workPosition) : '—'}{' '}
            <small className="text-[10.5px] font-normal text-muted">{axis.unit}</small>
          </strong>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span className="text-[11px] text-muted">Follow err</span>
          <strong className="truncate font-mono text-[12.5px] font-semibold text-ink tabular-nums">
            {errUm !== null ? `${errUm.toFixed(1)} µm` : '—'}
          </strong>
        </div>
      </div>

      <div className="mb-2">
        <VernierToleranceBar errorUm={errUm} toleranceUm={toleranceUm} />
      </div>

      <div className="mb-3 flex items-center gap-2 font-mono text-[11px] text-muted tabular-nums">
        <span>{axis.negativeLimit ? 'NEG LIM' : `${axis.travelMin}`}</span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-line">
          <span
            className="absolute top-0 h-full w-2 -translate-x-1/2 rounded-full bg-brand"
            style={{ left: `${pct}%` }}
          />
        </div>
        <span>{axis.positiveLimit ? 'POS LIM' : `+${axis.travelMax}`}</span>
      </div>

      <div className="grid grid-cols-[1fr_1.15fr_1fr] gap-1.5">
        <button
          type="button"
          className={jogButtonClass}
          disabled={!canJog}
          onClick={() =>
            void onAction(
              () => window.zyvora.jogAxis({ axis: axis.axis, direction: -1, distance: increment, speedMmS }),
              `${axis.axis} jogged −${increment} ${axis.unit}.`,
            )
          }
        >
          <ArrowDownRight size={14} strokeWidth={1.65} /> Jog −
        </button>
        <button
          type="button"
          className="inline-flex h-8 min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[6px] border border-brand/25 bg-brand-soft px-2 text-[12px] font-medium whitespace-nowrap text-brand transition-colors hover:not-disabled:border-brand/45"
          disabled={!connected || busy}
          onClick={() =>
            void onAction(() => window.zyvora.homeAxis(axis.axis), `${axis.axis} axis referenced to home.`)
          }
        >
          <Home size={14} strokeWidth={1.65} /> Home
        </button>
        <button
          type="button"
          className={jogButtonClass}
          disabled={!canJog}
          onClick={() =>
            void onAction(
              () => window.zyvora.jogAxis({ axis: axis.axis, direction: 1, distance: increment, speedMmS }),
              `${axis.axis} jogged +${increment} ${axis.unit}.`,
            )
          }
        >
          Jog + <ArrowUpRight size={14} strokeWidth={1.65} />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-2.5 text-[12px]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canJog}
            onClick={() => void onAction(() => window.zyvora.setWorkZero(axis.axis), `${axis.axis} work zero set at current position.`)}
            className="inline-flex cursor-pointer items-center gap-1 rounded-[5px] border border-line-strong bg-surface px-2 py-1 text-[11.5px] font-medium text-brand hover:not-disabled:bg-brand-soft"
          >
            <Crosshair size={12} strokeWidth={1.65} /> Zero work
          </button>
          {axis.workOffset !== 0 && (
            <button
              type="button"
              disabled={!connected || busy}
              onClick={() => void onAction(() => window.zyvora.clearWorkZero(axis.axis), `${axis.axis} work offset cleared.`)}
              className="cursor-pointer border-0 bg-transparent text-[11.5px] font-medium text-muted hover:text-ink hover:underline"
            >
              Reset WCO
            </button>
          )}
        </div>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-1 text-[11.5px] font-medium text-danger hover:underline"
          disabled={!connected || busy}
          onClick={() => void onAction(() => window.zyvora.stopAxis(axis.axis), `${axis.axis} software stop acknowledged.`)}
        >
          <Square size={12} strokeWidth={1.75} /> Stop axis*
        </button>
      </div>
    </article>
  );
}
