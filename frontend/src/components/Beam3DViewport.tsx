import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Box, Eye, Layers, RotateCcw, Palette } from 'lucide-react';
import type { DetailedBar, OptimizationResponse } from '../types';

interface Props {
  result: OptimizationResponse;
  selectedMemberName: string;
  onSelectMemberName: (name: string) => void;
}

const DIA_COLORS: Record<number, number> = {
  8: 0x10b981,
  10: 0x059669,
  12: 0x06b6d4,
  16: 0x2563eb,
  20: 0x7c3aed,
  25: 0xe11d48,
  32: 0xd97706,
};

function getBarColor(bar: DetailedBar, mode: 'role' | 'diameter', selected: boolean): number {
  if (selected) return 0xf59e0b;
  if (mode === 'diameter') return DIA_COLORS[bar.diameter_mm] ?? 0x3b82f6;
  if (bar.role === 'top_support') return 0xe11d48;
  if (bar.role === 'top_hanger') return 0xfb7185;
  if (bar.role === 'bottom_curtailed') return 0x0284c7;
  return 0x2563eb;
}

export const Beam3DViewport: React.FC<Props> = ({
  result,
  selectedMemberName,
  onSelectMemberName,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);

  const [showConcrete, setShowConcrete] = useState(true);
  const [showStirrups, setShowStirrups] = useState(true);
  const [showTop, setShowTop] = useState(true);
  const [showBottom, setShowBottom] = useState(true);
  const [colorMode, setColorMode] = useState<'role' | 'diameter'>('role');
  const [explode, setExplode] = useState(0); // 0..100%
  const [selectedBar, setSelectedBar] = useState<DetailedBar | null>(null);

  const geom =
    result.members_geometry.find((m) => m.member_name === selectedMemberName) ??
    result.members_geometry[0];

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !geom) return;

    const width = container.clientWidth || 800;
    const height = container.clientHeight || 520;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);

    // Scale: 1 Three.js unit = 1 meter (mm / 1000)
    const L = geom.total_length_mm / 1000;
    const H = geom.max_depth_mm / 1000;
    const B = geom.width_mm / 1000;
    const cx = L / 2;
    const cy = H / 2;

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.05, 120);
    camera.position.set(cx + L * 0.42, H + L * 0.28, L * 0.62);
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(cx, cy, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.update();
    controlsRef.current = controls;

    // Studio lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const dir1 = new THREE.DirectionalLight(0xffffff, 1.0);
    dir1.position.set(cx + 6, 10, 8);
    scene.add(dir1);
    const dir2 = new THREE.DirectionalLight(0x93c5fd, 0.45);
    dir2.position.set(cx - 6, -4, -6);
    scene.add(dir2);

    // Subtle engineering floor grid
    const grid = new THREE.GridHelper(Math.max(24, Math.ceil(L * 1.6)), 32, 0x334155, 0x1e293b);
    grid.position.set(cx, -0.7, 0);
    scene.add(grid);

    const exp = explode / 100;
    const cover = 0.035;
    const clickableMeshes: THREE.Object3D[] = [];

    // 1. Transparent Concrete Beam & Support Columns
    if (showConcrete) {
      const concMat = new THREE.MeshStandardMaterial({
        color: 0xcbd5e1,
        transparent: true,
        opacity: 0.16,
        roughness: 0.6,
        depthWrite: false,
      });
      const edgeMat = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.55 });

      const beamGeo = new THREE.BoxGeometry(L, H, B);
      const beamMesh = new THREE.Mesh(beamGeo, concMat);
      beamMesh.position.set(cx, cy, 0);
      scene.add(beamMesh);
      const beamEdges = new THREE.LineSegments(new THREE.EdgesGeometry(beamGeo), edgeMat);
      beamEdges.position.copy(beamMesh.position);
      scene.add(beamEdges);

      const colH = 0.7;
      for (const sup of geom.supports) {
        const sw = sup.width_mm / 1000;
        const sx = (sup.x_start_mm + sup.width_mm / 2) / 1000;
        const colGeo = new THREE.BoxGeometry(sw, colH, B * 1.12);
        const colMesh = new THREE.Mesh(colGeo, concMat);
        colMesh.position.set(sx, -colH / 2 - exp * 0.25, 0);
        scene.add(colMesh);
        const colEdges = new THREE.LineSegments(new THREE.EdgesGeometry(colGeo), edgeMat);
        colEdges.position.copy(colMesh.position);
        scene.add(colEdges);
      }
    }

    // Helper to build a horizontal cylinder segment from (x1,y,z) to (x2,y,z)
    const addRod = (
      x1: number,
      y1: number,
      z1: number,
      x2: number,
      y2: number,
      z2: number,
      radius: number,
      mat: THREE.Material,
      barData?: DetailedBar
    ) => {
      const start = new THREE.Vector3(x1, y1, z1);
      const end = new THREE.Vector3(x2, y2, z2);
      const len = start.distanceTo(end);
      if (len < 1e-4) return;
      const geo = new THREE.CylinderGeometry(radius, radius, len, 10);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(start).add(end).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
      if (barData) {
        mesh.userData = { bar: barData };
        clickableMeshes.push(mesh);
      }
      scene.add(mesh);
    };

    // 2. Longitudinal Rebars
    const memberBars = result.bars.filter(
      (b) => b.member_name === geom.member_name && b.role !== 'link'
    );
    for (const bar of memberBars) {
      const isTop = bar.role === 'top_support' || bar.role === 'top_hanger';
      if (isTop && !showTop) continue;
      if (!isTop && !showBottom) continue;

      const isSel = selectedBar?.bar_mark === bar.bar_mark;
      const radius = Math.max(0.006, (bar.diameter_mm / 2000) * 1.35);
      const mat = new THREE.MeshStandardMaterial({
        color: getBarColor(bar, colorMode, isSel),
        metalness: 0.45,
        roughness: 0.35,
        emissive: isSel ? 0x92400e : 0x000000,
        emissiveIntensity: isSel ? 0.5 : 0,
      });

      const x1 = bar.x_start_mm / 1000;
      const x2 = bar.x_end_mm / 1000;
      const baseY = isTop
        ? H - cover - 0.014 - bar.y_layer * 0.04 + exp * 0.42
        : cover + 0.014 + bar.y_layer * 0.04 - exp * 0.42;
      const bobDir = isTop ? -1 : 1;
      const bobLen = Math.min(H - 2 * cover - 0.04, (bar.dimensions_mm.B ?? 220) / 1000);

      const n = Math.max(1, Math.min(bar.count_per_member, 6));
      const usableZ = Math.max(0.06, B - 2 * cover - 0.025);
      for (let i = 0; i < n; i++) {
        const frac = n === 1 ? 0.5 : i / (n - 1);
        const z = -usableZ / 2 + frac * usableZ;
        addRod(x1, baseY, z, x2, baseY, z, radius, mat, bar);

        // 90-degree anchorage bobs for Shape 11 / 21
        if (bar.shape_code === '11') {
          if (bar.x_start_mm < 550) {
            addRod(x1, baseY, z, x1, baseY + bobDir * bobLen, z, radius, mat, bar);
          } else {
            addRod(x2, baseY, z, x2, baseY + bobDir * bobLen, z, radius, mat, bar);
          }
        } else if (bar.shape_code === '21') {
          addRod(x1, baseY, z, x1, baseY + bobDir * bobLen, z, radius, mat, bar);
          addRod(x2, baseY, z, x2, baseY + bobDir * bobLen, z, radius, mat, bar);
        }
      }
    }

    // 3. Closed 3D Stirrup Links
    if (showStirrups) {
      const memberZones = result.stirrup_zones.filter((z) => z.member_name === geom.member_name);
      const linkMat = new THREE.MeshStandardMaterial({
        color: 0x10b981,
        metalness: 0.35,
        roughness: 0.45,
      });
      const yBot = cover;
      const yTop = H - cover;
      const zMin = -(B / 2 - cover);
      const zMax = B / 2 - cover;
      const rLink = 0.0055;

      for (const zone of memberZones) {
        const spM = Math.max(0.075, zone.spacing_mm / 1000);
        const xStart = zone.x_start_mm / 1000;
        const xEnd = zone.x_end_mm / 1000;
        // Cap stirrup density slightly only for giant 8-span beams so 60fps stays effortless
        const step = L > 22 ? Math.max(spM, 0.25) : spM;
        for (let x = xStart + step / 2; x < xEnd; x += step) {
          addRod(x, yBot, zMin, x, yTop, zMin, rLink, linkMat);
          addRod(x, yBot, zMax, x, yTop, zMax, rLink, linkMat);
          addRod(x, yBot, zMin, x, yBot, zMax, rLink, linkMat);
          addRod(x, yTop, zMin, x, yTop, zMax, rLink, linkMat);
        }
      }
    }

    // Click Raycaster for individual bar selection
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };
    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      if (hits.length > 0 && hits[0].object.userData?.bar) {
        setSelectedBar(hits[0].object.userData.bar as DetailedBar);
      } else {
        setSelectedBar(null);
      }
    };
    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 520;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      controls.dispose();
      renderer.dispose();
    };
  }, [geom, result, showConcrete, showStirrups, showTop, showBottom, colorMode, explode, selectedBar]);

  if (!geom) return null;

  const setCameraPreset = (preset: 'iso' | 'front' | 'section' | 'top') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const L = geom.total_length_mm / 1000;
    const H = geom.max_depth_mm / 1000;
    const cx = L / 2;
    const cy = H / 2;
    ctrl.target.set(cx, cy, 0);
    if (preset === 'iso') cam.position.set(cx + L * 0.42, H + L * 0.28, L * 0.62);
    if (preset === 'front') cam.position.set(cx, cy, L * 0.92);
    if (preset === 'section') cam.position.set(L + 1.8, cy + 0.2, 0.2);
    if (preset === 'top') cam.position.set(cx, L * 0.95, 0.01);
    ctrl.update();
  };

  return (
    <div className="flex flex-col h-full bg-slate-950 text-white">
      {/* 3D Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-slate-900 border-b border-slate-800 text-xs">
        <div className="flex items-center gap-1.5">
          <Box className="w-4 h-4 text-orange-400" />
          <span className="font-semibold text-slate-300 mr-1">3D Cage:</span>
          {result.members_geometry.map((m) => (
            <button
              key={m.member_name}
              type="button"
              onClick={() => {
                onSelectMemberName(m.member_name);
                setSelectedBar(null);
              }}
              className={`px-2 py-0.5 rounded font-mono font-semibold border transition ${
                m.member_name === geom.member_name
                  ? 'bg-orange-500 text-white border-orange-500'
                  : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
              }`}
            >
              {m.member_name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Layer Toggles */}
          {(
            [
              ['Concrete', showConcrete, setShowConcrete],
              ['Stirrups', showStirrups, setShowStirrups],
              ['Top', showTop, setShowTop],
              ['Bottom', showBottom, setShowBottom],
            ] as const
          ).map(([label, active, setter]) => (
            <button
              key={label}
              type="button"
              onClick={() => setter((v) => !v)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] transition ${
                active
                  ? 'bg-slate-800 text-emerald-300 border-emerald-500/40'
                  : 'bg-slate-900 text-slate-500 border-slate-800'
              }`}
            >
              <Eye className="w-3 h-3" /> {label}
            </button>
          ))}

          {/* Color mode */}
          <button
            type="button"
            onClick={() => setColorMode((m) => (m === 'role' ? 'diameter' : 'role'))}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 text-[11px] text-amber-300"
          >
            <Palette className="w-3 h-3" /> {colorMode === 'role' ? 'By Role' : 'By Diameter'}
          </button>

          {/* Explode slider */}
          <label className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-slate-800 border border-slate-700 text-[11px]">
            <Layers className="w-3 h-3 text-sky-400" />
            <span>Explode</span>
            <input
              type="range"
              min={0}
              max={100}
              value={explode}
              onChange={(e) => setExplode(Number(e.target.value))}
              className="w-16 accent-orange-500"
            />
          </label>

          {/* Camera Views */}
          <div className="inline-flex rounded border border-slate-700 overflow-hidden text-[11px]">
            {(
              [
                ['iso', '3D'],
                ['front', 'Front'],
                ['section', 'Section'],
                ['top', 'Top'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCameraPreset(k)}
                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border-r border-slate-700 last:border-r-0"
              >
                {lbl}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              setExplode(0);
              setCameraPreset('iso');
            }}
            className="p-1 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700"
            title="Reset view"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Three.js Canvas Container */}
      <div className="relative flex-1 min-h-0">
        <div ref={mountRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

        {/* Subtle HUD hint */}
        <div className="absolute top-3 left-3 px-2.5 py-1 rounded bg-slate-900/80 border border-slate-700/70 text-[11px] font-mono text-slate-300 pointer-events-none">
          Drag to orbit · Scroll to zoom · Right-drag to pan · Click any rebar rod to inspect
        </div>

        {/* Diameter Legend when in diameter color mode */}
        {colorMode === 'diameter' && (
          <div className="absolute top-3 right-3 p-2 rounded bg-slate-900/85 border border-slate-700/80 flex items-center gap-2 text-[10px] font-mono">
            {[10, 12, 16, 20, 25, 32].map((d) => (
              <span key={d} className="inline-flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-full"
                  style={{ backgroundColor: `#${DIA_COLORS[d].toString(16).padStart(6, '0')}` }}
                />
                H{d}
              </span>
            ))}
          </div>
        )}

        {/* Selected 3D Bar Inspector Overlay */}
        {selectedBar && (
          <div className="absolute bottom-4 left-4 right-4 p-3.5 rounded-xl bg-slate-900/95 border border-amber-500/50 shadow-2xl flex flex-wrap items-center justify-between gap-4 backdrop-blur">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-amber-500/20 border border-amber-400/50 flex items-center justify-center font-mono font-bold text-amber-300">
                {selectedBar.bar_mark}
              </div>
              <div>
                <div className="text-xs font-bold text-white">
                  {selectedBar.member_name} — {selectedBar.location}
                </div>
                <div className="text-[11px] font-mono text-slate-300">
                  {selectedBar.count_per_member}
                  {selectedBar.type_size} × {selectedBar.member_quantity} beams ={' '}
                  <span className="text-amber-300 font-bold">{selectedBar.total_count} bars</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-5 text-xs font-mono">
              <div>
                <div className="text-[10px] text-slate-400">BS 8666 Shape</div>
                <div className="font-bold">Code {selectedBar.shape_code}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Cutting Length</div>
                <div className="font-bold text-emerald-400">{selectedBar.cutting_length_mm} mm</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Anchorage l_bd</div>
                <div className="font-bold text-sky-300">{selectedBar.anchorage_length_mm} mm</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Weight</div>
                <div className="font-bold">{selectedBar.weight_kg.toFixed(1)} kg</div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelectedBar(null)}
              className="text-xs text-slate-400 hover:text-white underline"
            >
              Close
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
