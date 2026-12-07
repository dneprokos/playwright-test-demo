import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { useSim } from './sim/store';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Dev-only handle for debugging / automated checks: window.__sim.getState()
if (import.meta.env.DEV) (window as unknown as { __sim: typeof useSim }).__sim = useSim;
