// Voice in/out using the browser's own speech engines (no billed TTS).

type Rec = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  processLocally?: boolean;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onend: () => void;
  onerror: (e: { error: string }) => void;
  start(): void;
  stop(): void;
};
type RecCtor = (new () => Rec) & {
  available?: (o: { langs: string[]; processLocally: boolean }) => Promise<string>;
  install?: (o: { langs: string[]; processLocally: boolean }) => Promise<boolean>;
};

const g = globalThis as unknown as { SpeechRecognition?: RecCtor; webkitSpeechRecognition?: RecCtor };
const Ctor = g.SpeechRecognition ?? g.webkitSpeechRecognition;

export const speechSupported = !!Ctor;

/** True when speech recognition can run fully on this device. */
export async function localSpeechAvailable(): Promise<boolean> {
  if (!Ctor?.available) return false;
  try {
    const s = await Ctor.available({ langs: ['en-US'], processLocally: true });
    if (s === 'available') return true;
    if ((s === 'downloadable' || s === 'downloading') && Ctor.install) {
      return await Ctor.install({ langs: ['en-US'], processLocally: true });
    }
  } catch {
    /* not supported */
  }
  return false;
}

export function listen(opts: { local: boolean; onText: (t: string, final: boolean) => void; onEnd: () => void }) {
  if (!Ctor) throw new Error('Speech recognition not supported');
  const r = new Ctor();
  r.lang = 'en-US';
  r.interimResults = true;
  r.continuous = true;
  if (opts.local) r.processLocally = true;
  r.onresult = (e) => {
    let text = '';
    let final = true;
    for (let i = 0; i < e.results.length; i++) {
      text += e.results[i][0].transcript;
      if (!e.results[i].isFinal) final = false;
    }
    opts.onText(text, final);
  };
  r.onerror = (e) => console.warn('speech error', e.error);
  r.onend = opts.onEnd;
  r.start();
  return () => r.stop();
}

export function speak(text: string) {
  if (!('speechSynthesis' in globalThis)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'));
  u.voice = voices.find((v) => v.localService) ?? voices[0] ?? null;
  u.rate = 1.03;
  speechSynthesis.speak(u);
}
