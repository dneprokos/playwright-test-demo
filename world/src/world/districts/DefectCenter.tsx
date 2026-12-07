import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import type { DefectStatus } from '../../data/types';
import { useSim } from '../../sim/store';
import { District, setCursor } from '../District';
import { COLORS } from '../layout';

const MAX_MARKERS = 24;
export const DEFECT_COLORS: Record<DefectStatus, string> = {
  new: COLORS.failed,
  investigating: COLORS.flaky,
  diagnosed: COLORS.violet,
  fixing: COLORS.blue,
  resolved: COLORS.passed,
};

export function DefectCenter() {
  const beacon = useRef<Mesh>(null);
  const markers = useRef<(Group | null)[]>([]);
  const ids = useRef<number[]>([]);

  useFrame(({ clock }) => {
    const s = useSim.getState();
    const open = s.defects.filter((d) => d.status !== 'resolved');
    ids.current = open.slice(0, MAX_MARKERS).map((d) => d.id);
    const t = clock.elapsedTime;
    if (beacon.current) {
      const m = beacon.current.material as MeshBasicMaterial;
      const lvl = Math.min(1, open.length / 6);
      m.color.set(open.length ? COLORS.failed : COLORS.passed).multiplyScalar(1 + lvl * (1.5 + Math.sin(t * 6) * 1.2));
      beacon.current.rotation.y += 0.02 + lvl * 0.08;
    }
    const sel = s.selectedItem?.type === 'defect' ? s.selectedItem.id : -1;
    markers.current.forEach((g, i) => {
      if (!g) return;
      const d = open[i];
      g.visible = !!d && i < MAX_MARKERS;
      if (!d) return;
      const ring = i % 2;
      const r = 3.4 + ring * 0.9;
      const a = t * (ring ? -0.35 : 0.5) + (i / Math.max(1, Math.min(open.length, MAX_MARKERS))) * Math.PI * 2;
      g.position.set(Math.sin(a) * r, 2.2 + ring * 0.9 + Math.sin(t * 2 + i) * 0.2, Math.cos(a) * r);
      g.rotation.y += 0.03;
      g.rotation.x += 0.02;
      const mesh = g.children[0] as Mesh;
      (mesh.material as MeshBasicMaterial).color.set(DEFECT_COLORS[d.status]).multiplyScalar(d.id === sel ? 3 : 1.6);
      g.scale.setScalar(d.id === sel ? 1.5 : 1);
    });
  });

  const onMarker = (i: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const id = ids.current[i];
    if (id !== undefined) useSim.getState().select('defects', { type: 'defect', id });
  };

  return (
    <District id="defects" radius={5.4}>
      <mesh position-y={0.35} castShadow receiveShadow>
        <cylinderGeometry args={[3.2, 3.4, 0.7, 6]} />
        <meshStandardMaterial color={COLORS.buildingAlt} roughness={0.5} flatShading />
      </mesh>
      <mesh position-y={0.7 + 1.6} castShadow receiveShadow>
        <cylinderGeometry args={[2.3, 2.6, 3.2, 6]} />
        <meshStandardMaterial color={COLORS.building} roughness={0.3} flatShading />
      </mesh>
      {/* scanner band */}
      <mesh position-y={2.6}>
        <cylinderGeometry args={[2.47, 2.47, 0.35, 6, 1, true]} />
        <meshStandardMaterial color={COLORS.glass} emissive={COLORS.failed} emissiveIntensity={0.4} metalness={0.4} roughness={0.2} />
      </mesh>
      <mesh position-y={3.95} castShadow>
        <cylinderGeometry args={[1.5, 2.3, 0.5, 6]} />
        <meshStandardMaterial color={COLORS.building} flatShading />
      </mesh>
      <mesh ref={beacon} position-y={4.9}>
        <octahedronGeometry args={[0.6, 0]} />
        <meshBasicMaterial toneMapped={false} />
      </mesh>
      {Array.from({ length: MAX_MARKERS }, (_, i) => (
        <group
          key={i}
          ref={(g) => (markers.current[i] = g)}
          visible={false}
          onClick={onMarker(i)}
          onPointerOver={(e) => {
            e.stopPropagation();
            useSim.getState().hover('defects');
            const id = ids.current[i];
            if (id !== undefined) useSim.getState().hoverItem({ type: 'defect', id });
            setCursor('pointer');
          }}
          onPointerOut={() => useSim.getState().hoverItem(null)}
        >
          <mesh>
            <tetrahedronGeometry args={[0.32, 0]} />
            <meshBasicMaterial toneMapped={false} />
          </mesh>
        </group>
      ))}
    </District>
  );
}
