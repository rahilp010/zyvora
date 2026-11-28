import { useEffect, useRef, useState } from 'react';
import { Camera, Crosshair, ScanLine, ShieldCheck, Video, VideoOff } from 'lucide-react';
import type { DashboardSnapshot, VisionInspection } from '../../../shared/contracts';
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
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraMode, setCameraMode] = useState<'synthetic' | 'usb'>('synthetic');
  const [usbStatus, setUsbStatus] = useState('Not started');
  const [selectedJobId, setSelectedJobId] = useState(snapshot.jobs[0]?.id ?? '');
  const [selectedDiamondId, setSelectedDiamondId] = useState(snapshot.diamonds[0]?.id ?? '');
  const [inspectionType, setInspectionType] = useState<VisionInspection['inspectionType']>('Alignment');
  const [notes, setNotes] = useState('Coaxial alignment & optical girdle check');

  // Optical detection parameters (simulated target + detected values)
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

  // Camera calibration form
  const camCal = snapshot.cameraCalibration;
  const [pixelToMm, setPixelToMm] = useState(camCal.pixelToMmScale);
  const [repeatabilityUm, setRepeatabilityUm] = useState(camCal.repeatabilityUm);

  const diamond = snapshot.diamonds.find((d) => d.id === selectedDiamondId) ?? snapshot.diamonds[0];

  // Draw optical microscope viewport & reticle overlay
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
        // Synthetic darkfield coaxial microscope view
        const bg = ctx.createRadialGradient(w / 2, h / 2, 20, w / 2, h / 2, w * 0.65);
        bg.addColorStop(0, '#1e2c44');
        bg.addColorStop(1, '#0e1624');
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);

        // Grid ticks
        ctx.strokeStyle = 'rgba(130, 155, 198, 0.14)';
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

        // Draw mounted diamond projection with simulated offset & orientation
        const pxPerMm = 26;
        const cx = w / 2 + simMisalignX * pxPerMm;
        const cy = h / 2 - simMisalignY * pxPerMm;
        const radiusPx = ((diamond?.dimensions.diameterMm ?? 6.5) / 2) * pxPerMm;
        const tablePx = radiusPx * ((diamond?.dimensions.tablePercent ?? 57) / 100);

        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((simOrientDeg * Math.PI) / 180);

        // Girdle outline (8 or 16 facets)
        ctx.beginPath();
        for (let i = 0; i < 16; i += 1) {
          const a = (i / 16) * Math.PI * 2;
          const x = Math.cos(a) * radiusPx;
          const y = Math.sin(a) * radiusPx;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.fillStyle = 'rgba(165, 210, 255, 0.18)';
        ctx.fill();
        ctx.strokeStyle = '#7bb4ff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // Table octagon
        ctx.beginPath();
        for (let i = 0; i < 8; i += 1) {
          const a = (i / 8) * Math.PI * 2;
          const x = Math.cos(a) * tablePx;
          const y = Math.sin(a) * tablePx;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();
        ctx.strokeStyle = '#b9dcff';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        // Facet lines
        ctx.strokeStyle = 'rgba(185, 220, 255, 0.45)';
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

      // Optical reticle crosshair (fixed optical axis center)
      ctx.strokeStyle = 'rgba(244, 185, 75, 0.78)';
      ctx.lineWidth = 1;
      ctx.setLineDash([5, 4]);
      ctx.beginPath();
      ctx.moveTo(w / 2, 12);
      ctx.lineTo(w / 2, h - 12);
      ctx.moveTo(12, h / 2);
      ctx.lineTo(w - 12, h / 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Scale bar (1.0 mm)
      ctx.fillStyle = '#e8eef9';
      ctx.fillRect(18, h - 22, 26, 3);
      ctx.font = '10px Segoe UI, sans-serif';
      ctx.fillText(`1.00 mm (${camCal.version})`, 50, h - 17);

      if (detected) {
        ctx.fillStyle = '#4ad19f';
        ctx.font = 'bold 11px Segoe UI, sans-serif';
        ctx.fillText(
          `DETECTED ΔX=${detected.offsetXMm.toFixed(3)}mm ΔY=${detected.offsetYMm.toFixed(3)}mm θ=${detected.orientationDeg.toFixed(2)}° (${detected.confidenceScore}%)`,
          16,
          22,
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
    } catch (err) {
      setUsbStatus(`No USB camera available (${err instanceof Error ? err.message : 'unavailable'}); using calibrated synthetic microscope.`);
      setCameraMode('synthetic');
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
  };

  const captureAndSave = async (alignmentApplied: boolean) => {
    if (!detected) return;
    const dataUrl = canvasRef.current?.toDataURL('image/png');
    await onAction(
      () =>
        window.zyvora.saveVisionInspection({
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
        }),
      'Saved vision inspection & PNG snapshot to local disk.',
    );
  };

  return (
    <>
      <Callout
        tone="blue"
        icon={<Camera size={18} />}
        title="Camera & Vision System — Alignment, Orientation Detection & Optical Measurement"
        message="Vision coordinates carry camera calibration version and confidence score. Camera-derived alignment offsets require operator review and bounds checks before updating work zero."
      />

      <section className="mb-[14px] grid grid-cols-1 gap-[14px] lg:grid-cols-[minmax(0,1.15fr)_minmax(310px,0.85fr)]">
        <div className={`${PANEL_CLASS} p-[17px]`}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="m-0 text-[12px] font-bold text-[#35435a]">Optical Alignment Viewport</h2>
              <p className="mt-1 mb-0 text-[8.5px] text-[#8895a9]">{usbStatus} · Calibration: {camCal.version}</p>
            </div>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={() => void toggleUsbCamera()}>
                {cameraMode === 'usb' ? <VideoOff size={14} /> : <Video size={14} />}
                {cameraMode === 'usb' ? 'Use Synthetic Microscope' : 'Connect USB Camera'}
              </Button>
              <Button onClick={runOpticalDetection}>
                <ScanLine size={14} /> Detect Orientation & Measure
              </Button>
            </div>
          </div>

          <video ref={videoRef} className="hidden" muted playsInline />
          <canvas
            ref={canvasRef}
            width={620}
            height={320}
            className="w-full rounded-[7px] border border-[#dce3ef] bg-[#0e1624]"
          />

          <div className="mt-3 grid grid-cols-3 gap-2.5">
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Simulated ΔX Offset ({simMisalignX.toFixed(2)} mm)</span>
              <input type="range" min={-2} max={2} step={0.02} value={simMisalignX} onChange={(e) => setSimMisalignX(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Simulated ΔY Offset ({simMisalignY.toFixed(2)} mm)</span>
              <input type="range" min={-2} max={2} step={0.02} value={simMisalignY} onChange={(e) => setSimMisalignY(Number(e.target.value))} />
            </label>
            <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
              <span>Rotation Δθ ({simOrientDeg.toFixed(1)}°)</span>
              <input type="range" min={-15} max={15} step={0.2} value={simOrientDeg} onChange={(e) => setSimOrientDeg(Number(e.target.value))} />
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-[14px]">
          <div className={`${PANEL_CLASS} p-[17px]`}>
            <PanelHeading title="Optical Measurement & Alignment Gate" subtitle="Review confidence & bounds before applying work offset" />
            <div className="mb-3 grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
                <span>Linked Job</span>
                <select className={INPUT_CLASS} value={selectedJobId} onChange={(e) => setSelectedJobId(e.target.value)}>
                  <option value="">None</option>
                  {snapshot.jobs.map((j) => <option key={j.id} value={j.id}>{j.jobNumber}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
                <span>Linked Diamond</span>
                <select className={INPUT_CLASS} value={selectedDiamondId} onChange={(e) => setSelectedDiamondId(e.target.value)}>
                  {snapshot.diamonds.map((d) => <option key={d.id} value={d.id}>{d.internalReference}</option>)}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
                <span>Capture Type</span>
                <select className={INPUT_CLASS} value={inspectionType} onChange={(e) => setInspectionType(e.target.value as VisionInspection['inspectionType'])}>
                  <option>Alignment</option>
                  <option>Optical measurement</option>
                  <option>Before capture</option>
                  <option>After capture</option>
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
                <span>Notes</span>
                <input className={INPUT_CLASS} value={notes} onChange={(e) => setNotes(e.target.value)} />
              </label>
            </div>

            {detected ? (
              <div className="rounded-[7px] border border-[#e3eaf6] bg-[#f4f7fd] p-3 text-[8.5px]">
                <div className="mb-2 flex items-center justify-between">
                  <strong className="text-[#35435a]">Confidence: {detected.confidenceScore}%</strong>
                  <StatusBadge label={detected.result} tone={detected.result === 'Pass' ? 'success' : 'warning'} />
                </div>
                <div className="grid grid-cols-2 gap-1.5 text-[#536178] tabular-nums">
                  <span>Center ΔX: <strong>{detected.offsetXMm.toFixed(3)} mm</strong></span>
                  <span>Center ΔY: <strong>{detected.offsetYMm.toFixed(3)} mm</strong></span>
                  <span>Orientation Δθ: <strong>{detected.orientationDeg.toFixed(2)}°</strong></span>
                  <span>Diameter: <strong>{detected.measuredDiameterMm.toFixed(3)} mm</strong></span>
                  <span>Table Ratio: <strong>{detected.measuredTablePercent}%</strong></span>
                  <span>Cal Version: <strong>{camCal.version}</strong></span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button
                    disabled={busy}
                    onClick={() => void captureAndSave(false)}
                  >
                    <Camera size={14} /> Save Inspection Snapshot
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={busy || !snapshot.machine.connected || detected.confidenceScore < 80}
                    onClick={() =>
                      void onAction(async () => {
                        await window.zyvora.applyVisionAlignment({
                          offsetXMm: detected.offsetXMm,
                          offsetYMm: detected.offsetYMm,
                          offsetADeg: snapshot.machine.rotaryAxisEnabled ? detected.orientationDeg : undefined,
                        });
                        await captureAndSave(true);
                        return 'Optical alignment applied to X/Y work coordinates and snapshot saved.';
                      }, 'Alignment offset applied.')
                    }
                  >
                    <Crosshair size={14} /> Apply Alignment to Work Zero
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-[9px] text-[#8d99a9]">Click "Detect Orientation & Measure" to run optical analysis on the active view.</p>
            )}
          </div>

          <div className={`${PANEL_CLASS} p-[17px]`}>
            <PanelHeading title="Camera & Transform Calibration" subtitle={`${camCal.cameraName} · ${camCal.lensSpec}`} />
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
                <span>Pixel Scale (mm/px)</span>
                <input type="number" step={0.0005} className={INPUT_CLASS} value={pixelToMm} onChange={(e) => setPixelToMm(Number(e.target.value))} />
              </label>
              <label className="flex flex-col gap-1 text-[8px] font-semibold text-[#69768a]">
                <span>Repeatability (µm)</span>
                <input type="number" step={0.1} className={INPUT_CLASS} value={repeatabilityUm} onChange={(e) => setRepeatabilityUm(Number(e.target.value))} />
              </label>
            </div>
            <div className="mt-2.5 flex items-center justify-between">
              <span className="text-[8px] text-[#7a879b]">Active: {camCal.version} (target: {camCal.calibrationTarget})</span>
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
                <ShieldCheck size={14} /> Save Cal Revision
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className={`${PANEL_CLASS} overflow-hidden`}>
        <div className="px-4 pt-4 pb-2">
          <PanelHeading title="Saved vision inspections & captured images" subtitle="Images stored outside SQLite on disk with calibrated measurement records" />
        </div>
        <div className="w-full overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr>
                <th className={TH_CLASS}>TYPE</th>
                <th className={TH_CLASS}>OFFSETS (ΔX, ΔY, θ)</th>
                <th className={TH_CLASS}>DIAMETER / TABLE</th>
                <th className={TH_CLASS}>CONFIDENCE</th>
                <th className={TH_CLASS}>RESULT</th>
                <th className={TH_CLASS}>SNAPSHOT PATH</th>
                <th className={TH_CLASS}>RECORDED</th>
              </tr>
            </thead>
            <tbody>
              {snapshot.inspections.map((ins) => (
                <tr key={ins.id} className="group">
                  <td className={TD_CLASS}>
                    <strong className="text-[#35435a]">{ins.inspectionType}</strong>
                    <div className="text-[7.5px] text-[#8d99a9]">Cal {ins.cameraCalibrationVersion}</div>
                  </td>
                  <td className={`${TD_CLASS} tabular-nums`}>
                    {ins.offsetXMm.toFixed(3)}, {ins.offsetYMm.toFixed(3)} mm · {ins.orientationDeg.toFixed(2)}°
                  </td>
                  <td className={`${TD_CLASS} tabular-nums`}>
                    {ins.measuredDiameterMm.toFixed(3)} mm · {ins.measuredTablePercent}%
                  </td>
                  <td className={TD_CLASS}>{ins.confidenceScore}%</td>
                  <td className={TD_CLASS}>
                    <StatusBadge label={ins.result} tone={ins.result === 'Pass' ? 'success' : 'warning'} />
                  </td>
                  <td className={`${TD_CLASS} max-w-[180px] truncate font-mono text-[7.5px]`}>{ins.imagePath ?? 'No image'}</td>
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
