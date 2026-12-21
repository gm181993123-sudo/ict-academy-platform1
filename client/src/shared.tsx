import type { ReactNode } from "react";
import { api, type ApiResponse } from "./api";

export type Bootstrap = ApiResponse<typeof api, "getBootstrap">;
export type Unit = Bootstrap["units"][number];
export type Question = Bootstrap["questions"][number];
export type Mistake = Bootstrap["mistakes"][number];

export const METHODS = [
  "عامية مصرية",
  "مثال عملي",
  "تشبيه",
  "خطوة بخطوة",
  "جدول مقارنة",
  "أسئلة سقراطية",
] as const;
export type Method = (typeof METHODS)[number];

export const STATUS_META: Record<string, { label: string; color: string; bg: string; ring: string }> = {
  mastered: { label: "متقنة", color: "#10b981", bg: "var(--accent-soft)", ring: "#10b981" },
  review: { label: "تحتاج مراجعة", color: "#f59e0b", bg: "var(--amber-soft)", ring: "#f59e0b" },
  weak: { label: "تحتاج تركيزًا", color: "#f87171", bg: "var(--red-soft)", ring: "#f87171" },
  learning: { label: "قيد التعلم", color: "var(--dim)", bg: "var(--surface2)", ring: "var(--border)" },
};

export const QTYPE_LABEL: Record<string, string> = {
  mcq: "اختيار من متعدد",
  tf: "صواب / خطأ بالتعليل",
  fill: "أكمل",
  match: "مزاوجة",
  essay: "مقالي (Rubric)",
  steps: "مسألة خطوات",
  code: "عملي / كود",
  scenario: "موقف تطبيقي",
};

export type Lang = "ar" | "en";

// Chrome labels for the Languages track (English UI, LTR). The uploaded
// books are the Arabic editions only, so lesson content and the highlighted
// book reference stay Arabic and are labeled as mirroring the same book
// structure — no English book pages are invented.
export const L = {
  student: { ar: "🎓 الطالب", en: "🎓 Student" },
  teacher: { ar: "👨‍🏫 المدرس المشرف", en: "👨‍🏫 Supervisor" },
  parent: { ar: "👨‍👩‍👦 ولي الأمر", en: "👨‍👩‍👦 Parent" },
  free: { ar: "💸 الخطة المجانية", en: "💸 Zero-Cost Plan" },
  tree: { ar: "🗺️ خريطة التعلم", en: "🗺️ Learning Map" },
  plan: { ar: "🗓️ خطة", en: "🗓️ Plan" },
  studio: { ar: "🧠 استوديو التعلم", en: "🧠 Learning Studio" },
  exam: { ar: "📝 محاكاة الامتحان", en: "📝 Exam Simulator" },
  games: { ar: "🎮 معمل الألعاب 3D", en: "🎮 3D Games Lab" },
  videos: { ar: "🎬 الفيديوهات", en: "🎬 Videos" },
  grade1: { ar: "أولى ثانوي — ICT", en: "Grade 1 Secondary — ICT" },
  grade2: { ar: "تانية ثانوي — بكالوريا ICT", en: "Grade 2 Secondary — Baccalaureate ICT" },
};

/* Challenges/games are tied to COMPLETED lessons only (strict mastery
   lock): a challenge unlocks when every curriculum unit it is built on
   is mastered (or its Mastery Gate passed). It never opens new lesson
   content and never bypasses the lock. */
export function challengeUnits(data: Bootstrap, challenge: Bootstrap["challenges"][number]): Unit[] {
  const units = data.units.filter((u) => u.grade === challenge.grade);
  const byTitle = (words: string[]) => units.filter((u) => words.some((w) => u.title.includes(w)));
  if (challenge.gameKey.startsWith("quiz:")) {
    const orders = challenge.gameKey.replace("quiz:", "").split(",").map(Number);
    return units.filter((u) => orders.includes(u.orderIdx));
  }
  if (challenge.gameKey === "caesar") return byTitle(["أمن المعلومات", "الأمن السيبراني"]);
  if (challenge.gameKey === "binary") return byTitle(["تصميم المعلومات", "جمع البيانات"]);
  if (challenge.gameKey === "three") return byTitle(["الشبكات", "تطبيقات الويب"]);
  if (challenge.gameKey === "project") return byTitle(["البرمجة", "تطبيقات الويب"]);
  return [];
}

export function unitCompleted(data: Bootstrap, unitId: number): boolean {
  return statusOf(data.progress, unitId).status === "mastered" || data.gates.some((g) => g.unitId === unitId && g.passed);
}

/* ===== ONE LESSON PER SESSION (Mai, 2026-12-12) — client mirrors
   of the server rules: a session teaches ONE lesson (one part of
   one unit), homework follows every lesson and must be submitted
   before the next new lesson opens at its next session time.
   Lessons passed before the change are grandfathered server-side
   (data.grandfatheredParts) unless their homework was assigned. */
export interface ChainLesson { unit: Unit; unitIndex: number; lessonIdx: number; title: string }

export function chainLessons(units: Unit[]): ChainLesson[] {
  const out: ChainLesson[] = [];
  units.forEach((unit, unitIndex) => {
    unit.lessons.forEach((l, i) => out.push({ unit, unitIndex, lessonIdx: i + 1, title: l.title }));
  });
  return out;
}

export function partPassedClient(data: Bootstrap, unitId: number, lessonIdx: number): boolean {
  return data.partChecks.some((x) => x.unitId === unitId && x.lessonIdx === lessonIdx && x.passed);
}

export function homeworkSatisfiedClient(data: Bootstrap, unitId: number, lessonIdx: number): boolean {
  const row = data.bankHomework.find((h) => h.unitId === unitId && h.lessonIdx === lessonIdx);
  if (row) return row.status !== "assigned";
  return (data.grandfatheredParts ?? []).includes(`${unitId}:${lessonIdx}`);
}

/* Earliest passed lesson before the target whose own homework is
   still missing/unsubmitted — it alone blocks the new lesson. */
export function pendingHomeworkLesson(
  data: Bootstrap, units: Unit[], targetUnitId: number, targetLessonIdx?: number,
): ChainLesson | null {
  const chain = chainLessons(units);
  const targetPos = chain.findIndex((p) => p.unit.id === targetUnitId
    && (targetLessonIdx === undefined || p.lessonIdx === targetLessonIdx));
  if (targetPos <= 0) return null;
  for (const part of chain.slice(0, targetPos)) {
    if (!partPassedClient(data, part.unit.id, part.lessonIdx)) continue;
    if (!homeworkSatisfiedClient(data, part.unit.id, part.lessonIdx)) return part;
  }
  return null;
}

export interface FrontierLesson extends ChainLesson { gatePending: boolean; allDone: boolean }

/* The frontier lesson: first not-yet-passed lesson of the first
   not-completed unit; a unit with all lessons passed but its gate
   pending keeps the frontier on its last lesson. */
export function frontierLessonClient(data: Bootstrap, units: Unit[]): FrontierLesson | null {
  if (!units.length) return null;
  for (let unitIndex = 0; unitIndex < units.length; unitIndex++) {
    const unit = units[unitIndex]!;
    if (unitCompleted(data, unit.id)) continue;
    const idx = unit.lessons.findIndex((_, i) => !partPassedClient(data, unit.id, i + 1));
    if (idx >= 0) {
      return { unit, unitIndex, lessonIdx: idx + 1, title: unit.lessons[idx]?.title ?? unit.title, gatePending: false, allDone: false };
    }
    const last = Math.max(1, unit.lessons.length);
    return { unit, unitIndex, lessonIdx: last, title: unit.lessons[last - 1]?.title ?? unit.title, gatePending: true, allDone: false };
  }
  const unitIndex = units.length - 1;
  const unit = units[unitIndex]!;
  const last = Math.max(1, unit.lessons.length);
  return { unit, unitIndex, lessonIdx: last, title: unit.lessons[last - 1]?.title ?? unit.title, gatePending: false, allDone: true };
}

/* Is this lesson today's open session lesson (session time has
   come and the plan fixed exactly it)? Legacy plan rows without a
   lesson index count the frontier lesson of the planned unit. */
export function isSessionLessonOpen(data: Bootstrap, units: Unit[], unitId: number, lessonIdx: number): boolean {
  const plan = data.sessionPlan;
  if (!plan.teachingDay || plan.unitId !== unitId) return false;
  if (plan.lessonIdx > 0) return plan.lessonIdx === lessonIdx;
  const frontier = frontierLessonClient(data, units);
  return Boolean(frontier && frontier.unit.id === unitId && frontier.lessonIdx === lessonIdx);
}

export function challengeUnlocked(data: Bootstrap, challenge: Bootstrap["challenges"][number]): boolean {
  const us = challengeUnits(data, challenge);
  return us.length > 0 && us.every((u) => unitCompleted(data, u.id));
}

/* When a challenge may actually be PLAYED (Mai, 2026-12-12 —
   weekly Friday challenge): only from lessons the student already
   completed (challengeUnlocked), and only inside the Friday
   challenge window — Friday 17:00 Africa/Cairo, and only for a
   student who attended the Sun/Tue/Thu sessions before that
   Friday and submitted their homework and exams
   (data.fridayChallenge, server-computed; startFridayChallenge
   enforces the same rule). Points and ranking live only in the
   challenges section. No exceptions for any student (Mai,
   2026-12-12: «الغي الاستثناء» — the temporary single-student exception is
   cancelled entirely). */
export function challengePlayable(data: Bootstrap, challenge: Bootstrap["challenges"][number]): boolean {
  if (!challengeUnlocked(data, challenge)) return false;
  return Boolean(data.fridayChallenge?.open && data.fridayChallenge?.eligible);
}

export function statusOf(progress: Bootstrap["progress"], unitId: number) {
  return progress.find((p) => p.unitId === unitId) ?? { unitId, status: "learning", score: 0, updatedAt: 0 };
}

export function SectionTitle({ children, sub }: { children: ReactNode; sub?: string }) {
  return (
    <div className="mb-3">
      <h2 className="font-display text-xl font-extrabold text-[var(--text)]">{children}</h2>
      {sub ? <p className="mt-0.5 text-sm text-[var(--dim)]">{sub}</p> : null}
    </div>
  );
}

export function Chip({ children, tone = "soft" }: { children: ReactNode; tone?: "soft" | "amber" | "red" | "green" }) {
  const styles: Record<string, string> = {
    soft: "bg-[var(--surface2)] text-[var(--dim)]",
    amber: "bg-[var(--amber-soft)] text-[var(--amber)]",
    red: "bg-[var(--red-soft)] text-[var(--red)]",
    green: "bg-[var(--accent-soft)] text-[var(--accent)]",
  };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold ${styles[tone]}`}>{children}</span>;
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-[var(--radius)] border border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-6 text-center text-sm text-[var(--dim)]">
      {children}
    </div>
  );
}

// Copy text to the clipboard. The platform page runs inside a sandboxed
// iframe where the async Clipboard API (navigator.clipboard.writeText)
// is commonly BLOCKED by the frame's permissions policy — the copy
// buttons then appeared to "not work" and only showed a "copy it
// manually" message. Strategy: try the async API first, then the
// legacy textarea + execCommand("copy") path, which runs inside the
// user's click gesture and works in iframes/webviews where the async
// API is denied. Resolves true only when a copy actually happened.
/* Role-specific Telegram deep links (Mai, 2026-12-13): copying a
   linking button must copy THAT role's link — never the bare bot
   link. Teacher: ?start=teacher; student: ?start=student_<code>;
   parent: ?start=<student code> (built server-side in
   registerPendingStudent and handed to the pending card). */
export const TEACHER_BOT_LINK = "https://t.me/ICT_Bakaloria_Bot?start=teacher";
export const studentBotLink = (code: string) => `https://t.me/ICT_Bakaloria_Bot?start=student_${code}`;

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch { /* async API denied — fall through to the legacy path */ }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    // In-viewport and selectable (iOS/webviews refuse to copy from a
    // pointer-events:none or off-screen field, which silently left
    // the OLD clipboard contents in place — pasting then gave the
    // bare bot link instead of the role link just pressed).
    ta.style.position = "fixed";
    ta.style.top = "0";
    ta.style.left = "0";
    ta.style.width = "2em";
    ta.style.height = "2em";
    ta.style.padding = "0";
    ta.style.border = "none";
    ta.style.outline = "none";
    ta.style.boxShadow = "none";
    ta.style.background = "transparent";
    ta.style.fontSize = "16px";
    ta.setAttribute("dir", "ltr");
    document.body.appendChild(ta);
    ta.focus();
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export function fmtDate(ts: number) {
  return new Date(ts).toLocaleDateString("ar-EG", { day: "numeric", month: "short" });
}

export function dueLabel(ts: number) {
  const diff = Math.ceil((ts - Date.now()) / 86400000);
  if (diff <= 0) return "مستحقة اليوم";
  if (diff === 1) return "غدًا";
  return `بعد ${diff} أيام`;
}

/* Scroll-to-target (Mai, 2026-12-10): EVERY button press in the
   platform must visibly take the student to the block it opens —
   the page scrolls there on its own and the block flashes with a
   gold rim (.target-flash in theme.css) so it is obvious what
   opened. Honors reduced-motion (instant jump, steady outline). */
export function revealById(id: string, block: ScrollLogicalPosition = "start", delayMs = 90): void {
  // Retry until the target block exists: a stat button first switches
  // tab, and a heavy section (exams / error notebook) may render after
  // the first delay — without the retry the press looked like it went
  // nowhere instead of landing on its own box (Mai, 2026-12-12).
  let tries = 0;
  const attempt = () => {
    const el = document.getElementById(id);
    if (!el) {
      if (++tries <= 20) window.setTimeout(attempt, 120);
      return;
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (block === "start") {
      // Land BELOW the sticky session header, never hidden under it
      // (Mai, 2026-12-16 — every button must visibly take the
      // screen straight to its section). The page scrolls inside
      // the shell's root container, NOT the window (verified in the
      // 2026-12-19 button audit: window.scrollTo moved nothing, so
      // stat/nav presses switched tab but never landed on their
      // section) — scroll the element's real scrollable ancestor.
      const header = document.querySelector("header");
      const offset = (header?.getBoundingClientRect().height ?? 0) + 14;
      let scroller: HTMLElement | null = el.parentElement;
      while (scroller && scroller !== document.body) {
        const oy = window.getComputedStyle(scroller).overflowY;
        if ((oy === "auto" || oy === "scroll") && scroller.scrollHeight > scroller.clientHeight) break;
        scroller = scroller.parentElement;
      }
      const behavior = reduced ? "auto" : "smooth";
      if (scroller && scroller !== document.body) {
        const top = scroller.scrollTop + el.getBoundingClientRect().top
          - scroller.getBoundingClientRect().top - offset;
        scroller.scrollTo({ top: Math.max(0, top), behavior });
      } else {
        const top = el.getBoundingClientRect().top + window.scrollY - offset;
        window.scrollTo({ top: Math.max(0, top), behavior });
      }
    } else {
      el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block });
    }
    el.classList.remove("target-flash");
    void (el as HTMLElement).offsetWidth; // restart the animation on repeat presses
    el.classList.add("target-flash");
    window.setTimeout(() => el.classList.remove("target-flash"), 1900);
  };
  window.setTimeout(attempt, delayMs);
}
