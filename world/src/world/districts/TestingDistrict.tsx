import { Html, RoundedBox } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { Color, Object3D, type Group, type InstancedMesh, type Mesh } from 'three';
import type { Category } from '../../data/types';
import { categoryStats, statusColor, useSim } from '../../sim/store';
import { District, setCursor } from '../District';
import { COLORS, DISTRICTS } from '../layout';

const MAX_WINDOWS = 160;
const FLOOR_H = 0.95;

interface Shape {
  kind: 'box' | 'round';
  size: number; // half-width or radius
  perFloor: number;
  segments?: number;
}

const SHAPES: Record<Category, Shape> = {
  ui: { kind: 'box', size: 1.9, perFloor: 12 },
  api: { kind: 'round', size: 1.6, perFloor: 10, segments: 20 },
  integration: { kind: 'round', size: 1.8, perFloor: 12, segments: 6 },
  e2e: { kind: 'box', size: 1.6, perFloor: 8 },
};

/** Position of window i on the facade (local to the building). */
function windowTransform(shape: Shape, i: number, o: Object3D) {
  const floor = Math.floor(i / shape.perFloor);
  const k = i % shape.perFloor;
  const y = 0.9 + floor * FLOOR_H + FLOOR_H / 2;
  if (shape.kind === 'box') {
    const perFace = shape.perFloor / 4;
    const face = Math.floor(k / perFace);
    const slot = k % perFace;
    const span = shape.size * 2 * 0.78;
    const offset = -span / 2 + (span / perFace) * (slot + 0.5);
    const d = shape.size + 0.02;
    o.rotation.set(0, (face * Math.PI) / 2, 0);
    const pos: [number, number][] = [
      [offset, d],
      [d, -offset],
      [-offset, -d],
      [-d, offset],
    ];
    o.position.set(pos[face][0], y, pos[face][1]);
  } else {
    const segs = shape.segments ?? 24;
    const a = (k / shape.perFloor) * Math.PI * 2 + Math.PI / shape.perFloor;
    // inradius for polygonal towers so windows sit on the faces
    const r = (segs <= 8 ? shape.size * Math.cos(Math.PI / segs) : shape.size) + 0.03;
    o.position.set(Math.sin(a) * r, y, Math.cos(a) * r);
    o.rotation.set(0, a, 0);
  }
  o.scale.set(1, 1, 1);
  o.updateMatrix();
}

export function TestingDistrict({ category }: { category: Category }) {
  const meta = DISTRICTS[category];
  const shape = SHAPES[category];
  const count = useSim((s) => s.tests.filter((t) => t.category === category).length);
  const passRate = useSim((s) => Math.round(categoryStats(s.tests, category).passRate * 100) / 100);
  const anyExecuted = useSim((s) => s.tests.some((t) => t.category === category && t.lastStatus !== 'never'));
  const floors = Math.max(3, Math.ceil(count / shape.perFloor));
  const height = floors * FLOOR_H + 0.4;

  const windows = useRef<InstancedMesh>(null);
  const body = useRef<Group>(null);
  const halo = useRef<Mesh>(null);
  const tmp = useMemo(() => new Object3D(), []);
  const col = useMemo(() => new Color(), []);
  const prevHeight = useRef(height);

  // grow smoothly when AI agents add tests (new floors)
  useEffect(() => {
    if (body.current && prevHeight.current !== height) {
      body.current.scale.y = prevHeight.current / height;
      prevHeight.current = height;
    }
  }, [height]);

  useLayoutEffect(() => {
    const m = windows.current;
    if (!m) return;
    for (let i = 0; i < MAX_WINDOWS; i++) {
      windowTransform(shape, i, tmp);
      m.setMatrixAt(i, tmp.matrix);
      m.setColorAt(i, col.set(COLORS.never));
    }
    m.instanceMatrix.needsUpdate = true;
  }, [shape, tmp, col]);

  useFrame(({ clock }, dt) => {
    const m = windows.current;
    const s = useSim.getState();
    if (m) {
      const list = s.tests.filter((t) => t.category === category);
      const n = Math.min(MAX_WINDOWS, list.length);
      if (n !== m.count) {
        m.count = n;
        m.computeBoundingSphere();
      }
      const hovered = s.hoveredItem?.type === 'test' ? s.hoveredItem.id : null;
      const selected = s.selectedItem?.type === 'test' ? s.selectedItem.id : null;
      const blink = 0.55 + 0.45 * Math.sin(clock.elapsedTime * 10);
      for (let i = 0; i < m.count; i++) {
        const t = list[i];
        if (t.running) col.set(COLORS.running).multiplyScalar(1.2 + blink * 1.6);
        else {
          col.set(statusColor(t.lastStatus));
          col.multiplyScalar(t.lastStatus === 'never' ? 1 : t.lastStatus === 'failed' || t.lastStatus === 'broken' ? 1.8 + blink * 0.6 : 1.5);
        }
        if (t.id === hovered || t.id === selected) col.set('#ffffff').multiplyScalar(3);
        m.setColorAt(i, col);
      }
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    if (body.current) body.current.scale.y += (1 - body.current.scale.y) * (1 - Math.exp(-dt * 3));
    if (halo.current) halo.current.rotation.z += dt * 0.5;
  });

  const testAt = (instanceId: number | undefined) => {
    if (instanceId === undefined) return null;
    return useSim.getState().tests.filter((t) => t.category === category)[instanceId] ?? null;
  };
  const onWinOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    const t = testAt(e.instanceId);
    const s = useSim.getState();
    s.hover(category);
    if (t) s.hoverItem({ type: 'test', id: t.id });
    setCursor('pointer');
  };
  const onWinMove = (e: ThreeEvent<PointerEvent>) => {
    const t = testAt(e.instanceId);
    const cur = useSim.getState().hoveredItem;
    if (t && (cur?.type !== 'test' || cur.id !== t.id)) useSim.getState().hoverItem({ type: 'test', id: t.id });
  };
  const onWinOut = () => {
    useSim.getState().hoverItem(null);
  };
  const onWinClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const t = testAt(e.instanceId);
    if (t) useSim.getState().select(category, { type: 'test', id: t.id });
  };

  const ringArc = Math.max(0.0001, (anyExecuted ? passRate : 0) * Math.PI * 2);
  const Body =
    shape.kind === 'box' ? (
      <RoundedBox args={[shape.size * 2, height, shape.size * 2]} radius={0.12} smoothness={3} position-y={0.9 + height / 2 - 0.2} castShadow receiveShadow>
        <meshStandardMaterial color={COLORS.building} roughness={0.35} metalness={0.15} />
      </RoundedBox>
    ) : (
      <mesh position-y={0.9 + height / 2 - 0.2} castShadow receiveShadow>
        <cylinderGeometry args={[shape.size, shape.size, height, shape.segments ?? 24]} />
        <meshStandardMaterial color={COLORS.building} roughness={0.35} metalness={0.15} flatShading={(shape.segments ?? 24) <= 8} />
      </mesh>
    );

  return (
    <District id={category} radius={4.3}>
      {/* podium */}
      <RoundedBox args={[shape.size * 2 + 1.6, 0.9, shape.size * 2 + 1.6]} radius={0.15} position-y={0.45} castShadow receiveShadow>
        <meshStandardMaterial color={COLORS.buildingAlt} roughness={0.5} />
      </RoundedBox>
      <mesh position-y={0.92} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[shape.size + 0.55, shape.size + 0.7, 48]} />
        <meshBasicMaterial color={meta.accent} toneMapped={false} />
      </mesh>
      <group ref={body}>
        {Body}
        <instancedMesh
          key={MAX_WINDOWS}
          ref={windows}
          args={[undefined, undefined, MAX_WINDOWS]}
          onPointerOver={onWinOver}
          onPointerMove={onWinMove}
          onPointerOut={onWinOut}
          onClick={onWinClick}
        >
          <boxGeometry args={[0.42, 0.5, 0.06]} />
          <meshBasicMaterial toneMapped={false} />
        </instancedMesh>
        {/* roof: pass-rate halo */}
        <group position-y={0.9 + height + 0.1}>
          <mesh rotation-x={-Math.PI / 2}>
            <ringGeometry args={[shape.size * 0.55, shape.size * 0.75, 48]} />
            <meshBasicMaterial color="#1e293b" transparent opacity={0.8} />
          </mesh>
          <mesh ref={halo} rotation-x={-Math.PI / 2} position-y={0.02} key={ringArc.toFixed(2)}>
            <ringGeometry args={[shape.size * 0.55, shape.size * 0.75, 48, 1, 0, ringArc]} />
            <meshBasicMaterial color={passRate >= 0.9 ? COLORS.passed : passRate >= 0.7 ? COLORS.flaky : COLORS.failed} toneMapped={false} />
          </mesh>
          <mesh position-y={0.9}>
            <cylinderGeometry args={[0.04, 0.04, 1.8, 6]} />
            <meshStandardMaterial color={COLORS.buildingAlt} />
          </mesh>
          <mesh position-y={1.85}>
            <sphereGeometry args={[0.13, 12, 12]} />
            <meshBasicMaterial color={meta.accent} toneMapped={false} />
          </mesh>
        </group>
      </group>
      <TestHoverCard category={category} top={0.9 + height + 2.6} />
    </District>
  );
}

function TestHoverCard({ category, top }: { category: Category; top: number }) {
  const test = useSim((s) => (s.hoveredItem?.type === 'test' ? s.tests.find((t) => t.id === (s.hoveredItem as { id: string }).id && t.category === category) : undefined));
  if (!test) return null;
  return (
    <Html position={[0, top, 0]} center zIndexRange={[40, 0]} style={{ pointerEvents: 'none' }}>
      <div className="tooltip" style={{ ['--accent' as string]: statusColor(test.running ? 'running' : test.lastStatus) }}>
        <div className="tooltip-title">{test.title}</div>
        <div className="tooltip-row">
          <span>Status</span>
          <b>{test.running ? 'running' : test.lastStatus}</b>
        </div>
        <div className="tooltip-row">
          <span>File</span>
          <b className="mono">{test.file.split('/').slice(-1)[0]}</b>
        </div>
        <div className="tooltip-row">
          <span>Runs (live / history)</span>
          <b>
            {test.runs} / {test.historicalRuns}
          </b>
        </div>
        <div className="tooltip-hint">Click window for test details</div>
      </div>
    </Html>
  );
}
