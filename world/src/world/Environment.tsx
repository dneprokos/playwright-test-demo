import { RoundedBox } from '@react-three/drei';
import { useMemo } from 'react';
import { DISTRICTS, ROADS, COLORS } from './layout';
import { hash01 } from '../data/inventory';

/** Base platform, roads with lane markings, and low-poly decor. */
export function Ground() {
  return (
    <group>
      <RoundedBox args={[84, 2, 66]} radius={1.2} smoothness={4} position={[-2, -1.01, 1]} receiveShadow>
        <meshStandardMaterial color={COLORS.ground} roughness={0.9} metalness={0.05} />
      </RoundedBox>
      {/* subtle edge glow */}
      <mesh position={[-2, -0.6, 1]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[86, 68]} />
        <meshBasicMaterial color={COLORS.blue} transparent opacity={0.06} />
      </mesh>
      <gridHelper args={[84, 42, '#26306a', '#1b2350']} position={[-2, 0.006, 1]} />
      <Roads />
      <Decor />
    </group>
  );
}

function Roads() {
  const segments = useMemo(
    () =>
      ROADS.map(([a, b]) => {
        const pa = DISTRICTS[a].position;
        const pb = DISTRICTS[b].position;
        const dx = pb[0] - pa[0];
        const dz = pb[2] - pa[2];
        const len = Math.hypot(dx, dz);
        return { key: `${a}-${b}`, x: (pa[0] + pb[0]) / 2, z: (pa[2] + pb[2]) / 2, len, rot: -Math.atan2(dz, dx) };
      }),
    [],
  );
  return (
    <group>
      {segments.map((s) => (
        <group key={s.key} position={[s.x, 0.012, s.z]} rotation-y={s.rot}>
          <mesh rotation-x={-Math.PI / 2} receiveShadow>
            <planeGeometry args={[s.len, 1.7]} />
            <meshStandardMaterial color={COLORS.road} roughness={0.7} />
          </mesh>
          {Array.from({ length: Math.floor(s.len / 1.4) }, (_, i) => (
            <mesh key={i} rotation-x={-Math.PI / 2} position={[-s.len / 2 + 0.7 + i * 1.4, 0.004, 0]}>
              <planeGeometry args={[0.6, 0.07]} />
              <meshBasicMaterial color="#3b4a8a" />
            </mesh>
          ))}
          {[-0.86, 0.86].map((z) => (
            <mesh key={z} rotation-x={-Math.PI / 2} position={[0, 0.003, z]}>
              <planeGeometry args={[s.len, 0.05]} />
              <meshBasicMaterial color={COLORS.blue} transparent opacity={0.35} toneMapped={false} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

/** Trees and lamps placed deterministically away from districts and roads. */
function Decor() {
  const items = useMemo(() => {
    const out: { x: number; z: number; s: number; kind: 'tree' | 'lamp' }[] = [];
    const clear = (x: number, z: number) =>
      Object.values(DISTRICTS).every((d) => Math.hypot(d.position[0] - x, d.position[2] - z) > 8.5) &&
      ROADS.every(([a, b]) => {
        const pa = DISTRICTS[a].position;
        const pb = DISTRICTS[b].position;
        const vx = pb[0] - pa[0];
        const vz = pb[2] - pa[2];
        const t = Math.max(0, Math.min(1, ((x - pa[0]) * vx + (z - pa[2]) * vz) / (vx * vx + vz * vz)));
        return Math.hypot(pa[0] + vx * t - x, pa[2] + vz * t - z) > 1.8;
      });
    for (let i = 0; i < 260 && out.length < 38; i++) {
      const x = -42 + hash01(`x${i}`) * 80;
      const z = -29 + hash01(`z${i}`) * 60;
      if (clear(x, z)) out.push({ x, z, s: 0.45 + hash01(`s${i}`) * 0.45, kind: hash01(`k${i}`) > 0.82 ? 'lamp' : 'tree' });
    }
    return out;
  }, []);
  return (
    <group>
      {items.map((it, i) =>
        it.kind === 'tree' ? (
          <group key={i} position={[it.x, 0, it.z]} scale={it.s}>
            <mesh position-y={0.35} castShadow>
              <cylinderGeometry args={[0.08, 0.12, 0.7, 6]} />
              <meshStandardMaterial color="#334155" />
            </mesh>
            <mesh position-y={1.2} castShadow>
              <coneGeometry args={[0.55, 1.4, 6]} />
              <meshStandardMaterial color={i % 3 ? '#4338ca' : '#0e7490'} roughness={0.7} flatShading />
            </mesh>
          </group>
        ) : (
          <group key={i} position={[it.x, 0, it.z]}>
            <mesh position-y={0.9}>
              <cylinderGeometry args={[0.04, 0.05, 1.8, 6]} />
              <meshStandardMaterial color="#94a3b8" />
            </mesh>
            <mesh position-y={1.85}>
              <sphereGeometry args={[0.12, 10, 10]} />
              <meshBasicMaterial color="#e0f2fe" toneMapped={false} />
            </mesh>
          </group>
        ),
      )}
    </group>
  );
}
