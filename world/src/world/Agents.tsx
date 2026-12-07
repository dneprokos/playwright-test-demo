import { Html, Trail } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Vector3, type Group, type Mesh } from 'three';
import { simNow } from '../sim/clock';
import { useSim } from '../sim/store';
import { setCursor } from './District';
import { DISTRICTS } from './layout';

const tmpA = new Vector3();
const tmpB = new Vector3();

function Agent({ index }: { index: number }) {
  const agent = useSim((s) => s.agents[index]);
  const showLabel = useSim(
    (s) =>
      (s.selectedItem?.type === 'agent' && s.selectedItem.id === s.agents[index].id) ||
      (s.hoveredItem?.type === 'agent' && s.hoveredItem.id === s.agents[index].id) ||
      s.selected === 'ai',
  );
  const group = useRef<Group>(null);
  const body = useRef<Mesh>(null);
  const target = useMemo(() => new Vector3(), []);
  const seed = index * 1.7;

  useFrame(({ clock }, dt) => {
    const s = useSim.getState();
    const a = s.agents[index];
    if (!a || !group.current) return;
    const now = simNow();
    const t = clock.elapsedTime;
    if (a.status === 'travelling') {
      const from = DISTRICTS[a.from].position;
      const to = DISTRICTS[a.to].position;
      const p = Math.min(1, a.travel + (now - s.time) / a.travelTime);
      const e = p * p * (3 - 2 * p);
      tmpA.set(from[0], 0, from[2]);
      tmpB.set(to[0], 0, to[2]);
      target.lerpVectors(tmpA, tmpB, e);
      const h0 = DISTRICTS[a.from].top * 0.7;
      const h1 = DISTRICTS[a.to].top * 0.7;
      target.y = h0 + (h1 - h0) * e + Math.sin(Math.PI * e) * 5;
    } else {
      const d = DISTRICTS[a.location];
      const working = a.status === 'working';
      const r = working ? 3.2 : 2.4 + (index % 3) * 0.5;
      const ang = t * (working ? 1.6 : 0.5) + seed;
      target.set(d.position[0] + Math.sin(ang) * r, (working ? d.top * 0.75 : 4.6 + (index % 2) * 0.8) + Math.sin(t * 2 + seed) * 0.25, d.position[2] + Math.cos(ang) * r);
    }
    group.current.position.lerp(target, 1 - Math.exp(-dt * 8));
    if (body.current) {
      body.current.rotation.y += dt * (a.status === 'working' ? 6 : 2);
      body.current.rotation.x = Math.sin(t * 3 + seed) * 0.3;
    }
  });

  const onClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    useSim.getState().select('ai', { type: 'agent', id: agent.id });
  };

  return (
    <group
      ref={group}
      position={[DISTRICTS.ai.position[0], 5, DISTRICTS.ai.position[2]]}
      onClick={onClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        useSim.getState().hoverItem({ type: 'agent', id: agent.id });
        setCursor('pointer');
      }}
      onPointerOut={() => {
        useSim.getState().hoverItem(null);
        setCursor('auto');
      }}
    >
      <Trail width={0.7} length={2.5} color={agent.color} attenuation={(w) => w * w * w} decay={2}>
        <mesh ref={body}>
          <octahedronGeometry args={[0.32, 0]} />
          <meshBasicMaterial color={agent.color} toneMapped={false} />
        </mesh>
      </Trail>
      <mesh rotation-x={Math.PI / 2}>
        <torusGeometry args={[0.5, 0.03, 6, 24]} />
        <meshBasicMaterial color={agent.color} toneMapped={false} transparent opacity={0.7} />
      </mesh>
      {/* hit area */}
      <mesh visible={false}>
        <sphereGeometry args={[0.8, 8, 8]} />
      </mesh>
      {showLabel && (
        <Html position={[0, 0.9, 0]} center zIndexRange={[35, 0]} style={{ pointerEvents: 'none' }}>
          <div className="agent-label" style={{ ['--accent' as string]: agent.color }}>
            <b>{agent.name}</b> <span>{agent.role}</span>
            {agent.task && <div className="agent-task">{agent.task}</div>}
          </div>
        </Html>
      )}
    </group>
  );
}

export function Agents() {
  const n = useSim((s) => s.agents.length);
  return (
    <group>
      {Array.from({ length: n }, (_, i) => (
        <Agent key={i} index={i} />
      ))}
    </group>
  );
}
