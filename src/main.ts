import '@fontsource-variable/newsreader/opsz.css';
import '@fontsource-variable/newsreader/opsz-italic.css';
import '@fontsource-variable/public-sans/index.css';
import '@fontsource/caveat/600.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import {
  deviceStatus,
  fetchDeviceModel,
  readBack,
  simulateCloudOnly,
  standIns,
  theirLine,
  type DeviceStatus,
  type Report,
  type Setup,
  type Source,
} from './ai';
import { restore, STAND_IN_RE, type ScrubResult } from './scrub';
import { DECKS, SCENARIOS, WHO_OPTIONS, deckOf, type Push, type Scenario } from './scenarios';
import { deleteEverything, deleteTalk, getTalk, listTalks, prefs, saveTalk, type Outcome, type Run, type Talk } from './store';
import { listen, localSpeechAvailable, speak, speechSupported } from './speech';

// ------------------------------------------------------------------ state

const state = {
  device: 'unavailable' as DeviceStatus,
  progress: null as number | null,
  localSpeech: false,
  talk: null as Talk | null,
  run: null as Run | null,
  swap: null as (ScrubResult & { byNano: boolean }) | null,
  busy: '' as '' | 'line' | 'standins' | 'readback',
  error: '',
  stopMic: null as null | (() => void),
  timer: 0 as number,
  pendingOpen: false,
};

const root = document.querySelector<HTMLDivElement>('#app')!;
const local = () => state.device === 'available';

// ------------------------------------------------------------------ small helpers

const esc = (s = '') =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const PUSH_LABEL: Record<Push, string> = { fair: 'Fair', defensive: 'Defensive', immovable: "Won't budge" };
const PUSH_HINT: Record<Push, string> = {
  fair: 'Listens, asks real questions',
  defensive: 'Deflects, justifies, gets prickly',
  immovable: 'Digs in. Only moves for a good reason',
};

const INK = ['#3d5a80', '#7a4b3a', '#4f6d4a', '#6b4e71', '#8a6a2f', '#2f6b6b'];
function mono(name: string) {
  const n = name.trim() || '?';
  const hue = INK[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % INK.length];
  return `<span class="mono" style="--mono:${hue}">${esc(n[0].toUpperCase())}</span>`;
}

function whenPhrase(when?: string) {
  if (!when) return '';
  const d = new Date(when + 'T09:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((d.getTime() - today.getTime()) / 86400000);
  const day = d.toLocaleDateString(undefined, { weekday: 'long' });
  if (days < 0) return `was ${d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}`;
  if (days === 0) return 'today';
  if (days === 1) return 'tomorrow';
  if (days < 7) return `${day}, in ${days} days`;
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
}
const isPast = (when?: string) => !!when && new Date(when + 'T23:59:00') < new Date();

function sourceTag(s?: Source) {
  if (!s) return '';
  return s === 'on_device'
    ? '<span class="src" title="Gemini Nano, running in Chrome on this computer">on this computer</span>'
    : '<span class="src cloud" title="Gemini in the cloud, through Firebase AI Logic">via cloud</span>';
}

function setupFromScenario(s: Scenario): Setup {
  return {
    scenarioId: s.id,
    title: s.title,
    personName: s.person.name,
    personRole: s.person.role,
    situation: s.situation,
    hard: s.hard,
    goal: s.goal,
    opener: s.opener,
    tactics: s.tactics,
    push: s.push,
  };
}

function friendly(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  console.error(e);
  if (/api-not-enabled|firebasevertexai|firebaseml/i.test(m)) return "The cloud model isn't switched on for this Firebase project yet (AI Logic, Get started). On-device rehearsal still works.";
  if (/app.?check/i.test(m)) return "The app couldn't verify itself with Firebase (App Check). If you're running this locally, register the debug token.";
  if (/timeout|timed out|abort/i.test(m)) return 'The cloud took too long to answer. Try again in a minute.';
  if (/quota|429|resource.?exhausted/i.test(m)) return 'The cloud model is busy right now. Give it a minute and try again.';
  if (/network|failed to fetch|offline/i.test(m)) return "Couldn't reach the cloud. Check the connection, or use Chrome on a computer to keep it all local.";
  if (/JSON/i.test(m)) return 'The read-back came back garbled. Try once more.';
  return m;
}

// ------------------------------------------------------------------ routing

type Route =
  | { v: 'home' }
  | { v: 'brief'; id: string }
  | { v: 'own' }
  | { v: 'talk'; id: string }
  | { v: 'standins'; id: string }
  | { v: 'read'; id: string; run: string }
  | { v: 'about' };

function parse(): Route {
  const p = location.hash.replace(/^#\/?/, '').split('/');
  if (p[0] === 's' && p[1]) return { v: 'brief', id: p[1] };
  if (p[0] === 'own') return { v: 'own' };
  if (p[0] === 't' && p[1] && p[2] === 'r' && p[3]) return { v: 'read', id: p[1], run: p[3] };
  if (p[0] === 't' && p[1] && p[2] === 'check') return { v: 'standins', id: p[1] };
  if (p[0] === 't' && p[1]) return { v: 'talk', id: p[1] };
  if (p[0] === 'about') return { v: 'about' };
  return { v: 'home' };
}
const nav = (hash: string) => {
  if (location.hash === hash) render();
  else location.hash = hash;
};
window.addEventListener('hashchange', () => {
  state.error = '';
  stopMic();
  render().then(() => window.scrollTo({ top: 0 }));
});

// ------------------------------------------------------------------ views

function deviceNote() {
  if (forceCloud && window.top === window) {
    return `<div class="note"><p>Simulating a device without on-device AI, like a phone. Rehearsals go through Gemini in the cloud with names swapped for stand-ins first. <a href="./">Use this computer's model</a></p></div>`;
  }
  if (state.progress !== null) {
    return `<div class="note"><p>Fetching Chrome's built-in model. You can keep reading while it downloads.</p>
      <div class="progress"><span style="width:${Math.round(state.progress * 100)}%"></span></div></div>`;
  }
  switch (state.device) {
    case 'available':
      return `<p class="quiet-note">Rehearsals run on this computer, with Chrome's built-in Gemini Nano. Nothing to sign into, and it works with the Wi‑Fi off.</p>`;
    case 'downloadable':
    case 'downloading':
      return `<div class="note"><p>Chrome can run the model on this computer, so nothing you say has to leave it. It needs a one-off download of about 4&nbsp;GB.</p>
        <button class="btn quiet" data-act="fetch-model">Download it</button></div>`;
    default:
      return `<div class="note"><p>This browser can't run the model on the device, so rehearsals go through Gemini in the cloud. Names you give and numbers are swapped for stand-ins first. For fully private practice, open this in Chrome on a computer.</p></div>`;
  }
}

async function homeView() {
  const talks = await listTalks();
  const upcoming = talks.filter((t) => t.outcome !== 'well' && t.outcome !== 'mixed' && t.outcome !== 'badly');
  const done = talks.filter((t) => !upcoming.includes(t));

  return `
  ${masthead()}
  <section class="lede">
    <h1>Say it badly here first.</h1>
    <p>Rehearse the conversation you keep putting off, out loud, with someone who answers back. Then read it back with notes in the margin.</p>
  </section>
  ${deviceNote()}

  ${
    upcoming.length
      ? `<section class="block"><h2 class="label">Coming up</h2><ul class="talks">${upcoming.map(talkRow).join('')}</ul></section>`
      : ''
  }

  <section class="block">
    <h2 class="label">Pick one that's close</h2>
    <a class="own" href="#/own">
      <span class="own-t">Write your own</span>
      <span class="own-d">Describe the real one in a couple of sentences. Who it's with, what you want. That's enough.</span>
      <span class="arrow" aria-hidden="true">→</span>
    </a>
    ${DECKS.map(
      (d) => `<div class="deck">
        <h3>${esc(d.title)}</h3><p class="deck-blurb">${esc(d.blurb)}</p>
        <ul class="rows">${SCENARIOS.filter((s) => s.deck === d.id)
          .map(
            (s) => `<li><a href="#/s/${s.id}"><span class="row-t">${esc(s.title)}</span><span class="row-w">with ${esc(s.person.name)}, ${esc(s.person.role)}</span></a></li>`,
          )
          .join('')}</ul></div>`,
    ).join('')}
  </section>

  ${
    done.length
      ? `<section class="block"><h2 class="label">Already happened</h2><ul class="talks past">${done.map(talkRow).join('')}</ul></section>`
      : ''
  }
  ${footer()}`;
}

function masthead() {
  return `<header class="mast"><a href="#/" class="brand">Dry Run</a><a href="#/about" class="mast-link">How it works</a></header>`;
}

function footer() {
  return `<footer class="foot">
    <p>No account. No streaks. No notifications. Everything stays in this browser unless you choose to send it.</p>
    <p>Dry Run is a place to get the first clumsy version out of your mouth. It isn't therapy, and it isn't legal or HR advice.</p>
  </footer>`;
}

function talkRow(t: Talk) {
  const reps = t.runs.filter((r) => r.turns.length).length;
  const last = [...t.runs].reverse().find((r) => r.report);
  const when = whenPhrase(t.when);
  const ask = isPast(t.when) && !t.outcome;
  const outcome: Record<Outcome, string> = { well: 'Went well', mixed: 'Mixed', badly: 'Went badly', 'not-yet': "Hasn't happened yet" };
  return `<li class="talk">
    ${mono(t.setup.personName)}
    <div class="talk-body">
      <a href="#/t/${t.id}" class="talk-t">${esc(t.setup.title)}</a>
      <span class="talk-m">with ${esc(t.setup.personName || t.setup.personRole)}${when ? ` · ${esc(when)}` : ''} · ${
        reps === 0 ? 'not rehearsed yet' : reps === 1 ? 'rehearsed once' : `rehearsed ${reps} times`
      }${t.outcome && t.outcome !== 'not-yet' ? ` · ${outcome[t.outcome]}` : ''}</span>
      ${
        ask
          ? `<div class="ask"><span>The real one ${esc(when)}. How did it go?</span>
            <span class="chips">${(['well', 'mixed', 'badly', 'not-yet'] as Outcome[])
              .map((o) => `<button class="chip" data-act="outcome" data-id="${t.id}" data-o="${o}">${outcome[o]}</button>`)
              .join('')}</span></div>`
          : ''
      }
      <span class="talk-a">
        <a href="#/t/${t.id}" class="link">${reps ? 'Rehearse again' : 'Start'}</a>
        ${last ? `<a href="#/t/${t.id}/r/${last.id}" class="link">Read-back and card</a>` : ''}
        <button class="link muted" data-act="forget" data-id="${t.id}">Remove</button>
      </span>
    </div></li>`;
}

function pushPicker(current: Push) {
  return `<fieldset class="push"><legend>How hard do they push back?</legend><div class="push-opts">
    ${(['fair', 'defensive', 'immovable'] as Push[])
      .map(
        (p) => `<label><input type="radio" name="push" value="${p}" ${p === current ? 'checked' : ''}>
        <span><b>${PUSH_LABEL[p]}</b><small>${PUSH_HINT[p]}</small></span></label>`,
      )
      .join('')}</div></fieldset>`;
}

function briefView(id: string) {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) return notFound();
  const deck = deckOf(s.deck);
  return `
  ${masthead()}
  <a href="#/" class="back">← All conversations</a>
  <article class="brief">
    <p class="kicker">${esc(deck?.title ?? '')}</p>
    <h1>${esc(s.title)}</h1>
    <div class="person">${mono(s.person.name)}<div><b>${esc(s.person.name)}</b><span>${esc(s.person.role)}</span></div></div>
    <figure class="opener"><blockquote>${esc(s.opener)}</blockquote><figcaption>How ${esc(s.person.name)} will probably open</figcaption></figure>
    <dl class="facts">
      <dt>What's going on</dt><dd>${esc(s.situation)}</dd>
      <dt>Why it's hard</dt><dd>${esc(s.hard)}</dd>
      <dt>What usually goes wrong</dt><dd>${esc(s.wrong)}</dd>
      <dt>What you want</dt><dd>${esc(s.goal)}</dd>
    </dl>
    <form id="brief" class="form" data-id="${s.id}">
      <details class="tweak">
        <summary>Make it closer to your real one</summary>
        <label>What do you call them?<input name="personName" value="${esc(s.person.name)}"><small>Real names are fine. They stay on this computer.</small></label>
        <label>Who are they to you?<input name="personRole" value="${esc(s.person.role)}"></label>
        <label>What's going on<textarea name="situation" rows="3">${esc(s.situation)}</textarea></label>
        <label>What you want<textarea name="goal" rows="2">${esc(s.goal)}</textarea></label>
      </details>
      <label class="when"><span>When is the real one? <span class="opt">Optional</span></span><input type="date" name="when"></label>
      ${pushPicker(s.push)}
      <div class="actions">
        <button class="btn" name="first" value="them">Let ${esc(s.person.name)} start</button>
        <button class="btn quiet" name="first" value="you">I'll go first</button>
      </div>
    </form>
  </article>`;
}

function ownView() {
  return `
  ${masthead()}
  <a href="#/" class="back">← All conversations</a>
  <article class="brief">
    <p class="kicker">Your own</p>
    <h1>What's the conversation?</h1>
    <form id="own" class="form">
      <label>What's going on?<textarea name="situation" rows="4" required placeholder="Sam on my team keeps promising clients dates we can't hit. I've let it go twice and now it's backfiring."></textarea>
        <small>One or two sentences is plenty. Real names are fine, they stay on this computer.</small></label>
      <fieldset class="who"><legend>Who's it with?</legend><div class="chips">
        ${WHO_OPTIONS.map((w, i) => `<label class="chip"><input type="radio" name="role" value="${esc(w)}" ${i === 0 ? 'checked' : ''}><span>${esc(w)}</span></label>`).join('')}
      </div></fieldset>
      <label>What do you call them?<input name="personName" required placeholder="Sam"></label>
      <label>What do you want to walk out with?<textarea name="goal" rows="2" required placeholder="He checks with me before promising any date."></textarea></label>
      <label><span>What will they probably say first? <span class="opt">Optional</span></span><input name="opener" placeholder="Is this about the Henderson thing? I had to say something."></label>
      <label class="when"><span>When is the real one? <span class="opt">Optional</span></span><input type="date" name="when"></label>
      ${pushPicker('defensive')}
      <div class="actions">
        <button class="btn" name="first" value="them">Let them start</button>
        <button class="btn quiet" name="first" value="you">I'll go first</button>
      </div>
    </form>
  </article>`;
}

function talkView() {
  const t = state.talk!;
  const run = state.run!;
  const them = t.setup.personName || 'Them';
  const needsOk = !local() && !prefs.cloudOk;
  const yourLines = run.turns.filter((x) => x.who === 'you').length;
  return `
  <header class="bar">
    <a href="#/" class="back">← Leave</a>
    <span class="bar-t">${esc(t.setup.title)}</span>
    <span class="clock" id="clock">0:00</span>
  </header>
  <p class="where ${local() ? '' : 'cloud'}" ${needsOk ? 'hidden' : ''}>${
    local()
      ? 'Private. Running on this computer.'
      : 'Running through the cloud, with names swapped for stand-ins.'
  }</p>

  <div class="script" id="script">
    <p class="stage">${esc(them)}, ${esc(t.setup.personRole)}. ${PUSH_LABEL[t.setup.push]}. ${
      t.when ? `The real one is ${esc(whenPhrase(t.when))}.` : ''
    }</p>
    ${
      needsOk
        ? state.device === 'downloadable' || state.device === 'downloading'
          ? `<div class="consent"><p>Chrome can run this on your computer, so nothing you say leaves it. It needs a one-off download first, about 4&nbsp;GB.</p>
            <p class="muted">Or rehearse through the cloud for now. The name you gave and any numbers are swapped for stand-ins before anything is sent.</p>
            ${state.progress !== null ? `<div class="progress"><span style="width:${Math.round(state.progress * 100)}%"></span></div>` : ''}
            <div class="actions"><button class="btn" data-act="fetch-model" ${state.progress !== null ? 'disabled' : ''}>Download it</button><button class="btn quiet" data-act="cloud-ok">Use the cloud for now</button></div></div>`
          : `<div class="consent"><p>This browser can't run the model on the device, so your lines will go to Google's Gemini through Firebase. The name you gave and any numbers are swapped for stand-ins before they're sent. Nothing is stored there.</p>
            <div class="actions"><button class="btn" data-act="cloud-ok">That's fine</button><a class="btn quiet" href="#/">Not now</a></div></div>`
        : ''
    }
    ${run.turns.length === 0 && !state.busy && !needsOk ? `<p class="hint">Say it the way you'd actually say it. Pauses, false starts, all of it.</p>` : ''}
    ${run.turns
      .map(
        (x) => `<div class="line ${x.who}"><span class="who">${x.who === 'you' ? 'You' : esc(them)}${x.who === 'them' ? sourceTag(x.source) : ''}</span><p>${esc(x.text)}</p></div>`,
      )
      .join('')}
    ${state.busy === 'line' ? `<div class="line them pending"><span class="who">${esc(them)}</span><p><i></i><i></i><i></i></p></div>` : ''}
  </div>
  ${
    state.error
      ? `<p class="error">${esc(state.error)} ${
          run.turns.at(-1)?.who === 'you' ? `<button class="link" data-act="retry">Try again</button>` : ''
        }</p>`
      : ''
  }

  <form id="say" class="composer" ${needsOk ? 'hidden' : ''}>
    <textarea name="line" rows="2" placeholder="Your line" ${state.busy ? 'disabled' : ''}></textarea>
    <div class="composer-row">
      ${
        speechSupported
          ? `<button type="button" class="mic ${state.stopMic ? 'on' : ''}" data-act="mic">${state.stopMic ? 'Stop' : 'Speak'}</button>`
          : ''
      }
      <label class="aloud"><input type="checkbox" data-act="aloud" ${prefs.readAloud ? 'checked' : ''}> Read their lines aloud</label>
      <button class="btn" type="submit" ${state.busy ? 'disabled' : ''}>Say it</button>
    </div>
  </form>

  <div class="wrapup" ${needsOk ? 'hidden' : ''}>
    <button class="btn quiet" data-act="wrap" ${yourLines < 2 || state.busy ? 'disabled' : ''}>${
      state.busy === 'standins' ? 'Getting it ready…' : "That's enough. Read it back."
    }</button>
    <small>${yourLines < 2 ? 'A few lines each is enough for a useful read-back.' : 'You can stop whenever. Real conversations are short too.'}</small>
  </div>`;
}

function standInsView() {
  const sw = state.swap!;
  const marked = esc(sw.text).replace(STAND_IN_RE, (m) => `<span class="redact">${m}</span>`);
  return `
  <header class="bar"><a href="#/t/${state.talk!.id}" class="back">← Back to the script</a></header>
  <article class="brief">
    <p class="kicker">Before anything leaves this ${local() ? 'computer' : 'device'}</p>
    <h1>This is all the coach will see.</h1>
    <p class="lead">${
      sw.byNano
        ? 'Gemini Nano read your script here on this computer and swapped out names, places and numbers.'
        : "This device can't run the model locally, so names you gave, emails, phone numbers and amounts were swapped out by simple rules. Check it carefully."
    } Change anything else you'd rather keep to yourself.</p>
    ${
      sw.found.length
        ? `<ul class="swaps">${sw.found.map((f) => `<li><s>${esc(f.original)}</s> <span class="redact">${esc(f.standIn)}</span></li>`).join('')}</ul>`
        : '<p class="muted">Nothing identifying found.</p>'
    }
    <div class="paper" id="outgoing" contenteditable="true" spellcheck="false">${marked}</div>
    ${state.error ? `<p class="error">${esc(state.error)}</p>` : ''}
    <div class="actions">
      <button class="btn" data-act="send" ${state.busy ? 'disabled' : ''}>${state.busy === 'readback' ? 'Reading it…' : 'Send it for a read-back'}</button>
      <a class="btn quiet" href="#/">Keep it here. Skip it.</a>
    </div>
    ${state.busy === 'readback' ? '<p class="muted">Reading it through. Usually a few seconds. If the cloud is slow, Gemini Nano writes it here instead.</p>' : ''}
    <p class="fine">Sent to Gemini through Firebase AI Logic. The stand-ins are swapped back on this ${local() ? 'computer' : 'device'} when the read-back arrives.</p>
  </article>`;
}

function norm(s: string) {
  return s.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
}

function readView(runId: string) {
  const t = state.talk!;
  const run = t.runs.find((r) => r.id === runId);
  if (!run?.report) return notFound();
  const r = run.report;
  const them = t.setup.personName || 'them';

  // Pin each margin note to the line it quotes.
  const notes = r.notes.map((n) => ({ ...n, used: false }));
  const lines = run.turns
    .map((x) => {
      let body = esc(x.text);
      let margin = '';
      if (x.who === 'you') {
        const hit = notes.find((n) => !n.used && n.quote && norm(x.text).includes(norm(n.quote)));
        if (hit) {
          hit.used = true;
          const i = x.text.toLowerCase().indexOf(hit.quote.toLowerCase().replace(/^["“]|["”]$/g, ''));
          if (i >= 0) {
            const q = hit.quote.replace(/^["“]|["”]$/g, '');
            body = `${esc(x.text.slice(0, i))}<mark class="pen ${hit.good ? 'good' : ''}">${esc(x.text.slice(i, i + q.length))}</mark>${esc(x.text.slice(i + q.length))}`;
          }
          margin = `<aside class="margin ${hit.good ? 'good' : ''}">${esc(hit.note)}</aside>`;
        }
      }
      return `<div class="line ${x.who}"><span class="who">${x.who === 'you' ? 'You' : esc(them)}</span><p>${body}</p>${margin}</div>`;
    })
    .join('');
  const loose = notes.filter((n) => !n.used);
  const lean = Math.max(0, Math.min(100, Number(r.lean) || 50));

  return `
  ${masthead()}
  <a href="#/" class="back">← Home</a>
  <article class="readback">
    <p class="kicker">${esc(t.setup.title)} · with ${esc(them)} · ${new Date(run.at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} ${sourceTag(r.source)}</p>
    <h1 class="verdict">${esc(r.read)}</h1>

    <div class="lean" role="img" aria-label="Where you landed: ${lean < 35 ? 'gave in' : lean > 65 ? 'came on strong' : 'held steady'}">
      <div class="lean-track"><span class="lean-dot" style="left:${lean}%"></span></div>
      <div class="lean-labels"><span>Gave in</span><span>Held steady</span><span>Came on strong</span></div>
    </div>

    <section>
      <h2 class="label">Where it turned</h2>
      <blockquote class="turn">${esc(r.turned.quote)}</blockquote>
      <p>${esc(r.turned.why)}</p>
    </section>

    <section>
      <h2 class="label">Your script, marked up</h2>
      <div class="script marked">${lines}</div>
      ${loose.length ? `<ul class="loose">${loose.map((n) => `<li><q>${esc(n.quote)}</q> <span class="margin inline ${n.good ? 'good' : ''}">${esc(n.note)}</span></li>`).join('')}</ul>` : ''}
    </section>

    <section>
      <h2 class="label">Try this instead</h2>
      <p class="said">${esc(r.instead.said)}</p>
      <p class="say">${esc(r.instead.say)}</p>
      <p class="muted">${esc(r.instead.why)}</p>
    </section>

    <section class="card-wrap">
      <h2 class="label">Take this in with you</h2>
      <div class="card" id="card">
        <p class="card-h">${t.when ? `For ${esc(whenPhrase(t.when))}` : 'For the real one'} · ${esc(them)}</p>
        <dl>
          <dt>Open with</dt><dd>${esc(r.card.openWith)}</dd>
          <dt>Don't give up</dt><dd>${esc(r.card.holdOnto)}</dd>
        </dl>
        <p class="card-sub">If they say…</p>
        <ul class="pairs">${r.card.ifTheySay.map((p) => `<li><q>${esc(p.they)}</q><span>${esc(p.you)}</span></li>`).join('')}</ul>
      </div>
      <div class="actions">
        <button class="btn" data-act="again">Run it again</button>
        <button class="btn quiet" data-act="print">Print the card</button>
      </div>
    </section>

    <details class="fine">
      <summary>The coach only saw stand-ins. See exactly what was sent.</summary>
      <pre>${esc(run.sentToCloud ?? '')}</pre>
    </details>
  </article>`;
}

function aboutView() {
  return `
  ${masthead()}
  <a href="#/" class="back">← Home</a>
  <article class="brief about">
    <h1>How it works, and where your words go</h1>
    <p class="lead">The rehearsal is the private part, so it runs on your own computer. The read-back benefits from a bigger model, so it can go to the cloud, but only after names and numbers are swapped out, and only after you've seen exactly what's going.</p>
    <ol class="steps">
      <li><b>You rehearse.</b> Chrome's built-in Gemini Nano plays the other person. Firebase AI Logic runs it in on-device-only mode, so your lines don't leave the computer. Turn the Wi-Fi off and it still works.</li>
      <li><b>Stand-ins.</b> When you ask for a read-back, Nano reads the script on your computer and swaps names, companies, places, amounts and dates for stand-ins like [Person A].</li>
      <li><b>You check it.</b> You see the exact text that would leave, and can edit it or keep it to yourself.</li>
      <li><b>The read-back.</b> A larger Gemini model in the cloud reads the stand-in version and writes the notes and the card.</li>
      <li><b>Names go back in, here.</b> The stand-ins are swapped back on your computer, so the notes talk about the real people.</li>
    </ol>
    <h2>On a phone</h2>
    <p>Phones can't run Chrome's built-in model yet, so the same app falls back to Gemini in the cloud for the rehearsal too. It asks first, and swaps the name you gave and any numbers before sending. For the fully private version, use Chrome on a computer.</p>
    <h2>What's kept</h2>
    <p>Your conversations, scripts and cards are stored in this browser only. There's no account and no server copy.</p>
    <p><button class="btn quiet danger" data-act="wipe">Delete everything from this browser</button></p>
    <h2>Being honest about it</h2>
    <p>The on-device model is small. It will sometimes be a bit stiff or repeat itself. Real people do that too. The point is to get the first clumsy version of the sentence out of your mouth before it counts.</p>
  </article>
  ${footer()}`;
}

function notFound() {
  return `${masthead()}<p>That page doesn't exist anymore. <a href="#/">Back home</a></p>`;
}

// ------------------------------------------------------------------ render

async function render() {
  const r = parse();
  let html = '';
  if (r.v === 'talk' || r.v === 'standins' || r.v === 'read') {
    if (state.talk?.id !== r.id) {
      state.talk = (await getTalk(r.id)) ?? null;
      state.run = null;
    }
    if (!state.talk) {
      root.innerHTML = `<main class="wrap">${notFound()}</main>`;
      return;
    }
  }
  switch (r.v) {
    case 'home':
      html = await homeView();
      break;
    case 'brief':
      html = briefView(r.id);
      break;
    case 'own':
      html = ownView();
      break;
    case 'about':
      html = aboutView();
      break;
    case 'talk': {
      const t = state.talk!;
      if (!state.run || !t.runs.includes(state.run)) {
        // Continue an empty run, or start a fresh one.
        const lastRun = t.runs[t.runs.length - 1];
        state.run = lastRun && !lastRun.report ? lastRun : { id: crypto.randomUUID(), at: Date.now(), turns: [] };
        if (!t.runs.includes(state.run)) t.runs.push(state.run);
      }
      html = talkView();
      break;
    }
    case 'standins':
      if (!state.swap) return nav(`#/t/${r.id}`);
      html = standInsView();
      break;
    case 'read':
      html = readView(r.run);
      break;
  }
  root.innerHTML = `<main class="wrap view-${r.v}">${html}</main>`;
  if (r.v === 'talk') afterTalkRender();
}

function afterTalkRender() {
  const sc = document.getElementById('script');
  sc?.lastElementChild?.scrollIntoView({ block: 'end' });
  if (!state.busy) root.querySelector<HTMLTextAreaElement>('#say textarea')?.focus({ preventScroll: true });
  clearInterval(state.timer);
  const start = state.run!.at;
  const tick = () => {
    const el = document.getElementById('clock');
    if (!el) return clearInterval(state.timer);
    const s = Math.floor((Date.now() - start) / 1000);
    el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  tick();
  state.timer = window.setInterval(tick, 1000);
}

// ------------------------------------------------------------------ actions

function stopMic() {
  state.stopMic?.();
  state.stopMic = null;
}

async function nextFromThem() {
  const t = state.talk!;
  const run = state.run!;
  if (run.turns.length === 0) run.at = Date.now(); // the clock starts with the first line
  state.busy = 'line';
  state.error = '';
  render();
  try {
    const line = await theirLine(t.setup, run.turns, local(), (soFar) => {
      const p = root.querySelector('.line.pending p');
      if (p) p.textContent = soFar;
    });
    run.turns.push(line);
    await saveTalk(t);
    if (prefs.readAloud) speak(line.text);
  } catch (e) {
    state.error = friendly(e);
  } finally {
    state.busy = '';
    render();
  }
}

async function startTalk(setup: Setup, when: string, first: string) {
  const talk: Talk = { id: crypto.randomUUID(), createdAt: Date.now(), setup, when: when || undefined, runs: [] };
  // Carry forward how a previous real conversation of the same kind went.
  const prev = (await listTalks()).find((x) => x.setup.scenarioId === setup.scenarioId && x.outcomeNote);
  if (prev?.outcomeNote) talk.setup.lastTime = prev.outcomeNote;
  await saveTalk(talk);
  state.talk = talk;
  state.run = null;
  location.hash = `#/t/${talk.id}`;
  if (first === 'them') {
    await new Promise((r) => setTimeout(r, 0));
    if (local() || prefs.cloudOk) await nextFromThem();
    else state.pendingOpen = true;
  }
}

root.addEventListener('click', async (ev) => {
  const el = (ev.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!el) return;
  const act = el.dataset.act!;
  if (act === 'aloud') {
    prefs.readAloud = (el as HTMLInputElement).checked;
    return;
  }
  ev.preventDefault();

  switch (act) {
    case 'fetch-model':
      state.progress = 0;
      render();
      try {
        await fetchDeviceModel((p) => {
          state.progress = p;
          const bar = root.querySelector<HTMLSpanElement>('.progress span');
          if (bar) bar.style.width = `${Math.round(p * 100)}%`;
        });
      } catch (e) {
        alertInline(friendly(e));
      }
      state.progress = null;
      state.device = forceCloud ? 'unavailable' : await deviceStatus();
      if (state.pendingOpen && local()) {
        state.pendingOpen = false;
        return nextFromThem();
      }
      return render();

    case 'cloud-ok':
      prefs.cloudOk = true;
      if (state.pendingOpen) {
        state.pendingOpen = false;
        return nextFromThem();
      }
      return render();

    case 'mic': {
      if (state.stopMic) {
        // Stop listening without redrawing, so the dictated words stay in the box.
        stopMic();
        el.classList.remove('on');
        el.textContent = 'Speak';
        return;
      }
      const box = root.querySelector<HTMLTextAreaElement>('#say textarea')!;
      const before = box.value ? box.value.trimEnd() + ' ' : '';
      state.stopMic = listen({
        local: state.localSpeech,
        onText: (txt) => {
          const b = root.querySelector<HTMLTextAreaElement>('#say textarea');
          if (b) b.value = before + txt;
        },
        onEnd: () => {
          state.stopMic = null;
          const m = root.querySelector('.mic');
          if (m) {
            m.classList.remove('on');
            m.textContent = 'Speak';
          }
        },
      });
      el.classList.add('on');
      el.textContent = 'Stop';
      return;
    }

    case 'wrap': {
      stopMic();
      state.busy = 'standins';
      render();
      try {
        state.swap = await standIns(state.talk!.setup, state.run!.turns, local());
        state.busy = '';
        return nav(`#/t/${state.talk!.id}/check`);
      } catch (e) {
        state.busy = '';
        state.error = friendly(e);
        return render();
      }
    }

    case 'send': {
      const outgoing = document.getElementById('outgoing')!.innerText.trim();
      state.busy = 'readback';
      state.error = '';
      render();
      try {
        const report = await readBack(outgoing, local());
        const personal = JSON.parse(restore(JSON.stringify(report), state.swap!.map)) as Report;
        state.run!.report = personal;
        state.run!.sentToCloud = outgoing;
        await saveTalk(state.talk!);
        state.busy = '';
        state.swap = null;
        return nav(`#/t/${state.talk!.id}/r/${state.run!.id}`);
      } catch (e) {
        state.busy = '';
        state.error = friendly(e);
        return render();
      }
    }

    case 'retry':
      return nextFromThem();

    case 'again':
      state.run = null;
      return nav(`#/t/${state.talk!.id}`);

    case 'print':
      return window.print();

    case 'outcome': {
      const t = await getTalk(el.dataset.id!);
      if (!t) return;
      const o = el.dataset.o as Outcome;
      t.outcome = o;
      if (o !== 'not-yet') {
        const note = prompt('Anything worth remembering for next time? (Optional, stays here.)') ?? '';
        if (note.trim()) t.outcomeNote = note.trim();
      } else {
        t.when = undefined;
        t.outcome = undefined;
      }
      await saveTalk(t);
      return render();
    }

    case 'forget':
      await deleteTalk(el.dataset.id!);
      return render();

    case 'wipe':
      if (confirm('Delete every conversation, script and card from this browser? This can\'t be undone.')) {
        await deleteEverything();
        nav('#/');
      }
      return;
  }
});

function alertInline(msg: string) {
  state.error = msg;
  const p = document.createElement('p');
  p.className = 'error';
  p.textContent = msg;
  root.querySelector('main')?.prepend(p);
}

root.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = ev.target as HTMLFormElement;
  const fd = new FormData(form);
  const first = (ev as SubmitEvent).submitter?.getAttribute('value') ?? 'them';
  const str = (k: string) => String(fd.get(k) ?? '').trim();

  if (form.id === 'brief') {
    const sc = SCENARIOS.find((s) => s.id === form.dataset.id)!;
    const setup = setupFromScenario(sc);
    setup.personName = str('personName') || sc.person.name;
    setup.personRole = str('personRole') || sc.person.role;
    setup.situation = str('situation') || sc.situation;
    setup.goal = str('goal') || sc.goal;
    setup.push = fd.get('push') as Push;
    if (setup.personName !== sc.person.name) setup.opener = sc.opener.replaceAll(sc.person.name, setup.personName);
    return startTalk(setup, str('when'), first);
  }

  if (form.id === 'own') {
    const setup: Setup = {
      scenarioId: 'own',
      title: str('situation').split(/[.!?]/)[0].slice(0, 70) || 'My conversation',
      personName: str('personName'),
      personRole: str('role'),
      situation: str('situation'),
      hard: '',
      goal: str('goal'),
      opener: str('opener'),
      tactics: [],
      push: fd.get('push') as Push,
    };
    return startTalk(setup, str('when'), first);
  }

  if (form.id === 'say') {
    const box = form.querySelector('textarea')!;
    const text = box.value.trim();
    if (!text || state.busy) return;
    stopMic();
    if (state.run!.turns.length === 0) state.run!.at = Date.now();
    state.run!.turns.push({ who: 'you', text });
    await saveTalk(state.talk!);
    return nextFromThem();
  }
});

root.addEventListener('keydown', (ev) => {
  const t = ev.target as HTMLElement;
  if (t.matches('#say textarea') && ev.key === 'Enter' && !ev.shiftKey) {
    ev.preventDefault();
    (t.closest('form') as HTMLFormElement).requestSubmit();
  }
});

// ------------------------------------------------------------------ boot

// Pick up new deploys: the service worker updates itself and the page reloads once.
// Rehearsals are saved after every line, so nothing is lost.
registerSW({ immediate: true });

// ?device=cloud simulates a device without on-device AI (a phone, an older laptop),
// so the cloud fallback can be tried and demoed on any machine. When embedded in a
// phone-sized preview frame, the app shows exactly what a phone would.
const forceCloud = new URLSearchParams(location.search).get('device') === 'cloud';
simulateCloudOnly(forceCloud);

(async () => {
  await render();
  state.device = forceCloud ? 'unavailable' : await deviceStatus();
  state.localSpeech = await localSpeechAvailable();
  render();
})();
