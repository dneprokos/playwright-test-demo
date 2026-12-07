import { RoundedBox } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group, Mesh, MeshBasicMaterial } from 'three';
import { coverageOf, healthOf, throughputPerMin, useSim } from '../../sim/store';
import { District } from '../District';
import { COLORS } from '../layout';

function GlassStrips({ w, h, y, count = 4 }: { w: number; h: number; y: number; count?: number }) {
  const strips = [];
  for (let face = 0; face < 4; face++) {
    for (let i = 0; i < count; i++) {
      const off = -w / 2 + (w / count) * (i + 0.5);
      const rot = (face * Math.PI) / 2;
      const d = w / 2 + 0.02;
      const x = [off, d, -off, -d][face];
      const z = [d, -off, -d, off][face];
      strips.push(
        <mesh key={`${face}-${i}`} position={[x, y, z]} rotation-y={rot}>
          <planeGeometry args={[w / count / 2.2, h * 0.86]} />
          <meshStandardMaterial color={COLORS.glass} emissive={COLORS.cyan} emissiveIntensity={0.35} metalness={0.6} roughness={0.15} />
        </mesh>,
      );
    }
  }
  return <>{strips}</>;
}

export function Headquarters() {
  const coverage = useSim((s) => Math.round(coverageOf(s.coveredPages).ratio * 100) / 100);
  const health = useSim((s) => healthOf(s));
  const lastStatus = useSim((s) => [...s.runs].reverse().find((r) => r.finishedAt !== null)?.status ?? 'none');
  const globe = useRef<Group>(null);
  const activityRing = useRef<Mesh>(null);
  const beacon = useRef<Mesh>(null);

  useFrame(({ clock }, dt) => {
    const s = useSim.getState();
    const tpm = throughputPerMin(s.executionStamps, s.time);
    if (globe.current) {
      globe.current.rotation.y += dt * (0.25 + tpm / 60);
      globe.current.position.y = 10.2 + Math.sin(clock.elapsedTime * 1.2) * 0.12;
    }
    if (activityRing.current) activityRing.current.rotation.z -= dt * (0.2 + tpm / 40);
    if (beacon.current) {
      const m = beacon.current.material as MeshBasicMaterial;
      m.color.set(health >= 80 ? COLORS.passed : health >= 60 ? COLORS.flaky : COLORS.failed).multiplyScalar(1.5 + Math.sin(clock.elapsedTime * 3) * 0.5);
    }
  });

  const healthColor = health >= 80 ? COLORS.passed : health >= 60 ? COLORS.flaky : COLORS.failed;
  const covArc = Math.max(0.001, coverage * Math.PI * 2);

  return (
    <District id="hq" radius={6.2}>
      <RoundedBox args={[8, 0.8, 8]} radius={0.2} position-y={0.4} castShadow receiveShadow>
        <meshStandardMaterial color={COLORS.buildingAlt} roughness={0.5} />
      </RoundedBox>
      {/* coverage ring around the podium */}
      <group position-y={0.83} rotation-x={-Math.PI / 2}>
        <mesh>
          <ringGeometry args={[4.6, 5.0, 96]} />
          <meshBasicMaterial color="#1e293b" />
        </mesh>
        <mesh position-z={0.01} key={covArc.toFixed(2)}>
          <ringGeometry args={[4.6, 5.0, 96, 1, Math.PI / 2, covArc]} />
          <meshBasicMaterial color={COLORS.cyan} toneMapped={false} />
        </mesh>
      </group>
      <RoundedBox args={[5.2, 4.2, 5.2]} radius={0.18} position-y={0.8 + 2.1} castShadow receiveShadow>
        <meshStandardMaterial color={COLORS.building} roughness={0.3} metalness={0.15} />
      </RoundedBox>
      <GlassStrips w={5.2} h={4.2} y={2.9} count={5} />
      <RoundedBox args={[3.8, 2.8, 3.8]} radius={0.15} position-y={5 + 1.4} castShadow receiveShadow>
        <meshStandardMaterial color={COLORS.building} roughness={0.3} metalness={0.15} />
      </RoundedBox>
      <GlassStrips w={3.8} h={2.8} y={6.4} count={4} />
      <mesh position-y={7.8 + 0.8} castShadow>
        <cylinderGeometry args={[1.2, 1.5, 1.6, 32]} />
        <meshStandardMaterial color={COLORS.building} roughness={0.3} />
      </mesh>
      {/* last-execution status band */}
      <mesh position-y={8.2}>
        <torusGeometry args={[1.45, 0.06, 8, 48]} />
        <meshBasicMaterial color={lastStatus === 'success' ? COLORS.passed : lastStatus === 'failed' ? COLORS.failed : COLORS.violet} toneMapped={false} />
      </mesh>
      {/* activity ring */}
      <mesh ref={activityRing} position-y={9.45} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.7, 1.85, 64, 1, 0, Math.PI * 1.4]} />
        <meshBasicMaterial color={COLORS.violet} toneMapped={false} transparent opacity={0.9} />
      </mesh>
      {/* holographic framework globe */}
      <group ref={globe} position-y={10.2}>
        <mesh>
          <icosahedronGeometry args={[1.05, 1]} />
          <meshBasicMaterial color={COLORS.cyan} wireframe toneMapped={false} />
        </mesh>
        <mesh>
          <sphereGeometry args={[0.7, 24, 24]} />
          <meshStandardMaterial color={COLORS.blue} emissive={COLORS.purple} emissiveIntensity={0.8} transparent opacity={0.75} />
        </mesh>
      </group>
      <mesh ref={beacon} position={[0, 11.6, 0]}>
        <sphereGeometry args={[0.16, 16, 16]} />
        <meshBasicMaterial color={healthColor} toneMapped={false} />
      </mesh>
    </District>
  );
}
