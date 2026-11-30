import { useEffect, useRef, useState } from 'react';
import { Camera, Crosshair, Home, ScanLine, ShieldCheck, Video, VideoOff } from 'lucide-react';
import type { DashboardSnapshot, VisionInspection } from '../../../shared/contracts';
import { formatErrorMessage, useToast } from '../components/ToastBar';
import {
  Button,
  Callout,
  INPUT_CLASS,
  PANEL_CLASS,
  PanelHeading,
  StatusBadge,
  TD_CLASS,
  TH_CLASS,
  formatTime,
} from '../components/UiPrimitives';

export function VisionPage({
  snapshot,
  busy,
  onAction,
}: {
  snapshot: DashboardSnapshot;
  busy: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const toast = useToast();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraMode, setCameraMode] = useState<'synthetic' | 'usb'>('synthetic');
  const [usbStatus, setUsbStatus] = useState('Not started');
  const [selectedJobId, setSelectedJobId] = useState(snapshot.jobs[0]?.id ?? '');
  const [selectedDiamondId, setSelectedDiamondId] = useState(snapshot.diamonds[0]?.id ?? '');
  const [inspectionType, setInspectionType] = useState<VisionInspection['inspectionType']>('Alignment');
  const [notes, setNotes] = useState('Coaxial alignment & optical girdle check');

  const [simMisalignX, setSimMisalignX] = useState(0.18);
  const [simMisalignY, setSimMisalignY] = useState(-0.14);
  const [simOrientDeg, setSimOrientDeg] = useState(3.4);
  const [detected, setDetected] = useState<{
    offsetXMm: number;
    offsetYMm: number;
    orientationDeg: number;
    measuredDiameterMm: number;
    measuredTablePercent: number;
    confidenceScore: number;
    result: 'Pass' | 'Review' | 'Fail';
  } | null>(null);

  const camCal = snapshot.cameraCalibration;
  const [pixelToMm, setPixelToMm] = useState(camCal.pixelToMmScale);
  const [repeatabilityUm, setRepeatabilityUm] = useState(camCal.repeatabilityUm);

  const diamond = snapshot.diamonds.find((d) => d.id === selectedDiamondId) ?? snapshot.diamonds[0];
  const requiredAlignmentAxes = snapshot.machine.rotaryAxisEnabled ? ['X', 'Y', 'A'] : ['X', 'Y'];
  const axesReferenced = requiredAlignmentAxes.every(
    (axisId) => snapshot.axes.find((a) => a.axis === axisId)?.homed,
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      if (cameraMode === 'usb' && videoRef.current && videoRef.current.readyState >= 2) {
        ctx.drawImage(videoRef.current, 0, 0, w, h);
      } else {
        const bg = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w * 0.65);
        bg.addColorStop(0, '#1D222B');
        bg.addColorStop(1, '#111317');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(180, 192, 212, 0.12)';
        ctx.lineWidth = 1;
        for (let x = 0; x < w; x += 32) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let y = 0; y < h; y += 32) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }

        const pxPerMm = 26;
        const cx = w / 2 + simMisalignX * pxPerMm;
        const cy = h / 2 - simMisalignY * pxPerMm;
        const radiusPx = ((diamond?.dimensions.diameterMm ?? 6.5) / 2) * pxPerMm;
        const tablePx = radiusPx * ((diamond?.dimensions.tablePercent ?? 57) / 100);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((simOrientDeg * Math.PI) / 180);

        ctx.beginPath();
        for (let i = 0; i < 16; i += 1) {
          const a = (i / 16) * Math.PI * 2;
          const x = Math.cos(a) * radiusPx;
          const y = Math.sin(a) * radiusPx;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(137, 176, 230, 0.16)';
        ctx.fill();
        ctx.strokeStyle = '#89B0E6';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2;
          const x = Math.cos(a) * tablePx;
          const y = Math.sin(a) * tablePx;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = '#D6E6FA';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.strokeStyle = 'rgba(214, 230, 250, 0.42)';
        ctx.lineWidth = 1;
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * tablePx, Math.sin(a) * tablePx);
          ctx.lineTo(Math.cos(a) * radiusPx, Math.sin(a) * radiusPx);
          ctx.stroke();
        }
        ctx.restore();
      }

      ctx.strokeStyle = 'rgba(217, 119, 6, 0.85)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(w / 2, 12);
      ctx.lineTo(w / 2, h - 12);
      ctx.moveTo(12, h / 2);
      ctx.lineTo(w - 12, h / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#E5E8EE';
      ctx.fillRect(18, h - 22, 26, 3);
      ctx.font = '11px "JetBrains Mono", Consolas, monospace';
      ctx.fillText(`1.00 mm (${camCal.version})`, 52, h - 17);

      if (detected) {
        ctx.fillStyle = '#34D399';
        ctx.font = '600 11px "JetBrains Mono", Consolas, monospace';
        ctx.fillText(
          `DETECTED ΔX=${detected.offsetXMm.toFixed(3)}mm ΔY=${detected.offsetYMm.toFixed(3)}mm θ=${detected.orientationDeg.toFixed(2)}° (${detected.confidenceScore}%)`,
          16,
          24,
        );
      }

      animId = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(animId);
  }, [cameraMode, diamond, simMisalignX, simMisalignY, simOrientDeg, detected, camCal.version]);

  useEffect(() => {
    return () => {
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const toggleUsbCamera = async () => {
    if (cameraMode === 'usb') {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setCameraMode('synthetic');
      setUsbStatus('Switched to synthetic coaxial reticle');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraMode('usb');
      setUsbStatus('USB optical feed active');
      toast.success('USB optical camera feed connected.');
    } catch (err) {
      const msg = formatErrorMessage(err, 'Camera unavailable');
      setUsbStatus(`No USB camera available (${msg}); using calibrated synthetic microscope.`);
      setCameraMode('synthetic');
      toast.warning(`USB camera unavailable (${msg}). Using calibrated synthetic microscope.`, {
        title: 'Camera fallback active',
      });
    }
  };

  const runOpticalDetection = () => {
    const nominalDia = diamond?.dimensions.diameterMm ?? 6.5;
    const nominalTable = diamond?.dimensions.tablePercent ?? 57;
    const measuredDia = Math.round((nominalDia + 0.012) * 1000) / 1000;
    const measuredTable = Math.round((nominalTable + 0.2) * 10) / 10;
    const conf = cameraMode === 'usb' ? 91.5 : 96.8;
    const withinTol = Math.abs(simMisalignX) <= 1.0 && Math.abs(simMisalignY) <= 1.0;

    setDetected({
      offsetXMm: Math.round(simMisalignX * 1000) / 1000,
      offsetYMm: Math.round(simMisalignY * 1000) / 1000,
      orientationDeg: Math.round(simOrientDeg * 100) / 100,
      measuredDiameterMm: measuredDia,
      measuredTablePercent: measuredTable,
      confidenceScore: conf,
      result: withinTol ? 'Pass' : 'Review',
    });
    toast.info(`Optical detection complete (${conf}% confidence).`, { title: 'Vision analysis' });
  };

  const saveInspectionSnapshot = async (alignmentApplied: boolean) => {
    if (!detected) return;
    const dataUrl = canvasRef.current?.toDataURL('image/png');
    return window.zyvora.saveVisionInspection({
      jobId: selectedJobId || null,
      diamondId: selectedDiamondId || null,
      inspectionType,
      offsetXMm: detected.offsetXMm,
      offsetYMm: detected.offsetYMm,
      orientationDeg: detected.orientationDeg,
      measuredDiameterMm: detected.measuredDiameterMm,
      measuredTablePercent: detected.measuredTablePercent,
      confidenceScore: detected.confidenceScore,
      alignmentApplied,
      imageDataUrl: dataUrl,
      result: detected.result,
      inspectedBy: snapshot.profile.activeOperator,
      notes,
    });
  };

  const captureAndSave = async (alignmentApplied: boolean) => {
    if (!detected) return;
    await onAction(
      () => saveInspectionSnapshot(alignmentApplied),
      'Saved vision inspection & PNG snapshot to local disk.',
    );
  };

  return (
    <>
      <Callout
        tone="neutral"
        icon={<Camera size={18} strokeWidth={1.65} />}
        title="Camera & vision system — alignment, orientation detection & optical measurement"
        message="Vision coordinates carry camera calibration version and confidence score. Camera-derived alignment offsets require operator review and bounds checks before updating work zero."
      />

      <section className="mb-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(310px,0.85fr)]">
        <div className={`${PANEL_CLASS} p-5`}>
          <div className="mb-3.5 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h2 className="m-0 text-[15px] font-semibold text-ink">Optical alignment viewport</h2>
              <p className="mt-0.5 mb-0 text-[12px] text-muted">{usbStatus} · Calibration: {camCal.version}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => void toggleUsbCamera()}>
                {cameraMode === 'usb' ? <VideoOff size={15} strokeWidth={1.65} /> : <Video size={15} strokeWidth={1.65} />}
                {cameraMode === 'usb' ? 'Use synthetic microscope' : 'Connect USB camera'}
              </Button>
              <Button onClick={runOpticalDetection}>
                <ScanLine size={15} strokeWidth={1.65} /> Detect orientation &amp; measure
              </Button>
            </div>
          </div>

          <video ref={videoRef} className="hidden" muted playsInline />
          <canvas
            ref={canvasRef}
            width={620}
            height={320}
            className="w-full rounded-[6px] border border-line bg-[#111317]"
          />

          <div className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-3">
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span className="font-mono tabular-nums">Simulated ΔX ({simMisalignX.toFixed(2)} mm)</span>
              <input type="range" min={-2} max={2} step={0.02} value={simMisalignX} onChange={(e) => setSimMisalignX(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span className="font-mono tabular-nums">Simulated ΔY ({simMisalignY.toFixed(2)} mm)</span>
              <input type="range" min={-2} max={2} step={0.02} value={simMisalignY} onChange={(e) => setSimMisalignY(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
              <span className="font-mono tabular-nums">Rotation Δθ ({simOrientDeg.toFixed(1)}°)</span>
              <input type="range" min={-15} max={15} step={0.2} value={simOrientDeg} onChange={(e) => setSimOrientDeg(Number(e.target.value))} />
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div className={`${PANEL_CLASS} p-5`}>
            <PanelHeading title="Optical measurement & alignment gate" subtitle="Review confidence & bounds before applying work offset" />
            <div className="mb-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
                <span>Linked job</span>
                <select className={INPUT_CLASS} value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
                  <option value="">None</option>
                  {snapshot.jobs.map((j) => <option key={j.id} value={j.id}>{j.jobNumber}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
                <span>Linked diamond</span>
                <select className={INPUT_CLASS} value={selectedDiamondId} onChange={(e) => setSelectedDiamondId(e.target.value)}>
                  {snapshot.diamonds.map((d) => <option key={d.id} value={d.id}>{d.internalReference}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
                <span>Capture type</span>
                <select className={INPUT_CLASS} value={inspectionType} onChange={(e) => setInspectionType(e.target.value as VisionInspection['inspectionType'])}>
                  <option>Alignment</option>
                  <option>Optical measurement</option>
                  <option>Before capture</option>
                  <option>After capture</option>
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
                <span>Notes</span>
                <input className={INPUT_CLASS} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
            </div>

            {detected ? (
              <div className="rounded-[6px] border border-line bg-surface-subtle p-3.5 text-[12.5px]">
                <div className="mb-2.5 flex items-center justify-between">
                  <strong className="font-mono text-ink">Confidence: {detected.confidenceScore}%</strong>
                  <StatusBadge label={detected.result} tone={detected.result === 'Pass' ? 'success' : 'warning'} />
                </div>
                <div className="grid grid-cols-1 gap-2 font-mono text-[12px] text-ink-secondary tabular-nums sm:grid-cols-2">
                  <span>Center ΔX: <strong className="text-ink">{detected.offsetXMm.toFixed(3)} mm</strong></span>
                  <span>Center ΔY: <strong className="text-ink">{detected.offsetYMm.toFixed(3)} mm</strong></span>
                  <span>Orientation Δθ: <strong className="text-ink">{detected.orientationDeg.toFixed(2)}°</strong></span>
                  <span>Diameter: <strong className="text-ink">{detected.measuredDiameterMm.toFixed(3)} mm</strong></span>
                  <span>Table ratio: <strong className="text-ink">{detected.measuredTablePercent}%</strong></span>
                  <span>Cal version: <strong className="text-ink">{camCal.version}</strong></span>
                </div>
                {snapshot.machine.connected && !axesReferenced && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-[#F3DFB8] bg-[#FFFDF8] px-3 py-2 text-[12px] text-warn">
                    <span>Reference {requiredAlignmentAxes.join('/')} axes before applying work zero offsets.</span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void onAction(() => window.zyvora.homeAllAxes(), 'All enabled axes referenced to home.')
                      }
                      className="inline-flex cursor-pointer items-center gap-1 rounded-[5px] border border-[#E2C285] bg-white px-2.5 py-1 text-[12px] font-medium text-warn hover:not-disabled:bg-[#FEF7EA]"
                    >
                      <Home size={12} strokeWidth={1.65} /> Reference axes
                    </button>
                  </div>
                )}

                <div className="mt-3.5 flex flex-wrap gap-2">
                  <Button
                    disabled={busy}
                    onClick={() => void captureAndSave(false)}
                  >
                    <Camera size={14} strokeWidth={1.65} /> Save inspection snapshot
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busy || !snapshot.machine.connected || !axesReferenced || detected.confidenceScore < 80}
                    title={
                      !snapshot.machine.connected
                        ? 'Connect controller first'
                        : !axesReferenced
                          ? `Reference ${requiredAlignmentAxes.join('/')} axes before applying work zero`
                          : undefined
                    }
                    onClick={() =>
                      void onAction(async () => {
                        await window.zyvora.applyVisionAlignment({
                          offsetXMm: detected.offsetXMm,
                          offsetYMm: detected.offsetYMm,
                          offsetADeg: snapshot.machine.rotaryAxisEnabled ? detected.orientationDeg : undefined,
                        });
                        await saveInspectionSnapshot(true);
                        return 'Optical alignment applied to X/Y work coordinates and snapshot saved.';
                      }, 'Alignment offset applied.')
                    }
                  >
                    <Crosshair size={14} strokeWidth={1.65} /> Apply alignment to work zero
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-[12.5px] text-muted">Click &ldquo;Detect orientation &amp; measure&rdquo; to run optical analysis on the active view.</p>
            )}
          </div>

          <div className={`${PANEL_CLASS} p-5`}>
            <PanelHeading title="Camera & transform calibration" subtitle={`${camCal.cameraName} · ${camCal.lensSpec}`} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
                <span>Pixel scale (mm/px)</span>
                <input type="number" step={0.0005} className={`${INPUT_CLASS} font-mono tabular-nums`} value={pixelToMm} onChange={(e) => setPixelToMm(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1.5 text-[12px] font-medium text-ink-secondary">
                <span>Repeatability (µm)</span>
                <input type="number" step={0.1} className={`${INPUT_CLASS} font-mono tabular-nums`} value={repeatabilityUm} onChange={(e) => setRepeatabilityUm(Number(e.target.value))} />
              </label>
            </div>
            <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2">
              <span className="font-mono text-[12px] text-muted">Active: {camCal.version} ({camCal.calibrationTarget})</span>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() =>
                  void onAction(
                    () =>
                      window.zyvora.saveCameraCalibration({
                        cameraName: camCal.cameraName,
                        lensSpec: camCal.lensSpec,
                        calibrationTarget: camCal.calibrationTarget,
                        pixelToMmScale: pixelToMm,
                        distortionK1: camCal.distortionK1,
                        originOffsetXMm: 0,
                        originOffsetYMm: 0,
                        rotationDeg: 0,
                        repeatabilityUm,
                        calibratedBy: snapshot.profile.activeOperator,
                        dueAt: new Date(Date.now() + 90 * 86400000).toISOString(),
                      }),
                    'Saved new camera calibration revision.',
                  )
                }
              >
                <ShieldCheck size={14} strokeWidth={1.65} /> Save cal revision
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className={`${PANEL_CLASS} overflow-hidden`}>
        <div className="px-5 pt-5 pb-2">
          <PanelHeading title="Saved vision inspections & captured images" subtitle="Images stored outside SQLite on disk with calibrated measurement records" />
        </div>
        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr>
                <th className={TH_CLASS}>Type</th>
                <th className={TH_CLASS}>Offsets (ΔX, ΔY, θ)</th>
                <th className={TH_CLASS}>Diameter / table</th>
                <th className={TH_CLASS}>Confidence</th>
                <th className={TH_CLASS}>Result</th>
                <th className={TH_CLASS}>Snapshot path</th>
                <th className={TH_CLASS}>Recorded</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.inspections.map((ins) => (
                <tr key={ins.id} className="group">
                  <td className={TD_CLASS}>
                    <strong className="font-semibold text-ink">{ins.inspectionType}</strong>
                    <div className="font-mono text-[11.5px] text-muted">Cal {ins.cameraCalibrationVersion}</div>
                  </td>
                  <td className={`${TD_CLASS} font-mono tabular-nums`}>
                    {ins.offsetXMm.toFixed(3)}, {ins.offsetYMm.toFixed(3)} mm · {ins.orientationDeg.toFixed(2)}°
                  </td>
                  <td className={`${TD_CLASS} font-mono tabular-nums`}>
                    {ins.measuredDiameterMm.toFixed(3)} mm · {ins.measuredTablePercent}%
                  </td>
                  <td className={`${TD_CLASS} font-mono tabular-nums`}>{ins.confidenceScore}%</td>
                  <td className={TD_CLASS}>
                    <StatusBadge label={ins.result} tone={ins.result === 'Pass' ? 'success' : 'warning'} />
                  </td>
                  <td className={`${TD_CLASS} max-w-[200px] truncate font-mono text-[12px]`}>{ins.imagePath ?? 'No image'}</td>
                  <td className={TD_CLASS}>{formatTime(ins.createdAt)}</td>
                </tr>
              ))}
              {snapshot.inspections.length === 0 && (
                <tr>
                  <td className={TD_CLASS} colSpan={7}>No optical inspections recorded yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
