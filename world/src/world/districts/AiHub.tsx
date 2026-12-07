import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import { useSim } from '../../sim/store';
import { District } from '../District';
import { COLORS } from '../layout';

export function AiHub() {
  const core = useRef<Mesh>(null);
  const orbit1 = useRef<Group>(null);
  const orbit2 = useRef<Group>(null);

  useFrame(({ clock }, dt) => {
    const s = useSim.getState();
    const active = s.agents.filter((a) => a.status !== 'idle').length / Math.max(1, s.agents.length);
    const k = 0.4 + active * 2.2;
    if (core.current) {
      core.current.rotation.y += dt * k;
      core.current.rotation.x += dt * k * 0.4;
      const sc = 1 + Math.sin(clock.elapsedTime * (2 + active * 6)) * 0.08;
      core.current.scale.setScalar(sc);
      (core.current.material as MeshBasicMaterial).color.set(COLORS.purple).multiplyScalar(1.4 + active * 1.6);
    }
    if (orbit1.current) orbit1.current.rotation.y += dt * (0.3 + active);
    if (orbit2.current) orbit2.current.rotation.y -= dt * (0.2 + active * 0.8);
  });

  return (
    <District id="ai" radius={5.4}>
      <mesh position-y={0.45} castShadow receiveShadow>
        <cylinderGeometry args={[4.2, 4.5, 0.9, 48]} />
        <meshStandardMaterial color={COLORS.building} roughness={0.35} />
      </mesh>
      <mesh position-y={0.92} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[3.5, 3.75, 64]} />
        <meshBasicMaterial color={COLORS.purple} toneMapped={false} />
      </mesh>
      {/* dome */}
      <mesh position-y={0.9} castShadow>
        <sphereGeometry args={[3.1, 48, 24, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshPhysicalMaterial color="#c4b5fd" transmission={0} transparent opacity={0.35} roughness={0.05} metalness={0.2} clearcoat={1} depthWrite={false} />
      </mesh>
      <mesh position-y={0.9}>
        <sphereGeometry args={[3.12, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshBasicMaterial color={COLORS.violet} wireframe transparent opacity={0.18} toneMapped={false} />
      </mesh>
      {/* agent core */}
      <mesh position-y={0.9 + 0.8}>
        <cylinderGeometry args={[0.8, 1.1, 0.5, 6]} />
        <meshStandardMaterial color={COLORS.buildingAlt} />
      </mesh>
      <mesh ref={core} position-y={2.9}>
        <icosahedronGeometry args={[0.85, 0]} />
        <meshBasicMaterial toneMapped={false} wireframe={false} />
      </mesh>
      <group ref={orbit1} position-y={2.9} rotation-x={0.5}>
        <mesh rotation-x={Math.PI / 2}>
          <torusGeometry args={[1.6, 0.035, 8, 64]} />
          <meshBasicMaterial color={COLORS.cyan} toneMapped={false} />
        </mesh>
      </group>
      <group ref={orbit2} position-y={2.9} rotation-x={-0.6} rotation-z={0.4}>
        <mesh rotation-x={Math.PI / 2}>
          <torusGeometry args={[2.1, 0.03, 8, 64]} />
          <meshBasicMaterial color={COLORS.violet} toneMapped={false} />
        </mesh>
      </group>
      {/* antennas */}
      {[0, 1, 2].map((i) => {
        const a = (i / 3) * Math.PI * 2 + 0.6;
        return (
          <group key={i} position={[Math.sin(a) * 3.9, 0.9, Math.cos(a) * 3.9]}>
            <mesh position-y={1.4} castShadow>
              <cylinderGeometry args={[0.06, 0.1, 2.8, 8]} />
              <meshStandardMaterial color={COLORS.buildingAlt} />
            </mesh>
            <mesh position-y={2.9}>
              <sphereGeometry args={[0.14, 12, 12]} />
              <meshBasicMaterial color={COLORS.purple} toneMapped={false} />
            </mesh>
          </group>
        );
      })}
    </District>
  );
}
