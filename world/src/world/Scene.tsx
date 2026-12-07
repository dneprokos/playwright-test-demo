import { CameraControls, Environment, Lightformer } from '@react-three/drei';
import { Canvas } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useEffect, useRef } from 'react';
import { useSim } from '../sim/store';
import { Agents } from './Agents';
import { AiHub } from './districts/AiHub';
import { CiCdFactory } from './districts/CiCdFactory';
import { DefectCenter } from './districts/DefectCenter';
import { ExecutionCenter } from './districts/ExecutionCenter';
import { Headquarters } from './districts/Headquarters';
import { InfrastructureZone } from './districts/InfrastructureZone';
import { ReportingTower } from './districts/ReportingTower';
import { TestingDistrict } from './districts/TestingDistrict';
import { Ground } from './Environment';
import { Flows } from './Flows';
import { COLORS, DISTRICTS } from './layout';

// camera position + target for the overview; target nudged so the city clears the left nav
const HOME: [number, number, number, number, number, number] = [50, 58, 62, -5, 0, 5];
// screen-right direction for the default isometric heading
const RIGHT = { x: Math.SQRT1_2, z: -Math.SQRT1_2 };

function CameraRig() {
  const ref = useRef<CameraControls>(null);
  const selected = useSim((s) => s.selected);
  const resetToken = useSim((s) => s.cameraResetToken);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (selected) {
      const d = DISTRICTS[selected];
      const [x, , z] = d.position;
      const [ox, oy, oz] = d.focus.map((v) => v * 1.55);
      const ty = d.top * 0.45;
      // shift the look-at point right so the building sits left of the detail panel
      const shift = Math.hypot(ox, oy, oz) * 0.16;
      const tx = x + RIGHT.x * shift;
      const tz = z + RIGHT.z * shift;
      void c.setLookAt(tx + ox, ty + oy, tz + oz, tx, ty, tz, true);
    } else {
      void c.setLookAt(...HOME, true);
    }
  }, [selected, resetToken]);

  return (
    <CameraControls
      ref={ref}
      makeDefault
      minDistance={8}
      maxDistance={120}
      maxPolarAngle={Math.PI / 2.25}
      smoothTime={0.6}
      dollySpeed={0.6}
    />
  );
}

export function Scene() {
  const effects = useSim((s) => s.effects);
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      camera={{ position: [HOME[0], HOME[1], HOME[2]], fov: 30, near: 0.5, far: 400 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      onPointerMissed={() => {
        const s = useSim.getState();
        if (s.selected) s.select(null);
      }}
    >
      <color attach="background" args={[COLORS.bg]} />
      <fog attach="fog" args={[COLORS.bg, 90, 190]} />
      <ambientLight intensity={0.25} color="#c7d2fe" />
      <hemisphereLight args={['#dbeafe', '#1e1b4b', 0.45]} />
      <directionalLight
        position={[30, 45, 20]}
        intensity={1.15}
        color="#ffffff"
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-55}
        shadow-camera-right={55}
        shadow-camera-top={45}
        shadow-camera-bottom={-45}
        shadow-camera-near={1}
        shadow-camera-far={140}
        shadow-bias={-0.0004}
        shadow-normalBias={0.04}
      />
      <directionalLight position={[-30, 20, -25]} intensity={0.35} color="#a78bfa" />
      {/* local studio lighting for soft reflections — no network HDR needed */}
      <Environment resolution={256} frames={1} environmentIntensity={0.6}>
        <Lightformer intensity={0.8} color="#e0f2fe" position={[0, 10, 0]} rotation-x={Math.PI / 2} scale={[20, 20, 1]} />
        <Lightformer intensity={0.6} color="#8b5cf6" position={[-10, 3, -5]} rotation-y={Math.PI / 2} scale={[10, 4, 1]} />
        <Lightformer intensity={0.6} color="#22d3ee" position={[10, 3, 5]} rotation-y={-Math.PI / 2} scale={[10, 4, 1]} />
      </Environment>

      <Ground />
      <Headquarters />
      <TestingDistrict category="ui" />
      <TestingDistrict category="api" />
      <TestingDistrict category="integration" />
      <TestingDistrict category="e2e" />
      <CiCdFactory />
      <ExecutionCenter />
      <ReportingTower />
      <AiHub />
      <DefectCenter />
      <InfrastructureZone />
      <Flows />
      <Agents />

      <CameraRig />
      {effects && (
        <EffectComposer multisampling={4}>
          <Bloom mipmapBlur intensity={0.85} luminanceThreshold={1.05} luminanceSmoothing={0.15} radius={0.7} />
          <Vignette eskil={false} offset={0.25} darkness={0.55} />
        </EffectComposer>
      )}
    </Canvas>
  );
}
