# Dry Run

**Say it badly here first.**

Dry Run is a place to rehearse the conversation you keep putting off, out loud, with someone who answers back. Asking for a raise. Telling a good designer he's always late. Saying no to the 4pm Friday request. Telling your mum to text before she comes over.

You talk to a character who pushes back the way the real person would. Then you get a read-back of your own script, marked up in the margin, and an index card to take into the real conversation.

The rehearsal runs on your own computer with Gemini Nano. Nothing you say leaves it unless you choose to send it, and even then, only after names and numbers are swapped for stand-ins on the device.

- **Live app:** https://dryrun-hybrid-13737.web.app
- **Demo video:** _link added on submission_
- **Platform:** Web (Chrome), installable as a PWA

---

## Why this exists

Most people rehearse hard conversations in their head, go in, say a third of what they meant, and agree to something they didn't want to. Saying it out loud once, to someone who argues back, makes the real thing much easier.

The catch is that these are the most private conversations people have: pay, performance, family, money owed by friends. Typing them into a cloud chatbot is exactly what people won't do. So the part that needs privacy runs on the device, and the part that benefits from a bigger model only ever sees stand-ins.

**Who it's for:** new managers, people asking for more, anyone with a conversation on the calendar they're dreading.

## How it uses Firebase AI Logic hybrid inference

Every feature picks the inference mode that matches how private its input is. All generative AI goes through the Firebase AI Logic web SDK (`firebase/ai`). There are no other model APIs in the app.

| Feature | Inference mode | Why | Code |
|---|---|---|---|
| The other person (roleplay) | `ONLY_ON_DEVICE` | Your real lines, real names. They must never reach a server. | [`src/ai.ts`](src/ai.ts) `roleplayModel()` |
| Roleplay on devices without Nano (phones) | `PREFER_ON_DEVICE`, stand-ins applied first | Still works on a phone. Names and numbers are swapped before the prompt is built and swapped back after. | [`src/ai.ts`](src/ai.ts) `theirLine()` |
| Stand-ins (anonymiser) | `ONLY_ON_DEVICE` with a JSON `responseConstraint` | Nano finds people, companies, places, amounts and dates in the script. It must not fall back to the cloud, or it would send the raw text. | [`src/ai.ts`](src/ai.ts) `standIns()` |
| The read-back and the card | `PREFER_IN_CLOUD` with a 25s timeout | A bigger model writes better coaching. It only sees the stand-in version, which you review and can edit first. | [`src/ai.ts`](src/ai.ts) `readBack()` |
| Read-back when the cloud is slow or offline | `ONLY_ON_DEVICE` with a JSON schema | If the cloud times out or errors, Gemini Nano writes the read-back locally instead. | [`src/ai.ts`](src/ai.ts) `localCoachModel()` |

Other details:

- **Streaming.** The other person's lines stream in with `generateContentStream`, and stop after three sentences, because real people stop talking.
- **Honest labelling.** Every line and read-back shows where it ran ("on this computer" or "via cloud"), read from the SDK's `inferenceSource`.
- **Model download.** `initializeDeviceModel()` fetches Gemini Nano after a click, with a progress bar.
- **Resilience.** Transient cloud errors (503/429) are retried with exponential backoff.

### The privacy flow

```
 your lines ──► Gemini Nano (on device) ──► the other person answers
                                │
            "That's enough. Read it back."
                                │
 script ──► Gemini Nano finds names, places, amounts, dates (on device)
                                │
            You see exactly what will be sent, and can edit it
                                │
 stand-in text only ──► Gemini in the cloud ──► read-back + card
                                │
            Stand-ins swapped back for real names (on device)
```

## Firebase products used

- **Firebase AI Logic** (Gemini Developer API backend) for all inference, on-device and cloud.
- **App Check** with reCAPTCHA Enterprise on the hosted site, and a debug token for local development. Enforced for AI Logic.
- **Remote Config** for the cloud model name and an optional coaching instruction, so the model can be switched without redeploying ([`remoteconfig.template.json`](remoteconfig.template.json)).
- **Firebase Hosting** for the live PWA.

Rehearsals, scripts and cards are stored only in the browser (IndexedDB). There is no account and no server copy, on purpose.

## Try it (for judges)

1. Open https://dryrun-hybrid-13737.web.app in **desktop Chrome**.
2. **For on-device inference:** Chrome needs its built-in model. In `chrome://flags`, enable **"Gemma 4 for Built-in AI"** (Gemini Nano 4) and relaunch. Dry Run shows a "Download it" button the first time; the model is a one-off download of about 4 GB. Chrome's hardware requirements for built-in AI apply.
3. Pick a conversation, for example *Two years on the same salary*, and press **Let Nadia start**. Each reply is labelled *on this computer*.
4. After a few lines, press **That's enough. Read it back.** You'll see what Nano swapped out and the exact text that would be sent. Press **Send it for a read-back**.
5. **To see the cloud fallback** on a machine that has Nano, open https://dryrun-hybrid-13737.web.app/?device=cloud. That simulates a phone: replies are labelled *via cloud*. Or just open the app on a phone.
6. Turn the Wi-Fi off during a rehearsal (on-device mode). It keeps working.

No login is needed.

## Run it yourself

Requirements: Node 22+, a Firebase project, desktop Chrome with built-in AI.

1. Create a Firebase project and add a **Web app**.
2. **AI Logic:** in the Firebase console, open AI Logic, click *Get started* and choose the **Gemini Developer API**.
3. **App Check:** register the web app with **reCAPTCHA Enterprise** (create a website key for your hosting domain). For local development, add a **debug token** under *Manage debug tokens*.
4. Copy `.env.example` to `.env` and fill in your web app config, the reCAPTCHA site key and the debug token. `.env` is git-ignored; never commit it.
5. Install and run:

   ```bash
   npm install
   npm run dev
   ```

6. Optional: publish the Remote Config template and deploy hosting.

   ```bash
   npx firebase-tools deploy --only remoteconfig,hosting
   ```

## Project structure

```
src/
  ai.ts         Firebase AI Logic: the five model configurations, prompts, streaming, fallback
  scrub.ts      Stand-ins: swapping names, places, amounts and dates out and back in
  scenarios.ts  The 14 written scenarios: people, situations, likely pushback
  main.ts       The interface: library, brief, script, stand-ins, read-back, card
  firebase.ts   Firebase app, App Check, Remote Config
  speech.ts     Optional dictation and read-aloud using the browser's speech engines
  store.ts      Local storage (IndexedDB)
```

## Built during the hackathon

All of Dry Run was built during the #BuildHybridAI submission period (November 2026). There is no pre-existing code.

- **AI coding assistant:** built with Claude Code.
- **Libraries:** `firebase` (AI Logic, App Check, Remote Config), `idb-keyval`, `vite`, `vite-plugin-pwa`, TypeScript.
- **Fonts** (SIL Open Font License, self-hosted through Fontsource): Newsreader, Public Sans, Caveat.
- **Browser APIs that aren't generative AI:** the Web Speech API is used only for optional dictation of your lines and reading their lines aloud. All generated text comes from Firebase AI Logic.

## What it isn't

Dry Run is a place to get the first clumsy version out of your mouth. It isn't therapy, and it isn't legal or HR advice.

## License

[Apache License 2.0](LICENSE)
