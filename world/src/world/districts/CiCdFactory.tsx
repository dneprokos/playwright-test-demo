import { Html, RoundedBox } from '@react-three/drei';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, Object3D, type Group, type InstancedMesh, type Mesh, type MeshBasicMaterial } from 'three';
import { pipelineStages, testStageIndex } from '../../data/inventory';
import { simNow } from '../../sim/clock';
import { useSim } from '../../sim/store';
import { District, setCursor } from '../District';
import { COLORS } from '../layout';

const BELT_LEN = 13;
const BELT_Z = 3.4;
const SLATS = 40;
const MAX_JOBS = 6;
const stageX = (i: number) => -BELT_LEN / 2 + 0.9 + (i * (BELT_LEN - 1.8)) / Math.max(1, pipelineStages.length - 1);

export function CiCdFactory() {
  const slats = useRef<InstancedMesh>(null);
  const stations = useRef<(Mesh | null)[]>([]);
  const jobs = useRef<(Group | null)[]>([]);
  const queued = useRef<(Mesh | null)[]>([]);
  const chimneys = useRef<(Mesh | null)[]>([]);
  const tmp = useMemo(() => new Object3D(), []);
  const col = useMemo(() => new Color(), []);
  const isHovered = useSim((s) => s.hovered === 'cicd' || s.selected === 'cicd');

  useFrame(({ clock }) => {
    const s = useSim.getState();
    const now = simNow();
    const running = s.runs.filter((r) => r.status === 'running');
    const active = running.length > 0;
    const speed = s.paused ? 0 : s.speed;

    // moving belt slats
    if (slats.current) {
      const shift = active ? (clock.elapsedTime * 0.8 * speed) % (BELT_LEN / SLATS) : 0;
      for (let i = 0; i < SLATS; i++) {
        tmp.position.set(-BELT_LEN / 2 + (i * BELT_LEN) / SLATS + shift, 0.98, BELT_Z);
        tmp.updateMatrix();
        slats.current.setMatrixAt(i, tmp.matrix);
      }
      slats.current.instanceMatrix.needsUpdate = true;
    }

    // stage stations: state of the most relevant run
    const focus = running[0] ?? [...s.runs].reverse().find((r) => r.finishedAt !== null);
    stations.current.forEach((m, i) => {
      if (!m) return;
      const mat = m.material as MeshBasicMaterial;
      if (!focus) col.set(COLORS.idle);
      else if (focus.failedStage === i) col.set(COLORS.failed).multiplyScalar(2);
      else if (focus.status === 'running' && focus.stage === i) col.set('#ffffff').multiplyScalar(1.5 + Math.sin(clock.elapsedTime * 8));
      else if (i < focus.stage || focus.status === 'success') col.set(COLORS.cyan).multiplyScalar(1.4);
      else if (focus.status === 'failed' && i === focus.stage) col.set(COLORS.failed).multiplyScalar(2);
      else col.set(COLORS.idle);
      mat.color.copy(col);
    });

    // job packets riding the belt
    for (let j = 0; j < MAX_JOBS; j++) {
      const g = jobs.current[j];
      if (!g) continue;
      const r = running[j];
      if (!r) {
        g.visible = false;
        continue;
      }
      g.visible = true;
      let frac: number;
      if (r.stage === testStageIndex) {
        frac = r.total ? r.executed / r.total : 0;
      } else {
        const dur = r.stageDurations[r.stage] || 1;
        frac = Math.min(1, (r.stageElapsed + (now - s.time)) / dur);
      }
      const x0 = stageX(r.stage);
      const x1 = stageX(Math.min(pipelineStages.length - 1, r.stage + 1));
      const targetX = r.stage >= pipelineStages.length - 1 ? x0 + frac * 0.8 : x0 + (x1 - x0) * frac;
      g.position.x += (targetX - g.position.x) * 0.15;
      g.position.y = 1.45 + Math.sin(clock.elapsedTime * 4 + j) * 0.05;
      g.rotation.y += 0.02;
      const mesh = g.children[0] as Mesh;
      (mesh.material as MeshBasicMaterial).color.set(r.failed > 0 ? COLORS.failed : COLORS.cyan).multiplyScalar(1.8);
    }

    // queued jobs stacked at the intake
    const q = s.runs.filter((r) => r.status === 'queued').length;
    queued.current.forEach((m, i) => {
      if (m) m.visible = i < q;
    });

    chimneys.current.forEach((m, i) => {
      if (!m) return;
      const mat = m.material as MeshBasicMaterial;
      mat.color.set(active ? COLORS.blue : COLORS.idle).multiplyScalar(active ? 1.5 + Math.sin(clock.elapsedTime * 5 + i) * 0.8 : 1);
    });
  });

  const onRunClick = (j: number) => (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const r = useSim.getState().runs.filter((x) => x.status === 'running')[j];
    if (r) useSim.getState().select('cicd', { type: 'run', id: r.id });
  };

  return (
    <District id="cicd" radius={8}>
      {/* main hall */}
      <RoundedBox args={[12, 3, 5]} radius={0.15} position={[0, 1.5, -0.6]} castShadow receiveShadow>
        <meshStandardMaterial color={COLORS.building} roughness={0.35} metalness={0.1} />
      </RoundedBox>
      {/* saw-tooth roof */}
      {Array.from({ length: 5 }, (_, i) => (
        <mesh key={i} position={[-4.8 + i * 2.4, 3.45, -0.6]} rotation={[0, 0, Math.PI / 4]} castShadow>
          <boxGeometry args={[0.9, 0.9, 4.6]} />
          <meshStandardMaterial color={i % 2 ? COLORS.buildingAlt : COLORS.building} roughness={0.4} />
        </mesh>
      ))}
      {/* glazing band */}
      <mesh position={[0, 1.8, 1.92]}>
        <planeGeometry args={[11, 1.1]} />
        <meshStandardMaterial color={COLORS.glass} emissive={COLORS.blue} emissiveIntensity={0.5} metalness={0.5} roughness={0.2} />
      </mesh>
      {/* chimneys = build activity */}
      {[-4.5, -3.2].map((x, i) => (
        <group key={x} position={[x, 0, -2.2]}>
          <mesh position-y={3.2} castShadow>
            <cylinderGeometry args={[0.35, 0.45, 3.4, 16]} />
            <meshStandardMaterial color={COLORS.buildingAlt} />
          </mesh>
          <mesh position-y={4.95} ref={(m) => (chimneys.current[i] = m)}>
            <torusGeometry args={[0.36, 0.07, 8, 24]} />
            <meshBasicMaterial toneMapped={false} />
          </mesh>
        </group>
      ))}
      {/* conveyor */}
      <mesh position={[0, 0.6, BELT_Z]} castShadow receiveShadow>
        <boxGeometry args={[BELT_LEN + 0.4, 0.7, 1.5]} />
        <meshStandardMaterial color="#1e293b" roughness={0.6} metalness={0.4} />
      </mesh>
      <instancedMesh ref={slats} args={[undefined, undefined, SLATS]}>
        <boxGeometry args={[0.16, 0.06, 1.2]} />
        <meshStandardMaterial color="#475569" metalness={0.5} roughness={0.4} />
      </instancedMesh>
      {pipelineStages.map((name, i) => (
        <group key={i} position={[stageX(i), 0, BELT_Z]}>
          {[-0.85, 0.85].map((z) => (
            <mesh key={z} position={[0, 1.4, z]} castShadow>
              <boxGeometry args={[0.12, 1.6, 0.12]} />
              <meshStandardMaterial color={COLORS.buildingAlt} />
            </mesh>
          ))}
          <mesh position-y={2.25} castShadow>
            <boxGeometry args={[0.5, 0.2, 1.9]} />
            <meshStandardMaterial color={COLORS.building} />
          </mesh>
          <mesh position={[0, 2.25, 0.96]} ref={(m) => (stations.current[i] = m)}>
            <planeGeometry args={[0.4, 0.14]} />
            <meshBasicMaterial toneMapped={false} />
          </mesh>
          {isHovered && (
            <Html position={[0, 2.75, 0.9]} center zIndexRange={[25, 0]} style={{ pointerEvents: 'none' }}>
              <div className="stage-label">
                {i + 1}. {name}
              </div>
            </Html>
          )}
        </group>
      ))}
      {Array.from({ length: MAX_JOBS }, (_, j) => (
        <group
          key={j}
          ref={(g) => (jobs.current[j] = g)}
          position={[stageX(0), 1.45, BELT_Z]}
          visible={false}
          onClick={onRunClick(j)}
          onPointerOver={() => setCursor('pointer')}
        >
          <mesh castShadow>
            <boxGeometry args={[0.6, 0.6, 0.6]} />
            <meshBasicMaterial toneMapped={false} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.72, 0.72, 0.72]} />
            <meshBasicMaterial color={COLORS.cyan} wireframe toneMapped={false} transparent opacity={0.5} />
          </mesh>
        </group>
      ))}
      {/* intake queue */}
      {Array.from({ length: 8 }, (_, i) => (
        <mesh key={i} ref={(m) => (queued.current[i] = m)} position={[-BELT_LEN / 2 - 0.9, 0.35 + Math.floor(i / 2) * 0.62, BELT_Z - 0.3 + (i % 2) * 0.62]} visible={false} castShadow>
          <boxGeometry args={[0.55, 0.55, 0.55]} />
          <meshStandardMaterial color={COLORS.blue} emissive={COLORS.blue} emissiveIntensity={0.6} />
        </mesh>
      ))}
    </District>
  );
}
