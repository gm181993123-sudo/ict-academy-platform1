import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import { accessibleLesson } from "./lessonLab";
import { narrator, videoNarrator } from "./tts";
import { type Bootstrap, type Lang } from "./shared";

/* «بودكاست المراجعة الصوتية» (Mai, 2026-12-12) — an episode
   for EVERY LESSON, never per unit: the episode follows the
   current session lesson and changes automatically with it.
   مستر ICT explains and عمر asks, from that lesson's stored
   school-book content only, in the fixed structure (daily-life
   analogy → book concepts → practical examples → two quick
   questions with answers → summary → next-episode lead-in
   naming none of the next lesson). Numbers in words, private
   inside the platform, no download/share/publishing. Earlier
   reached lessons stay open for review; future episodes are
   listed locked with no title or content, and the server
   enforces the exact-lesson frontier. Both improved voices are
   generated on the platform server by the local open-source
   engine — no external service, no quota. */

type Speaker = "teacher" | "omar";
interface Segment {
  speaker: Speaker;
  text: string;
  chapterIdx: number;
  estimated: number;
}

function fmt(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/* Segment cap (Mai, 2026-12-21 — «البودكاست مش شغال»): a turn is
   voiced in pieces of at most ~340 chars, not 650. The platform
   voice daemon speaks one segment at a time, so a 650-char piece
   (about 75 seconds of audio, ~2 MB) kept the student waiting on
   «بنجهّز الصوت…» and crowded the queue behind the prefetches;
   ~340-char pieces generate in a few seconds each and the next
   piece is ready long before the current one ends. */
const SEGMENT_CAP = 340;
function splitTurn(text: string): string[] {
  if (text.length <= SEGMENT_CAP) return [text];
  const sentences = text.match(/[^.。؟?!…]+[.。؟?!…]*/g) ?? [text];
  const out: string[] = [];
  let cur = "";
  for (const raw of sentences) {
    const part = raw.trim();
    if (!part) continue;
    if (cur && cur.length + part.length + 1 > SEGMENT_CAP) {
      out.push(cur);
      cur = part;
    } else {
      cur = cur ? `${cur} ${part}` : part;
    }
    while (cur.length > SEGMENT_CAP) {
      const cut = Math.max(cur.lastIndexOf("،", SEGMENT_CAP), cur.lastIndexOf(",", SEGMENT_CAP), cur.lastIndexOf(" ", SEGMENT_CAP - 30));
      const at = cut > 120 ? cut + 1 : SEGMENT_CAP;
      out.push(cur.slice(0, at).trim());
      cur = cur.slice(at).trim();
    }
  }
  if (cur) out.push(cur);
  return out.length ? out : [text.slice(0, SEGMENT_CAP)];
}

function base64ToObjectUrl(b64: string, mimeType: string): string {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

export function PodcastPanel({ data, lang, focusUnitId, focusLessonIdx }: {
  data: Bootstrap; lang: Lang; focusUnitId?: number; focusLessonIdx?: number;
}) {
  const en = lang === "en";
  const units = useMemo(
    () => data.units.filter((u) => u.grade === data.student.grade).sort((a, b) => a.orderIdx - b.orderIdx),
    [data.units, data.student.grade],
  );
  // One episode per LESSON in strict chain order.
  const lessons = useMemo(() => units.flatMap((unit) =>
    unit.lessons.map((lesson, li) => ({ unit, lesson, lessonIdx: li + 1 }))), [units]);
  const acc = accessibleLesson(data, units);
  const accKey = acc ? `${acc.unit.id}:${acc.lessonIdx + 1}` : "";
  const focusKey = focusUnitId && focusLessonIdx ? `${focusUnitId}:${focusLessonIdx}` : "";
  const focusPos = lessons.findIndex((x) => `${x.unit.id}:${x.lessonIdx}` === focusKey);
  const accPos = lessons.findIndex((x) => `${x.unit.id}:${x.lessonIdx}` === accKey);
  // The current episode is the accessible current lesson; a
  // Studio focus on an earlier reached lesson reviews that one.
  // It never points at a locked future lesson.
  const currentPos = focusPos >= 0 && focusPos <= accPos ? focusPos : Math.max(0, accPos);
  const currentKey = lessons[currentPos] ? `${lessons[currentPos]!.unit.id}:${lessons[currentPos]!.lessonIdx}` : "";
  const [manual, setManual] = useState<{ pos: number; atKey: string } | null>(null);
  const selectedIdx = manual && manual.atKey === currentKey && manual.pos <= accPos ? manual.pos : currentPos;
  const selected = lessons[selectedIdx];
  const placementDone = data.student.placement.done;
  // Button audit 2026-12-19: a brand-new student before his first
  // session has NO open episode yet — the frontier lesson is locked
  // and there is no completed lesson to fall back to. Show the lock
  // honestly instead of loading it and reporting «تعذّر تجهيز الحلقة».
  const frontierLocked = Boolean(acc?.locked);
  const selectedOpen = placementDone && Boolean(selected) && selectedIdx <= accPos && !(frontierLocked && selectedIdx === accPos);

  const episodeQuery = useQuery({
    queryKey: ["podcast-episode", selected?.unit.id, selected?.lessonIdx, data.student.track],
    queryFn: () => api.getPodcastEpisode({ unitId: selected!.unit.id, lessonIdx: selected!.lessonIdx }),
    enabled: Boolean(selected && selectedOpen),
    staleTime: Infinity,
  });
  const episode = episodeQuery.data;

  const segments = useMemo<Segment[]>(() => {
    if (!episode) return [];
    const charsPerSecond = episode.lang === "en" ? 16 : 8.4;
    return episode.chapters.flatMap((chapter, chapterIdx) =>
      chapter.turns.flatMap((turn) =>
        splitTurn(turn.text).map((text) => ({
          speaker: turn.speaker,
          text,
          chapterIdx,
          estimated: Math.max(2, text.length / charsPerSecond),
        })),
      ),
    );
  }, [episode]);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const urlsRef = useRef(new Map<number, string>());
  const pendingRef = useRef(new Map<number, Promise<string>>());
  const durationsRef = useRef(new Map<number, number>());
  const generationRef = useRef(0);
  // Episode generation: bumped on every episode reset so a segment
  // fetch still in flight for the PREVIOUS episode can never store
  // its audio under the new episode's segment index (switching
  // lessons quickly would otherwise replay the old lesson's voice).
  const episodeGenRef = useRef(0);
  const playingRef = useRef(false);
  const segmentRef = useRef(0);
  const [segmentIdx, setSegmentIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [ended, setEnded] = useState(false);
  const [position, setPosition] = useState(0);
  const [rate, setRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [durationVersion, setDurationVersion] = useState(0);

  const durations = segments.map((seg, i) => durationsRef.current.get(i) ?? seg.estimated);
  const totalDuration = durations.reduce((n, d) => n + d, 0);
  const chapterStarts = useMemo(() => {
    if (!episode) return [] as number[];
    return episode.chapters.map((_, chapterIdx) => {
      const first = segments.findIndex((s) => s.chapterIdx === chapterIdx);
      return durations.slice(0, Math.max(0, first)).reduce((n, d) => n + d, 0);
    });
    // durations intentionally recomputed from durationVersion too
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episode, segments, durationVersion]);

  const setPlayingBoth = (value: boolean) => {
    playingRef.current = value;
    setPlaying(value);
  };

  const stopAudio = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.onended = null;
      audio.onerror = null;
      audio.ontimeupdate = null;
      audio.onloadedmetadata = null;
      // The element itself is KEPT (Mai, 2026-12-21 podcast fix):
      // mobile browsers only allow play() on an element that was
      // already played inside the student's own tap. Throwing the
      // element away after every segment meant the next segment's
      // play() ran outside any tap and was refused silently —
      // the episode simply never sounded. One element, unlocked
      // by the play press, speaks every segment.
    }
  };

  /* Unlock playback inside the student's tap (2026-12-21): play a
     silent instant on the shared element synchronously in the
     press handler, so the real segment — which arrives seconds
     later after generation — may play on the same element without
     a second tap. */
  const unlockAudio = () => {
    try {
      if (!audioRef.current) audioRef.current = new Audio();
      const audio = audioRef.current;
      // A real segment already loaded means this element was
      // already unlocked by the press that loaded it — leave it.
      if (audio.src && !audio.src.startsWith("data:")) return;
      if (!audio.src) {
        audio.src = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
      }
      const p = audio.play();
      // Pause only the silent unlock clip itself: if the real
      // segment already replaced the source while this promise was
      // settling, pausing here would cut the episode's first sound
      // (the intermittent «press play, nothing sounds» race).
      if (p) p.then(() => { if (!playingRef.current && audio.src.startsWith("data:")) audio.pause(); }).catch(() => undefined);
    } catch { /* the real play press retries below */ }
  };

  const resetPlayer = () => {
    generationRef.current += 1;
    episodeGenRef.current += 1;
    stopAudio();
    urlsRef.current.forEach((url) => { try { URL.revokeObjectURL(url); } catch { /* noop */ } });
    urlsRef.current.clear();
    pendingRef.current.clear();
    durationsRef.current.clear();
    segmentRef.current = 0;
    setSegmentIdx(0);
    setPosition(0);
    setEnded(false);
    setError("");
    setLoading(false);
    setPlayingBoth(false);
    setDurationVersion((v) => v + 1);
  };

  useEffect(() => {
    resetPlayer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episode?.unitId, episode?.lessonIdx, episode?.lang]);

  useEffect(() => () => {
    generationRef.current += 1;
    stopAudio();
    audioRef.current = null;
    urlsRef.current.forEach((url) => { try { URL.revokeObjectURL(url); } catch { /* noop */ } });
  }, []);

  useEffect(() => {
    const pauseForNarration = () => {
      if (audioRef.current && playingRef.current) {
        audioRef.current.pause();
        setPlayingBoth(false);
      }
    };
    window.addEventListener("mdrwsk:stop-podcast", pauseForNarration);
    return () => window.removeEventListener("mdrwsk:stop-podcast", pauseForNarration);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchSegment = (index: number): Promise<string> => {
    const cached = urlsRef.current.get(index);
    if (cached) return Promise.resolve(cached);
    const pending = pendingRef.current.get(index);
    if (pending) return pending;
    const seg = segments[index];
    if (!seg || !episode) return Promise.reject(new Error("missing segment"));
    const episodeGen = episodeGenRef.current;
    const promise = api.synthesizeSpeech({
      text: seg.text,
      lang: episode.lang,
      dialect: episode.lang === "ar" ? "eg" : undefined,
      // Approved eg2 delivery for both speakers (Mai, 2026-12-16).
      voice: seg.speaker === "teacher" ? "podcast-teacher-eg2" : "podcast-omar-eg2",
    }).then(async (r) => {
      let url = r.audioBase64 ? base64ToObjectUrl(r.audioBase64, r.mimeType) : r.audioUrl;
      if (!r.audioBase64 && r.audioUrl) {
        try {
          const res = await fetch(r.audioUrl);
          if (res.ok) url = URL.createObjectURL(await res.blob());
        } catch { /* direct URL fallback */ }
      }
      if (!url) throw new Error("empty audio");
      // Store only if this fetch still belongs to the episode on
      // screen; a stale fetch's audio is returned to its (already
      // superseded) caller but never cached for the new episode.
      if (episodeGen === episodeGenRef.current) urlsRef.current.set(index, url);
      return url;
    }).finally(() => {
      if (episodeGen === episodeGenRef.current) pendingRef.current.delete(index);
    });
    pendingRef.current.set(index, promise);
    return promise;
  };

  /* Prepare the first two segments as soon as the episode opens
     (2026-12-21): generation starts while the student is still
     reading the panel, so pressing play sounds at once instead of
     waiting on the voice daemon. Nothing plays by itself. */
  useEffect(() => {
    if (!episode || segments.length === 0) return;
    void fetchSegment(0).catch(() => undefined);
    void fetchSegment(1).catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [episode?.unitId, episode?.lessonIdx, episode?.lang]);

  /* One automatic retry (2026-12-21): a cold voice daemon (it
     rests after 45 idle minutes) can miss the very first request
     while it wakes; the student must not be the retry button. */
  const fetchSegmentWithRetry = async (index: number): Promise<string> => {
    try {
      return await fetchSegment(index);
    } catch {
      await new Promise((r) => window.setTimeout(r, 1500));
      return fetchSegment(index);
    }
  };

  const playSegment = async (index: number, offset = 0, autoplay = true) => {
    if (!episode || index < 0 || index >= segments.length) return;
    const generation = ++generationRef.current;
    segmentRef.current = index;
    setSegmentIdx(index);
    setEnded(false);
    setError("");
    setLoading(true);
    const before = durations.slice(0, index).reduce((n, d) => n + d, 0);
    setPosition(before + offset);
    try {
      const url = await fetchSegmentWithRetry(index);
      if (generation !== generationRef.current) return;
      void fetchSegment(index + 1).catch(() => undefined);
      stopAudio();
      const audio = audioRef.current ?? new Audio();
      audioRef.current = audio;
      audio.src = url;
      audio.preload = "auto";
      audio.playbackRate = rate;
      audio.volume = volume;
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          durationsRef.current.set(index, audio.duration);
          setDurationVersion((v) => v + 1);
        }
        if (offset > 0) {
          try { audio.currentTime = Math.min(offset, Math.max(0, audio.duration - 0.1)); } catch { /* noop */ }
        }
      };
      audio.ontimeupdate = () => {
        if (generation !== generationRef.current) return;
        const start = segments.slice(0, index).reduce(
          (n, seg, i) => n + (durationsRef.current.get(i) ?? seg.estimated),
          0,
        );
        setPosition(start + audio.currentTime);
      };
      audio.onended = () => {
        if (generation !== generationRef.current) return;
        if (index + 1 < segments.length) {
          void playSegment(index + 1, 0, true);
        } else {
          setPlayingBoth(false);
          setEnded(true);
          setPosition(totalDuration);
        }
      };
      audio.onerror = () => {
        if (generation !== generationRef.current) return;
        setLoading(false);
        setPlayingBoth(false);
        setError(en ? "This part could not play. Press retry and it will be generated again on the platform server." : "المقطع ده مقدرش يشتغل. دوس إعادة المحاولة وهيتولد من جديد على سيرفر المنصة.");
      };
      setLoading(false);
      if (autoplay) {
        narrator().stop();
        videoNarrator().stop();
        await audio.play();
        if (generation === generationRef.current) setPlayingBoth(true);
      } else {
        setPlayingBoth(false);
      }
    } catch {
      if (generation !== generationRef.current) return;
      setLoading(false);
      setPlayingBoth(false);
      setError(en ? "The platform voice could not generate this part. Press retry — no part of the episode is skipped." : "صوت المنصة مقدرش يولّد المقطع ده. دوس إعادة المحاولة — مفيش جزء من الحلقة هيتخطى.");
    }
  };

  const togglePlay = () => {
    if (!episode || segments.length === 0) return;
    unlockAudio();
    if (playing && audioRef.current) {
      audioRef.current.pause();
      setPlayingBoth(false);
      return;
    }
    if (ended) {
      void playSegment(0, 0, true);
      return;
    }
    if (audioRef.current && audioRef.current.src && !audioRef.current.src.startsWith("data:")) {
      narrator().stop();
      videoNarrator().stop();
      void audioRef.current.play().then(() => setPlayingBoth(true)).catch(() => {
        void playSegment(segmentRef.current, audioRef.current?.currentTime ?? 0, true);
      });
      return;
    }
    void playSegment(segmentRef.current, 0, true);
  };

  const seekTo = (target: number) => {
    if (!episode || segments.length === 0) return;
    unlockAudio();
    const clamped = Math.min(Math.max(0, target), Math.max(0, totalDuration - 0.2));
    let accSec = 0;
    let index = segments.length - 1;
    let offset = 0;
    for (let i = 0; i < segments.length; i++) {
      const d = durations[i] ?? segments[i]!.estimated;
      if (clamped < accSec + d) {
        index = i;
        offset = clamped - accSec;
        break;
      }
      accSec += d;
    }
    const wasPlaying = playingRef.current;
    void playSegment(index, offset, wasPlaying);
  };

  const currentSegment = segments[segmentIdx];
  const currentChapter = currentSegment ? episode?.chapters[currentSegment.chapterIdx] : undefined;

  const prevEpisodeIdx = selectedIdx > 0 ? selectedIdx - 1 : -1;
  const nextEpisodeIdx = selectedIdx + 1 <= accPos ? selectedIdx + 1 : -1;
  const goEpisode = (i: number) => { if (i < 0 || i > accPos) return; resetPlayer(); setManual({ pos: i, atKey: currentKey }); };
  const RATES = [1, 1.25, 1.5, 2, 0.75];
  const cycleRate = () => {
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length] ?? 1;
    setRate(next);
    if (audioRef.current) audioRef.current.playbackRate = next;
  };
  const progressPct = totalDuration > 0 ? Math.min(100, (position / totalDuration) * 100) : 0;
  const waveBars = [10, 18, 26, 14, 22, 30, 16, 24, 12, 20];

  if (!placementDone) {
    return (
      <section aria-label={en ? "Audio Review Podcast" : "بودكاست المراجعة الصوتية"} className="rounded-[var(--radius)] border-2 border-dashed border-[var(--gold)] bg-[var(--surface)] p-5 text-center">
        <p className="text-4xl" aria-hidden>🎙️</p>
        <h3 className="font-display mt-2 text-lg font-black">{en ? "Audio Review Podcast" : "بودكاست المراجعة الصوتية"}</h3>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[var(--dim)]">
          🔒 {en
            ? "The podcast opens after the placement exam, then each episode is for your current lesson in the strict mastery sequence."
            : "البودكاست بيفتح بعد امتحان تحديد المستوى، وبعده كل حلقة لدرسك الحالي في تسلسل الإتقان الصارم."}
        </p>
      </section>
    );
  }

  /* Player + episode list in the reference podcast's exact shape
     (Mai, 2026-12-12): dark emerald card with a gold rim, episode
     title, gold waveform, big gold play button with ±15 seconds,
     previous/next episode and speed, progress bar with duration —
     then the numbered episodes list with their times below. */
  return (
    <section aria-label={en ? "Audio Review Podcast" : "بودكاست المراجعة الصوتية"} className="overflow-hidden rounded-[var(--radius)] border-2 border-[var(--gold)] bg-[var(--surface)]">
      <div className="px-4 pt-4">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl text-white" style={{ background: "linear-gradient(150deg,#16324f,#0a1e3a)", border: "1.5px solid rgba(245,158,11,0.7)" }} aria-hidden>🎙️</span>
          <h3 className="font-display text-2xl font-black">{en ? "Audio Review Podcast" : "بودكاست المراجعة الصوتية"}</h3>
          <span className="ms-auto rounded-full border border-[var(--gold)] bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-extrabold text-[var(--gold)]">
            🔒 {en ? "Inside the platform only" : "داخل المنصة فقط"}
          </span>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-[var(--dim)]">
          {en
            ? "An audio review series from the book alone: an episode for every lesson — your current lesson first — in two voices, ending with two quick questions. Listen here inside the platform any time — especially on exam night."
            : "سلسلة مراجعة سمعية من الكتاب وحده: حلقة لكل درس — حلقة درسك الحالي أولًا — بصوتين وبالعربية الفصحى، وفي آخر كل حلقة سؤالان سريعان. اسمعها هنا داخل المنصة في أي وقت، وخاصة في ليلة الامتحان."}
        </p>
      </div>

      <div className="p-4">
        {frontierLocked && !episode && (
          <p className="py-10 text-center text-sm font-bold leading-relaxed text-[var(--dim)]" role="status">
            {en
              ? "🔒 Your first lesson episode opens with its class session (Sun/Tue/Thu at 5pm) — after the lesson is taught, its episode is ready here any time."
              : "🔒 حلقة درسك الأول هتتفتح مع حصته (الأحد والتلات والخميس الساعة ٥ المغرب) — وبعد ما الدرس يتشرح، حلقته هتبقى جاهزة هنا في أي وقت."}
          </p>
        )}
        {episodeQuery.isPending && selectedOpen && (
          <p className="py-10 text-center text-sm font-bold text-[var(--dim)]" role="status">
            {en ? "Preparing your current lesson episode from your book…" : "بنجهّز حلقة درسك الحالي من كتابك…"}
          </p>
        )}
        {episodeQuery.error && (
          <div className="py-8 text-center">
            <p className="text-sm font-bold">{en ? "The episode could not be prepared." : "تعذّر تجهيز الحلقة."}</p>
            <button type="button" onClick={() => episodeQuery.refetch()} className="btn-gold mt-3 rounded-full px-5 py-2 text-sm">
              {en ? "Try again" : "حاول مرة أخرى"}
            </button>
          </div>
        )}

        {episode && (
          <>
            <div className="rounded-3xl p-4 text-white sm:p-5" style={{ background: "linear-gradient(160deg,rgba(18,44,68,0.86) 0%,rgba(10,30,58,0.88) 55%,rgba(5,14,28,0.92) 100%)", border: "1.5px solid rgba(245,158,11,0.65)", boxShadow: "0 18px 40px rgba(2,6,20,0.45)" }}>
              <div className="flex items-start gap-3">
                <div className="flex shrink-0 flex-col items-center gap-1 rounded-2xl px-3 py-2.5" style={{ border: "1.5px solid rgba(245,158,11,0.55)", background: "rgba(245,158,11,0.08)" }}>
                  <span className="text-3xl" aria-hidden>🎧</span>
                  <span className="text-[11px] font-extrabold text-[#fbbf24]">{en ? `Lesson ${episode.lessonIdx}` : `الدرس ${episode.lessonIdx}`}</span>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-extrabold text-[#fbbf24]">
                    {en ? `Lesson episode · ${fmt(totalDuration)} minutes` : `حلقة الدرس · ${fmt(totalDuration)} دقيقة`}
                    {selectedIdx === currentPos ? (en ? " · your current lesson" : " · درسك الحالي") : (en ? " · review" : " · مراجعة")}
                  </p>
                  <h4 className="font-display mt-1 text-xl font-black leading-snug sm:text-2xl">{episode.title}</h4>
                  {episode.subtitle && <p className="mt-1 text-sm leading-relaxed text-white/70">{episode.subtitle}</p>}
                </div>
                <div className="flex shrink-0 items-end gap-1 pt-2" aria-hidden>
                  {waveBars.map((h, i) => (
                    <span key={i} className={playing ? "video-eq-bar" : undefined}
                      style={{ width: 3.5, height: h, borderRadius: 999, background: "#f59e0b", animationDelay: `${i * 0.09}s`, opacity: playing ? 1 : 0.55 }} />
                  ))}
                </div>
              </div>

              <div className="mt-4 flex items-center gap-3" dir="ltr">
                <span className="shrink-0 text-xs font-bold text-white/80">{fmt(position)} / {fmt(totalDuration)}</span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(1, totalDuration)}
                  step={0.1}
                  value={Math.min(position, totalDuration)}
                  onChange={(e) => seekTo(Number(e.target.value))}
                  aria-label={en ? "Episode progress" : "تقدم الحلقة"}
                  className="video-seek min-w-0 flex-1"
                  style={{ background: `linear-gradient(to right,#f59e0b ${progressPct}%,rgba(255,255,255,0.28) ${progressPct}%)` }}
                />
              </div>

              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                <button type="button" onClick={() => goEpisode(prevEpisodeIdx)} disabled={prevEpisodeIdx < 0}
                  aria-label={en ? "Previous episode" : "الحلقة السابقة"}
                  className="rounded-xl px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40"
                  style={{ border: "1.5px solid rgba(255,255,255,0.35)", background: "rgba(255,255,255,0.06)" }}>
                  ⏮ {en ? "Previous" : "السابقة"}
                </button>
                <button type="button" onClick={() => seekTo(position - 15)}
                  aria-label={en ? "Back fifteen seconds" : "رجوع خمس عشرة ثانية"}
                  className="rounded-xl px-4 py-2.5 text-sm font-extrabold text-white"
                  style={{ border: "1.5px solid rgba(255,255,255,0.35)", background: "rgba(255,255,255,0.06)" }}>
                  ⟲ {en ? "15s" : "١٥ ث"}
                </button>
                <button type="button" onClick={togglePlay} disabled={loading && !playing}
                  aria-label={playing ? (en ? "Pause episode" : "إيقاف الحلقة مؤقتًا") : ended ? (en ? "Replay episode" : "إعادة تشغيل الحلقة") : (en ? "Play episode" : "تشغيل الحلقة")}
                  className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full text-2xl text-[#231a02] disabled:opacity-60"
                  style={{ background: "linear-gradient(150deg,#fbbf24,#f59e0b)", boxShadow: "0 10px 26px rgba(245,158,11,0.45)" }}>
                  {loading && !playing ? "⏳" : playing ? "⏸" : ended ? "↺" : "▶"}
                </button>
                <button type="button" onClick={() => seekTo(position + 15)}
                  aria-label={en ? "Forward fifteen seconds" : "تقديم خمس عشرة ثانية"}
                  className="rounded-xl px-4 py-2.5 text-sm font-extrabold text-white"
                  style={{ border: "1.5px solid rgba(255,255,255,0.35)", background: "rgba(255,255,255,0.06)" }}>
                  {en ? "15s" : "١٥ ث"} ⟳
                </button>
                <button type="button" onClick={() => goEpisode(nextEpisodeIdx)} disabled={nextEpisodeIdx < 0}
                  aria-label={en ? "Next episode" : "الحلقة التالية"}
                  className="rounded-xl px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-40"
                  style={{ border: "1.5px solid rgba(255,255,255,0.35)", background: "rgba(255,255,255,0.06)" }}>
                  {en ? "Next" : "التالية"} ⏭
                </button>
                <button type="button" onClick={cycleRate}
                  aria-label={en ? `Playback speed ${rate} times — press to change` : `سرعة التشغيل ${rate} — اضغط للتغيير`}
                  className="rounded-xl px-4 py-2.5 text-sm font-extrabold text-white"
                  style={{ border: "1.5px solid rgba(255,255,255,0.35)", background: "rgba(255,255,255,0.06)" }}>
                  {en ? "Speed" : "السرعة"} {rate}×
                </button>
              </div>
              <div className="mt-2 flex items-center justify-center gap-2">
                <label className="flex items-center gap-2 text-xs font-extrabold text-white/70">
                  🔊
                  <input type="range" min={0} max={1} step={0.05} value={volume}
                    aria-label={en ? "Episode volume" : "مستوى صوت الحلقة"}
                    onChange={(e) => {
                      const value = Number(e.target.value);
                      setVolume(value);
                      if (audioRef.current) audioRef.current.volume = value;
                    }}
                    className="video-volume w-24" />
                </label>
                {loading && !playing && <span className="text-xs font-bold text-[#fbbf24]" role="status">{en ? "Preparing voice…" : "بنجهّز الصوت…"}</span>}
              </div>
            </div>

            <div className="mt-4 grid gap-2 sm:grid-cols-2">
              {([
                ["teacher", "👨‍🏫", en ? "Mr ICT" : "مستر ICT", en ? "Explains" : "بيشرح"],
                ["omar", "🧑", en ? "Omar" : "عمر", en ? "Asks the student's questions" : "بيسأل أسئلة الطالب"],
              ] as const).map(([speaker, icon, name, role]) => {
                const active = playing && currentSegment?.speaker === speaker;
                return (
                  <div key={speaker} aria-current={active ? "true" : undefined}
                    className={`flex items-center gap-3 rounded-2xl border px-3 py-3 ${active ? "border-[var(--gold)] bg-[var(--amber-soft)]" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                    <span className="text-2xl" aria-hidden>{icon}</span>
                    <span>
                      <span className="block text-sm font-black">{name}</span>
                      <span className="block text-xs font-semibold text-[var(--dim)]">{role}{active ? (en ? " · speaking now" : " · بيتكلم دلوقتي") : ""}</span>
                    </span>
                    {active && <span className="ms-auto flex items-end gap-0.5" aria-hidden>{[0, 1, 2, 3].map((i) => <span key={i} className="video-eq-bar" style={{ width: 3, height: 14, borderRadius: 999, background: "#f59e0b", animationDelay: `${i * 0.13}s` }} />)}</span>}
                  </div>
                );
              })}
            </div>

            <div className="mt-3 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-4 py-3" aria-live="polite">
              <p className="text-xs font-extrabold text-[var(--gold)]">
                {currentChapter?.title ?? (en ? "Episode" : "الحلقة")}
                {currentSegment ? ` · ${currentSegment.speaker === "teacher" ? (en ? "Mr ICT" : "مستر ICT") : (en ? "Omar" : "عمر")}` : ""}
              </p>
              <p className="mt-1 text-sm leading-relaxed">
                {ended
                  ? (en ? "The episode has ended. Press play to listen again." : "خلصت الحلقة. دوس تشغيل لو عايز تسمعها من الأول.")
                  : currentSegment?.text ?? (en ? "Press play to start the episode." : "دوس تشغيل عشان تبدأ الحلقة.")}
              </p>
            </div>

            {error && (
              <div className="mt-4 rounded-2xl border border-[var(--amber)] bg-[var(--amber-soft)] px-4 py-3 text-center" role="alert">
                <p className="text-sm font-bold">{error}</p>
                <button type="button" onClick={() => void playSegment(segmentRef.current, 0, true)} className="btn-gold mt-2 rounded-full px-5 py-2 text-sm">
                  {en ? "Retry this part" : "إعادة محاولة المقطع"}
                </button>
              </div>
            )}

            <div className="mt-5">
              <h5 className="text-sm font-black">{en ? "Episode chapters" : "فصول الحلقة"}</h5>
              <div className="mt-2 space-y-2">
                {episode.chapters.map((chapter, i) => (
                  <button key={`${chapter.title}-${i}`} type="button" onClick={() => seekTo(chapterStarts[i] ?? 0)}
                    aria-label={en ? `Go to chapter: ${chapter.title}` : `روح لفصل: ${chapter.title}`}
                    className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-2.5 text-start ${currentSegment?.chapterIdx === i ? "border-[var(--gold)] bg-[var(--amber-soft)]" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-black text-white" style={{ background: "linear-gradient(150deg,#16324f,#0a1e3a)" }} aria-hidden>{i + 1}</span>
                    <span className="min-w-0 flex-1 text-sm font-bold">{chapter.title}</span>
                    <span className="shrink-0 text-xs font-bold text-[var(--dim)]" dir="ltr">{fmt(chapterStarts[i] ?? 0)}</span>
                  </button>
                ))}
              </div>
            </div>

            <details className="mt-4 rounded-2xl border border-[var(--border)] bg-[var(--surface2)] px-4 py-3">
              <summary className="cursor-pointer text-sm font-black">{en ? "Full episode transcript" : "نص الحلقة الكامل"}</summary>
              <div className="mt-3 space-y-4">
                {episode.chapters.map((chapter, chapterIdx) => (
                  <div key={`${chapter.title}-${chapterIdx}`}>
                    <h6 className="text-sm font-black text-[var(--gold)]">{chapter.title}</h6>
                    <div className="mt-2 space-y-2">
                      {chapter.turns.map((turn, turnIdx) => (
                        <p key={turnIdx} className="text-sm leading-relaxed">
                          <strong>{turn.speaker === "teacher" ? (en ? "Mr ICT: " : "مستر ICT: ") : (en ? "Omar: " : "عمر: ")}</strong>
                          {turn.text}
                        </p>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </details>
          </>
        )}

        <div className="mt-6 border-t border-[var(--border)] pt-4">
          <h5 className="text-sm font-black">{en ? "The series" : "حلقات السلسلة"}</h5>
          <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
            {en
              ? "An episode for every lesson, starting with your current lesson. Future lesson episodes stay locked, with no title shown, until you reach them."
              : "حلقة لكل درس، تبدأ بدرسك الحالي، وحلقات الدروس اللي لسه موصلتلهاش تفضل مقفولة من غير عنوان لحد ما توصلها."}
          </p>
          <div className="mt-3 space-y-2">
            {lessons.map((entry, i) => {
              const open = placementDone && i <= accPos && !(frontierLocked && i === accPos);
              const done = data.partChecks.some((x) => x.unitId === entry.unit.id && x.lessonIdx === entry.lessonIdx && x.passed);
              const active = i === selectedIdx;
              return (
                <button key={`${entry.unit.id}:${entry.lessonIdx}`} type="button" disabled={!open}
                  onClick={() => goEpisode(i)}
                  aria-pressed={active}
                  aria-label={open
                    ? (en ? `Open lesson episode ${i + 1}: ${entry.lesson.title}` : `افتح حلقة الدرس ${i + 1}: ${entry.lesson.title}`)
                    : (en ? `Lesson episode ${i + 1} is locked` : `حلقة الدرس ${i + 1} مقفولة`)}
                  className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-start ${active && open ? "border-[var(--gold)] bg-[var(--amber-soft)]" : "border-[var(--border)] bg-[var(--surface2)]"} ${open ? "" : "opacity-60"}`}>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-base font-black text-[#fbbf24]" style={{ background: "linear-gradient(150deg,#16324f,#0a1e3a)" }} aria-hidden>{open ? i + 1 : "🔒"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-black">
                      {open ? entry.lesson.title : (en ? `Lesson episode ${i + 1}` : `حلقة درس ${i + 1}`)}
                      {i === currentPos && open && <span className="ms-2 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-extrabold">{en ? "Current lesson" : "الدرس الحالي"}</span>}
                      {done && open && <span aria-hidden> ✅</span>}
                    </span>
                    <span className="mt-0.5 block truncate text-xs font-semibold text-[var(--dim)]">
                      {open ? (en ? `From unit: ${entry.unit.titleEn || entry.unit.title}` : `من وحدة: ${entry.unit.title}`) : (en ? "Locked until you reach this lesson" : "مقفولة لحد ما توصل للدرس ده")}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-center gap-1">
                    <span className="text-xs font-black" dir="ltr">{active && episode ? fmt(totalDuration) : (en ? "Lesson" : "درس")}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-extrabold ${open ? "bg-[var(--amber-soft)] text-[var(--gold)]" : "bg-[var(--surface)] text-[var(--dim)]"}`}>
                      {open ? (en ? "Ready to listen" : "جاهزة للاستماع") : (en ? "Locked" : "مقفولة 🔒")}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
