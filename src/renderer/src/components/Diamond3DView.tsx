import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { DiamondDimensions, FacetParameter } from '../../../shared/contracts';

interface Diamond3DViewProps {
  shape: string;
  dimensions: DiamondDimensions;
  facets: FacetParameter[];
  selectedFacetId?: string | null;
  heightClass?: string;
}

function buildDiamondGeometry(shape: string, dims: DiamondDimensions): THREE.BufferGeometry {
  const aspectX = shape.toLowerCase().includes('oval') ? dims.lengthMm / Math.max(0.5, dims.widthMm) : 1.0;
  const isSquare = shape.toLowerCase().includes('princess') || shape.toLowerCase().includes('emerald');
  const segments = isSquare ? 4 : 16;
  const rGirdle = Math.max(1.2, dims.diameterMm / 2) * 1.6;
  const rTable = rGirdle * (dims.tablePercent / 100);
  const rCulet = rGirdle * Math.max(0.01, dims.culetPercent / 100);

  const crownH = Math.max(0.4, (dims.totalDepthMm * dims.crownHeightPercent) / 100) * 1.6;
  const girdleH = Math.max(0.15, (dims.totalDepthMm * dims.girdleThicknessPercent) / 100) * 1.6;
  const pavH = Math.max(0.8, (dims.totalDepthMm * dims.pavilionDepthPercent) / 100) * 1.6;

  const yTable = crownH + girdleH / 2;
  const yGirdleTop = girdleH / 2;
  const yGirdleBot = -girdleH / 2;
  const yCulet = -girdleH / 2 - pavH;

  const positions: number[] = [];
  const pushTri = (a: [number, number, number], b: [number, number, number], c: [number, number, number]) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };

  const pt = (r: number, angleRad: number, y: number): [number, number, number] => [
    Math.cos(angleRad) * r * aspectX,
    y,
    Math.sin(angleRad) * r,
  ];

  const offset = isSquare ? Math.PI / 4 : 0;
  for (let i = 0; i < segments; i += 1) {
    const a0 = offset + (i / segments) * Math.PI * 2;
    const a1 = offset + ((i + 1) / segments) * Math.PI * 2;

    const t0 = pt(rTable, a0, yTable);
    const t1 = pt(rTable, a1, yTable);
    const gt0 = pt(rGirdle, a0, yGirdleTop);
    const gt1 = pt(rGirdle, a1, yGirdleTop);
    const gb0 = pt(rGirdle, a0, yGirdleBot);
    const gb1 = pt(rGirdle, a1, yGirdleBot);
    const c0 = pt(rCulet, a0, yCulet);
    const c1 = pt(rCulet, a1, yCulet);

    // Table fan
    pushTri([0, yTable, 0], t1, t0);
    // Crown quad (2 tris)
    pushTri(t0, t1, gt1);
    pushTri(t0, gt1, gt0);
    // Girdle quad
    pushTri(gt0, gt1, gb1);
    pushTri(gt0, gb1, gb0);
    // Pavilion quad
    pushTri(gb0, gb1, c1);
    pushTri(gb0, c1, c0);
    // Culet cap
    pushTri([0, yCulet, 0], c0, c1);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function Diamond3DView({
  shape,
  dimensions,
  facets,
  selectedFacetId,
  heightClass = 'h-[290px]',
}: Diamond3DViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const meshGroupRef = useRef<THREE.Group | null>(null);
  const [wireframeOnly, setWireframeOnly] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 420, container.clientHeight || 290);
    renderer.setClearColor(0xf7f9fd, 1);
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      36,
      (container.clientWidth || 420) / (container.clientHeight || 290),
      0.1,
      200,
    );
    camera.position.set(14, 11, 16);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.1;

    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const key = new THREE.DirectionalLight(0xffffff, 1.3);
    key.position.set(12, 20, 14);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0x88afff, 0.75);
    rim.position.set(-14, -8, -12);
    scene.add(rim);

    const group = new THREE.Group();
    scene.add(group);
    meshGroupRef.current = group;

    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const observer = new ResizeObserver(() => {
      const w = container.clientWidth || 420;
      const h = container.clientHeight || 290;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    observer.observe(container);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      meshGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const group = meshGroupRef.current;
    if (!group) return;
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }

    const geom = buildDiamondGeometry(shape, dimensions);
    if (!wireframeOnly) {
      const crystal = new THREE.Mesh(
        geom,
        new THREE.MeshPhysicalMaterial({
          color: 0xdceeff,
          emissive: 0x3f64ad,
          emissiveIntensity: 0.12,
          roughness: 0.08,
          metalness: 0.15,
          transparent: true,
          opacity: 0.84,
          flatShading: true,
        }),
      );
      group.add(crystal);
    }

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geom, 6),
      new THREE.LineBasicMaterial({ color: 0x3b599e }),
    );
    group.add(edges);

    const activeFacet = facets.find((f) => f.id === selectedFacetId);
    if (activeFacet) {
      const az = (activeFacet.azimuthDeg * Math.PI) / 180;
      const radius = Math.max(1.2, dimensions.diameterMm / 2) * 1.3;
      const y =
        activeFacet.tier === 'Table'
          ? dimensions.totalDepthMm * 0.45
          : activeFacet.tier === 'Crown'
            ? dimensions.totalDepthMm * 0.2
            : activeFacet.tier === 'Girdle'
              ? 0
              : -dimensions.totalDepthMm * 0.45;
      const pin = new THREE.Mesh(
        new THREE.SphereGeometry(0.42, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xd98e2b }),
      );
      pin.position.set(Math.cos(az) * radius, y, Math.sin(az) * radius);
      group.add(pin);
    }
  }, [shape, dimensions, facets, selectedFacetId, wireframeOnly]);

  return (
    <div className="rounded-[8px] border border-[#e5eaf2] bg-[#fafbfd] p-3">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <strong className="text-[10px] font-bold text-[#35435a]">3D Parametric Diamond Geometry (Three.js)</strong>
          <p className="m-0 text-[8px] text-[#8895a9]">
            {shape} · {facets.length} facets · Table {dimensions.tablePercent}% · Crown {dimensions.crownAngleDeg}° / Pav {dimensions.pavilionAngleDeg}°
          </p>
        </div>
        <button
          type="button"
          onClick={() => setWireframeOnly((v) => !v)}
          className="cursor-pointer rounded-[5px] border border-[#e2e7ee] bg-white px-2 py-1 text-[8px] font-semibold text-[#536eae] hover:bg-[#f4f7fc]"
        >
          {wireframeOnly ? 'Shaded + Facets' : 'Wireframe Only'}
        </button>
      </div>
      <div ref={containerRef} className={`${heightClass} w-full overflow-hidden rounded-[6px] border border-[#e6ebf3] bg-[#f7f9fd]`} />
      <p className="mt-2 mb-0 text-[8px] text-[#8d99a9]">
        Geometry preview visualizes proportions and facet targets; approve revision before generating production programs.
      </p>
    </div>
  );
}
