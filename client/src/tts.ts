import { api } from "./api";

/* ---------------- Platform voice (صوت المنصة) ----------------
   Mai's rules for «استمع للشرح»: the voice comes FROM THE
   PLATFORM ITSELF and starts at once. One MALE teacher voice
   only — never a woman, not even for one chunk. It reads the
   CURRENT explanation text it is given, Arabic parts in Arabic
   and English parts in English with automatic switching, and
   delivery follows the text's own register.

   Egyptian neural voice (Mai, 2026-12-16 — Piper rejected
   completely): the tiny-voca-neural-egyptian man generated ON
   THE PLATFORM SERVER is the only «استمع للشرح» engine —
   Cairene dialect, English read as English inside Arabic. No external
   service, no API key, no quota, no allowed count and no
   per-request cost, however many students listen. The shared
   audio cache stays: a segment already heard replays from the
   server cache without regenerating, and this session caches
   segment URLs too. There is deliberately NO Gemini/Groq chain
   and NO device-voice fallback for this voice anymore — if the
   local engine truly cannot speak a segment, the student sees
   one clear honest note and the written explanation remains
   complete. */

/* The narration language comes from the TEXT being read, never from a
   fixed setting: count Arabic letters vs Latin letters — whichever
   script dominates wins. */
export function detectSpeechLang(text: string): "ar" | "en" {
  const ar = (text.match(/[؀-ۿ]/g) ?? []).length;
  const en = (text.match(/[A-Za-z]/g) ?? []).length;
  return ar >= en ? "ar" : "en";
}

export type SpeechChunk = { text: string; lang: "ar" | "en"; dialect: "eg" | "msa" };

const AR_CHAR = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const EN_CHAR = /[A-Za-z]/;
/* Egyptian-colloquial markers: if an Arabic part carries any of
   these, it is everyday Egyptian speech and must be SPOKEN as
   Egyptian; an Arabic part without them is fusha and is read at a
   natural reading pace. */
const EG_MARKERS = /عشان|علشان|كده|كدا|ازاي|إزاي|ازاى|أوي|اوى|دلوقتي|دلوقتى|لسه|برضه|برضو|مش|عايز|عاوز|عايزة|هيبقى|هتبقى|هنعمل|هعمل|يعني|يعنى|ليه|فين|امتى|إمتى|ازيك|إزيك/;

function dialectOf(arText: string): "eg" | "msa" {
  return EG_MARKERS.test(arText) ? "eg" : "msa";
}

/* Read-aloud cleaning: links, markdown marks, table pipes and
   pictographs are never spoken — only the explanation's words. */
function cleanSpeechText(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/\|/g, " ")
    .replace(/-{2,}/g, " ")
    .replace(/[*#`_>]/g, "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/* Split the text into runs of one script. Digits, spaces and
   punctuation are neutral: they travel with the run before them,
   so «الشبكة (Network) هي» becomes Arabic / English / Arabic runs
   and each run is spoken in its own language. */
function scriptRuns(text: string): { text: string; lang: "ar" | "en" }[] {
  const raw: { text: string; lang: "ar" | "en" | null }[] = [];
  for (const ch of text) {
    const lang = AR_CHAR.test(ch) ? "ar" : EN_CHAR.test(ch) ? "en" : null;
    const last = raw[raw.length - 1];
    if (last && last.lang === lang) last.text += ch;
    else raw.push({ text: ch, lang });
  }
  const out: { text: string; lang: "ar" | "en" }[] = [];
  let leading = "";
  for (const r of raw) {
    if (r.lang === null) {
      const prev = out[out.length - 1];
      if (prev) prev.text += r.text;
      else leading += r.text;
      continue;
    }
    const prev = out[out.length - 1];
    if (prev && prev.lang === r.lang) prev.text += leading + r.text;
    else out.push({ text: leading + r.text, lang: r.lang });
    leading = "";
  }
  if (leading) {
    const prev = out[out.length - 1];
    if (prev) prev.text += leading;
  }
  return out.filter((r) => r.text.trim().length > 0);
}

const MAX_CHUNK = 170; // sentence-sized chunks so playback flows and never stalls

/* The full narration plan for a text: ordered chunks, each with
   its OWN language and (for Arabic) its OWN dialect, sentence-sized
   (≤ ~170 chars) so playback flows chunk by chunk. */
export function speechChunks(text: string): SpeechChunk[] {
  const clean = cleanSpeechText(text);
  if (!clean) return [];
  const chunks: SpeechChunk[] = [];
  // Code-switching voice (Mai, 2026-12-16): an Arabic-dominant
  // explanation stays ONE Arabic flow — English terms inside it
  // are read as English by the engine itself, with no mid-sentence
  // voice switch. Only English-dominant text (Languages track)
  // is chunked by script runs as before.
  const runs = detectSpeechLang(clean) === "ar"
    ? [{ text: clean, lang: "ar" as const }]
    : scriptRuns(clean);
  for (const run of runs) {
    const parts = run.text.match(/[^.。؟?!…\n]+[.。؟?!…]*/g) ?? [run.text];
    let cur = "";
    const push = (t: string) => {
      const s = t.trim();
      if (s) chunks.push({ text: s, lang: run.lang, dialect: run.lang === "ar" ? dialectOf(s) : "eg" });
    };
    for (const rawPart of parts) {
      const p = rawPart.trim();
      if (!p) continue;
      if (p.length > MAX_CHUNK) {
        if (cur) { push(cur); cur = ""; }
        for (let i = 0; i < p.length; i += MAX_CHUNK) push(p.slice(i, i + MAX_CHUNK));
        continue;
      }
      if (cur && cur.length + p.length + 1 > MAX_CHUNK) { push(cur); cur = p; }
      else cur = cur ? `${cur} ${p}` : p;
    }
    if (cur) push(cur);
  }
  return chunks;
}

/* Segments for the SERVER voice: the sentence chunks above are
   merged back into pieces (same language AND same dialect only,
   so a segment never mixes Arabic with English or Egyptian with
   fusha). Since the local open-source engine became primary
   (2026-12-11) there is no request quota to protect, so sizing
   follows generation speed instead: the FIRST segment is kept
   short (~110 chars, split at a clause mark when the first
   sentence is longer) so the sound starts within a couple of
   seconds, and the rest run to ~420 chars — each one generates
   well inside the previous segment's playing time, with two
   segments prefetched ahead. */
export function speechSegments(text: string): SpeechChunk[] {
  const chunks = speechChunks(text);
  const segments: SpeechChunk[] = [];
  for (const c of chunks) {
    const cap = segments.length === 0 ? 110 : 420;
    const prev = segments[segments.length - 1];
    if (prev && prev.lang === c.lang && prev.dialect === c.dialect && prev.text.length + c.text.length + 1 <= cap) {
      prev.text = `${prev.text} ${c.text}`;
    } else {
      segments.push({ ...c });
    }
  }
  const first = segments[0];
  if (first && first.text.length > 130) {
    // A long opening sentence would delay the first sound: speak
    // its first clause now and let the remainder follow as the
    // next segment (same language and dialect, order preserved).
    const cut = Math.max(
      first.text.lastIndexOf("،", 130),
      first.text.lastIndexOf(",", 130),
      first.text.lastIndexOf(";", 130),
      first.text.lastIndexOf(" ", 110),
    );
    if (cut > 40) {
      const head = first.text.slice(0, cut + 1).trim();
      const tail = first.text.slice(cut + 1).trim();
      if (head && tail) {
        segments.splice(0, 1, { ...first, text: head }, { ...first, text: tail });
      }
    }
  }
  return segments;
}

/* The one honest failure note (Mai's rule, 2026-12-10): when a
   narration could not speak a single segment, the student sees
   THIS — a plain statement of fact, in the explanation's own
   language. It never blames his connection and never orders him
   to press again; the written explanation in front of him is
   complete either way. */
export function speechFailureMessage(text: string): string {
  return detectSpeechLang(text) === "en"
    ? "🔇 The voice could not play this time — the written explanation in front of you is complete as it is."
    : "🔇 الصوت مقدرش يشتغل المرة دي — والشرح المكتوب قدامك كامل زي ما هو.";
}

/* ---------- ONE male voice per language, picked by the platform ----------
   Speech engines do not expose a gender flag, so the platform
   identifies men's voices by their well-known names and NEVER
   picks a voice whose name belongs to a woman. The pick is cached
   per language for the whole session: the same man reads the first
   chunk and the last, in both languages — two voices alternating
   is exactly the bug Mai reported and it cannot recur. */
const MALE_VOICE_NAMES = [
  "shakir", "salim", "naayf", "hamed", "majed", "omar", "karim", "tariq",
  "ahmed", "youssef", "adam", "ziad", "amr", "hassan", "ibrahim", "khaled",
  "david", "christopher", "guy", "eric", "roger", "brian", "george", "ryan",
  "daniel", "mark", "alex", "fred", "james", "john", "michael", "william",
  "richard", "thomas", "andrew", "peter", "paul", "martin", "stefan", "hans",
  "jorge", "carlos", "pablo", "uk english male", "us english male",
];
const FEMALE_VOICE_NAMES = [
  "salma", "laila", "layla", "amira", "hala", "zariyah", "maryam", "fatima",
  "aisha", "noura", "sara", "huda", "rania", "dalia", "zira", "samantha",
  "victoria", "karen", "moira", "fiona", "susan", "catherine", "joana",
  "lucia", "elena", "maria", "anna", "emma", "olivia", "sophia", "ava",
  "female", "woman",
];

const maleVoiceCache = new Map<"ar" | "en", SpeechSynthesisVoice | null>();

function pickMaleVoice(lang: "ar" | "en"): SpeechSynthesisVoice | null {
  const cached = maleVoiceCache.get(lang);
  if (cached !== undefined) return cached;
  let picked: SpeechSynthesisVoice | null = null;
  try {
    const voices = window.speechSynthesis?.getVoices() ?? [];
    const prefix = lang === "ar" ? "ar" : "en";
    const inLang = voices.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(prefix));
    const named = (v: SpeechSynthesisVoice, list: string[]) => {
      const n = v.name.toLowerCase();
      return list.some((w) => n.includes(w));
    };
    // STRICT (2026-12-10): only a name-verified man's voice
    // qualifies. There is deliberately NO «not a known woman»
    // fallback tier anymore — unnamed voices (Google's Arabic
    // voice is a woman) slipped through it and produced the
    // man/woman alternation Mai reported. No verified man on this
    // device → the segment is left to the platform server voice.
    const men = inLang.filter((v) => named(v, MALE_VOICE_NAMES) && !named(v, FEMALE_VOICE_NAMES));
    const region = lang === "ar" ? "ar-eg" : "en-us";
    picked = men.find((v) => v.lang.toLowerCase().replace("_", "-") === region)
      ?? men[0]
      ?? null;
  } catch { picked = null; }
  // Cache only a real pick; a null stays uncached so a voices list
  // that loads late (voiceschanged) can still yield the man's voice.
  if (picked) maleVoiceCache.set(lang, picked);
  return picked;
}

/* Wait briefly for the browser's voice list to arrive (it is often
   empty until `voiceschanged` fires); resolves either way so the
   narration never waits on it. */
function voicesReady(): Promise<void> {
  return new Promise((resolve) => {
    try {
      const synth = window.speechSynthesis;
      if (!synth || synth.getVoices().length > 0) { resolve(); return; }
      let done = false;
      const finish = () => { if (!done) { done = true; resolve(); } };
      synth.addEventListener?.("voiceschanged", finish, { once: true });
      window.setTimeout(finish, 700);
    } catch { resolve(); }
  });
}

function base64ToObjectUrl(b64: string, mimeType: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export type NarratorCallbacks = { onDone: () => void; onError: (msg: string) => void; onStart?: () => void };
export type Narrator = {
  play: (text: string, cb: NarratorCallbacks) => void;
  stop: () => void;
  /* Ordinary-video-player controls (Mai, 2026-12-11): the lesson
     video pauses/resumes its narration in place, and its speed and
     volume controls act on the voice itself. */
  pause: () => void;
  resume: () => void;
  setRate: (rate: number) => void;
  setVolume: (volume: number) => void;
  isPlaying: () => boolean;
  playingText: () => string;
};

/* Session cache of platform-generated audio, keyed by the exact
   segment (language + dialect + text): a segment the server has
   already voiced in this session is replayed from memory, so
   re-listening and repeated phrases never burn another request
   against the engines' quotas. Capped; oldest entries are revoked
   as new ones arrive. These URLs live for the whole session and
   are NOT revoked when a narration stops. */
const sessionAudioCache = new Map<string, string>();
function cachedSegmentUrl(key: string): string | null {
  return sessionAudioCache.get(key) ?? null;
}
function storeSegmentUrl(key: string, url: string) {
  sessionAudioCache.set(key, url);
  while (sessionAudioCache.size > 48) {
    const oldest = sessionAudioCache.keys().next().value as string | undefined;
    if (oldest === undefined) break;
    const u = sessionAudioCache.get(oldest);
    sessionAudioCache.delete(oldest);
    if (u && u !== url) { try { URL.revokeObjectURL(u); } catch { /* noop */ } }
  }
}

export type VoiceKind = "lesson-eg2" | "video";
const allNarrators = new Set<Narrator>();
function createNarrator(voiceKind: VoiceKind = "lesson-eg2"): Narrator {
  let gen = 0;
  let audio: HTMLAudioElement | null = null;
  let playing = false;
  let paused = false;
  let rate = 1;
  let volume = 1;
  let currentText = "";

  const stopAudio = () => {
    if (audio) {
      try { audio.pause(); } catch { /* noop */ }
      audio.onended = null;
      audio.onerror = null;
      audio = null;
    }
  };
  const stopSynth = () => {
    try { window.speechSynthesis?.cancel(); } catch { /* noop */ }
  };
  const stop = () => {
    gen += 1;
    playing = false;
    paused = false;
    currentText = "";
    stopAudio();
    stopSynth();
  };
  /* Pause in place (video player): the current segment's audio
     freezes where it is; resume continues the same segment. While
     paused, a segment that finishes generating does not start
     until resume (see playSegment). */
  const pause = () => {
    paused = true;
    if (audio) { try { audio.pause(); } catch { /* noop */ } }
    try { window.speechSynthesis?.pause(); } catch { /* noop */ }
  };
  const resume = () => {
    paused = false;
    if (audio && playing) { void audio.play().catch(() => undefined); }
    try { window.speechSynthesis?.resume(); } catch { /* noop */ }
  };
  const setRate = (r: number) => {
    rate = Math.min(2, Math.max(0.5, r));
    if (audio) { try { audio.playbackRate = rate; } catch { /* noop */ } }
  };
  const setVolume = (v: number) => {
    volume = Math.min(1, Math.max(0, v));
    if (audio) { try { audio.volume = volume; } catch { /* noop */ } }
  };

  const play = (text: string, cb: NarratorCallbacks) => {
    // One voice at a time on the whole platform: starting the
    // video narration stops «استمع للشرح» and vice versa.
    for (const other of allNarrators) if (other !== self) other.stop();
    try { window.dispatchEvent(new CustomEvent("mdrwsk:stop-podcast")); } catch { /* noop */ }
    stop();
    playing = true;
    currentText = text;
    const my = gen;
    const segments = speechSegments(text.slice(0, 4000));
    if (segments.length === 0) { playing = false; cb.onDone(); return; }
    let started = false;
    const markStarted = () => {
      if (my !== gen || started) return;
      started = true;
      cb.onStart?.();
    };
    const finish = () => {
      if (my !== gen) return;
      playing = false;
      currentText = "";
      stopAudio();
      stopSynth();
      // Honest ending (Mai, 2026-12-10): if at least one segment
      // was actually heard, the narration simply completes. If
      // NOTHING could be spoken at all, the failure is reported
      // through onError so the student SEES a clear note — never
      // total silence with no sound and no word.
      if (started) cb.onDone();
      else cb.onError(speechFailureMessage(text));
    };

    /* --- Platform server audio for one segment, session-cached.
       Any failure resolves null and the segment falls back to the
       local engine below. --- */
    const serverUrlPromises = new Map<number, Promise<string | null>>();
    const fetchServerUrl = (i: number): Promise<string | null> => {
      const hit = serverUrlPromises.get(i);
      if (hit) return hit;
      const p = (async () => {
        const seg = segments[i];
        if (!seg) return null;
        const key = `${voiceKind}|${seg.lang}|${seg.dialect}|${seg.text}`;
        const cached = cachedSegmentUrl(key);
        if (cached) return cached;
        try {
          const r = await api.synthesizeSpeech({ text: seg.text, lang: seg.lang, dialect: seg.lang === "ar" ? seg.dialect : undefined, voice: voiceKind });
          // A segment already voiced for any student comes back as
          // a shared-cache URL and plays at once; fresh audio
          // arrives as base64. Either way this session keeps the
          // URL so replays never ask the server again.
          let url = r.audioBase64 ? base64ToObjectUrl(r.audioBase64, r.mimeType) : r.audioUrl;
          if (!r.audioBase64 && r.audioUrl) {
            // Last-resort cached URL: pull it into an object URL
            // first, which plays reliably inside the platform frame.
            try {
              const res = await fetch(r.audioUrl);
              if (res.ok) url = URL.createObjectURL(await res.blob());
            } catch { /* direct URL remains the fallback */ }
          }
          storeSegmentUrl(key, url);
          return url;
        } catch { return null; }
      })();
      serverUrlPromises.set(i, p);
      return p;
    };

    /* --- Local fallback for one segment: the browser engine, but
       ONLY with a name-verified man's voice (see pickMaleVoice).
       The segment is spoken in its sentence chunks; a chunk with
       no verified man is skipped. done() fires when the segment
       has been fully attempted. --- */
    const speakLocally = (seg: SpeechChunk, done: () => void) => {
      done(); return; // option 2: no device voices — local server voice only
      const parts = speechChunks(seg.text);
      let j = 0;
      const step = () => {
        if (my !== gen) return;
        if (j >= parts.length) { done(); return; }
        const c = parts[j]!;
        j += 1;
        let voice: SpeechSynthesisVoice | null = null;
        try { voice = window.speechSynthesis ? pickMaleVoice(c.lang) : null; } catch { voice = null; }
        if (!voice || !window.speechSynthesis) { step(); return; }
        try {
          const u = new SpeechSynthesisUtterance(c.text);
          u.voice = voice;
          u.lang = voice.lang;
          // Register follows the text itself: Egyptian colloquial a
          // touch livelier, fusha a calm natural reading pace,
          // English a plain natural pace — never one stiff cadence.
          u.rate = c.lang === "en" ? 1.0 : c.dialect === "eg" ? 1.04 : 0.97;
          u.pitch = 0.92;
          let advanced = false;
          const advance = () => { if (!advanced && my === gen) { advanced = true; step(); } };
          u.onstart = markStarted;
          u.onend = advance;
          u.onerror = advance; // a failed chunk never stalls the narration
          // Watchdog: if the engine swallows this utterance without
          // ever firing an event, step past it instead of hanging —
          // but only once the engine itself reports it is no longer
          // speaking, so a slow-but-alive reading is never cut off.
          window.setTimeout(() => {
            if (advanced || my !== gen) return;
            try { if (!window.speechSynthesis.speaking && !window.speechSynthesis.pending) advance(); } catch { advance(); }
          }, 5000 + c.text.length * 140);
          window.speechSynthesis.resume();
          window.speechSynthesis.speak(u);
        } catch { step(); }
      };
      step();
    };

    /* --- The segment player: the PLATFORM server voice first
       (one man, same on every device). A segment the local
       server voice cannot speak is skipped and the narration
       flows on to the next. --- */
    const playSegment = (i: number) => {
      if (my !== gen) return;
      if (i >= segments.length) { finish(); return; }
      const seg = segments[i]!;
      const next = () => playSegment(i + 1);
      // Prefetch two segments ahead: the local engine generates
      // faster than playback, so the narration never waits.
      void fetchServerUrl(i + 1).catch(() => undefined);
      void fetchServerUrl(i + 2).catch(() => undefined);
      fetchServerUrl(i).then((url) => {
        if (my !== gen) return;
        if (!url) { speakLocally(seg, next); return; }
        stopAudio();
        const a = new Audio(url);
        a.playbackRate = rate;
        a.volume = volume;
        audio = a;
        let advanced = false;
        const advance = () => { if (!advanced && my === gen) { advanced = true; next(); } };
        a.onended = advance;
        a.onerror = () => { if (!advanced && my === gen) { advanced = true; speakLocally(seg, next); } };
        a.onplaying = markStarted;
        if (!paused) {
          a.play().then(markStarted).catch(() => { if (!advanced && my === gen && !paused) { advanced = true; speakLocally(seg, next); } });
        }
      }).catch(() => { if (my === gen) speakLocally(seg, next); });
    };

    void voicesReady().then(() => { if (my === gen) playSegment(0); });
  };
  const self: Narrator = { play, stop, pause, resume, setRate, setVolume, isPlaying: () => playing, playingText: () => currentText };
  allNarrators.add(self);
  return self;
}

let sharedNarrator: Narrator | null = null;
export function narrator(): Narrator {
  if (!sharedNarrator) sharedNarrator = createNarrator("lesson-eg2"); // approved eg2 voice (Mai, 2026-12-16)
  return sharedNarrator;
}

/* The lesson video's OWN narrator (Mai, 2026-12-11):
   a completely different man from the lesson voice, generated by
   the platform server itself — tiny-voca-neural-egyptian
   arzcs_male, a model trained on Cairene Egyptian Arabic with a
   neural vocoder (the first video voice sounded robotic and not
   Egyptian enough, so it was retired the same night): warm,
   deep, natural Egyptian delivery with real sentence pauses,
   like her reference video's narrator; Gemini Achird only while
   that installs. No device voices ever speak in the video. */
let sharedVideoNarrator: Narrator | null = null;
export function videoNarrator(): Narrator {
  if (!sharedVideoNarrator) sharedVideoNarrator = createNarrator("video");
  return sharedVideoNarrator;
}

/* «استمع للشرح» is a PLAY/STOP TOGGLE (Mai, 2026-12-10): pressing
   it while nothing is playing starts the narration; pressing the
   SAME explanation's button while it IS playing stops it at once
   («إيقاف الاستماع»). WHICH text plays is exact (Mai, 2026-12-10):
   the methods-grid button is pressed with the LAST explanation
   message, and each per-message button with ITS OWN message only —
   and pressing a DIFFERENT message's button while something else
   is playing switches straight to that message, never mixing two
   texts. If the narration could not speak ANYTHING at all, the
   failure is passed to onAlert so the student sees one clear,
   short note — never total silence, and never the old «check
   your connection» scolding. */
export function speakText(text: string, onAlert?: (msg: string) => void, onSpeakingChange?: (speaking: boolean) => void) {
  if (narrator().isPlaying() && narrator().playingText() === text) {
    narrator().stop();
    onSpeakingChange?.(false);
    return;
  }
  onSpeakingChange?.(true);
  narrator().play(text, {
    onDone: () => onSpeakingChange?.(false),
    onError: (msg) => { onSpeakingChange?.(false); onAlert?.(msg); },
    onStart: () => onSpeakingChange?.(true),
  });
}
