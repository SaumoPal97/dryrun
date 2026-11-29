// Everything lives in this browser (IndexedDB). No account, nothing synced.
import { get, set, del } from 'idb-keyval';
import type { Report, Setup, Turn } from './ai';

export interface Run {
  id: string;
  at: number;
  turns: Turn[];
  report?: Report;
  sentToCloud?: string; // exactly what left the device, kept so you can check
}

export type Outcome = 'well' | 'mixed' | 'badly' | 'not-yet';

/** A conversation you're getting ready for. Runs are the rehearsals of it. */
export interface Talk {
  id: string;
  createdAt: number;
  setup: Setup;
  when?: string; // yyyy-mm-dd of the real conversation
  outcome?: Outcome;
  outcomeNote?: string;
  runs: Run[];
}

const KEY = 'dryrun.talks.v2';

export async function listTalks(): Promise<Talk[]> {
  return ((await get<Talk[]>(KEY)) ?? []).sort((a, b) => b.createdAt - a.createdAt);
}
export async function getTalk(id: string) {
  return (await listTalks()).find((t) => t.id === id);
}
export async function saveTalk(t: Talk) {
  const all = await listTalks();
  const i = all.findIndex((x) => x.id === t.id);
  if (i >= 0) all[i] = t;
  else all.push(t);
  await set(KEY, all);
}
export async function deleteTalk(id: string) {
  await set(KEY, (await listTalks()).filter((t) => t.id !== id));
}
export async function deleteEverything() {
  await del(KEY);
  localStorage.removeItem('dryrun.cloudOk');
}

export const prefs = {
  get cloudOk() {
    return localStorage.getItem('dryrun.cloudOk') === '1';
  },
  set cloudOk(v: boolean) {
    localStorage.setItem('dryrun.cloudOk', v ? '1' : '0');
  },
  get readAloud() {
    return localStorage.getItem('dryrun.readAloud') === '1';
  },
  set readAloud(v: boolean) {
    localStorage.setItem('dryrun.readAloud', v ? '1' : '0');
  },
};
