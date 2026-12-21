import { http, HttpResponse } from 'msw';
import { server } from '@/test/msw';
import { B, diff, META, validation, version, VID } from './test-fixtures';
import type { DiffResponse, Validation, WeekVersion } from './types';

export interface Calls { validate: number; versionGets: number; puts: { headers: Headers; body: { days: { blocks: { items: Record<string, unknown>[] }[] }[] } }[]; decisions: { headers: Headers; body: { decisions: { itemId: string; decision: string }[] } }[] }

/** Respostas de exemplo da revisão. Cada teste troca a que precisar com `server.use`. */
export function serve(o: { version?: WeekVersion; validation?: Validation; diff?: DiffResponse } = {}): Calls {
  const calls: Calls = { validate: 0, versionGets: 0, puts: [], decisions: [] };
  server.use(
    http.get(`${B}/week-versions/${VID}`, () => { calls.versionGets += 1; return HttpResponse.json(o.version ?? version()); }),
    http.post(`${B}/week-versions/${VID}/validate`, () => { calls.validate += 1; return HttpResponse.json(o.validation ?? validation()); }),
    http.get(`${B}/week-versions/${VID}/diff`, () => HttpResponse.json(o.diff ?? diff())),
    http.get(`${B}/athletes/:athleteId/profile`, () => HttpResponse.json({ equipment: [] })),
    http.get(`${B}/catalog/meta`, () => HttpResponse.json(META)),
    http.get(`${B}/catalog/exercises`, () => HttpResponse.json({ items: [{ id: '0190a000-0000-7000-8000-00000000f003', namePt: 'Agachamento livre', equipment: [] }], nextCursor: null })),
  );
  return calls;
}
