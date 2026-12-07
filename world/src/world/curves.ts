import { QuadraticBezierCurve3, Vector3 } from 'three';
import type { DistrictId } from '../data/types';
import { CONNECTIONS, DISTRICTS } from './layout';

const cache = new Map<string, QuadraticBezierCurve3>();

export function arcBetween(from: DistrictId, to: DistrictId, lift?: number, y0 = 1.2) {
  const key = `${from}>${to}>${lift ?? 'auto'}>${y0}`;
  let c = cache.get(key);
  if (!c) {
    const a = DISTRICTS[from].position;
    const b = DISTRICTS[to].position;
    const conn = CONNECTIONS.find((x) => (x.from === from && x.to === to) || (x.from === to && x.to === from));
    const h = lift ?? conn?.lift ?? 5;
    const start = new Vector3(a[0], y0, a[2]);
    const end = new Vector3(b[0], y0, b[2]);
    const mid = start.clone().lerp(end, 0.5);
    mid.y += h;
    c = new QuadraticBezierCurve3(start, mid, end);
    cache.set(key, c);
  }
  return c;
}
