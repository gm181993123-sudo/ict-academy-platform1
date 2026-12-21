import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { api, setSessionAuth } from "./api";
import { StudentView } from "./Student";
import { TeacherView } from "./Teacher";
import { StudentTeacherContentView, TeacherContentView } from "./TeacherContent";
import { ParentView } from "./Parent";
import { EntryScreen, type EntryResult } from "./Entry";
import { BgShapes3D, CelebrationConfetti } from "./fx";
import { PlatformLogo } from "./Logo";
import { type Lang } from "./shared";

type Role = "student" | "teacher" | "parent" | "teacherContent" | "studentContent";

// v33 FULL local wipe (Mai's instruction 2026-12-06: «صفر بيانات
// الطالب وبيانات المعلم من المنصة (تصفير كامل v33)» — she deletes
// the student row (pending) and the teacher row from the
// Sheet herself and ordered the platform zeroed completely so a
// brand-new teacher and a brand-new student can register from zero
// — the server-side wipe is ensureFreshStartV33; the two v28 honesty
// fixes stay exactly as they are: teacher bot buttons open the
// BARE bot link with no code in the URL, and «مربوط» reflects only
// the real bridge state, never a local claim; the saved cloud-link
// settings — bridge #14's URL and any saved Telegram Bot Token —
// are server-side settings and are NOT touched by this wipe): on
// load, EVERY locally stored key this platform ever wrote — every
// `mdrwsk-ldhky-*` cache/session key from all previous versions
// (v4–v32) — is removed outright from BOTH LocalStorage and
// SessionStorage instead of being revived, and the fresh state is
// cached under the new v33 key only.
try {
  for (const store of [localStorage, sessionStorage]) {
    const doomed: string[] = [];
    for (let i = 0; i < store.length; i++) {
      const k = store.key(i);
      if (k && k.startsWith("mdrwsk-ldhky-")) doomed.push(k);
    }
    doomed.forEach((k) => store.removeItem(k));
  }
} catch { /* storage blocked */ }
const IDLE_LIMIT_MS = 25 * 60 * 1000; // idle/fake sessions are closed after 25 min

// Platform palette (Mai's photo, 2026-12-12 evening — «نفس الاوان ال
// فى صورة»): the platform's own fixed colors are the photo's, sampled
// from it — deep navy-blue (#070d1d → #0c1d40 → steel #1c3d5c →
// teal-green #123830) with a glowing golden network mesh, a warm gold
// corner glow and sky-blue halos — blended into the animated background
// and elements in theme.css. They are NOT switchable themes: there
// are deliberately NO color-grade buttons anywhere. The only
// appearance control is the single dark/light toggle below. Any
// stale `mdrwsk-bg-theme` key saved by the old switcher is removed
// once here.
try { localStorage.removeItem("mdrwsk-bg-theme"); } catch { /* storage blocked */ }

// v41 account zero (Mai, 2026-12-21 — «صفر وانا هصفر الشيت»):
// one-time removal of every per-account trace this device kept —
// the student Telegram-link mirrors and the notebook position —
// so no previous login or link survives on the device either
// (the server-side zero is ensureAccountsZeroV41). The dark/light
// choice is a display preference, not an account, and stays.
try {
  if (localStorage.getItem("mdrwsk-accounts-zero-v41") !== "done") {
    for (const store of [localStorage, sessionStorage]) {
      const doomed: string[] = [];
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (k && (k.startsWith("mdrwsk-tg-linked-") || k === "mdrwsk-nb-pos")) doomed.push(k);
      }
      doomed.forEach((k) => store.removeItem(k));
    }
    localStorage.setItem("mdrwsk-accounts-zero-v41", "done");
  }
} catch { /* storage blocked */ }

// Dark / light mode (Mai's addition, 2026-12-08): the ONE clear
// appearance toggle at the top of the interface — dark or light,
// nothing else. The choice persists in localStorage (key kept
// outside the `mdrwsk-ldhky-` prefix so the v33 wipe never erases
// it) and index.html applies it before first paint. Since Mai's
// reference-photo palette (2026-12-12 evening — cream/gold/
// turquoise/light-blue with navy text and white glass cards), the
// LIGHT look is the platform's default face; the key was versioned
// (v2) so a previously saved dark choice does not hide the new
// colors, and anyone can still switch to dark with the same toggle.
type UiMode = "dark" | "light";
// v5 (Mai, 2026-12-13 — «رجع المنصه لشكل اللى قبل آخر تعديلين»):
// the platform is back to the shape before the picture edit and the
// fancier-buttons edit after it, so the LIGHT cream/gold royal face
// is the default again and the saved-mode key was versioned — a
// dark choice saved under v4 no longer hides it. The toggle still
// switches and persists under v5 (it reads «داكن 🌙» in light).
const UI_MODE_KEY = "mdrwsk-mode-v5";

function ModeToggle({ value, onChange, lang }: { value: UiMode; onChange: (m: UiMode) => void; lang: Lang }) {
  const light = value === "light";
  return (
    <button
      type="button"
      aria-pressed={light}
      aria-label={lang === "en" ? (light ? "Switch to dark mode" : "Switch to light mode") : (light ? "التبديل إلى الوضع الداكن" : "التبديل إلى الوضع الفاتح")}
      title={lang === "en" ? (light ? "Dark mode" : "Light mode") : (light ? "الوضع الداكن" : "الوضع الفاتح")}
      onClick={() => onChange(light ? "dark" : "light")}
      className="royal-btn text-[12px]"
    >
      <span className="royal-medal" aria-hidden>{light ? "🌙" : "☀️"}</span>
      {lang === "en" ? (light ? "Dark" : "Light") : (light ? "داكن" : "فاتح")}
    </button>
  );
}

export function App() {
  const [entered, setEntered] = useState<EntryResult | null>(null);
  const [role, setRole] = useState<Role>("student");
  // Dark/light mode: restored from the saved choice (light default,
  // as before the last two edits), applied on <html data-mode> so
  // theme.css flips the palette, and persisted on every toggle.
  const [uiMode, setUiMode] = useState<UiMode>(() => {
    try { return localStorage.getItem(UI_MODE_KEY) === "dark" ? "dark" : "light"; } catch { return "light"; }
  });
  useEffect(() => {
    document.documentElement.dataset.mode = uiMode;
    try { localStorage.setItem(UI_MODE_KEY, uiMode); } catch { /* storage blocked */ }
  }, [uiMode]);
  const [idleNotice, setIdleNotice] = useState(false);
  // Confetti celebration on a successful entry (visual only): a
  // one-shot burst of gold/sky/teal pieces rains over the dashboard
  // the moment any role signs in, then the layer removes itself.
  const [celebrate, setCelebrate] = useState(false);
  const celebrateTimer = useRef<number | null>(null);
  const qc = useQueryClient();
  const handleEnter = (r: EntryResult) => {
    // A new session never inherits the previous session's platform
    // state: drop it so this login fetches its own verified payload
    // (and preview can never flash a signed-in user's data).
    setIdleNotice(false);
    maintenanceFired.current = false;
    setSessionAuth(r.auth);
    setEntered(r);
    setRole(r.role);
    setCelebrate(true);
    if (celebrateTimer.current) window.clearTimeout(celebrateTimer.current);
    celebrateTimer.current = window.setTimeout(() => setCelebrate(false), 3400);
  };
  useEffect(() => {
    setSessionAuth(entered?.auth ?? null);
  }, [entered]);
  const [online, setOnline] = useState(() => (typeof navigator === "undefined" ? true : navigator.onLine));
  // The platform state refreshes itself in the background (Mai,
  // 2026-12-11 — no manual refresh): every two minutes and on
  // return to the tab, so a session time arriving, a homework
  // submission or a gate pass moves the boxes and the map on
  // their own. Lesson-flow steps themselves patch this cache
  // immediately from their mutation responses (Student.tsx).
  // SECURITY (audit correction): the platform state is fetched ONLY
  // after a role has signed in, carrying the credentials that login
  // verified; the server re-verifies them before returning any
  // personal row (preview mode sends none and gets the entry-safe
  // payload). Nothing personal is cached in localStorage anymore —
  // the old cache key is wiped above with every other legacy key.
  const boot = useQuery({
    queryKey: ["bootstrap", entered?.auth?.role ?? "", entered?.auth?.code ?? "", entered?.auth?.name ?? "", entered?.auth?.telegram ?? ""],
    queryFn: () => api.getBootstrap({ auth: entered!.auth }),
    enabled: Boolean(entered?.auth),
    refetchInterval: 120000, refetchOnWindowFocus: true,
  });
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  const data = boot.data;
  const offlineMode = !online;
  // Background maintenance AFTER the interface is on screen (Mai,
  // 2026-12-16 — entry must not wait): channel/Sheets sync, memo and
  // summary backfills and the Agent's homework duties used to block
  // sign-in inside getBootstrap. Fired once per session once data
  // has rendered; when it finishes, the bootstrap refreshes quietly
  // so anything it produced (homework, synced videos) appears.
  const maintenanceFired = useRef(false);
  const maintenanceBusy = useRef(false);
  useEffect(() => {
    if (!entered || !data) return;
    // Re-fired every minute while signed in (Mai, 2026-12-20 —
    // Sheet sync root cause): firing only once per sign-in meant
    // every event created during a session waited for the next
    // sign-in to reach the Sheet. Each sweep keeps its own
    // throttle, so the per-minute call is cheap, and the sync
    // itself stands aside in the reminder quiet window.
    const fire = () => {
      if (maintenanceBusy.current) return;
      maintenanceBusy.current = true;
      maintenanceFired.current = true;
      api.runPlatformMaintenance({})
        .then(() => qc.invalidateQueries({ queryKey: ["bootstrap"] }))
        .catch(() => { /* maintenance retries on the next minute/entry */ })
        .finally(() => { maintenanceBusy.current = false; });
    };
    fire();
    const iv = window.setInterval(fire, 60000);
    return () => window.clearInterval(iv);
  }, [entered, data, qc]);

  // Explanation pre-preparation behind the scenes (Mai, 2026-12-16 —
  // «ضيفه وجربه»): once a student session is on screen, the server
  // prepares his frontier lesson's explanations + comprehension
  // questions in the background so «اشرح» / «كمّل الشرح» answer
  // instantly. Nothing prepared is shown early and no lock changes —
  // the server serves a prepared text only at the student's own
  // press, only when it matches the live prompt exactly. Fired on
  // entry and re-fired every two minutes while the student session
  // lives (ready slots are a cheap hash check; each call continues
  // where the last stopped). Fire-and-forget: the interface never
  // waits for it.
  const prewarmBusy = useRef(false);
  const gameWarmBusy = useRef(false);
  useEffect(() => {
    if (!entered || entered.role !== "student" || !data) return;
    const fire = () => {
      if (!prewarmBusy.current) {
        prewarmBusy.current = true;
        api.prewarmExplanations({
          auth: entered.auth,
          scope: "current",
        }).catch(() => { /* preparation retries on the next tick/entry */ })
          .finally(() => { prewarmBusy.current = false; });
      }
      // Knowledge Cubes rounds prepare behind the scenes too (Mai,
      // 2026-12-19 — games took long to load): the current
      // lesson's Agent rounds are invented and cached while the
      // student browses, so opening any game/difficulty is
      // instant. Nothing prepared shows early; locks unchanged.
      if (!gameWarmBusy.current) {
        gameWarmBusy.current = true;
        api.prewarmLessonGames({ auth: entered.auth })
          .catch(() => { /* preparation retries on the next tick/entry */ })
          .finally(() => { gameWarmBusy.current = false; });
      }
    };
    fire();
    const iv = window.setInterval(fire, 120000);
    return () => window.clearInterval(iv);
  }, [entered, data]);

  // Idle-session timeout: 25 minutes without any interaction closes the
  // session and returns to the entry screen.
  useEffect(() => {
    if (!entered) return;
    let t = 0;
    const reset = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => { setSessionAuth(null); qc.removeQueries({ queryKey: ["bootstrap"] }); setEntered(null); setIdleNotice(true); }, IDLE_LIMIT_MS);
    };
    const evs = ["pointerdown", "keydown", "touchstart", "scroll"] as const;
    evs.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => { window.clearTimeout(t); evs.forEach((e) => window.removeEventListener(e, reset)); };
  }, [entered]);

  // The track chosen at entry wins; otherwise the stored student track.
  const track = entered?.track ?? (data?.student.track === "languages" ? "languages" : "arabic");
  const lang: Lang = track === "languages" ? "en" : "ar";
  const dir = lang === "en" ? "ltr" : "rtl";

  // Slim top-bar context (declutter pass): for a student session the
  // header shows ONLY four things — the locked grade, the term (Grade
  // 2 only), the language/track, and the current lesson — computed
  // from the same bootstrap rows the dashboard uses: the current unit
  // is the first one in the strict chain that is not mastered yet.
  const stuUnits = data && role === "student" ? data.units.filter((u) => u.grade === data.student.grade) : [];
  // Same visible frontier as the dashboard boxes (Mai, 2026-12-11):
  // once every part of a lesson is passed, the header already
  // names the NEXT lesson (locked until homework + session time).
  const unitDoneTop = (u: (typeof stuUnits)[number]) => Boolean(data) && (
    data!.progress.some((p) => p.unitId === u.id && p.status === "mastered")
    || data!.gates.some((g) => g.unitId === u.id && g.passed)
    || (u.lessons.length > 0 && u.lessons.every((_, i) => data!.partChecks.some((x) => x.unitId === u.id && x.lessonIdx === i + 1 && x.passed)))
  );
  const curUnit = stuUnits.find((u) => !unitDoneTop(u)) ?? stuUnits[stuUnits.length - 1];
  const curLessonTitle = curUnit?.lessons.find((_, i) => !data?.partChecks.some((x) => x.unitId === curUnit.id && x.lessonIdx === i + 1 && x.passed))?.title
    ?? curUnit?.lessons[0]?.title;

  return (
    <div dir={dir} lang={lang === "en" ? "en" : "ar"} className="min-h-screen text-[var(--text)]">
      {/* Animated 3D background layer (networks & programming shapes in
          light gold/sky) behind EVERY screen — entry, student, teacher
          and parent. Fixed at z-index -3 with pointer-events: none, so
          it drifts behind all cards and text and never intercepts a
          touch. Decoration only; no workflow is affected. */}
      <BgShapes3D />
      {celebrate && <CelebrationConfetti />}
      <SafeAreaTopScrim backgroundColor={uiMode === "light" ? "#fbf8ec" : "#071331"} />
      {/* Top bar in the reference video's flat-panel style: one dark
          panel with a thin gold rim over the emerald backdrop. */}
      <header className="sticky top-0 z-40 px-3 pt-safe">
        <div className="glass neon-glass mx-auto mt-2 flex max-w-6xl flex-wrap items-center gap-2 rounded-[22px] px-4 py-3">
          {entered ? (
            /* Decluttered session header: a light context bar and
               nothing else. For a student it shows ONLY the locked
               grade, the term (Grade 2 only), the language/track and
               the current lesson — the platform name, the repeated
               role badge and every duplicated chip were removed (the
               shell already shows the platform title and icon).
               Role lock is unchanged: the session stays bound to the
               ONE role signed in with — there is deliberately NO role
               switcher; another role needs a full sign-out first. */
            <>
              {/* Platform logo in every signed-in header (Mai,
                  2026-12-19): student, supervising teacher, parent
                  and teacher-content sessions all carry the same
                  small royal emblem; the name is lettered in the
                  logo, so no name text is repeated beside it. */}
              <PlatformLogo className="h-11 w-11" />
              <div className="flex min-w-0 flex-wrap items-center gap-1.5" role="status" aria-label={lang === "en" ? "Your study context" : "سياق دراستك"}>
                {role === "student" && data ? (
                  <>
                    {/* Session label names the SIGNED-IN role explicitly
                        (Mai, 2026-12-16 — «لما الطالب بيسجل دخول بيجيله
                        فوق انه في جلسه ولي الامر مش طالب»): the old
                        header fell through to «جلسة ولي أمر» whenever
                        student data had not loaded yet, so a student
                        signing in saw a parent session. Every role is
                        now named by its own branch, loading or not. */}
                    <span className="royal-chip text-xs font-extrabold text-[var(--gold)]">
                      🔒 {lang === "en" ? "Student session" : "جلسة طالب"}
                    </span>
                    <span className="royal-chip text-xs font-extrabold text-[var(--gold)]">
                      🎓 {data.student.grade === 1 ? (lang === "en" ? "Grade 1 Secondary" : "أولى ثانوي") : (lang === "en" ? "Grade 2 Secondary (Baccalaureate)" : "تانية ثانوي (بكالوريا)")}
                    </span>
                    {data.student.grade === 2 && curUnit && (
                      <span className="royal-chip text-xs font-extrabold text-[var(--dim)]">
                        {curUnit.term === 1 ? (lang === "en" ? "Term 1 — Part One" : "الترم الأول — Part One") : (lang === "en" ? "Term 2 — Part Two" : "الترم الثاني — Part Two")}
                      </span>
                    )}
                    <span className="royal-chip text-xs font-extrabold text-[var(--dim)]">
                      {data.student.track === "languages" ? (lang === "en" ? "🌐 Languages" : "🌐 لغات") : (lang === "en" ? "📖 Arabic" : "📖 عربي")}
                    </span>
                    {curLessonTitle && (
                      <span className="royal-chip max-w-full truncate text-xs font-extrabold">
                        📍 {lang === "en" ? "Current lesson: " : "الدرس الحالي: "}{curLessonTitle}
                      </span>
                    )}
                  </>
                ) : (
                  <span className="royal-chip text-xs font-extrabold text-[var(--gold)]">
                    🔒 {role === "student" ? (lang === "en" ? "Student session" : "جلسة طالب") : role === "teacher" ? (lang === "en" ? "Supervising teacher session" : "جلسة معلم مشرف") : role === "teacherContent" || role === "studentContent" ? "📚 محتوى المعلم" : (lang === "en" ? "Parent session" : "جلسة ولي أمر")}
                  </span>
                )}
              </div>
              <nav className="ms-auto flex flex-wrap items-center gap-1.5" aria-label={lang === "en" ? "Session" : "الجلسة"}>
                <ModeToggle value={uiMode} onChange={setUiMode} lang={lang} />
                <button onClick={() => { setSessionAuth(null); qc.removeQueries({ queryKey: ["bootstrap"] }); setEntered(null); }} className="royal-btn text-sm">
                  <span className="royal-medal" aria-hidden>🚪</span>
                  {lang === "en" ? "Sign out" : "خروج"}
                </button>
              </nav>
            </>
          ) : (
            <>
              {/* Platform logo (Mai, 2026-12-19 — «اعمل للمنصة لوجو
                  وتبقه عليها»): the royal cream/gold emblem replaces
                  the old nameplate in the entry header — the name
                  «أكاديمية ICT» is lettered inside the logo, so it
                  is not repeated as text beside it. The entry panel
                  carries the same logo large (Entry.tsx). */}
              <PlatformLogo className="h-12 w-12" />
              <div className="ms-auto flex flex-wrap items-center gap-1.5">
                <ModeToggle value={uiMode} onChange={setUiMode} lang={lang} />
              </div>
            </>
          )}
        </div>
        {offlineMode && entered && (
          <p className="bg-[var(--amber-soft)] px-4 py-1.5 text-center text-xs font-bold text-[var(--amber)]" role="status">
            📴 وضع عدم الاتصال (Offline Mode) — تُعرض آخر بيانات محفوظة على جهازك؛ ستعود البيانات الحية تلقائيًا عند رجوع الاتصال.
          </p>
        )}
      </header>

      <main>
        {!entered ? (
          <div>
            {idleNotice && (
              <p className="mx-auto mt-4 max-w-xl rounded-2xl border border-[var(--amber)] bg-[var(--amber-soft)] px-4 py-2.5 text-center text-sm font-bold" role="status">
                ⏰ أُغلقت جلستك تلقائيًا بعد 25 دقيقة دون تفاعل (حماية من الجلسات الوهمية) — سجّل دخولك من جديد للمتابعة.
              </p>
            )}
            <EntryScreen onEnter={handleEnter} />
          </div>
        ) : (
          <div className="mx-auto max-w-6xl px-4 pb-10 pt-5">
            {!data && boot.isPending && (
              /* No loading page/text after sign-in (Mai, 2026-12-13):
                 just a quiet spinner until the dashboard lands. */
              <div className="py-16 text-center" role="status" aria-label={lang === "en" ? "Loading" : "جارٍ التحميل"}>
                <span className="inline-block h-9 w-9 animate-spin rounded-full border-[3px] border-[var(--border)] border-t-[var(--gold)]" aria-hidden />
              </div>
            )}
            {!data && boot.error && (
              <div className="glass mx-auto max-w-md rounded-[var(--radius)] p-5 text-center">
                <p className="font-bold">{lang === "en" ? "Could not load the platform" : "تعذّر تحميل المنصة"}</p>
                <p className="mt-1 text-sm text-[var(--dim)]">{boot.error instanceof Error ? boot.error.message : "خطأ غير متوقع"}</p>
                <button onClick={() => boot.refetch()} className="btn-gold mt-3 rounded-full px-5 py-2 text-sm">{lang === "en" ? "Try again" : "حاول مرة أخرى"}</button>
              </div>
            )}
            {data && role === "student" && <StudentView data={data} lang={lang} loginGrade={entered?.welcomeCode ? entered.grade : undefined} welcomeCode={entered?.welcomeCode} welcomeEmailSent={entered?.welcomeEmailSent} />}
            {data && role === "teacher" && <TeacherView data={data} welcomeCode={entered?.welcomeCode} welcomeEmailSent={entered?.welcomeEmailSent} />}
            {data && role === "parent" && (
              <ParentView
                data={data}
                onSwitchChild={(studentCode) => {
                  setEntered((prev) => {
                    if (!prev || prev.auth.role !== "parent") return prev;
                    const next = { ...prev, auth: { ...prev.auth, code: studentCode } };
                    setSessionAuth(next.auth);
                    return next;
                  });
                }}
              />
            )}
            {data && role === "teacherContent" && <TeacherContentView data={data} />}
            {data && role === "studentContent" && <StudentTeacherContentView track={entered?.track === "languages" ? "languages" : "arabic"} />}
          </div>
        )}
      </main>

      <footer className="border-t border-[var(--border)] py-4">
        <p className="mx-auto max-w-6xl px-4 text-center text-xs text-[var(--dim)]">
          {lang === "en"
            ? "ICT Academy — an interactive ICT platform for Grades 1 & 2 Secondary (Egyptian Baccalaureate) · Content follows the ministry books · Runs 100% on free tools (Zero-Cost)"
            : "أكاديمية ICT — منصة ICT تفاعلية للصفين الأول والثاني الثانوي (نظام البكالوريا) · المحتوى ملتزم بكتب الوزارة المرفوعة · تعمل بالكامل بأدوات مجانية (Zero-Cost)"}
        </p>
      </footer>
    </div>
  );
}
