import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, TubeGeometry, type Mesh, type MeshBasicMaterial } from 'three';
import type { Category } from '../data/types';
import { simNow } from '../sim/clock';
import { useSim, type SimState } from '../sim/store';
import { arcBetween } from './curves';
import { CONNECTIONS, COLORS, type Connection } from './layout';

const PARTICLES = 5;

/** How busy a connection is right now (0..1), derived from live simulation state. */
function activity(c: Connection, s: SimState): number {
  const busyCat = (cat: string) => s.workers.filter((w) => w.status === 'busy' && s.tests.find((t) => t.id === w.testId)?.category === cat).length;
  switch (c.id) {
    case 'cicd-exec':
      return s.runs.some((r) => r.status === 'running') ? (s.queue.length ? 1 : 0.5) : 0.1;
    case 'infra-exec':
      return s.workers.some((w) => w.status === 'busy') ? 0.9 : 0.15;
    case 'exec-defects':
      return s.defects.some((d) => d.status === 'new') ? 1 : 0.1;
    case 'defects-ai':
      return s.agents.some((a) => a.phase === 'investigate' || a.phase === 'fix') ? 1 : 0.1;
    case 'ai-hq':
      return s.agents.some((a) => a.phase === 'generate') ? 1 : 0.15;
    case 'reporting-hq':
    case 'cicd-hq':
      return 0.3;
    default: {
      const cat = c.id.startsWith('exec-') ? c.to : c.from;
      return Math.min(1, busyCat(cat as Category) / 2 + 0.08);
    }
  }
}

function Conduit({ c }: { c: Connection }) {
  const curve = arcBetween(c.from, c.to, c.lift);
  const geo = useMemo(() => new TubeGeometry(curve, 48, 0.05, 6, false), [curve]);
  const tube = useRef<Mesh>(null);
  const dots = useRef<(Mesh | null)[]>([]);
  const phase = useRef(Math.random());
  const level = useRef(0.2);
  const base = useMemo(() => new Color(c.color), [c.color]);

  useFrame((_, dt) => {
    const s = useSim.getState();
    const target = activity(c, s);
    level.current += (target - level.current) * (1 - Math.exp(-dt * 3));
    const alarm = c.id === 'infra-exec' && s.envs.some((e) => !e.available);
    const speed = s.paused ? 0 : s.speed;
    phase.current = (phase.current + dt * speed * (0.08 + level.current * 0.35)) % 1;
    if (tube.current) {
      const m = tube.current.material as MeshBasicMaterial;
      m.color.copy(alarm ? new Color(COLORS.failed) : base).multiplyScalar(0.6 + level.current * 1.4);
      m.opacity = 0.25 + level.current * 0.45;
    }
    dots.current.forEach((d, i) => {
      if (!d) return;
      const t = (phase.current + i / PARTICLES) % 1;
      curve.getPointAt(t, d.position);
      d.scale.setScalar(0.5 + level.current * 0.9);
      (d.material as MeshBasicMaterial).color.copy(alarm ? new Color(COLORS.failed) : base).multiplyScalar(1 + level.current * 2);
    });
  });

  return (
    <group>
      <mesh ref={tube} geometry={geo}>
        <meshBasicMaterial transparent toneMapped={false} depthWrite={false} />
      </mesh>
      {Array.from({ length: PARTICLES }, (_, i) => (
        <mesh key={i} ref={(m) => (dots.current[i] = m)}>
          <sphereGeometry args={[0.1, 8, 8]} />
          <meshBasicMaterial toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

const PULSE_POOL = 48;
const PULSE_LIFE = 1.4;

/** Event pulses: one bright packet per real simulation event (dispatch, result, failure, …). */
function Pulses() {
  const meshes = useRef<(Mesh | null)[]>([]);
  useFrame(() => {
    const s = useSim.getState();
    const now = simNow();
    const live = s.pulses.filter((p) => now - p.born < PULSE_LIFE).slice(-PULSE_POOL);
    meshes.current.forEach((m, i) => {
      if (!m) return;
      const p = live[i];
      if (!p) {
        m.visible = false;
        return;
      }
      const t = Math.max(0, Math.min(1, (now - p.born) / PULSE_LIFE));
      const conn = CONNECTIONS.find((c) => c.from === p.from && c.to === p.to);
      const rev = !conn && CONNECTIONS.find((c) => c.from === p.to && c.to === p.from);
      const curve = conn ? arcBetween(conn.from, conn.to, conn.lift) : rev ? arcBetween(rev.from, rev.to, rev.lift) : arcBetween(p.from, p.to, 6);
      const ease = t * t * (3 - 2 * t);
      curve.getPointAt(rev ? 1 - ease : ease, m.position);
      m.visible = true;
      const fade = t < 0.1 ? t / 0.1 : t > 0.85 ? (1 - t) / 0.15 : 1;
      m.scale.setScalar(Math.max(0.01, p.size * 0.28 * fade));
      (m.material as MeshBasicMaterial).color.set(p.color).multiplyScalar(3);
    });
  });
  return (
    <group>
      {Array.from({ length: PULSE_POOL }, (_, i) => (
        <mesh key={i} ref={(m) => (meshes.current[i] = m)} visible={false}>
          <icosahedronGeometry args={[1, 1]} />
          <meshBasicMaterial toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

export function Flows() {
  return (
    <group>
      {CONNECTIONS.map((c) => (
        <Conduit key={c.id} c={c} />
      ))}
      <Pulses />
    </group>
  );
}
