// Swaps identifying details for stand-ins like [Person A] before anything leaves
// the device, and swaps them back afterwards so the read-back feels personal.

export type EntityKind = 'PERSON' | 'ORG' | 'PLACE' | 'MONEY' | 'DATE' | 'EMAIL' | 'PHONE' | 'OTHER';
export interface Entity {
  text: string;
  kind: EntityKind;
}
export interface ScrubResult {
  text: string;
  map: Record<string, string>; // stand-in -> original
  found: { standIn: string; original: string; kind: EntityKind }[];
}

const LABEL: Record<EntityKind, string> = {
  PERSON: 'Person',
  ORG: 'Company',
  PLACE: 'Place',
  MONEY: 'Amount',
  DATE: 'Date',
  EMAIL: 'Email',
  PHONE: 'Phone',
  OTHER: 'Detail',
};
export const STAND_IN_RE = /\[(Person|Company|Place|Amount|Date|Email|Phone|Detail) [A-Z]\]/g;

const PATTERNS: [EntityKind, RegExp][] = [
  ['EMAIL', /[\w.+-]+@[\w-]+\.[\w.-]+/g],
  ['PHONE', /\+?\d[\d\s().-]{7,}\d/g],
  [
    'MONEY',
    /(?:[$€£₹]\s?\d[\d,]*(?:\.\d+)?\s?(?:k|K|m|M|bn)?|\b\d[\d,]*(?:\.\d+)?\s?(?:k|K)?\s?(?:dollars|usd|USD|euros|pounds|rupees|lakh|lakhs)\b)/g,
  ],
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (s: string) => new RegExp(`(?<![\\w])${escapeRe(s)}(?![\\w])`, 'gi');

export function patternEntities(text: string): Entity[] {
  const out: Entity[] = [];
  for (const [kind, re] of PATTERNS) for (const m of text.matchAll(re)) out.push({ text: m[0].trim(), kind });
  return out;
}

export function scrub(text: string, entities: Entity[]): ScrubResult {
  const counters: Partial<Record<EntityKind, number>> = {};
  const seen = new Map<string, string>();
  const map: Record<string, string> = {};
  const found: ScrubResult['found'] = [];

  const unique = [
    ...new Map(entities.filter((e) => e.text?.trim().length > 1).map((e) => [e.text.trim().toLowerCase(), e])).values(),
  ].sort((a, b) => b.text.length - a.text.length); // "Priya Shah" before "Priya"

  let result = text;
  for (const e of unique) {
    const original = e.text.trim();
    if (!wordRe(original).test(result)) continue;
    const kind: EntityKind = LABEL[e.kind] ? e.kind : 'OTHER';
    let standIn = seen.get(original.toLowerCase());
    if (!standIn) {
      const n = counters[kind] ?? 0;
      counters[kind] = n + 1;
      standIn = `[${LABEL[kind]} ${String.fromCharCode(65 + (n % 26))}]`;
      seen.set(original.toLowerCase(), standIn);
      map[standIn] = original;
      found.push({ standIn, original, kind });
    }
    result = result.replace(wordRe(original), standIn);
  }
  return { text: result, map, found };
}

export function restore(text: string, map: Record<string, string>): string {
  return text.replace(STAND_IN_RE, (s) => map[s] ?? s);
}
