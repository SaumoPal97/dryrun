import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, ThinkingLevel, type GenerativeModel } from 'firebase/ai';
import { app, rcString, remoteConfigReady } from './firebase';
import type { Push } from './scenarios';
import { patternEntities, restore, scrub, type Entity, type ScrubResult } from './scrub';

export type Source = 'on_device' | 'in_cloud';
export type DeviceStatus = 'available' | 'downloadable' | 'downloading' | 'unavailable';

const ai = getAI(app, { backend: new GoogleAIBackend() });

const TEXT_IO = {
  createOptions: {
    expectedInputs: [{ type: 'text' as const, languages: ['en'] }],
    expectedOutputs: [{ type: 'text' as const, languages: ['en'] }],
  },
};

interface LanguageModelStatic {
  availability(opts?: object): Promise<DeviceStatus>;
}
const LM = (globalThis as unknown as { LanguageModel?: LanguageModelStatic }).LanguageModel;

/** Does this browser have Chrome's built-in Gemini Nano? */
export async function deviceStatus(): Promise<DeviceStatus> {
  if (!LM) return 'unavailable';
  try {
    return await LM.availability(TEXT_IO.createOptions);
  } catch {
    return 'unavailable';
  }
}

async function cloudModel() {
  await remoteConfigReady();
  return rcString('cloud_model');
}

// ---------------------------------------------------------------------------
// Three models, three inference modes. This is the hybrid part.
//   roleplay (private):  ONLY_ON_DEVICE   your lines never leave the laptop
//   roleplay (fallback): PREFER_ON_DEVICE phones etc., stand-ins applied first
//   anonymizer:          ONLY_ON_DEVICE   must never see the cloud
//   coach:               PREFER_IN_CLOUD  bigger model, only sees stand-ins
// ---------------------------------------------------------------------------

const cache: Record<string, GenerativeModel> = {};

/** Set by ?device=cloud: behave like a device without on-device AI, even on one that has it. */
let simulateNoDevice = false;
export function simulateCloudOnly(on: boolean) {
  simulateNoDevice = on;
}

async function roleplayModel(local: boolean) {
  const model = await cloudModel();
  // local: ONLY_ON_DEVICE, so the real lines can never reach the cloud.
  // otherwise: PREFER_ON_DEVICE with stand-ins already applied, so it uses Nano if it
  // appears mid-session and the cloud if not. ONLY_IN_CLOUD when simulating a phone.
  const mode = local ? InferenceMode.ONLY_ON_DEVICE : simulateNoDevice ? InferenceMode.ONLY_IN_CLOUD : InferenceMode.PREFER_ON_DEVICE;
  const key = `rp-${mode}`;
  cache[key] ??= getGenerativeModel(ai, {
    mode,
    onDeviceParams: TEXT_IO,
    inCloudParams: {
      model,
      // A person answering back doesn't deliberate. Keep the cloud fallback snappy.
      generationConfig: { temperature: 0.95, maxOutputTokens: 160, thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
    },
  });
  return cache[key];
}

function anonymizerModel() {
  cache.anon ??= getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: {
      ...TEXT_IO,
      promptOptions: {
        responseConstraint: {
          type: 'object',
          properties: {
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  text: { type: 'string' },
                  kind: { type: 'string', enum: ['PERSON', 'ORG', 'PLACE', 'MONEY', 'DATE', 'OTHER'] },
                },
                required: ['text', 'kind'],
              },
            },
          },
          required: ['items'],
        },
      },
    },
    inCloudParams: { model: 'not-used' },
  });
  return cache.anon;
}

const CLOUD_READBACK_TIMEOUT_MS = 25_000;

async function coachModel() {
  const model = await cloudModel();
  cache.coach ??= getGenerativeModel(ai, {
    mode: InferenceMode.PREFER_IN_CLOUD,
    onDeviceParams: TEXT_IO,
    inCloudParams: {
      model,
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.5,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW }, // a little thought, not a lecture
      },
    },
  }, { timeout: CLOUD_READBACK_TIMEOUT_MS });
  return cache.coach;
}

const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    lean: { type: 'number' },
    read: { type: 'string' },
    turned: { type: 'object', properties: { quote: { type: 'string' }, why: { type: 'string' } }, required: ['quote', 'why'] },
    notes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { quote: { type: 'string' }, note: { type: 'string' }, good: { type: 'boolean' } },
        required: ['quote', 'note', 'good'],
      },
    },
    instead: {
      type: 'object',
      properties: { said: { type: 'string' }, say: { type: 'string' }, why: { type: 'string' } },
      required: ['said', 'say', 'why'],
    },
    card: {
      type: 'object',
      properties: {
        openWith: { type: 'string' },
        holdOnto: { type: 'string' },
        ifTheySay: {
          type: 'array',
          items: { type: 'object', properties: { they: { type: 'string' }, you: { type: 'string' } }, required: ['they', 'you'] },
        },
      },
      required: ['openWith', 'holdOnto', 'ifTheySay'],
    },
  },
  required: ['lean', 'read', 'turned', 'notes', 'instead', 'card'],
};

/** The same read-back, written by Gemini Nano when the cloud is slow or unreachable. */
function localCoachModel() {
  cache.coachLocal ??= getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { ...TEXT_IO, promptOptions: { responseConstraint: REPORT_SCHEMA } },
    inCloudParams: { model: 'not-used' },
  });
  return cache.coachLocal;
}

/** Must be called from a click: Chrome only downloads the model after a user gesture. */
export async function fetchDeviceModel(onProgress: (p: number) => void) {
  await (await roleplayModel(true)).initializeDeviceModel(onProgress);
  await anonymizerModel().initializeDeviceModel();
}

/** Retry transient cloud errors (503 / 429) with a short exponential backoff, as the Firebase docs suggest. */
async function withRetry<T>(fn: () => Promise<T>, tries = 3): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const msg = String(err);
      const transient = /\b(503|429)\b|unavailable|overloaded|resource.?exhausted/i.test(msg);
      if (!transient || i >= tries - 1) throw err;
      await new Promise((r) => setTimeout(r, 700 * 2 ** i));
    }
  }
}

// ---------------------------------------------------------------------------
// Roleplay
// ---------------------------------------------------------------------------

export interface Setup {
  scenarioId: string; // 'own' for user-written
  title: string;
  personName: string; // may be a real name: treated as private
  personRole: string;
  situation: string;
  hard: string;
  goal: string;
  opener: string;
  tactics: string[];
  push: Push;
  lastTime?: string; // how a previous real conversation went, if known
}

export interface Turn {
  who: 'you' | 'them';
  text: string;
  source?: Source;
}

const PUSH: Record<Push, string> = {
  fair: 'You are reasonable. You listen, ask honest questions, and you can be persuaded by a clear, fair case. You still have your own concerns and you say them.',
  defensive:
    'You get defensive. You deflect, justify yourself, change the subject a little, and only soften when the other person stays calm, specific and fair.',
  immovable:
    'You do not want to move. You push back hard, repeat your position, and only shift if the other person holds firm and gives you a reason you cannot argue with.',
};

function roleplayPrompt(s: Setup, turns: Turn[]) {
  const them = s.personName || 'Them';
  const script = turns.map((t) => `${t.who === 'you' ? 'ME' : them.toUpperCase()}: ${t.text}`).join('\n');
  return `We are rehearsing a real conversation. You play ${them}, ${s.personRole}. I play myself.

What's going on, from my side: ${s.situation}
${s.hard ? `Why it's awkward: ${s.hard}\n` : ''}What I want out of it: ${s.goal}
How ${them} reacts: ${PUSH[s.push]}
${s.tactics.length ? `Things ${them} tends to do: ${s.tactics.join('; ')}.\n` : ''}${s.lastTime ? `Last time we really talked about this: ${s.lastTime}\n` : ''}
Stay fully in character as ${them}. Talk like a real person in a real room: short, natural, sometimes a little unfair. Say at most three short sentences, under 45 words in total, then stop and let me answer. Plain spoken words only: no asterisks, no emoji, no stage directions, no quotation marks, no narration. Never give me advice and never mention that this is practice.

${script ? `So far:\n${script}\n` : `Open the conversation the way ${them} naturally would${s.opener ? `, for example: ${s.opener}` : ''}.\n`}
${them.toUpperCase()}:`;
}

function privateEntities(s: Setup): Entity[] {
  return s.personName ? [{ text: s.personName, kind: 'PERSON' }] : [];
}

/** Tidy a model line into something a person would say out loud. */
function tidy(raw: string) {
  return raw
    .replace(/^\s*[A-Z][A-Za-z\s[\]]{0,30}:\s*/, '') // a speaker label, if the model adds one
    .replace(/[*_#`]+/g, '')
    .replace(/\p{Extended_Pictographic}\uFE0F?/gu, '')
    .replace(/\([^)]*\)/g, '') // (sighs) and other stage directions
    .replace(/^["“]|["”]$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function firstSentences(text: string, n: number) {
  const parts = text.match(/[^.!?]+[.!?]+["”']?/g) ?? [];
  return parts.length >= n ? parts.slice(0, n).join('').trim() : null;
}

/**
 * Their next line, streamed so it appears as it's spoken.
 * On-device it is the raw text and stays local.
 * In the cloud fallback, stand-ins are applied first and swapped back after.
 */
export async function theirLine(
  s: Setup,
  turns: Turn[],
  local: boolean,
  onText?: (soFar: string) => void,
): Promise<Turn> {
  const raw = roleplayPrompt(s, turns);
  let prompt = raw;
  let swap: ScrubResult | null = null;
  if (!local) {
    swap = scrub(raw, [...privateEntities(s), ...patternEntities(raw)]);
    prompt = swap.text;
  }
  const back = (t: string) => (swap ? restore(t, swap.map) : t);

  const model = await roleplayModel(local);
  const { stream } = await (local ? model.generateContentStream(prompt) : withRetry(() => model.generateContentStream(prompt)));
  let acc = '';
  let source: Source | undefined;
  let text = '';
  for await (const chunk of stream) {
    source ??= chunk.inferenceSource as Source | undefined;
    acc += chunk.text();
    text = tidy(acc);
    const capped = firstSentences(text, 3);
    if (capped) {
      text = capped; // Nano likes to keep going; real people stop.
      break;
    }
    onText?.(back(text));
  }
  return { who: 'them', text: back(text), source: source ?? (local ? 'on_device' : 'in_cloud') };
}

// ---------------------------------------------------------------------------
// Debrief: stand-ins on-device, the read-back in the cloud
// ---------------------------------------------------------------------------

export function scriptText(s: Setup, turns: Turn[]) {
  const them = s.personName || 'Them';
  return turns.map((t) => `${t.who === 'you' ? 'Me' : them}: ${t.text}`).join('\n');
}

export async function standIns(s: Setup, turns: Turn[], local: boolean): Promise<ScrubResult & { byNano: boolean }> {
  const raw = `What's going on: ${s.situation}\nWhat I wanted: ${s.goal}\n\n${scriptText(s, turns)}`;
  const entities: Entity[] = [...privateEntities(s), ...patternEntities(raw)];
  let byNano = false;
  if (local) {
    try {
      const res = await anonymizerModel().generateContent(
        `List every detail in the text below that could identify a real person or place: people's names, company or team names, places, exact amounts of money, and specific dates. Copy each exactly as written. Leave out job titles and ordinary words like "manager" or "team".\n\nTEXT:\n${raw}`,
      );
      const { items } = JSON.parse(res.response.text()) as { items: Entity[] };
      entities.push(
        ...items.filter(
          (i) =>
            i.text &&
            raw.toLowerCase().includes(i.text.toLowerCase()) &&
            // "Friday" or "this quarter" doesn't identify anyone, and hiding it hurts the coaching.
            (i.kind !== 'DATE' || /\d/.test(i.text)),
        ),
      );
      byNano = true;
    } catch (err) {
      console.warn('On-device stand-ins failed; falling back to patterns only', err);
    }
  }
  return { ...scrub(raw, entities), byNano };
}

export interface Report {
  lean: number; // 0 gave in, 50 held steady, 100 came on strong
  read: string; // one or two plain sentences
  turned: { quote: string; why: string };
  notes: { quote: string; note: string; good: boolean }[];
  instead: { said: string; say: string; why: string };
  card: { openWith: string; holdOnto: string; ifTheySay: { they: string; you: string }[] };
  source?: Source;
}

function coachPrompt(scrubbed: string, extra: string) {
  return `You are a calm, experienced coach reading back a rehearsal of a difficult conversation. "Me" is the person practising. Real names were swapped for stand-ins like [Person A]; keep stand-ins exactly as written whenever you quote.

How to write:
- Talk like a person, not a report. Plain words, short sentences, second person ("you").
- Every note must point at something Me actually said, quoted word for word.
- Be honest. If Me caved or over-apologised, say so kindly. If Me went in too hard, say that too.
- No scores, no grades, no "Great job!", no jargon like "assertiveness" or "active listening". No em dashes.
${extra ? `- ${extra}\n` : ''}
Return JSON exactly like this:
{
 "lean": 0-100 (0 = gave in, 50 = held steady, 100 = came on too strong),
 "read": "One or two sentences on how it went overall, like a friend who was in the room would say it.",
 "turned": {"quote": "the exact line of Me's where it turned, for better or worse", "why": "one sentence"},
 "notes": [{"quote": "exact words of Me", "note": "a margin note, under 16 words", "good": true or false}] (2 to 4 notes, mix of good and not),
 "instead": {"said": "an exact line Me said", "say": "what Me could say instead, ready to use", "why": "one sentence"},
 "card": {
   "openWith": "a first sentence Me could actually open the real conversation with",
   "holdOnto": "the one thing Me should not give up, in under 12 words",
   "ifTheySay": [{"they": "a likely pushback, in the other person's voice", "you": "a short, steady reply"}] (exactly 3)
 }
}

THE REHEARSAL:
${scrubbed}`;
}

function parseReport(text: string, source: Source): Report {
  const report = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, '')) as Report;
  report.notes ??= [];
  report.card ??= { openWith: '', holdOnto: '', ifTheySay: [] };
  report.card.ifTheySay = (report.card.ifTheySay ?? []).slice(0, 3);
  report.source = source;
  return report;
}

/**
 * The read-back. Prefers the bigger cloud model (stand-ins only).
 * If the cloud is slow or unreachable and this device has Gemini Nano,
 * Nano writes it instead, on-device.
 */
export async function readBack(scrubbed: string, local: boolean): Promise<Report> {
  const prompt = coachPrompt(scrubbed, rcString('coach_extra_guidance'));
  const t0 = performance.now();
  try {
    const coach = await coachModel();
    const res = await withRetry(() => coach.generateContent(prompt), 2);
    console.info(`[dryrun] read-back: ${Math.round(performance.now() - t0)} ms, ${res.response.inferenceSource}`);
    return parseReport(res.response.text(), (res.response.inferenceSource as Source) ?? 'in_cloud');
  } catch (err) {
    if (!local || simulateNoDevice) throw err;
    console.warn(`[dryrun] cloud read-back failed after ${Math.round(performance.now() - t0)} ms; using Gemini Nano`, err);
    const res = await localCoachModel().generateContent(prompt);
    return parseReport(res.response.text(), 'on_device');
  }
}
