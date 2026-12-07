import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, Object3D, type Group, type InstancedMesh, type Mesh, type MeshBasicMaterial } from 'three';
import { passRateOf, useSim } from '../../sim/store';
import { District } from '../District';
import { COLORS } from '../layout';

const BARS = 24;
const DECK_Y = 13;
const failColor = new Color(COLORS.failed);
const warnColor = new Color(COLORS.flaky);
const okColor = new Color(COLORS.passed);

/** Map pass-rate to a red→amber→cyan colour. */
export function rateColor(rate: number, out: Color) {
  if (rate >= 0.95) return out.copy(okColor);
  if (rate >= 0.8) return out.copy(warnColor).lerp(okColor, (rate - 0.8) / 0.15);
  return out.copy(failColor).lerp(warnColor, Math.max(0, (rate - 0.5) / 0.3));
}

export function ReportingTower() {
  const bars = useRef<InstancedMesh>(null);
  const ring = useRef<Group>(null);
  const orb = useRef<Mesh>(null);
  const tmp = useMemo(() => new Object3D(), []);
  const col = useMemo(() => new Color(), []);
  const flakyCount = useSim((s) => s.tests.filter((t) => t.recent.slice(-6).includes('flaky')).length);

  useFrame(({ clock }, dt) => {
    const s = useSim.getState();
    const hist = s.history.slice(-BARS);
    const m = bars.current;
    if (m) {
      for (let i = 0; i < BARS; i++) {
        const p = hist[i];
        const a = (i / BARS) * Math.PI * 2;
        const h = p ? 0.2 + p.passRate * 2.6 : 0.05;
        tmp.position.set(Math.sin(a) * 2.7, h / 2, Math.cos(a) * 2.7);
        tmp.rotation.set(0, a, 0);
        tmp.scale.set(1, h, 1);
        tmp.updateMatrix();
        m.setMatrixAt(i, tmp.matrix);
        if (p) rateColor(p.passRate, col).multiplyScalar(p.source === 'live' ? 1.8 : 0.9);
        else col.set(COLORS.never);
        m.setColorAt(i, col);
      }
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    if (ring.current) ring.current.rotation.y += dt * 0.15;
    if (orb.current) {
      const pr = passRateOf(s.tests);
      const any = s.tests.some((t) => t.lastStatus !== 'never');
      rateColor(any ? pr : 1, (orb.current.material as MeshBasicMaterial).color).multiplyScalar(1.6 + Math.sin(clock.elapsedTime * 2) * 0.4);
      orb.current.position.y = DECK_Y + 4.4 + Math.sin(clock.elapsedTime) * 0.15;
    }
  });

  return (
    <District id="reporting" radius={4.6}>
      <mesh position-y={0.4} castShadow receiveShadow>
        <cylinderGeometry args={[3, 3.3, 0.8, 32]} />
        <meshStandardMaterial color={COLORS.buildingAlt} roughness={0.5} />
      </mesh>
      {/* tapered shaft */}
      <mesh position-y={0.8 + DECK_Y / 2 - 0.4} castShadow receiveShadow>
        <cylinderGeometry args={[0.85, 1.7, DECK_Y - 0.8, 24]} />
        <meshStandardMaterial color={COLORS.building} roughness={0.3} metalness={0.15} />
      </mesh>
      {/* glowing stability rings; flaky tests dim the upper rings */}
      {Array.from({ length: 6 }, (_, i) => {
        const y = 2.2 + i * 1.8;
        const r = 1.7 - ((y - 0.8) / (DECK_Y - 0.8)) * 0.85 + 0.12;
        const warn = i >= 6 - Math.min(6, flakyCount);
        return (
          <mesh key={i} position-y={y} rotation-x={Math.PI / 2}>
            <torusGeometry args={[r, 0.05, 8, 40]} />
            <meshBasicMaterial color={warn ? COLORS.flaky : COLORS.violet} toneMapped={false} />
          </mesh>
        );
      })}
      {/* observation deck */}
      <mesh position-y={DECK_Y} castShadow receiveShadow>
        <cylinderGeometry args={[3.2, 2.2, 0.7, 40]} />
        <meshStandardMaterial color={COLORS.building} roughness={0.3} />
      </mesh>
      <mesh position-y={DECK_Y + 0.9}>
        <cylinderGeometry args={[1.6, 1.6, 1.2, 32, 1, true]} />
        <meshStandardMaterial color={COLORS.glass} emissive={COLORS.purple} emissiveIntensity={0.5} transparent opacity={0.55} />
      </mesh>
      <mesh position-y={DECK_Y + 1.6}>
        <cylinderGeometry args={[1.9, 1.7, 0.2, 32]} />
        <meshStandardMaterial color={COLORS.building} />
      </mesh>
      {/* execution-history ring chart */}
      <group ref={ring} position-y={DECK_Y + 0.35}>
        <instancedMesh ref={bars} args={[undefined, undefined, BARS]}>
          <boxGeometry args={[0.32, 1, 0.12]} />
          <meshBasicMaterial toneMapped={false} />
        </instancedMesh>
      </group>
      <mesh ref={orb} position-y={DECK_Y + 4.4}>
        <icosahedronGeometry args={[0.55, 2]} />
        <meshBasicMaterial toneMapped={false} />
      </mesh>
      <mesh position-y={DECK_Y + 2.6}>
        <cylinderGeometry args={[0.05, 0.05, 2, 6]} />
        <meshStandardMaterial color={COLORS.buildingAlt} />
      </mesh>
    </District>
  );
}
