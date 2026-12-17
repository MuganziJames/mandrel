import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import {
  Box,
  Eye,
  Layers,
  RotateCcw,
  Palette,
  AlertTriangle,
  Maximize2,
  Minimize2,
  Crosshair,
} from 'lucide-react';
import type { ClashWarning, DetailedBar, MemberGeometry, OptimizationResponse } from '../types';

// The plane follows the camera, but line coordinates stay fixed in world space.
function createGroundGrid(y: number) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { radius: { value: 160 } },
    vertexShader: `
      varying vec3 world;
      void main() {
        world = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
      }
    `,
    fragmentShader: `
      varying vec3 world;
      uniform float radius;
      float lines(float spacing) {
        vec2 cell = world.xz / spacing;
        vec2 pixel = max(fwidth(cell), vec2(0.00001));
        vec2 edge = abs(fract(cell + 0.5) - 0.5) / pixel;
        vec2 ink = (1.0 - smoothstep(vec2(0.0), vec2(1.0), edge))
                 * (1.0 - smoothstep(vec2(0.15), vec2(0.5), pixel));
        return max(ink.x, ink.y);
      }
      void main() {
        vec3 ray = world - cameraPosition;
        float fade = (1.0 - smoothstep(0.45, 0.96, length(ray) / radius))
                   * smoothstep(0.015, 0.18, abs(normalize(ray).y));
        float ink = max(lines(0.5) * 0.24, max(lines(5.0) * 0.42, lines(50.0) * 0.52));
        gl_FragColor = vec4(0.42, 0.53, 0.65, ink * fade);
      }
    `,
  });
  material.forceSinglePass = true;
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.y = y;
  plane.renderOrder = -1;
  return plane;
}

interface Props {
  result: OptimizationResponse;
  selectedMemberName: string;
  onSelectMemberName: (name: string) => void;
}

type ViewMode = 'frame' | 'floor' | 'member';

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
  if (selected) return 0xfacc15; // Yellow
  if (mode === 'diameter') return DIA_COLORS[bar.diameter_mm] ?? 0x3b82f6;
  if (bar.role === 'top_support') return 0xe11d48; // Red
  if (bar.role === 'top_hanger') return 0xfb7185;
  if (bar.role === 'bottom_curtailed') return 0x0284c7;
  if (bar.role === 'column_vertical') return 0xf97316; // Orange
  if (bar.role === 'column_link') return 0xa855f7; // Purple
  return 0x2563eb; // Blue
}

export const Beam3DViewport: React.FC<Props> = ({
  result,
  selectedMemberName,
  onSelectMemberName,
}) => {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const boundsRef = useRef<THREE.Box3>(new THREE.Box3());

  const [viewMode, setViewMode] = useState<ViewMode>('frame');
  const [showConcrete, setShowConcrete] = useState(true);
  const [concreteOpacity, setConcreteOpacity] = useState(18); // 0..45%
  const [showStirrups, setShowStirrups] = useState(true);
  const [showTop, setShowTop] = useState(true);
  const [showBottom, setShowBottom] = useState(true);
  const [showColumns, setShowColumns] = useState(true);
  const [showColLinks, setShowColLinks] = useState(true);
  const [showFoundations, setShowFoundations] = useState(true);
  const [showClashes, setShowClashes] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [colorMode, setColorMode] = useState<'role' | 'diameter'>('role');
  const [explode, setExplode] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedBar, setSelectedBar] = useState<DetailedBar | null>(null);
  const [selectedClashId, setSelectedClashId] = useState<string | null>(null);

  const activeGeom =
    result.members_geometry.find((m) => m.member_name === selectedMemberName) ??
    result.members_geometry[0];

  const visibleMembers: MemberGeometry[] =
    viewMode === 'floor' ? result.members_geometry : activeGeom ? [activeGeom] : [];

  const visibleClashes: ClashWarning[] =
    viewMode === 'floor'
      ? result.clashes
      : result.clashes.filter((c) => c.member === activeGeom?.member_name);

  const onGrid = !!result.members_geometry[0]?.placement;
  const transform = (geom: MemberGeometry, index: number) => {
    const group = new THREE.Group();
    if (viewMode !== 'floor') return group;
    const p = geom.placement;
    if (!p) {
      group.position.z = index * 4.5; // Legacy schematic spacing only
    } else {
      group.position.set(p.x_mm, p.y_mm, p.z_mm).multiplyScalar(0.001);
      if (p.axis === 'Z') group.rotation.y = -Math.PI / 2;
      group.translateX(-geom.supports[0].width_mm / 2000);
    }
    return group;
  };
  const clashPosition = (cl: ClashWarning) => {
    const local = new THREE.Vector3(cl.x_mm, cl.y_mm, cl.z_mm).multiplyScalar(0.001);
    const i = visibleMembers.findIndex(m => m.member_name === cl.member);
    return i < 0 ? local : transform(visibleMembers[i], i).localToWorld(local);
  };

  const fitCameraToBounds = (preset: 'iso' | 'front' | 'section' | 'top' = 'iso') => {
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    const box = boundsRef.current;
    if (!cam || !ctrl || box.isEmpty()) return;

    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    box.getCenter(center);
    box.getSize(size);

    const maxDim = Math.max(size.x, size.y, size.z, 2.0);
    const fovRad = (cam.fov * Math.PI) / 180;
    const dist = (maxDim / (2 * Math.tan(fovRad / 2))) * 1.15;

    ctrl.target.copy(center);
    if (preset === 'iso') {
      cam.position.set(center.x + dist * 0.58, center.y + dist * 0.34, center.z + dist * 0.68);
    } else if (preset === 'front') {
      cam.position.set(center.x, center.y, center.z + dist * 1.05);
    } else if (preset === 'section') {
      cam.position.set(box.max.x + dist * 0.65, center.y + 0.15, center.z + 0.2);
    } else if (preset === 'top') {
      cam.position.set(center.x, center.y + dist * 1.15, center.z + 0.01);
    }
    ctrl.update();
  };

  const focusOnClash = (clash: ClashWarning) => {
    setSelectedClashId(clash.id);
    const cam = cameraRef.current;
    const ctrl = controlsRef.current;
    if (!cam || !ctrl) return;
    const target = clashPosition(clash);
    ctrl.target.copy(target);
    cam.position.set(target.x + 1.15, target.y + 0.75, target.z + 1.25);
    ctrl.update();
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container || visibleMembers.length === 0) return;

    const width = container.clientWidth || 860;
    const height = container.clientHeight || 540;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1220);

    const camera = new THREE.PerspectiveCamera(38, width / height, 0.05, 160);
    // Keep the horizontal field of view when the canvas is taller than it is wide.
    camera.zoom = Math.min(1, camera.aspect);
    camera.updateProjectionMatrix();
    cameraRef.current = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(width, height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.innerHTML = '';
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controlsRef.current = controls;

    // Studio lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const dir1 = new THREE.DirectionalLight(0xffffff, 1.0);
    dir1.position.set(14, 18, 12);
    scene.add(dir1);
    const dir2 = new THREE.DirectionalLight(0x93c5fd, 0.45);
    dir2.position.set(-10, -6, -8);
    scene.add(dir2);

    const exp = explode / 100;
    const cover = 0.035;
    const clickableMeshes: THREE.Object3D[] = [];
    const structureGroup = new THREE.Group();
    scene.add(structureGroup);

    const concMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      transparent: true,
      opacity: concreteOpacity / 100,
      roughness: 0.55,
      depthWrite: false,
    });
    const edgeMat = new THREE.LineBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: Math.min(0.65, (concreteOpacity / 100) * 2.2 + 0.12),
    });
    const footMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      transparent: true,
      opacity: Math.min(0.45, concreteOpacity / 100 + 0.14),
      roughness: 0.7,
      depthWrite: false,
    });

    let memberGroup: THREE.Group;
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
      const geo = new THREE.CylinderGeometry(radius, radius, len, 8);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(start).add(end).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize());
      if (barData) {
        mesh.userData = { bar: barData };
        clickableMeshes.push(mesh);
      }
      memberGroup.add(mesh);
    };

    const fullCols = viewMode !== 'member';
    let lowestY = 0;

    visibleMembers.forEach((geom, mIdx) => {
      memberGroup = transform(geom, mIdx);
      structureGroup.add(memberGroup);
      const bayZ = 0;
      const L = geom.total_length_mm / 1000;
      const H = geom.max_depth_mm / 1000;
      const B = geom.width_mm / 1000;
      const cx = L / 2;
      const cy = H / 2;

      // 1. Concrete Beam
      if (showConcrete) {
        const beamGeo = new THREE.BoxGeometry(L, H, B);
        const beamMesh = new THREE.Mesh(beamGeo, concMat);
        beamMesh.position.set(cx, cy, bayZ);
        memberGroup.add(beamMesh);
        const beamEdges = new THREE.LineSegments(new THREE.EdgesGeometry(beamGeo), edgeMat);
        beamEdges.position.copy(beamMesh.position);
        memberGroup.add(beamEdges);
      }

      // 2. Structural Columns (Pillars) + Vertical Bars + Column Links + Foundations
      geom.supports.forEach((sup) => {
        if (viewMode === 'floor' && sup.owner && sup.owner !== geom.member_name) return;
        const columnBar = (role: DetailedBar['role']) => result.bars.find(b =>
          b.member_name === (sup.owner || geom.member_name) && b.role === role &&
          b.location.startsWith('Column ' + sup.label + ' '));
        const sw = sup.width_mm / 1000;
        const sd = (sup.depth_mm || Math.max(sup.width_mm, geom.width_mm + 50)) / 1000;
        const colH = fullCols ? (sup.height_mm || 3200) / 1000 : 0.7;
        const sx = (sup.x_start_mm + sup.width_mm / 2) / 1000;
        const colBotY = -colH - exp * 0.35;
        lowestY = Math.min(lowestY, colBotY - (fullCols && showFoundations ? 0.35 : 0));

        if (showConcrete && (showColumns || !fullCols)) {
          const colGeo = new THREE.BoxGeometry(sw, colH, sd);
          const colMesh = new THREE.Mesh(colGeo, concMat);
          colMesh.position.set(sx, colBotY + colH / 2, bayZ);
          memberGroup.add(colMesh);
          const colEdges = new THREE.LineSegments(new THREE.EdgesGeometry(colGeo), edgeMat);
          colEdges.position.copy(colMesh.position);
          memberGroup.add(colEdges);
        }

        // Pad Foundation at column base in Frame & Floor modes
        if (fullCols && showFoundations && showConcrete) {
          const fw = Math.max(1.1, sw * 3.0);
          const fd = Math.max(1.1, sd * 3.0);
          const fh = 0.35;
          const footGeo = new THREE.BoxGeometry(fw, fh, fd);
          const footMesh = new THREE.Mesh(footGeo, footMat);
          footMesh.position.set(sx, colBotY - fh / 2, bayZ);
          memberGroup.add(footMesh);
          const footEdges = new THREE.LineSegments(new THREE.EdgesGeometry(footGeo), edgeMat);
          footEdges.position.copy(footMesh.position);
          memberGroup.add(footEdges);
        }

        // Full Reinforced Column Cage (Orange verticals + Purple links + Starters projecting above)
        if (fullCols && showColumns && columnBar('column_vertical')) {
          const vBarMeta = columnBar('column_vertical');
          const isSelV = !!vBarMeta && selectedBar?.bar_mark === vBarMeta.bar_mark;
          const vMat = new THREE.MeshStandardMaterial({
            color: isSelV ? 0xfacc15 : colorMode === 'diameter' ? (DIA_COLORS[sup.main_dia_mm] ?? 0xf97316) : 0xf97316,
            metalness: 0.45,
            roughness: 0.35,
          });
          const vRad = Math.max(0.007, (sup.main_dia_mm / 2000) * 1.35);
          const starterTopY = H + (sup.starter_lap_mm || 700) / 1000;
          const dx = Math.max(0.04, sw / 2 - cover - 0.015);
          const dz = Math.max(0.04, sd / 2 - cover - 0.015);

          // 4 corner bars (plus 4 mid-face bars if main_count >= 8)
          const offsets: [number, number][] = [
            [-dx, -dz],
            [dx, -dz],
            [dx, dz],
            [-dx, dz],
          ];
          if ((sup.main_count || 4) >= 8) {
            offsets.push([0, -dz], [0, dz], [-dx, 0], [dx, 0]);
          }
          for (const [ox, oz] of offsets) {
            addRod(sx + ox, colBotY + 0.05, bayZ + oz, sx + ox, starterTopY, bayZ + oz, vRad, vMat, vBarMeta);
            // Foundation starter L-foot at base
            if (showFoundations) {
              const dirX = ox >= 0 ? 1 : -1;
              addRod(sx + ox, colBotY + 0.05, bayZ + oz, sx + ox + dirX * 0.28, colBotY + 0.05, bayZ + oz, vRad, vMat, vBarMeta);
            }
          }

          // Column Closed Links (Purple) — tighter confinement zones at top & bottom of column
          if (showColLinks) {
            const lBarMeta = columnBar('column_link');
            const lMat = new THREE.MeshStandardMaterial({
              color: 0xa855f7,
              metalness: 0.35,
              roughness: 0.45,
            });
            const rLink = 0.005;
            const lx1 = sx - (sw / 2 - cover);
            const lx2 = sx + (sw / 2 - cover);
            const lz1 = bayZ - (sd / 2 - cover);
            const lz2 = bayZ + (sd / 2 - cover);

            const spMid = Math.max(0.12, (sup.link_spacing_mm || 200) / 1000);
            const spConf = Math.max(0.075, (sup.confinement_spacing_mm || 125) / 1000);
            const confLen = Math.min(0.6, colH * 0.2);

            let y = colBotY + 0.08;
            while (y < -0.04) {
              addRod(lx1, y, lz1, lx2, y, lz1, rLink, lMat, lBarMeta);
              addRod(lx2, y, lz1, lx2, y, lz2, rLink, lMat, lBarMeta);
              addRod(lx2, y, lz2, lx1, y, lz2, rLink, lMat, lBarMeta);
              addRod(lx1, y, lz2, lx1, y, lz1, rLink, lMat, lBarMeta);
              const inConf = y < colBotY + confLen || y > -confLen;
              y += inConf ? spConf : spMid;
            }
          }
        }
      });

      // 3. Beam Longitudinal Bars
      const beamBars = result.bars.filter(
        (b) =>
          b.member_name === geom.member_name &&
          (b.role === 'bottom_main' ||
            b.role === 'bottom_curtailed' ||
            b.role === 'top_support' ||
            b.role === 'top_hanger')
      );

      for (const bar of beamBars) {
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
          ? H - cover - 0.014 - bar.y_layer * 0.04 + exp * 0.45
          : cover + 0.014 + bar.y_layer * 0.04 - exp * 0.45;
        const bobDir = isTop ? -1 : 1;
        const bobLen = Math.min(H - 2 * cover - 0.04, (bar.dimensions_mm.B ?? 220) / 1000);

        const n = Math.max(1, Math.min(bar.count_per_member, 6));
        const usableZ = Math.max(0.06, B - 2 * cover - 0.025);
        for (let i = 0; i < n; i++) {
          const frac = n === 1 ? 0.5 : i / (n - 1);
          const z = bayZ - usableZ / 2 + frac * usableZ;
          addRod(x1, baseY, z, x2, baseY, z, radius, mat, bar);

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

      // 4. Beam Stirrups (Green)
      if (showStirrups) {
        const memberZones = result.stirrup_zones.filter((z) => z.member_name === geom.member_name);
        const linkMat = new THREE.MeshStandardMaterial({
          color: 0x10b981,
          metalness: 0.35,
          roughness: 0.45,
        });
        const yBot = cover;
        const yTop = H - cover;
        const zMin = bayZ - (B / 2 - cover);
        const zMax = bayZ + (B / 2 - cover);
        const rLink = 0.005;

        for (const zone of memberZones) {
          const spM = Math.max(0.075, zone.spacing_mm / 1000);
          const xStart = zone.x_start_mm / 1000;
          const xEnd = zone.x_end_mm / 1000;
          const step = L > 22 || viewMode === 'floor' ? Math.max(spM, 0.25) : spM;
          for (let x = xStart + step / 2; x < xEnd; x += step) {
            addRod(x, yBot, zMin, x, yTop, zMin, rLink, linkMat);
            addRod(x, yBot, zMax, x, yTop, zMax, rLink, linkMat);
            addRod(x, yBot, zMin, x, yBot, zMax, rLink, linkMat);
            addRod(x, yTop, zMin, x, yTop, zMax, rLink, linkMat);
          }
        }
      }
    });

    // 5. Clash Markers (Glowing spheres at detected 3D joint intersections/congestion)
    if (showClashes && visibleClashes.length > 0) {
      for (const cl of visibleClashes) {
        const isSel = selectedClashId === cl.id;
        const col = cl.severity === 'CRITICAL' ? 0xef4444 : cl.severity === 'WARNING' ? 0xf59e0b : 0x38bdf8;
        const sGeo = new THREE.SphereGeometry(isSel ? 0.14 : 0.095, 16, 16);
        const sMat = new THREE.MeshBasicMaterial({
          color: col,
          transparent: true,
          opacity: isSel ? 0.92 : 0.72,
        });
        const sphere = new THREE.Mesh(sGeo, sMat);
        sphere.position.copy(clashPosition(cl));
        structureGroup.add(sphere);
      }
    }

    // Compute exact bounding box & place structural grid cleanly beneath
    const box = new THREE.Box3().setFromObject(structureGroup);
    boundsRef.current = box;

    const ground = showGrid && !box.isEmpty()
      ? createGroundGrid(Math.min(lowestY, box.min.y) - 0.02)
      : null;
    if (ground) scene.add(ground);

    // Actual support axes remain distinct from the background reference grid.
    if (ground && onGrid && viewMode === 'floor') {
      const xs = new Set<number>(), zs = new Set<number>();
      for (const m of visibleMembers) for (const support of m.supports) {
        if (!support.node_id) continue;
        const [x,,z] = support.node_id.split(',').map(Number);
        xs.add(x / 1000);
        zs.add(z / 1000);
      }
      const points: THREE.Vector3[] = [];
      const y = box.min.y - 0.02;
      for (const x of xs) points.push(new THREE.Vector3(x,y,box.min.z-1), new THREE.Vector3(x,y,box.max.z+1));
      for (const z of zs) points.push(new THREE.Vector3(box.min.x-1,y,z), new THREE.Vector3(box.max.x+1,y,z));
      scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({color: 0x64748b})));
    }

    // Auto bounding-box camera fit (eliminates wasted whitespace!)
    fitCameraToBounds('iso');

    // Click Raycaster & dynamic CAD cursor states (orbit, pan, zoom-in/out, hover bar)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    const domEl = renderer.domElement;
    domEl.style.cursor = 'grab';

    let downX = 0;
    let downY = 0;
    let isDragging = false;
    let zoomTimer: number | null = null;
    let lastHoverCheck = 0;

    const resetIdleCursor = () => {
      domEl.style.cursor = 'grab';
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
      isDragging = true;
      if (e.button === 2 || (e.button === 0 && (e.shiftKey || e.ctrlKey || e.metaKey))) {
        domEl.style.cursor = 'move';
      } else if (e.button === 1) {
        domEl.style.cursor = 'ns-resize';
      } else {
        domEl.style.cursor = 'grabbing';
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) return;
      const now = performance.now();
      if (now - lastHoverCheck < 50) return;
      lastHoverCheck = now;

      const rect = domEl.getBoundingClientRect();
      pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(clickableMeshes, false);
      domEl.style.cursor = hits.length > 0 ? 'pointer' : 'grab';
    };

    const onPointerUp = (e: PointerEvent) => {
      const wasClick = Math.hypot(e.clientX - downX, e.clientY - downY) <= 6;
      isDragging = false;
      resetIdleCursor();

      if (!wasClick || e.button !== 0) return;
      const rect = domEl.getBoundingClientRect();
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

    const onWheel = (e: WheelEvent) => {
      if (isDragging) return;
      domEl.style.cursor = e.deltaY < 0 ? 'zoom-in' : 'zoom-out';
      if (zoomTimer !== null) window.clearTimeout(zoomTimer);
      zoomTimer = window.setTimeout(() => {
        zoomTimer = null;
        if (!isDragging) resetIdleCursor();
      }, 320);
    };

    const onWindowPointerUp = () => {
      if (isDragging) {
        isDragging = false;
        resetIdleCursor();
      }
    };

    domEl.addEventListener('pointerdown', onPointerDown);
    domEl.addEventListener('pointermove', onPointerMove);
    domEl.addEventListener('pointerup', onPointerUp);
    domEl.addEventListener('pointercancel', onWindowPointerUp);
    domEl.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('pointerup', onWindowPointerUp);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      controls.update();
      const far = Math.max(160, camera.position.distanceTo(controls.target) * 5);
      if (camera.far !== far) {
        camera.far = far;
        camera.updateProjectionMatrix();
      }
      if (ground) {
        ground.position.x = camera.position.x;
        ground.position.z = camera.position.z;
        ground.scale.setScalar(far);
        ground.material.uniforms.radius.value = far;
      }
      renderer.render(scene, camera);
    };
    animate();

    const onResize = () => {
      if (!container) return;
      const w = container.clientWidth || 860;
      const h = container.clientHeight || 540;
      camera.aspect = w / h;
      camera.zoom = Math.min(1, camera.aspect);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const observer = new ResizeObserver(onResize);
    observer.observe(container);

    return () => {
      cancelAnimationFrame(rafId);
      if (zoomTimer !== null) window.clearTimeout(zoomTimer);
      observer.disconnect();
      domEl.removeEventListener('pointerdown', onPointerDown);
      domEl.removeEventListener('pointermove', onPointerMove);
      domEl.removeEventListener('pointerup', onPointerUp);
      domEl.removeEventListener('pointercancel', onWindowPointerUp);
      domEl.removeEventListener('wheel', onWheel);
      window.removeEventListener('pointerup', onWindowPointerUp);
      ground?.geometry.dispose();
      ground?.material.dispose();
      controls.dispose();
      renderer.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    viewMode,
    activeGeom,
    result,
    showConcrete,
    concreteOpacity,
    showStirrups,
    showTop,
    showBottom,
    showColumns,
    showColLinks,
    showFoundations,
    showClashes,
    showGrid,
    colorMode,
    explode,
    selectedBar,
    selectedClashId,
  ]);

  if (!activeGeom) return null;

  const toggleFullscreen = () => {
    if (!wrapperRef.current) return;
    if (!document.fullscreenElement) {
      wrapperRef.current.requestFullscreen?.().then(() => setIsFullscreen(true)).catch(() => {});
    } else {
      document.exitFullscreen?.().then(() => setIsFullscreen(false)).catch(() => {});
    }
  };

  return (
    <div ref={wrapperRef} className="cage-view flex flex-col h-full bg-slate-950 text-white">
      {/* Row 1: View Mode Switcher + Member Selector + Camera Presets */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-900 border-b border-slate-800 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-slate-700 overflow-hidden text-[11px] font-semibold">
            {(
              [
                ['frame', 'Structural Frame'],
                ['floor', onGrid ? 'Floor grid' : 'Schematic rows'],
                ['member', 'Member Only'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setViewMode(k);
                  setSelectedClashId(null);
                }}
                className={`px-2.5 py-1 transition ${
                  viewMode === k
                    ? 'bg-orange-500 text-white'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          {viewMode !== 'floor' && (
            <div className="flex items-center gap-1">
              {result.members_geometry.map((m) => (
                <button
                  key={m.member_name}
                  type="button"
                  onClick={() => {
                    onSelectMemberName(m.member_name);
                    setSelectedBar(null);
                  }}
                  className={`px-2 py-0.5 rounded font-mono font-semibold border text-[11px] ${
                    m.member_name === activeGeom.member_name
                      ? 'bg-slate-100 text-slate-950 border-white'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {m.member_name}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <button
            type="button"
            onClick={() => fitCameraToBounds('iso')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 border border-slate-700 text-sky-300"
            title="Auto-fit camera to visible structure"
          >
            <Crosshair className="w-3 h-3" /> Fit View
          </button>
          <div className="inline-flex rounded border border-slate-700 overflow-hidden">
            {(
              [
                ['iso', 'Iso'],
                ['front', 'Front'],
                ['section', 'Section'],
                ['top', 'Top'],
              ] as const
            ).map(([k, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => fitCameraToBounds(k)}
                className="px-2 py-1 bg-slate-800 hover:bg-slate-700 text-slate-200 border-r border-slate-700 last:border-r-0"
              >
                {lbl}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setColorMode((m) => (m === 'role' ? 'diameter' : 'role'))}
            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700 text-amber-300"
          >
            <Palette className="w-3 h-3" /> {colorMode === 'role' ? 'By Role' : 'By Dia'}
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            className="p-1.5 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700"
            title="Toggle fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Row 2: Layer Toggles + X-Ray & Explode Sliders */}
      <div className="flex flex-wrap items-center gap-1.5 px-3 py-1.5 bg-slate-900/80 border-b border-slate-800 text-[11px]">
        {(
          [
            ['Concrete', showConcrete, setShowConcrete, 'text-slate-200'],
            ['Top', showTop, setShowTop, 'text-rose-400'],
            ['Bottom', showBottom, setShowBottom, 'text-blue-400'],
            ['Stirrups', showStirrups, setShowStirrups, 'text-emerald-400'],
            ['Columns', showColumns, setShowColumns, 'text-orange-400'],
            ['Col Links', showColLinks, setShowColLinks, 'text-purple-400'],
            ['Footings', showFoundations, setShowFoundations, 'text-slate-300'],
            ['Clashes', showClashes, setShowClashes, 'text-rose-400'],
            ['Grid', showGrid, setShowGrid, 'text-slate-300'],
          ] as const
        ).map(([label, active, setter, colorCls]) => (
          <button
            key={label}
            type="button"
            onClick={() => setter((v) => !v)}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition ${
              active
                ? `bg-slate-800 ${colorCls} border-slate-600`
                : 'bg-slate-950 text-slate-600 border-slate-800'
            }`}
          >
            <Eye className="w-3 h-3" /> {label}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-3">
          <label className="inline-flex items-center gap-1.5 text-slate-300">
            <Box className="w-3 h-3 text-slate-400" />
            <span>X-Ray</span>
            <input
              type="range"
              min={0}
              max={45}
              value={concreteOpacity}
              onChange={(e) => setConcreteOpacity(Number(e.target.value))}
              className="w-14 accent-sky-400"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-slate-300">
            <Layers className="w-3 h-3 text-sky-400" />
            <span>Explode</span>
            <input
              type="range"
              min={0}
              max={100}
              value={explode}
              onChange={(e) => setExplode(Number(e.target.value))}
              className="w-14 accent-orange-500"
            />
          </label>
          <button
            type="button"
            onClick={() => {
              setExplode(0);
              setConcreteOpacity(18);
              setSelectedClashId(null);
              fitCameraToBounds('iso');
            }}
            className="p-1 rounded border border-slate-700 bg-slate-800 hover:bg-slate-700"
            title="Reset sliders & view"
          >
            <RotateCcw className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* 3D Canvas + Clash Warning Panel + Selected Bar HUD */}
      <div className="relative flex-1 min-h-0">
        <div ref={mountRef} className="w-full h-full" />

        {/* Color Role Legend */}
        <div className="absolute top-3 left-3 px-2.5 py-1.5 rounded-lg bg-slate-900/85 border border-slate-700/70 flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-300 pointer-events-none">
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-rose-500" /> Top</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" /> Bottom</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Stirrups</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-500" /> Col Bars</span>
          <span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-purple-500" /> Col Links</span>
        </div>

        {/* 3D Reinforcement Clash Warnings Drawer */}
        {showClashes && visibleClashes.length > 0 && (
          <div className="absolute top-3 right-3 w-72 max-h-60 overflow-y-auto rounded-xl bg-slate-900/92 border border-rose-500/40 shadow-xl backdrop-blur p-2.5 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-bold text-rose-300 px-1">
              <span className="inline-flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-rose-400" />
                3D Joint Clashes & Checks ({visibleClashes.length})
              </span>
            </div>
            {visibleClashes.map((cl) => (
              <button
                key={cl.id}
                type="button"
                onClick={() => focusOnClash(cl)}
                className={`w-full text-left p-2 rounded-lg border text-[11px] transition ${
                  selectedClashId === cl.id
                    ? 'bg-rose-950/90 border-rose-400'
                    : 'bg-slate-800/80 border-slate-700 hover:border-amber-400'
                }`}
              >
                <div className="flex items-center justify-between font-mono font-bold">
                  <span
                    className={
                      cl.severity === 'CRITICAL'
                        ? 'text-rose-400'
                        : cl.severity === 'WARNING'
                        ? 'text-amber-400'
                        : 'text-sky-300'
                    }
                  >
                    {cl.severity} · {cl.location}
                  </span>
                </div>
                <div className="text-slate-200 mt-0.5 leading-snug">{cl.issue}</div>
                <div className="text-slate-400 text-[10px] mt-0.5 leading-snug">
                  Fix: {cl.recommendation}
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Selected 3D Bar Inspector */}
        {selectedBar && (
          <div className="absolute bottom-3 left-3 right-3 p-3 rounded-xl bg-slate-900/95 border border-amber-500/50 shadow-2xl flex flex-wrap items-center justify-between gap-4 backdrop-blur">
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
                  {selectedBar.type_size} × {selectedBar.member_quantity} ={' '}
                  <span className="text-amber-300 font-bold">{selectedBar.total_count} bars</span>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-5 text-xs font-mono">
              <div>
                <div className="text-[10px] text-slate-400">BS 8666</div>
                <div className="font-bold">Shape {selectedBar.shape_code}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Cut Length</div>
                <div className="font-bold text-emerald-400">{selectedBar.cutting_length_mm} mm</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Lap / Anch</div>
                <div className="font-bold text-sky-300">
                  {selectedBar.lap_length_mm || selectedBar.anchorage_length_mm} mm
                </div>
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
