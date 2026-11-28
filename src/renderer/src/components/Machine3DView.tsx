import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { AxisStatus, ProgramWaypoint, SpindleStatus } from '../../../shared/contracts';
import { StatusBadge } from './UiPrimitives';

interface Machine3DViewProps {
  axes: AxisStatus[];
  spindle: SpindleStatus;
  connected: boolean;
  testRigMode: boolean;
  rotaryAxisEnabled: boolean;
  waypoints?: ProgramWaypoint[];
  activeStepProgress?: number;
  heightClass?: string;
}

type ViewPreset = 'iso' | 'top' | 'front' | 'tooltip';

export function Machine3DView({
  axes,
  spindle,
  connected,
  testRigMode,
  rotaryAxisEnabled,
  waypoints = [],
  activeStepProgress = 0,
  heightClass = 'h-[320px]',
}: Machine3DViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglError, setWebglError] = useState<string>('');
  const [preset, setPreset] = useState<ViewPreset>('iso');

  const latestRef = useRef({
    axes,
    spindle,
    connected,
    testRigMode,
    rotaryAxisEnabled,
  });
  latestRef.current = { axes, spindle, connected, testRigMode, rotaryAxisEnabled };

  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const toolpathGroupRef = useRef<THREE.Group | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch (err) {
      setWebglError(err instanceof Error ? err.message : 'WebGL context unavailable');
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 640, container.clientHeight || 320);
    renderer.shadowMap.enabled = true;
    renderer.setClearColor(0xf6f8fc, 1);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 640) / (container.clientHeight || 320),
      0.5,
      1000,
    );
    camera.position.set(115, 92, 115);
    cameraRef.current = camera;

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.target.set(0, 12, 0);
    controlsRef.current = controls;

    // Lights
    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.0);
    dirLight.position.set(80, 140, 90);
    dirLight.castShadow = true;
    scene.add(dirLight);
    const fillLight = new THREE.DirectionalLight(0xcbdcff, 0.45);
    fillLight.position.set(-90, 40, -60);
    scene.add(fillLight);

    // Base & Grid
    const grid = new THREE.GridHelper(160, 16, 0xbec9dc, 0xe1e7f2);
    grid.position.y = -20;
    scene.add(grid);

    const basePlate = new THREE.Mesh(
      new THREE.BoxGeometry(130, 8, 130),
      new THREE.MeshStandardMaterial({ color: 0x24334d, metalness: 0.35, roughness: 0.6 }),
    );
    basePlate.position.y = -24;
    scene.add(basePlate);

    // Gantry Frame Pillars & Crossbeam
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x384b6b, metalness: 0.5, roughness: 0.45 });
    const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(8, 86, 12), frameMat);
    leftPillar.position.set(-60, 20, -45);
    scene.add(leftPillar);
    const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(8, 86, 12), frameMat);
    rightPillar.position.set(60, 20, -45);
    scene.add(rightPillar);
    const topBeam = new THREE.Mesh(new THREE.BoxGeometry(132, 10, 14), frameMat);
    topBeam.position.set(0, 62, -45);
    scene.add(topBeam);

    // Soft travel envelope wireframe (±50 mm box)
    const envelopeGeo = new THREE.EdgesGeometry(new THREE.BoxGeometry(100, 60, 100));
    const envelope = new THREE.LineSegments(
      envelopeGeo,
      new THREE.LineBasicMaterial({ color: 0x8ea6d8, transparent: true, opacity: 0.45 }),
    );
    envelope.position.set(0, 14, 0);
    scene.add(envelope);

    // Y-Axis Cross Slide + X-Axis Precision Stage
    const yStage = new THREE.Group();
    const yRails = new THREE.Mesh(
      new THREE.BoxGeometry(92, 4, 92),
      new THREE.MeshStandardMaterial({ color: 0xd9e1ee, metalness: 0.4, roughness: 0.35 }),
    );
    yRails.position.y = -17;
    yStage.add(yRails);

    const xCarriage = new THREE.Group();
    const xPlate = new THREE.Mesh(
      new THREE.BoxGeometry(42, 5, 42),
      new THREE.MeshStandardMaterial({ color: 0x93a4c0, metalness: 0.55, roughness: 0.3 }),
    );
    xPlate.position.y = -12;
    xCarriage.add(xPlate);

    // Rotary A-Axis Chuck & Dop Holder
    const aChuckGroup = new THREE.Group();
    aChuckGroup.position.set(0, -6, 0);
    const chuckCyl = new THREE.Mesh(
      new THREE.CylinderGeometry(9, 10.5, 8, 24),
      new THREE.MeshStandardMaterial({ color: 0x526585, metalness: 0.7, roughness: 0.25 }),
    );
    aChuckGroup.add(chuckCyl);

    // Faceted Diamond Workpiece on Chuck
    const diamondGeo = new THREE.OctahedronGeometry(4.6, 0);
    const diamondMesh = new THREE.Mesh(
      diamondGeo,
      new THREE.MeshStandardMaterial({
        color: 0xdff2ff,
        emissive: 0x3b6cb7,
        emissiveIntensity: 0.14,
        metalness: 0.2,
        roughness: 0.08,
        flatShading: true,
      }),
    );
    diamondMesh.position.y = 7;
    diamondMesh.scale.set(1, 0.78, 1);
    aChuckGroup.add(diamondMesh);

    const diamondWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(diamondGeo),
      new THREE.LineBasicMaterial({ color: 0x4968b6 }),
    );
    diamondWire.position.copy(diamondMesh.position);
    diamondWire.scale.copy(diamondMesh.scale);
    aChuckGroup.add(diamondWire);

    xCarriage.add(aChuckGroup);
    yStage.add(xCarriage);
    scene.add(yStage);

    // Z-Axis Vertical Spindle Head + Tool / Scaife Disc
    const zHeadGroup = new THREE.Group();
    const spindleHousing = new THREE.Mesh(
      new THREE.CylinderGeometry(6.5, 6.5, 28, 24),
      new THREE.MeshStandardMaterial({ color: 0x4968b6, metalness: 0.55, roughness: 0.3 }),
    );
    spindleHousing.position.y = 28;
    zHeadGroup.add(spindleHousing);

    const spindleCollar = new THREE.Mesh(
      new THREE.CylinderGeometry(3.2, 2.2, 10, 20),
      new THREE.MeshStandardMaterial({ color: 0xc2ccd9, metalness: 0.85, roughness: 0.2 }),
    );
    spindleCollar.position.y = 10;
    zHeadGroup.add(spindleCollar);

    const cuttingWheel = new THREE.Mesh(
      new THREE.CylinderGeometry(11, 11, 1.5, 32),
      new THREE.MeshStandardMaterial({ color: 0x6f7d95, metalness: 0.75, roughness: 0.25 }),
    );
    cuttingWheel.position.y = 4.5;
    // Wheel tick mark to visualize rotation
    const wheelStripe = new THREE.Mesh(
      new THREE.BoxGeometry(20, 1.7, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xf4b94b }),
    );
    cuttingWheel.add(wheelStripe);
    zHeadGroup.add(cuttingWheel);

    scene.add(zHeadGroup);

    // Toolpath group
    const tpGroup = new THREE.Group();
    scene.add(tpGroup);
    toolpathGroupRef.current = tpGroup;

    // Coordinate Axes Helper
    const axesHelper = new THREE.AxesHelper(22);
    axesHelper.position.set(-48, -19.5, 48);
    scene.add(axesHelper);

    let frameId = 0;
    const animate = () => {
      frameId = requestAnimationFrame(animate);
      const { axes: curAxes, spindle: curSpindle, testRigMode: rig, rotaryAxisEnabled: rotOn } = latestRef.current;

      const xPos = curAxes.find((a) => a.axis === 'X')?.actualPosition ?? 0;
      const yPos = curAxes.find((a) => a.axis === 'Y')?.actualPosition ?? 0;
      const zPos = curAxes.find((a) => a.axis === 'Z')?.actualPosition ?? 0;
      const aDeg = curAxes.find((a) => a.axis === 'A')?.actualPosition ?? 0;

      // Smooth interpolation toward controller-reported coordinate
      xCarriage.position.x += (xPos * 0.7 - xCarriage.position.x) * 0.25;
      yStage.position.z += (yPos * 0.7 - yStage.position.z) * 0.25;
      zHeadGroup.position.y += (zPos * 0.7 - zHeadGroup.position.y) * 0.25;

      const targetAngle = rotOn ? (aDeg * Math.PI) / 180 : 0;
      aChuckGroup.rotation.y += (targetAngle - aChuckGroup.rotation.y) * 0.25;

      cuttingWheel.visible = !rig;
      if (curSpindle.running && !rig) {
        const dir = curSpindle.direction === 'CCW' ? -1 : 1;
        cuttingWheel.rotation.y += dir * Math.min(0.45, Math.max(0.05, curSpindle.measuredRpm / 16000));
      }

      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const observer = new ResizeObserver(() => {
      if (!container) return;
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 320;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    observer.observe(container);

    return () => {
      cancelAnimationFrame(frameId);
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      cameraRef.current = null;
      controlsRef.current = null;
      toolpathGroupRef.current = null;
    };
  }, []);

  // Update 3D toolpath trajectory when waypoints or progress change
  useEffect(() => {
    const group = toolpathGroupRef.current;
    if (!group) return;
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
    if (!waypoints.length) return;

    const points = waypoints.map((wp) => new THREE.Vector3(wp.x * 0.7, wp.z * 0.7 + 4.5, wp.y * 0.7));
    const lineGeo = new THREE.BufferGeometry().setFromPoints(points);
    const line = new THREE.Line(
      lineGeo,
      new THREE.LineBasicMaterial({ color: 0x4968b6 }),
    );
    group.add(line);

    const activeIdx = Math.min(
      points.length - 1,
      Math.max(0, Math.floor((activeStepProgress / 100) * (points.length - 1))),
    );
    const marker = new THREE.Mesh(
      new THREE.SphereGeometry(1.7, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0xd98e2b }),
    );
    marker.position.copy(points[activeIdx]);
    group.add(marker);
  }, [waypoints, activeStepProgress]);

  const applyPreset = (next: ViewPreset) => {
    setPreset(next);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    if (next === 'iso') {
      cam.position.set(115, 92, 115);
      ctrl.target.set(0, 12, 0);
    } else if (next === 'top') {
      cam.position.set(0, 145, 0.1);
      ctrl.target.set(0, 0, 0);
    } else if (next === 'front') {
      cam.position.set(0, 20, 138);
      ctrl.target.set(0, 10, 0);
    } else {
      cam.position.set(42, 34, 42);
      ctrl.target.set(0, 2, 0);
    }
    ctrl.update();
  };

  return (
    <div className="rounded-[8px] border border-[#e5eaf2] bg-[#fafbfd] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <strong className="text-[10px] font-bold text-[#35435a]">3D Machine Visualization (Three.js)</strong>
          <StatusBadge
            label={
              !connected
                ? 'Offline · Stale model'
                : testRigMode
                  ? 'Test rig · No tool'
                  : spindle.running
                    ? `Spindle ${spindle.measuredRpm} RPM`
                    : 'Live simulation sync'
            }
            tone={!connected ? 'warning' : 'success'}
          />
          {rotaryAxisEnabled && <StatusBadge label="Rotary A active" tone="neutral" />}
        </div>
        <div className="flex items-center gap-1">
          {(['iso', 'top', 'front', 'tooltip'] as ViewPreset[]).map((viewKey) => (
            <button
              key={viewKey}
              type="button"
              onClick={() => applyPreset(viewKey)}
              className={`cursor-pointer rounded-[4px] border px-2 py-1 text-[8px] font-semibold uppercase ${
                preset === viewKey
                  ? 'border-[#4968b6] bg-[#eef2fc] text-[#3554a1]'
                  : 'border-[#e2e7ee] bg-white text-[#69768a] hover:bg-[#f5f7fa]'
              }`}
            >
              {viewKey === 'tooltip' ? 'Tool-tip' : viewKey}
            </button>
          ))}
        </div>
      </div>

      {webglError ? (
        <div className={`${heightClass} flex items-center justify-center rounded-[6px] border border-[#e6ebf3] bg-white text-[9px] text-[#7a879b]`}>
          3D viewport fallback ({webglError})
        </div>
      ) : (
        <div
          ref={containerRef}
          className={`${heightClass} w-full overflow-hidden rounded-[6px] border border-[#e6ebf3] bg-[#f6f8fc]`}
        />
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[8px] text-[#8895a9]">
        <span>Drag to orbit · Scroll to zoom · Right-drag to pan</span>
        <span>Visualization aid only — not a safety-rated collision system</span>
      </div>
    </div>
  );
}
