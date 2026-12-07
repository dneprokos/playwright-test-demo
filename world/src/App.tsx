import { Suspense, useEffect } from 'react';
import { markTick } from './sim/clock';
import { useSim } from './sim/store';
import { DetailPanel } from './ui/DetailPanel';
import { Controls, DistrictNav, EventFeed, Legend, TopBar } from './ui/Hud';
import { DISTRICT_ORDER } from './world/layout';
import { Scene } from './world/Scene';

const TICK_MS = 100;

function useSimulationLoop() {
  useEffect(() => {
    let last = performance.now();
    const id = window.setInterval(() => {
      const now = performance.now();
      useSim.getState().tick((now - last) / 1000);
      markTick();
      last = now;
    }, TICK_MS);
    return () => window.clearInterval(id);
  }, []);
}

function useKeyboard() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const s = useSim.getState();
      if (e.key === 'Escape') {
        if (s.selectedItem) s.selectItem(null);
        else s.select(null);
      } else if (e.key === ' ') {
        e.preventDefault();
        s.togglePause();
      } else if (e.key.toLowerCase() === 'r') s.resetCamera();
      else if (e.key.toLowerCase() === 'p') s.triggerPipeline();
      else if (/^[0-9]$/.test(e.key)) {
        const idx = e.key === '0' ? 9 : Number(e.key) - 1;
        const id = DISTRICT_ORDER[idx];
        if (id) s.select(s.selected === id ? null : id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

export function App() {
  useSimulationLoop();
  useKeyboard();
  return (
    <div className="app">
      <div className="canvas-wrap">
        <Suspense fallback={<div className="loading">Building the world…</div>}>
          <Scene />
        </Suspense>
      </div>
      <TopBar />
      <DistrictNav />
      <DetailPanel />
      <div className="bottom-left">
        <Controls />
      </div>
      <div className="bottom-right">
        <EventFeed />
      </div>
      <Legend />
      <div className="hint muted">Drag to orbit · scroll to zoom · right-drag to pan · click buildings, windows, racks, agents · 1–0 jump · P pipeline · Space pause</div>
    </div>
  );
}
