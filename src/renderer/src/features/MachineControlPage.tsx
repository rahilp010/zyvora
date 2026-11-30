import { useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  Crosshair,
  Home,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Square,
  Wifi,
  WifiOff,
  Zap,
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
        tone="blue"
        icon={<Sparkles size={18} />}
        title={isSim ? 'Simulation Mode Active — Virtual Controller' : 'Production Real Hardware Mode — Vendor-Agnostic Gateway'}
        message={
          isSim
            ? 'Running on virtual simulation controller. All axis positions, spindle RPM and safety trips are simulated. Click "Switch to Real Mode" to return to physical hardware.'
            : 'Default Production Real Mode: reads live positions, ports, spindle and safety state from physical hardware adapters (Modbus TCP, EtherCAT, USB-Serial/GRBL, CANopen, Vendor Ethernet). Switch to Simulation Mode anytime with one click.'
        }
        trailing={
          <div className="flex items-center gap-2">
            <span className={PILL_CLASS}>
              {isSim ? (snapshot.machine.testRigMode ? 'SIM · TEST RIG' : 'SIMULATION') : connected ? 'REAL · ONLINE' : 'REAL · OFFLINE'}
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
          </div>
        }
      />

      <section className="mb-[14px] grid grid-cols-1 gap-[14px] lg:grid-cols-[minmax(0,1.25fr)_minmax(290px,0.75fr)]">
        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading title="Controller adapter & connection" subtitle="Hardware abstraction gateway · protocol handshake & heartbeat" />
          <div className="mb-3 grid grid-cols-1 gap-2.5 md:grid-cols-2">
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Motion Controller Adapter</span>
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
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Endpoint / Bus Address</span>
              <input
                className={INPUT_CLASS}
                value={endpoint}
                disabled={connected || busy}
                onChange={(e) => setEndpoint(e.target.value)}
                placeholder="virtual://local-sim or 192.168.10.50:502"
              />
            </label>
          </div>

          <div className="flex items-center gap-[10px] rounded-[7px] border border-[#edf0f5] bg-[#fafbfd] px-[11px] py-[11px]">
            <div className={`grid h-9 w-9 shrink-0 place-items-center rounded-[9px] ${connected ? 'bg-[#eaf5ef] text-[#328368]' : 'bg-[#f0f2f5] text-[#8793a6]'}`}>
              {connected ? <Wifi size={20} /> : <WifiOff size={20} />}
            </div>
            <div className="flex flex-1 flex-col gap-1">
              <strong className="text-[10px] text-[#4c5a70]">
                {connected ? `${snapshot.machine.controllerName} online` : 'Disconnected'}
              </strong>
              <span className="text-[8px] text-[#939eae]">
                Transport: {snapshot.capabilities.transport} · Max rate {snapshot.capabilities.maxCommandRateHz} Hz
              </span>
            </div>
            <StatusBadge
              label={getStateLabel(snapshot.machine.state, snapshot.machine.simulation)}
              tone={getStateTone(snapshot.machine.state)}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[#eef0f4] pt-3">
            {connected ? (
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void onAction(() => window.zyvora.disconnectSimulation(), 'Controller disconnected.')}
              >
                <WifiOff size={15} /> Disconnect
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
                <Wifi size={15} /> Connect controller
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
              <Activity size={15} /> Ping heartbeat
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
              {snapshot.profile.testRigMode ? 'Test-Rig: ON (No Spindle)' : 'Test-Rig: OFF'}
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

        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading title="Safety chain & interlocks" subtitle="Independent hardware safety inputs (IEC 60204-1 / ISO 13849-1)" />
          <div className="flex flex-col">
            <InterlockRow
              label="Emergency Stop (Hardware)"
              value={snapshot.safety.estopHealthy === null ? 'Unknown' : snapshot.safety.estopHealthy ? 'Healthy (Sim)' : 'TRIPPED'}
              tone={snapshot.safety.estopHealthy === false ? 'danger' : snapshot.safety.estopHealthy ? 'success' : 'warning'}
            />
            <InterlockRow
              label="Guard Door Interlocks"
              value={snapshot.safety.guardDoorClosed === null ? 'Unknown' : snapshot.safety.guardDoorClosed ? 'Closed' : 'OPEN'}
              tone={snapshot.safety.guardDoorClosed === false ? 'danger' : snapshot.safety.guardDoorClosed ? 'success' : 'warning'}
            />
            <InterlockRow
              label="Safe Torque Off (STO)"
              value={snapshot.safety.stoActive === null ? 'Unknown' : snapshot.safety.stoActive ? 'ENGAGED' : 'Released'}
              tone={snapshot.safety.stoActive ? 'danger' : snapshot.safety.stoActive === false ? 'success' : 'warning'}
            />
            <InterlockRow
              label="Limit & Overload Chain"
              value={snapshot.safety.limitChainHealthy === null ? 'Unknown' : snapshot.safety.limitChainHealthy ? 'Clear' : 'TRIPPED'}
              tone={snapshot.safety.limitChainHealthy === false ? 'danger' : snapshot.safety.limitChainHealthy ? 'success' : 'warning'}
            />
          </div>
          <SetupNote text={snapshot.safety.note} />
        </div>
      </section>

      <section className="mb-[14px]">
        <Machine3DView
          axes={snapshot.axes}
          spindle={snapshot.spindle}
          connected={connected}
          testRigMode={snapshot.machine.testRigMode}
          rotaryAxisEnabled={snapshot.machine.rotaryAxisEnabled}
          heightClass="h-[310px]"
        />
      </section>

      {isFaulted && (
        <div className={`${PANEL_CLASS} mb-[14px] border-[#f2c8c8] bg-[#fff8f8] p-[17px]`}>
          <PanelHeading
            title={`Recovery Required — ${getStateLabel(snapshot.machine.state)}`}
            subtitle={snapshot.safety.activeTripReason ?? 'Fault or communication loss occurred; complete §13.1 physical inspection before clearing.'}
          />
          <label className="mb-3 flex items-center gap-2 text-[9px] text-[#5c4347]">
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
            <RotateCcw size={15} /> Complete Recovery & Re-Enable Reference
          </Button>
        </div>
      )}

      <section className={`${PANEL_CLASS} mb-[14px] p-[17px]`}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="m-0 text-[12px] font-bold text-[#35435a]">Manual axis control & work zeroing</h2>
            <p className="mt-1 mb-0 text-[9px] text-[#97a2b2]">
              Closed-loop position feedback, soft travel limits & work coordinate offset (WCO)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-[8px] text-[#8894a5]">
              <span>Linear step</span>
              <select
                className="h-[30px] rounded-[5px] border border-[#e3e8ee] bg-white px-2 text-[9px] text-[#536178]"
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
              <label className="flex items-center gap-1.5 text-[8px] text-[#8894a5]">
                <span>Rotary step</span>
                <select
                  className="h-[30px] rounded-[5px] border border-[#e3e8ee] bg-white px-2 text-[9px] text-[#536178]"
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
            <label className="flex items-center gap-1.5 text-[8px] text-[#8894a5]">
              <span>Jog speed</span>
              <select
                className="h-[30px] rounded-[5px] border border-[#e3e8ee] bg-white px-2 text-[9px] text-[#536178]"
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
              <Home size={14} /> Home all
            </Button>
            <Button
              variant="danger"
              disabled={!connected || busy}
              onClick={() => void onAction(() => window.zyvora.controlledStop(), 'Controlled stop executed across all axes & spindle.')}
            >
              <Square size={14} /> Controlled stop
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-[11px] xl:grid-cols-4">
          {snapshot.axisConfigs.map((cfg) => {
            const liveAxis = snapshot.axes.find((a) => a.axis === cfg.axis);
            if (!cfg.enabled || !liveAxis) {
              return (
                <article key={cfg.axis} className="flex min-w-0 flex-col justify-between rounded-lg border border-dashed border-[#dde3ee] bg-[#fafbfd] p-[13px]">
                  <div className="flex items-center gap-[9px]">
                    <div className={AXIS_LETTER_CLASS}>{cfg.axis}</div>
                    <div className="flex flex-1 flex-col gap-[3px]">
                      <strong className="text-[10px] font-bold text-[#45536b]">{cfg.axis} axis</strong>
                      <span className="text-[8px] text-[#9ba5b4]">
                        {cfg.unit === 'deg' ? 'Rotary' : 'Linear'} · [{cfg.travelMin}, +{cfg.travelMax}] {cfg.unit}
                      </span>
                    </div>
                    <StatusBadge label="Disabled" tone="neutral" />
                  </div>
                  <div className="my-3 rounded-[6px] border border-[#eff1f5] bg-white px-2.5 py-3 text-center text-[8.5px] text-[#8d99a9]">
                    Axis {cfg.axis} is currently disabled in hardware profile.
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
                connected={connected}
                busy={busy}
                onAction={onAction}
              />
            );
          })}
        </div>
      </section>

      <section className="mb-[14px] grid grid-cols-1 gap-[14px] lg:grid-cols-2">
        <div className={`${PANEL_CLASS} p-[17px]`}>
          <PanelHeading title="Spindle & fault-injection test rig" subtitle="Verify spindle lockout in Test-Rig mode and test failure responses (§13)" />
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <input
              type="number"
              className="h-[34px] w-[110px] rounded-[6px] border border-[#e2e7ee] px-2 text-[10px]"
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
              Start Spindle CW
            </Button>
            <Button
              variant="secondary"
              disabled={!connected || busy || !snapshot.spindle.running}
              onClick={() => void onAction(() => window.zyvora.stopSpindle(), 'Spindle stopped.')}
            >
              Stop Spindle
            </Button>
          </div>
          <div className="border-t border-[#eff1f5] pt-3">
            <span className="mb-2 block text-[8px] font-bold tracking-[0.7px] text-[#8895a9] uppercase">
              Simulate Failure Scenarios (HIL / Software Test)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['ESTOP_TRIP', 'E-Stop Trip'],
                  ['DOOR_OPEN', 'Door Open'],
                  ['FOLLOWING_ERROR', 'Following Error'],
                  ['LIMIT_TRIP', 'Limit Switch'],
                  ['COMM_LOSS', 'Comm Loss'],
                  ['SPINDLE_OVERLOAD', 'Spindle Overload'],
                ] as [FaultScenarioId, string][]
              ).map(([code, label]) => (
                <button
                  key={code}
                  type="button"
                  disabled={!connected || busy}
                  onClick={() =>
                    void onAction(() => window.zyvora.injectFaultScenario(code), `Simulated fault ${label} triggered.`)
                  }
                  className="cursor-pointer rounded-[5px] border border-[#f2d6d6] bg-[#fff7f7] px-2.5 py-1.5 text-[8px] font-semibold text-[#a54b52] hover:not-disabled:bg-[#ffebeb]"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className={`${PANEL_CLASS} overflow-hidden p-[17px]`}>
          <PanelHeading title="Communication protocol trace" subtitle="TX / RX frames, sequence IDs & adapter roundtrip latency" />
          <div className="max-h-[195px] overflow-auto rounded-[6px] border border-[#eef1f6]">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr>
                  <th className={TH_CLASS}>SEQ</th>
                  <th className={TH_CLASS}>DIR</th>
                  <th className={TH_CLASS}>SUMMARY</th>
                  <th className={TH_CLASS}>FRAME</th>
                  <th className={TH_CLASS}>MS</th>
                </tr>
              </thead>
              <tbody>
                {snapshot.protocolTrace.slice(0, 12).map((row) => (
                  <tr key={row.id} className="group">
                    <td className={TD_CLASS}>#{row.seq}</td>
                    <td className={TD_CLASS}>
                      <span className={`font-bold ${row.direction === 'TX' ? 'text-[#4968b6]' : row.ok ? 'text-[#2f8062]' : 'text-[#b94c55]'}`}>
                        {row.direction}
                      </span>
                    </td>
                    <td className={TD_CLASS}>{row.summary}</td>
                    <td className={`${TD_CLASS} font-mono text-[8px]`}>{row.frameHexOrText}</td>
                    <td className={TD_CLASS}>{row.latencyMs}</td>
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
        icon={<ShieldAlert size={17} />}
        title="Software stop is not an emergency stop"
        message="Controlled stop and axis stop are software motion commands only. Physical E-stop, limit switches, door interlocks and Safe Torque Off (STO) remain independent of Electron and Windows."
      />
    </>
  );
}

function AxisControlCard({
  axis,
  increment,
  speedMmS,
  connected,
  busy,
  onAction,
}: {
  axis: AxisStatus;
  increment: number;
  speedMmS: number;
  connected: boolean;
  busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const canJog = connected && axis.homed && axis.statusQuality === 'valid' && !busy;
  const jogButtonClass =
    'inline-flex h-[31px] min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[5px] border border-[#e2e7ef] bg-white px-[5px] text-[8px] font-semibold whitespace-nowrap text-[#526587] hover:not-disabled:border-[#cdd7eb] hover:not-disabled:bg-[#f4f7fc] hover:not-disabled:text-[#3d5c9e]';
  const span = Math.max(1, axis.travelMax - axis.travelMin);
  const pct = Math.max(0, Math.min(100, (((axis.actualPosition ?? 0) - axis.travelMin) / span) * 100));

  return (
    <article className="block min-w-0 rounded-lg border border-[#edf0f5] bg-[#fbfcfe] p-[13px]">
      <div className="flex items-center gap-[9px]">
        <div className={AXIS_LETTER_CLASS}>{axis.axis}</div>
        <div className="flex flex-1 flex-col gap-[3px]">
          <strong className="text-[10px] font-bold text-[#45536b]">{axis.axis} axis</strong>
          <span className="text-[8px] text-[#9ba5b4]">
            {axis.unit === 'deg' ? 'Rotary' : 'Linear'} · [{axis.travelMin}, +{axis.travelMax}] {axis.unit}
          </span>
        </div>
        <div className="flex items-center gap-[5px] text-[8px] text-[#8b97a8]">
          <StatusDot active={axis.homed} />
          {axis.homed ? 'Referenced' : 'Not referenced'}
        </div>
      </div>

      <div className="mt-[11px] mb-[10px] grid grid-cols-3 gap-[7px] rounded-[6px] border border-[#eff1f5] bg-white px-[7px] py-[9px]">
        <div className="flex min-w-0 flex-col gap-[4px]">
          <span className="text-[6.5px] font-bold tracking-[0.5px] text-[#9aa5b4]">MACHINE POS</span>
          <strong className="text-[10px] font-semibold whitespace-nowrap text-[#4a5870] tabular-nums">
            {axis.statusQuality === 'valid' ? formatNumber(axis.actualPosition) : '—'}{' '}
            <small className="text-[7px] font-normal text-[#9ba5b4]">{axis.unit}</small>
          </strong>
        </div>
        <div className="flex min-w-0 flex-col gap-[4px]">
          <span className="text-[6.5px] font-bold tracking-[0.5px] text-[#9aa5b4]">WORK (WCO)</span>
          <strong className="text-[10px] font-semibold whitespace-nowrap text-[#4968b6] tabular-nums">
            {axis.statusQuality === 'valid' ? formatNumber(axis.workPosition) : '—'}{' '}
            <small className="text-[7px] font-normal text-[#9ba5b4]">{axis.unit}</small>
          </strong>
        </div>
        <div className="flex min-w-0 flex-col gap-[4px]">
          <span className="text-[6.5px] font-bold tracking-[0.5px] text-[#9aa5b4]">FOLLOW ERR</span>
          <strong className="text-[10px] font-semibold whitespace-nowrap text-[#4a5870] tabular-nums">
            {axis.statusQuality === 'valid' && axis.followingError !== null
              ? `${(axis.followingError * 1000).toFixed(1)} µm`
              : '—'}
          </strong>
        </div>
      </div>

      <div className="mb-2.5 flex items-center gap-2 text-[7.5px] text-[#8d99a9]">
        <span>{axis.negativeLimit ? 'NEG LIM!' : `${axis.travelMin}`}</span>
        <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-[#e9edf5]">
          <span
            className="absolute top-0 h-full w-2 -translate-x-1/2 rounded-full bg-[#4968b6]"
            style={{ left: `${pct}%` }}
          />
        </div>
        <span>{axis.positiveLimit ? 'POS LIM!' : `+${axis.travelMax}`}</span>
      </div>

      <div className="grid grid-cols-[1fr_1.15fr_1fr] gap-[5px]">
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
          <ArrowDownRight size={14} /> Jog −
        </button>
        <button
          type="button"
          className="inline-flex h-[31px] min-w-0 cursor-pointer items-center justify-center gap-1 rounded-[5px] border border-[#e6ebf6] bg-[#f4f7fd] px-[5px] text-[8px] font-semibold whitespace-nowrap text-[#526caa] hover:not-disabled:border-[#cdd7eb]"
          disabled={!connected || busy}
          onClick={() =>
            void onAction(() => window.zyvora.homeAxis(axis.axis), `${axis.axis} axis referenced to home.`)
          }
        >
          <Home size={14} /> Reference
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
          Jog + <ArrowUpRight size={14} />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-1 border-t border-[#eff1f5] pt-2 text-[7.5px] text-[#8d99a9]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!canJog}
            onClick={() => void onAction(() => window.zyvora.setWorkZero(axis.axis), `${axis.axis} work zero set at current position.`)}
            className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#e2e7ee] bg-white px-1.5 py-0.5 font-semibold text-[#526caa] hover:not-disabled:bg-[#f4f7fc]"
          >
            <Crosshair size={11} /> Zero Work
          </button>
          {axis.workOffset !== 0 && (
            <button
              type="button"
              disabled={!connected || busy}
              onClick={() => void onAction(() => window.zyvora.clearWorkZero(axis.axis), `${axis.axis} work offset cleared.`)}
              className="cursor-pointer border-0 bg-transparent text-[7.5px] font-semibold text-[#7a879b] hover:underline"
            >
              Reset WCO
            </button>
          )}
        </div>
        <button
          type="button"
          className="inline-flex cursor-pointer items-center gap-[3px] border-0 bg-transparent p-[2px] text-[7.5px] text-[#a46164]"
          disabled={!connected || busy}
          onClick={() => void onAction(() => window.zyvora.stopAxis(axis.axis), `${axis.axis} software stop acknowledged.`)}
        >
          <Zap size={12} /> Stop axis*
        </button>
      </div>
    </article>
  );
}
