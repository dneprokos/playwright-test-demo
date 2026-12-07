import { RoundedBox } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, Object3D, type Group, type InstancedMesh, type Mesh, type MeshBasicMaterial } from 'three';
import { simNow } from '../../sim/clock';
import { statusColor, useSim } from '../../sim/store';
import { District, setCursor } from '../District';
import { COLORS } from '../layout';

const MAX_QUEUE_CUBES = 64;

function rackPosition(i: number, n: number): [number, number, number] {
  const cols = Math.ceil(n / 2);
  const row = i % 2;
  const col = Math.floor(i / 2);
  const spacing = Math.min(1.1, 7.2 / Math.max(1, cols));
  return [-((cols - 1) * spacing) / 2 + col * spacing, 1.0, row === 0 ? -0.9 : 0.9];
}

function Rack({ index }: { index: number }) {
  const n = useSim((s) => s.workers.length);
  const group = useRef<Group>(null);
  const led = useRef<Mesh>(null);
  const bar = useRef<Mesh>(null);
  const col = useMemo(() => new Color(), []);
  const pos = rackPosition(index, n);

  useFrame(({ clock }) => {
    const s = useSim.getState();
    const w = s.workers[index];
    if (!w) return;
    const now = simNow();
    const sel = (s.selectedItem?.type === 'worker' && s.selectedItem.id === index) || (s.hoveredItem?.type === 'worker' && s.hoveredItem.id === index);
    if (group.current) {
      group.current.position.x += (pos[0] - group.current.position.x) * 0.1;
      group.current.position.z = pos[2];
    }
    if (led.current) {
      const m = led.current.material as MeshBasicMaterial;
      if (w.flashUntil > s.time && w.lastOutcome) col.set(statusColor(w.lastOutcome)).multiplyScalar(2.6);
      else if (w.status === 'busy') col.set(COLORS.cyan).multiplyScalar(1.3 + 0.7 * Math.sin(clock.elapsedTime * 9 + index));
      else if (w.status === 'offline') col.set('#0b1020');
      else col.set(COLORS.idle).multiplyScalar(1.2);
      if (sel) col.set('#ffffff').multiplyScalar(2.5);
      m.color.copy(col);
    }
    if (bar.current) {
      const p = w.status === 'busy' ? Math.min(1, (w.elapsed + (now - s.time)) / Math.max(0.01, w.duration)) : 0;
      bar.current.scale.x = Math.max(0.001, p);
      bar.current.position.x = -0.35 + 0.35 * p;
      bar.current.visible = w.status === 'busy';
    }
  });

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    useSim.getState().select('exec', { type: 'worker', id: index });
  };

  return (
    <group
      ref={group}
      position={pos}
      onClick={onClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        useSim.getState().hover('exec');
        useSim.getState().hoverItem({ type: 'worker', id: index });
        setCursor('pointer');
      }}
      onPointerOut={() => {
        useSim.getState().hoverItem(null);
      }}
    >
      <mesh castShadow receiveShadow>
        <boxGeometry args={[0.7, 1.8, 0.75]} />
        <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.6} />
      </mesh>
      {[0.5, 0.15, -0.2, -0.55].map((y, k) => (
        <mesh key={k} position={[0, y, 0.38 * (pos[2] < 0 ? 1 : -1)]} rotation-y={pos[2] < 0 ? 0 : Math.PI}>
          <planeGeometry args={[0.55, 0.06]} />
          <meshBasicMaterial color={COLORS.blue} toneMapped={false} transparent opacity={0.6} />
        </mesh>
      ))}
      <mesh ref={led} position={[0, 0.93, 0]}>
        <boxGeometry args={[0.72, 0.08, 0.77]} />
        <meshBasicMaterial toneMapped={false} />
      </mesh>
      <group position={[0, 1.25, 0]}>
        <mesh>
          <boxGeometry args={[0.72, 0.07, 0.07]} />
          <meshBasicMaterial color="#0f172a" transparent opacity={0.7} />
        </mesh>
        <mesh ref={bar}>
          <boxGeometry args={[0.7, 0.08, 0.08]} />
          <meshBasicMaterial color={COLORS.cyan} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

export function ExecutionCenter() {
  const workerCount = useSim((s) => s.workers.length);
  const queueCubes = useRef<InstancedMesh>(null);
  const roof = useRef<Mesh>(null);
  const tmp = useMemo(() => new Object3D(), []);

  useFrame(({ clock }) => {
    const s = useSim.getState();
    const m = queueCubes.current;
    if (m) {
      const n = Math.min(MAX_QUEUE_CUBES, s.queue.length);
      for (let i = 0; i < MAX_QUEUE_CUBES; i++) {
        const layer = Math.floor(i / 16);
        const k = i % 16;
        tmp.position.set(-6.65 + (k % 4) * 0.42, 0.25 + layer * 0.42, -0.8 + Math.floor(k / 4) * 0.42 + 0.2);
        const sc = i < n ? 1 : 0.0001;
        tmp.scale.set(sc, sc, sc);
        tmp.rotation.y = i < n ? Math.sin(clock.elapsedTime + i) * 0.1 : 0;
        tmp.updateMatrix();
        m.setMatrixAt(i, tmp.matrix);
      }
      m.instanceMatrix.needsUpdate = true;
    }
    if (roof.current) {
      const busy = s.workers.filter((w) => w.status === 'busy').length / Math.max(1, s.workers.length);
      const mat = roof.current.material as MeshBasicMaterial;
      mat.opacity = 0.04 + busy * 0.08 + Math.sin(clock.elapsedTime * 2) * 0.015;
    }
  });

  return (
    <District id="exec" radius={7.2}>
      {/* raised data-center floor */}
      <RoundedBox args={[9.6, 0.5, 4.6]} radius={0.12} position-y={0.25} castShadow receiveShadow>
        <meshStandardMaterial color={COLORS.building} roughness={0.4} />
      </RoundedBox>
      <mesh position-y={0.51} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[9.2, 4.2]} />
        <meshStandardMaterial color="#0f172a" roughness={0.3} metalness={0.5} />
      </mesh>
      {/* glass canopy */}
      <mesh ref={roof} position-y={1.6}>
        <boxGeometry args={[9.6, 2.2, 4.6]} />
        <meshBasicMaterial color={COLORS.cyan} transparent opacity={0.1} depthWrite={false} />
      </mesh>
      {[-4.7, 4.7].map((x) =>
        [-2.2, 2.2].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 1.6, z]}>
            <boxGeometry args={[0.15, 2.2, 0.15]} />
            <meshStandardMaterial color={COLORS.buildingAlt} />
          </mesh>
        )),
      )}
      {/* open roof frame so the worker racks stay visible from above */}
      {[-2.3, 2.3].map((z) => (
        <mesh key={z} position={[0, 2.72, z]}>
          <boxGeometry args={[9.8, 0.14, 0.14]} />
          <meshStandardMaterial color={COLORS.building} />
        </mesh>
      ))}
      {[-4.8, -1.6, 1.6, 4.8].map((x) => (
        <mesh key={x} position={[x, 2.72, 0]}>
          <boxGeometry args={[0.14, 0.14, 4.7]} />
          <meshStandardMaterial color={COLORS.building} />
        </mesh>
      ))}
      <group position-y={0}>
        {Array.from({ length: workerCount }, (_, i) => (
          <Rack key={i} index={i} />
        ))}
      </group>
      {/* test queue pallet */}
      <mesh position={[-6.02, 0.05, 0]} receiveShadow>
        <boxGeometry args={[1.9, 0.1, 1.9]} />
        <meshStandardMaterial color={COLORS.buildingAlt} />
      </mesh>
      <instancedMesh ref={queueCubes} args={[undefined, undefined, MAX_QUEUE_CUBES]} castShadow>
        <boxGeometry args={[0.34, 0.34, 0.34]} />
        <meshStandardMaterial color={COLORS.violet} emissive={COLORS.purple} emissiveIntensity={0.7} />
      </instancedMesh>
    </District>
  );
}
