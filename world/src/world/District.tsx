import { Html } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef, type ReactNode } from 'react';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import type { DistrictId } from '../data/types';
import { useSim } from '../sim/store';
import { DistrictTooltip } from '../ui/DistrictTooltip';
import { COLORS, DISTRICTS } from './layout';

export const setCursor = (c: string) => {
  document.body.style.cursor = c;
};

/**
 * Interaction shell for a district: hover lift + glow ring, label, tooltip, click-to-focus.
 * Children are rendered in district-local coordinates.
 */
export function District({ id, radius = 5, children }: { id: DistrictId; radius?: number; children: ReactNode }) {
  const meta = DISTRICTS[id];
  const isHovered = useSim((s) => s.hovered === id);
  const isSelected = useSim((s) => s.selected === id);
  const hoverItemActive = useSim((s) => s.hoveredItem !== null);
  const inner = useRef<Group>(null);
  const ring = useRef<Mesh>(null);

  useFrame((_, dt) => {
    const k = 1 - Math.exp(-dt * 10);
    if (inner.current) {
      const ty = isHovered || isSelected ? 0.25 : 0;
      inner.current.position.y += (ty - inner.current.position.y) * k;
    }
    if (ring.current) {
      const m = ring.current.material as MeshBasicMaterial;
      const target = isSelected ? 0.9 : isHovered ? 0.6 : 0.18;
      m.opacity += (target - m.opacity) * k;
      ring.current.rotation.z += dt * (isSelected ? 0.6 : 0.15);
    }
  });

  const onOver = (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    useSim.getState().hover(id);
    setCursor('pointer');
  };
  const onOut = () => {
    if (useSim.getState().hovered === id) useSim.getState().hover(null);
    setCursor('auto');
  };
  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const s = useSim.getState();
    s.select(id, s.selected === id ? s.selectedItem : null);
  };

  return (
    <group position={meta.position}>
      {/* plaza */}
      <mesh rotation-x={-Math.PI / 2} position-y={0.03} receiveShadow onPointerOver={onOver} onPointerOut={onOut} onClick={onClick}>
        <circleGeometry args={[radius, 48]} />
        <meshStandardMaterial color={COLORS.plaza} roughness={0.85} metalness={0.1} />
      </mesh>
      <mesh ref={ring} rotation-x={-Math.PI / 2} position-y={0.05}>
        <ringGeometry args={[radius - 0.18, radius, 64, 1, 0, Math.PI * 1.75]} />
        <meshBasicMaterial color={meta.accent} transparent opacity={0.18} toneMapped={false} />
      </mesh>
      <group ref={inner} onPointerOver={onOver} onPointerOut={onOut} onClick={onClick}>
        {children}
      </group>
      <Html position={[0, meta.top + 1.2, 0]} center zIndexRange={[20, 0]} style={{ pointerEvents: 'none' }}>
        <div className={`world-label ${isHovered || isSelected ? 'active' : ''}`} style={{ ['--accent' as string]: meta.accent }}>
          <span className="dot" />
          {meta.name}
        </div>
      </Html>
      {isHovered && !isSelected && !hoverItemActive && (
        <Html position={[0, meta.top + 2.6, 0]} center zIndexRange={[30, 0]} style={{ pointerEvents: 'none' }}>
          <DistrictTooltip id={id} />
        </Html>
      )}
    </group>
  );
}
