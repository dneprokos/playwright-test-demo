import { Html } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import type { Env } from '../../data/types';
import { useSim } from '../../sim/store';
import { District, setCursor } from '../District';
import { COLORS } from '../layout';

function envPosition(i: number, n: number): [number, number, number] {
  const cols = Math.ceil(Math.sqrt(n * 1.6));
  const rows = Math.ceil(n / cols);
  const c = i % cols;
  const r = Math.floor(i / cols);
  const sp = 1.75;
  return [-((cols - 1) * sp) / 2 + c * sp, 0, -((rows - 1) * sp) / 2 + r * sp];
}

function EnvShape({ env }: { env: Env }) {
  switch (env.kind) {
    case 'browser':
      return (
        <>
          <mesh position-y={0.25} castShadow>
            <cylinderGeometry args={[0.6, 0.65, 0.5, 24]} />
            <meshStandardMaterial color={COLORS.building} />
          </mesh>
          <mesh position-y={0.5} castShadow>
            <sphereGeometry args={[0.55, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color={COLORS.glass} metalness={0.4} roughness={0.15} transparent opacity={0.8} />
          </mesh>
        </>
      );
    case 'database':
      return (
        <>
          {[0, 1, 2].map((k) => (
            <mesh key={k} position-y={0.3 + k * 0.5} castShadow>
              <cylinderGeometry args={[0.55, 0.55, 0.42, 24]} />
              <meshStandardMaterial color={k % 2 ? COLORS.buildingAlt : COLORS.building} />
            </mesh>
          ))}
        </>
      );
    case 'container':
      return (
        <>
          {[0, 1].map((k) => (
            <mesh key={k} position={[0, 0.3 + k * 0.6, 0]} rotation-y={k * 0.3} castShadow>
              <boxGeometry args={[1.1, 0.55, 0.6]} />
              <meshStandardMaterial color={k ? COLORS.blue : '#2563eb'} roughness={0.5} />
            </mesh>
          ))}
        </>
      );
    default:
      return (
        <>
          <mesh position-y={0.9} castShadow>
            <boxGeometry args={[0.35, 1.8, 0.35]} />
            <meshStandardMaterial color={COLORS.building} />
          </mesh>
          <mesh position-y={1.4} rotation-x={Math.PI / 2}>
            <torusGeometry args={[0.35, 0.04, 6, 24]} />
            <meshStandardMaterial color={COLORS.buildingAlt} />
          </mesh>
        </>
      );
  }
}

function EnvPod({ index }: { index: number }) {
  const env = useSim((s) => s.envs[index]);
  const n = useSim((s) => s.envs.length);
  const showLabel = useSim((s) => s.selected === 'infra' || (s.hoveredItem?.type === 'env' && s.hoveredItem.id === env.id));
  const light = useRef<Mesh>(null);
  const group = useRef<Group>(null);

  useFrame(({ clock }) => {
    const s = useSim.getState();
    const e = s.envs[index];
    if (!e || !light.current) return;
    const m = light.current.material as MeshBasicMaterial;
    const sel = s.selectedItem?.type === 'env' && s.selectedItem.id === e.id;
    if (e.available) m.color.set(e.kind === 'browser' ? COLORS.cyan : COLORS.blue).multiplyScalar(1.4 + (sel ? 1.5 : 0) + Math.sin(clock.elapsedTime * 2 + index) * 0.3);
    else m.color.set(COLORS.failed).multiplyScalar(Math.sin(clock.elapsedTime * 10) > 0 ? 2.5 : 0.4);
  });

  if (!env) return null;
  const top = env.kind === 'service' ? 2.05 : env.kind === 'database' ? 1.65 : env.kind === 'container' ? 1.3 : 1.25;

  return (
    <group
      ref={group}
      position={envPosition(index, n)}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        useSim.getState().select('infra', { type: 'env', id: env.id });
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        useSim.getState().hover('infra');
        useSim.getState().hoverItem({ type: 'env', id: env.id });
        setCursor('pointer');
      }}
      onPointerOut={() => useSim.getState().hoverItem(null)}
    >
      <EnvShape env={env} />
      <mesh ref={light} position-y={top}>
        <sphereGeometry args={[0.13, 12, 12]} />
        <meshBasicMaterial toneMapped={false} />
      </mesh>
      {showLabel && (
        <Html position={[0, top + 0.5, 0]} center zIndexRange={[25, 0]} style={{ pointerEvents: 'none' }}>
          <div className={`stage-label ${env.available ? '' : 'down'}`}>{env.name}</div>
        </Html>
      )}
    </group>
  );
}

export function InfrastructureZone() {
  const n = useSim((s) => s.envs.length);
  const cols = Math.ceil(Math.sqrt(n * 1.6));
  const rows = Math.ceil(n / cols);
  return (
    <District id="infra" radius={Math.max(4.5, Math.hypot(cols, rows) * 0.95)}>
      <mesh position-y={0.1} receiveShadow>
        <boxGeometry args={[cols * 1.75 + 0.6, 0.2, rows * 1.75 + 0.6]} />
        <meshStandardMaterial color={COLORS.buildingAlt} roughness={0.6} />
      </mesh>
      <group position-y={0.2}>
        {Array.from({ length: n }, (_, i) => (
          <EnvPod key={i} index={i} />
        ))}
      </group>
    </District>
  );
}
