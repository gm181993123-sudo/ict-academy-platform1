import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { fileToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import {
Chip, EmptyNote, L, METHODS, QTYPE_LABEL, STATUS_META, SectionTitle, copyText, dueLabel, fmtDate, statusOf, studentBotLink, unitCompleted,
frontierLessonClient, homeworkSatisfiedClient, isSessionLessonOpen, partPassedClient, pendingHomeworkLesson,
type Bootstrap, type Lang, type Method, type Question, type Unit,
revealById,
} from "./shared";
import { ActivitiesPanel } from "./Activities";
import { GamesLab } from "./Games";
import { ChallengesPanel, HomeworkPanel } from "./Extras";
import { TimelineView } from "./Timeline";
import { Lab3D } from "./Lab3D";
import { LiveSimulation } from "./LiveSimulation";
import { InteractiveLab3D } from "./InteractiveLab3D";
import { codeStarter, isCodeUnit } from "./codeUnit";
import { PodcastPanel } from "./Podcast";
import { BookReference } from "./BookReference";
import { CodeStudio } from "./CodeStudio";
import { narrator, speakText } from "./tts";
import { MotivationProvider, useMotivation } from "./Motivation";
import { StudentPaymentCard } from "./Payment";

const FIELDS = actionFields<typeof Actions>();

type Tab = "tree" | "plan" | "studio" | "exam" | "games" | "videos" | "homework" | "challenges" | "activities";

/* Term label for the current-lesson card (display only): Grade 1 is a
   single Term-1 book; Grade 2 splits into Part One / Part Two. */
function en2term(u: Unit, grade: number, lang: Lang): string {
  if (grade === 1) return lang === "en" ? "Term 1" : "الترم الأول";
  return u.term === 1
    ? (lang === "en" ? "Term 1 — Part One" : "الترم الأول — Part One")
    : (lang === "en" ? "Term 2 — Part Two" : "الترم الثاني — Part Two");
}

/* ===== Live-flow cache patching (Mai, 2026-12-11 — NO manual
   refresh) ===== Every step of the lesson flow (explanation →
   comprehension questions → «كمّل الشرح» → next explanation →
   session complete → homework button) used to depend on a full
   bootstrap refetch landing before the next step became visible:
   the new explanation, the agent-generated question, the passed
   part and the homework button all lived only in the server's
   response until then, so Mai had to refresh the platform between
   every step. Now each mutation patches the bootstrap cache with
   exactly what its response proved (chat messages, the served
   question in full, the passed part, the armed pre-check, the
   homework row) the moment it succeeds — the whole page (chat,
   current-lesson boxes, mastery map) moves at once — and the
   background refetch then reconciles with the server as before. */
type ServedQuestion = { id: number; unitId: number; lessonIdx: number; prompt: string; options: string[]; correctIndex: number };
function patchBootstrap(qc: QueryClient, fn: (d: Bootstrap) => Bootstrap) {
  qc.setQueryData<Bootstrap>(["bootstrap"], (old) => (old ? fn(old) : old));
}
function withServedQuestions(d: Bootstrap, qs: (ServedQuestion | null | undefined)[]): Bootstrap {
  const fresh = qs.filter((q): q is ServedQuestion => Boolean(q));
  if (!fresh.length) return d;
  const questions = [...d.questions];
  for (const q of fresh) {
    const i = questions.findIndex((x) => x.id === q.id);
    if (i >= 0) {
      questions[i] = { ...questions[i]!, unitId: q.unitId, lessonIdx: q.lessonIdx, prompt: q.prompt, options: q.options, correctIndex: q.correctIndex };
    } else {
      const unit = d.units.find((u) => u.id === q.unitId);
      questions.push({
        id: q.id, grade: unit?.grade ?? d.student.grade, unitId: q.unitId, type: "mcq", qtype: "mcq",
        levelTag: "تطبيق", videoTs: null, prompt: q.prompt, options: q.options,
        correctIndex: q.correctIndex, explanation: "", points: 10, approved: 1, code: "",
        lessonIdx: q.lessonIdx, difficulty: 2, suspicious: false, seenCount: 0, wrongCount: 0,
      });
    }
  }
  return { ...d, questions };
}
function withChat(d: Bootstrap, msgs: { role: string; method: string; content: string }[]): Bootstrap {
  const fresh = msgs.filter((m) => m.content.trim());
  if (!fresh.length) return d;
  let nextId = Math.max(0, ...d.chat.map((m) => m.id)) + 1;
  const now = Date.now();
  return { ...d, chat: [...d.chat, ...fresh.map((m) => ({ id: nextId++, role: m.role, method: m.method, content: m.content, createdAt: now }))] };
}
function withPartCheck(d: Bootstrap, unitId: number, lessonIdx: number, patch: Partial<Bootstrap["partChecks"][number]>): Bootstrap {
  const i = d.partChecks.findIndex((x) => x.unitId === unitId && x.lessonIdx === lessonIdx);
  const base = i >= 0 ? d.partChecks[i]! : { unitId, lessonIdx, attempts: 0, passed: false, stage: "ask", usedIds: [] as number[], currentQId: 0 };
  const row = { ...base, ...patch };
  const partChecks = i >= 0 ? d.partChecks.map((x, j) => (j === i ? row : x)) : [...d.partChecks, row];
  return { ...d, partChecks };
}
function withEndQuiz(d: Bootstrap, unitId: number, lessonIdx: number, questionId: number, passed: boolean, subIdx = 1, attempts?: number, wrongCount?: number): Bootstrap {
  const i = d.endQuizzes.findIndex((x) => x.unitId === unitId && x.lessonIdx === lessonIdx && x.subIdx === subIdx);
  const base = i >= 0 ? d.endQuizzes[i]! : { unitId, lessonIdx, subIdx, questionId, passed, attempts: 0, wrongCount: 0 };
  const row = { ...base, questionId, passed, attempts: attempts ?? base.attempts, wrongCount: wrongCount ?? base.wrongCount };
  const endQuizzes = i >= 0 ? d.endQuizzes.map((x, j) => (j === i ? row : x)) : [...d.endQuizzes, row];
  return { ...d, endQuizzes };
}
/* The جزئيات inside the lesson (Mai, 2026-12-12): the unified
   division and each جزئية's cycle state patch the cache from the
   mutation response itself, so «كمّل الشرح» for the next جزئية —
   and the session-complete + homework button after the last one —
   appear at once, with no refresh between any two steps. */
function withLessonPlan(d: Bootstrap, unitId: number, lessonIdx: number, parts: { title: string; focus: string }[]): Bootstrap {
  if (!parts.length) return d;
  const i = d.lessonPlans.findIndex((x) => x.unitId === unitId && x.lessonIdx === lessonIdx);
  const row = { unitId, lessonIdx, parts };
  const lessonPlans = i >= 0 ? d.lessonPlans.map((x, j) => (j === i ? row : x)) : [...d.lessonPlans, row];
  return { ...d, lessonPlans };
}
function withSubPart(d: Bootstrap, unitId: number, lessonIdx: number, subIdx: number, patch: Partial<Bootstrap["subParts"][number]>): Bootstrap {
  const i = d.subParts.findIndex((x) => x.unitId === unitId && x.lessonIdx === lessonIdx && x.subIdx === subIdx);
  const base = i >= 0 ? d.subParts[i]! : { unitId, lessonIdx, subIdx, attempts: 0, passed: false, stage: "ask", currentQId: 0 };
  const row = { ...base, ...patch };
  const subParts = i >= 0 ? d.subParts.map((x, j) => (j === i ? row : x)) : [...d.subParts, row];
  return { ...d, subParts };
}
function withGateExam(d: Bootstrap, gateExam: Bootstrap["gateExam"]): Bootstrap {
  return { ...d, gateExam };
}
function withHomework(d: Bootstrap, hw: Bootstrap["bankHomework"][number]): Bootstrap {
  const i = d.bankHomework.findIndex((x) => x.id === hw.id);
  const bankHomework = i >= 0 ? d.bankHomework.map((x, j) => (j === i ? hw : x)) : [hw, ...d.bankHomework];
  return { ...d, bankHomework };
}

/* Session-entry encouragement (Mai, 2026-12-16): the moment the
   student enters his class/session he is greeted by name inside
   the platform — a comeback greeting instead when his last real
   activity (exam attempt / lesson progress) was 3+ days ago.
   Once per entry only; never Telegram. */
function SessionGreeting({ data }: { data: Bootstrap }) {
  const { notify } = useMotivation();
  const fired = useRef(false);
  useEffect(() => {
    if (fired.current) return;
    fired.current = true;
    const lastActivity = Math.max(
      0,
      ...data.attempts.map((a) => a.createdAt),
      ...data.progress.filter((x) => x.score > 0).map((x) => x.updatedAt),
    );
    const away = lastActivity > 0 && Date.now() - lastActivity >= 3 * 86400000;
    const timer = window.setTimeout(() => notify(away ? "comeback" : "session"), 700);
    return () => window.clearTimeout(timer);
    // Once per entry: the greeting reads the entry snapshot only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

export function StudentView({ data, lang = "ar", loginGrade, welcomeCode, welcomeEmailSent }: {
  data: Bootstrap; lang?: Lang; loginGrade?: 1 | 2;
  // Present only in the session that began with the parent's approval:
  // the student was entered automatically and this card tops his
  // dashboard with his permanent code, revealed for the first time.
  welcomeCode?: string; welcomeEmailSent?: boolean;
}) {
  // The school year is LOCKED to the student's registered grade — there is
  // no grade switcher for students anymore; the dashboard always opens on
  // the year saved in the student's record (13 units for Grade 1, 7 for
  // Grade 2 Baccalaureate).
  const grade: 1 | 2 = data.student.grade === 2 ? 2 : 1;
  const [gradeBannerOff, setGradeBannerOff] = useState(false);
  const [welcomeOff, setWelcomeOff] = useState(false);
  const [welcomeCopied, setWelcomeCopied] = useState(false);
  const copyWelcomeCode = async () => {
    if (welcomeCode && await copyText(welcomeCode)) {
      setWelcomeCopied(true);
      window.setTimeout(() => setWelcomeCopied(false), 2500);
    }
  };
  const [tab, setTab] = useState<Tab>("tree");
  // Empty = the games tab opens on the current lesson's own game;
  // a challenge card deep-link sets its topic key instead.
  const [gameKey, setGameKey] = useState("");
  const [studioUnitId, setStudioUnitId] = useState<number | null>(null);
  const units = data.units.filter((u) => u.grade === grade);
  const studioUnit = data.units.find((u) => u.id === studioUnitId) ?? units[0];
  // Chain-true mastery count (Mai, 2026-12-10): only the unbroken
  // run of completed units from the START of the book counts — a
  // stray mastered row behind locked units never inflates the
  // percentage the student sees.
  const mastered = (() => {
    let n = 0;
    for (const u of units) {
      if (!unitCompleted(data, u.id)) break;
      n++;
    }
    return n;
  })();
  const pct = units.length ? Math.round((mastered / units.length) * 100) : 0;
  const level = Math.floor(data.student.xp / 500) + 1;

  const [lockNotice, setLockNotice] = useState("");
  // STRICT Mastery Lock (client mirror of the server rule): a locked
  // unit's explanation never opens — navigation lands back on the map
  // with the reason, for every student without exception.
  // Dashboard derivations for the visual dashboard row (display only —
  // the same values the map and plan already compute; no logic change).
  // The visible frontier (Mai, 2026-12-11): the current-lesson
  // boxes follow the explanation sequence on their own. The moment
  // every part of a lesson is explained and its comprehension
  // questions are solved, the boxes move to the NEXT lesson's name
  // (its parts, «الحالي» on its first part) — while its explanation
  // stays locked until the finished lesson's homework is submitted,
  // its Mastery Gate path completes it, AND the next lesson's own
  // session time comes. «ابدأ الدرس» never works on the new lesson
  // before all three; the server enforces the same locks.
  const partsDoneOf = (u: Unit) => u.lessons.length > 0
    && u.lessons.every((_, i) => partPassedClient(data, u.id, i + 1));
  /* ONE LESSON PER SESSION (Mai, 2026-12-12): the frontier is a
     single LESSON. The next new lesson stays locked until the
     previous lesson's own homework is submitted AND its next
     session time (Sun/Tue/Thu 17:00) comes — inside the same unit
     exactly as across units. A unit whose lessons are all passed
     but whose Mastery Gate is pending keeps the frontier on its
     last lesson. */
  const frontierTop = frontierLessonClient(data, units);
  const curIdxTop = frontierTop?.unitIndex ?? Math.max(0, units.length - 1);
  const curUnitTop = frontierTop?.unit ?? units[curIdxTop];
  const frontierBegun = Boolean(frontierTop && !frontierTop.gatePending && !frontierTop.allDone
    && data.partChecks.some((x) => x.unitId === frontierTop.unit.id && x.lessonIdx === frontierTop.lessonIdx));
  const frontierSessionOpen = Boolean(frontierTop
    && isSessionLessonOpen(data, units, frontierTop.unit.id, frontierTop.lessonIdx));
  const pendingHwTop = frontierTop && !frontierTop.allDone
    ? pendingHomeworkLesson(data, units, frontierTop.unit.id, frontierTop.lessonIdx)
    : null;
  const pendingHwRowTop = pendingHwTop
    ? data.bankHomework.find((h) => h.unitId === pendingHwTop.unit.id && h.lessonIdx === pendingHwTop.lessonIdx)
    : undefined;
  const anyPassedBefore = Boolean(frontierTop && units.some((u) => u.lessons.some((_, i) =>
    partPassedClient(data, u.id, i + 1)
    && (u.id !== frontierTop.unit.id || i + 1 !== frontierTop.lessonIdx))));
  // THE exam gate before the new lesson (Mai, 2026-12-12): the new
  // lesson stays locked until the previous homework is submitted,
  // the cumulative exam over all previous lessons (the whole
  // finished unit at a unit boundary) is solved and submitted at
  // the session start, and the session day/time has come.
  const gateExamTop = data.gateExam;
  const gateExamPending = Boolean(gateExamTop.required && !gateExamTop.satisfied);
  const nextLessonLocked = Boolean(frontierTop && !frontierTop.allDone && !frontierBegun
    && (Boolean(pendingHwTop) || Boolean(frontierTop.gatePending) || gateExamPending
      || (anyPassedBefore && !frontierSessionOpen)));
  const nextLessonLockText = !frontierTop ? "" : pendingHwTop
    ? (pendingHwRowTop
      ? `🔒 شرح درس «${frontierTop.title}» مقفول لحد ما واجب درس «${pendingHwTop.title}» يتحل ويتسلّم، وبعدها ييجي معاد حصته يوم ${data.sessionPlan.nextDate}${gateExamPending ? " وفي بداية الحصة تحل الامتحان التراكمي على الدروس اللي فاتت وتجيب فيه ٥٠٪ على الأقل صح" : ""} — كل حصة درس واحد بس، وواجبه بعد كل درس. زرار «ابدأ الدرس» مش هيشتغل على الشرح الجديد قبل كده.`
      : `🔒 شرح درس «${frontierTop.title}» مقفول: خلّصت حصة درس «${pendingHwTop.title}» وجه وقت واجبه — اضغط زرار الواجب في نهاية الحصة، وحلّه وسلّمه، وبعدها ييجي معاد الحصة الجديدة يوم ${data.sessionPlan.nextDate}${gateExamPending ? " وفي بدايتها تحل الامتحان التراكمي على الدروس اللي فاتت وتجيب فيه ٥٠٪ على الأقل صح" : ""}. زرار «ابدأ الدرس» مش هيشتغل على الشرح الجديد قبل كده.`)
    : frontierTop.gatePending
      ? `🔒 الدرس اللي بعده على وشك الفتح: فاضل إثبات إتقان وحدة «${frontierTop.unit.title}» (بوابة الإتقان في محادثة شرحها، أو امتحان الجزئية ٧٠٪ فأكثر) وتسليم واجبها، وبعدها في بداية الحصة الجديدة يوم ${data.sessionPlan.nextDate} هتحل امتحان الوحدة التراكمي، ولازم تجيب فيه ٥٠٪ على الأقل صح عشان شرح الدرس الجديد يتفتح — أقل من كده الدرس يفضل مقفول وتعيد الامتحان بأسئلة جديدة.`
      : gateExamPending
        ? (frontierSessionOpen
          ? `📝 جه معاد الحصة والواجب اتسلّم — فاضل ${gateExamTop.isUnitExam ? `امتحان وحدة «${gateExamTop.prevUnitTitle}» التراكمي على الوحدة كلها وكل اللي قبلها` : `الامتحان التراكمي على الدروس اللي فاتت (${gateExamTop.prevCount} درس)`} في بداية الحصة: اضغط زرار «روح لامتحان البوابة» اللي تحت وحلّه، ولازم تجيب ٥٠٪ على الأقل صح عشان شرح درس «${frontierTop.title}» يتفتح — أقل من كده الدرس يفضل مقفول وتعيد الامتحان بأسئلة جديدة لحد ما تجيب ٥٠٪.`
          : `🔒 شرح درس «${frontierTop.title}» مقفول لحد معاد حصته يوم ${data.sessionPlan.nextDate} — الواجب اتسلّم، وفي بداية الحصة هتحل الأول ${gateExamTop.isUnitExam ? `امتحان وحدة «${gateExamTop.prevUnitTitle}» التراكمي` : "الامتحان التراكمي على الدروس اللي فاتت"} ولازم تجيب فيه ٥٠٪ على الأقل صح، وبعدها يتفتح الشرح. كل حصة درس واحد بس.`)
        : `📅 شرح درس «${frontierTop.title}» مقفول لحد معاد حصته يوم ${data.sessionPlan.nextDate} — الواجب اتسلّم، وكل حصة درس واحد بس، وزرار «ابدأ الدرس» هيشتغل أول ما ييجي معاد الحصة.`;
  // While the next lesson is locked, the tutor tools open the
  // lesson holding the pending work (its homework button / the
  // Mastery Gate live there); the current-lesson boxes already
  // show the new lesson's name.
  const studyUnitTop = nextLessonLocked
    ? (pendingHwTop?.unit ?? frontierTop?.unit ?? curUnitTop)
    : curUnitTop;
  // Innovative methods/sections follow the CURRENT lesson's unit
  // automatically (Mai, 2026-12-12) until the student himself
  // picks an earlier unit to review.
  const effectiveStudioUnit = studioUnitId ? studioUnit : (studyUnitTop ?? studioUnit);
  // START ORDER at the door (Mai, 2026-12-10 — foundation course
  // REMOVED entirely at her order): the «اشرح الدرس» button does
  // NOT work until the placement exam is done — and the moment it
  // is done, explanation opens directly at the level the placement
  // fixed (style, depth and pace). There is no step in between.
  // The button itself is locked and says exactly what is missing —
  // never a dead press, never an error after the fact (the server
  // enforces the same order inside askTutor via assertStartOrder).
  const startReady = data.student.placement.done;
  // Stat-card values (the third dashboard block): every number comes from
  // the student's own real rows and matches what he sees after tapping
  // the card — open mistakes = every unresolved entry listed in the
  // error notebook; attendance = active days in the last 30 days over
  // his attempts + progress, the same formula the parent dashboard uses.
  const openMistakes = data.mistakes.filter((m) => !m.resolved).length;
  const activeDays = useMemo(() => {
    const days = new Set<string>();
    const since = Date.now() - 30 * 86400000;
    for (const a of data.attempts) if (a.createdAt >= since) days.add(new Date(a.createdAt).toDateString());
    for (const p of data.progress) if (p.updatedAt >= since && p.score > 0) days.add(new Date(p.updatedAt).toDateString());
    return days.size;
  }, [data.attempts, data.progress]);
  const attendancePct = Math.min(100, Math.round((activeDays / 30) * 100));
  // Declutter-pass stat derivations (display only, from the student's
  // own real rows): questions answered across all his exam attempts,
  // and the error notebook's single most-needed review point.
  // Attempt `total` is max points, not a question count (button
  // audit 2026-12-19: placement showed «200 سؤال») — count attempts.
  const examAttempts = data.attempts.length;
  const topReviewUnit = (() => {
    const byUnit = new Map<string, number>();
    for (const m of data.mistakes) if (!m.resolved) byUnit.set(m.unitTitle || "—", (byUnit.get(m.unitTitle || "—") ?? 0) + 1);
    return [...byUnit.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
  })();

  const openStudio = (unitId: number) => {
    const idx = units.findIndex((u) => u.id === unitId);
    const targetUnit = units[idx];
    if (!targetUnit) return;
    const targetDone = unitCompleted(data, unitId);
    // A unit beyond the frontier never opens (strict mastery
    // chain). If the blocker is a previous lesson's unsubmitted
    // homework, the press lands on the homework itself (or on the
    // finished lesson's homework button) — one lesson per session,
    // homework after every lesson (Mai, 2026-12-12).
    if (!targetDone && frontierTop && idx > frontierTop.unitIndex) {
      if (pendingHwTop) {
        setLockNotice(`🔒 شرح «${targetUnit.title}» مقفول لحد ما واجب درس «${pendingHwTop.title}» يتحل ويتسلّم، وبعدها ييجي معاد الحصة الجديدة يوم ${data.sessionPlan.nextDate} — مفيش شرح جديد قبل كده.`);
        if (pendingHwRowTop) {
          setTab("homework");
          revealById("homework-zone", "start", 110);
        } else {
          setStudioUnitId(pendingHwTop.unit.id);
          setTab("studio");
          revealById("session-complete-card", "center", 160);
        }
        return;
      }
      if (frontierTop.gatePending) {
        setLockNotice(`🔒 «${targetUnit.title}» مقفلة لحد ما تثبت إتقان وحدة «${frontierTop.unit.title}» في بوابة الإتقان، وبعدها ييجي معاد الحصة الجديدة يوم ${data.sessionPlan.nextDate}.`);
        setStudioUnitId(frontierTop.unit.id);
        setTab("studio");
        revealById("studio-zone", "start", 120);
        return;
      }
      setLockNotice(`🔒 «${targetUnit.title}» مقفلة بقفل الإتقان الصارم: أكمل كل الدروس والأسئلة السابقة أولًا — لا يُفتح أي درس أو شرح جديد قبل إتمام ما قبله.`);
      setTab("tree");
      revealById("lock-notice", "center", 110);
      return;
    }
    // The frontier unit (or an earlier one) always opens: review,
    // the pending homework button and the Mastery Gate live inside,
    // and a locked new lesson shows its friendly reason there.
    // Only a never-begun unit whose session time has not come gets
    // the friendly 📅 line instead of an empty studio.
    const targetBegun = data.partChecks.some((x) => x.unitId === unitId)
      || data.bankHomework.some((h) => h.unitId === unitId);
    if (!targetDone && !targetBegun && frontierTop && idx === frontierTop.unitIndex
      && !frontierTop.gatePending && !frontierSessionOpen && !pendingHwTop) {
      const plan = data.sessionPlan;
      setLockNotice(`📅 درس «${frontierTop.title}» معاده لسه مجاش — ده مش في معاد الدرس: حصته يوم ${plan.nextDate} الساعة ٥ المغرب (حصص الشرح: الأحد والثلاثاء والخميس، وكل حصة درس واحد بس). النهاردة تقدر تراجع اللي اتشرح قبل كده وتحل الواجب وتتدرب عليه، وهنبدأ «${frontierTop.title}» مع بعض من أوله في حصته الجاية 😊`);
      setTab("tree");
      revealById("lock-notice", "center", 110);
      return;
    }
    setLockNotice("");
    setStudioUnitId(unitId);
    setTab("studio");
    // The press visibly lands in the studio: scroll + flash.
    revealById("studio-zone", "start", 120);
  };
  // Straight to the gate exam (Mai, 2026-12-12): when the session
  // time has actually come (and the homework is submitted — the
  // server's canStart), the «ابدأ الدرس» box carries a button that
  // takes the student directly to the cumulative gate-exam card in
  // the explanation chat, instead of leaving him facing a locked
  // start button with nowhere to press.
  const goGateExam = () => {
    openStudio(gateExamTop.targetUnitId || frontierTop?.unit.id || curUnitTop?.id || 0);
    revealById("gate-exam-card", "center", 500);
  };
  const playGame = (key: string) => { setGameKey(key); setTab("games"); revealById("games-zone", "start", 140); };
  // Studio deep-links: the studio-bound tools carry a focus (a
  // workspace tab or an on-page anchor) into the Studio.
  const [studioFocus, setStudioFocus] = useState<{ ws?: string; anchor?: string; n: number }>({ n: 0 });
  const openStudioDeep = (ws?: string, anchor?: string) => {
    if (!studyUnitTop) return;
    setStudioFocus({ ws, anchor, n: Date.now() });
    openStudio(studyUnitTop.id);
  };
  // «محرر الأكواد» in the navigation bar, exactly where «مشروع
  // الدرس» used to sit (Mai, 2026-12-11): the button is always
  // there, but it only WORKS when the current unit/lesson is
  // genuinely code-related (Programming / Web Applications) — then
  // the editor opens and runs normally. At any other time the press
  // shows one friendly message only and never opens the editor.
  const openCodeEditor = () => {
    if (curUnitTop && isCodeUnit(curUnitTop) && !nextLessonLocked) {
      openStudioDeep("code");
      return;
    }
    setLockNotice(lang === "en"
      ? `💻 The code editor is waiting for its right moment: your current unit${curUnitTop ? ` «${curUnitTop.titleEn || curUnitTop.title}»` : ""} includes no code to try in it, and the editor will open for you when you reach the Programming or Web Applications unit — where the pleasure of writing code and running it yourself begins ✨`
      : `💻 محرر الأكواد بيستنى وقته المناسب: وحدتك الحالية${curUnitTop ? ` «${curUnitTop.title}»` : ""} لا تتضمن أكوادًا لتجربتها فيه، وسيفتح لك المحرر عندما تصل إلى وحدة البرمجة أو وحدة تطبيقات الويب، حيث تبدأ متعة كتابة الكود وتشغيله بنفسك ✨`);
    revealById("lock-notice", "center", 110);
  };
  // «مرجع الكتاب» (Mai, 2026-12-13): its button sits in the
  // «أدوات الطالب» strip on the lesson page, beside «كراسة
  // الطالب» and «مذكرة درس الحصة» — not above the notebook —
  // and opens the current lesson's work board on the book tab
  // (jumpToWorkspaceTab("book") inside the Studio).
  // Pressing «أدوات الطالب» itself goes TO that strip — the three
  // tools (كراسة الطالب · مرجع الكتاب · مذكرة درس الحصة) — it does
  // NOT pop the notebook open (Mai, 2026-12-13: «لما اضغط علي
  // زرار ادوات الطالب اروح لادوات الطالب ال3 … مش لما اضغط عليه
  // تعرضلي الكراسه دا غلط»). The notebook opens only from its own
  // «كراسة الطالب» button inside the strip.
  const goStudentTools = () => {
    if (studyUnitTop) setStudioUnitId(studyUnitTop.id);
    setLockNotice("");
    setTab("studio");
    revealById("student-tools-strip", "start", 180);
  };
  // Stat-card navigation: switch to the section's tab, then scroll to
  // the exact block the card names (mastery map / units list / error
  // notebook); without an anchor it lands on the tabs bar above the
  // freshly opened section (the plan/schedule view).
  const TAB_ANCHORS: Partial<Record<Tab, string>> = {
    exam: "exam-zone", games: "games-zone", videos: "videos-zone",
    homework: "homework-zone", challenges: "challenges-zone", tree: "mastery-map",
  };
  const goSection = (t: Tab, anchor?: string) => {
    setTab(t);
    anchor = anchor ?? TAB_ANCHORS[t];
    // Scroll-to-target: the page moves on its own to the block the
    // press opened and flashes it — the student never scrolls by
    // hand to check whether the button worked.
    revealById(anchor ?? "student-tabs", "start", 110);
  };

  return (
    <MotivationProvider name={data.student.name} lang={lang}>
    <SessionGreeting data={data} />
    <div>
      {/* ===== FIRST CARD: the identity card restored to the PREVIOUS
          design's box (Mai's instruction, 2026-12-08): a gold 🎓 tile
          beside the «اسم الطالب» label, the name and the email, then
          three labeled field boxes in the same order — السنة الدراسية
          (locked), الشعبة (locked), and كود الطالب in its own
          gold-rimmed box with the code in large gold mono digits.
          Same content as always (name / locked year / locked track /
          permanent code from the bootstrap record); the XP / level /
          streak chips and the account-deletion control that the
          declutter pass folded into this card stay as one small
          footer row so nothing is lost. Display only: year and track
          stay locked to the account as registered. ===== */}
      <div className="glass mb-4 rounded-[var(--radius)] p-4 sm:p-5" aria-label={lang === "en" ? "Student identity card" : "بطاقة هوية الطالب"}>
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-2xl" style={{ background: "linear-gradient(150deg,#fbbf24,#f59e0b)" }} aria-hidden>🎓</span>
          <div className="min-w-0">
            <p className="text-[11px] font-bold text-[var(--dim)]">{lang === "en" ? "Student name" : "اسم الطالب"}</p>
            <p className="font-display truncate text-xl font-black leading-tight">{data.student.name}</p>
            {data.student.email ? <p className="truncate text-[11px] font-bold text-[var(--dim)]" dir="ltr">{data.student.email}</p> : null}
          </div>
        </div>
        <div className="mt-3.5 grid gap-2.5 sm:grid-cols-3">
          <div className="rounded-2xl border border-[var(--border)] bg-white/5 px-4 py-3">
            <p className="text-[11px] font-bold text-[var(--dim)]">🎓 {lang === "en" ? "School year" : "السنة الدراسية"}</p>
            <p className="mt-1 font-black leading-snug">{grade === 1 ? (lang === "en" ? "Grade 1 Secondary" : "أولى ثانوي") : (lang === "en" ? "Grade 2 Secondary (Baccalaureate)" : "تانية ثانوي (بكالوريا)")} 🔒</p>
          </div>
          <div className="rounded-2xl border border-[var(--border)] bg-white/5 px-4 py-3">
            <p className="text-[11px] font-bold text-[var(--dim)]">📚 {lang === "en" ? "Track" : "الشعبة"}</p>
            <p className="mt-1 font-black leading-snug">{data.student.track === "languages" ? (lang === "en" ? "Languages Baccalaureate" : "بكالوريا لغات") : (lang === "en" ? "Arabic Baccalaureate" : "بكالوريا عربي")} 🔒</p>
          </div>
          <div className="rounded-2xl border border-[rgba(245,158,11,0.55)] bg-[var(--amber-soft)] px-4 py-3">
            <p className="text-[11px] font-bold text-[var(--gold)]">🔑 {lang === "en" ? "Student code" : "كود الطالب"}</p>
            <p className="font-mono-num mt-1 text-2xl font-black tracking-[0.28em] text-[var(--gold)]" dir="ltr">{data.student.code}</p>
          </div>
        </div>
        <div className="mt-3.5 flex flex-wrap items-center gap-1.5">
          <Chip>⭐ {data.student.xp} XP</Chip>
          <Chip>{lang === "en" ? "Level" : "المستوى"} {level}</Chip>
          <Chip>🔥 {data.student.streak} {lang === "en" ? "day streak" : "يوم ستريك"}</Chip>
          <span className="ms-auto"><DeleteAccount /></span>
        </div>
      </div>

{/* Activation welcome card — shown only in the session that began
          the moment the parent approved on Telegram: the student landed
          here automatically, and his permanent 4-digit code is revealed
          now for the first time (it was hidden throughout registration
          and was sent to the parent on Telegram and to his Gmail). */}
      {welcomeCode && !welcomeOff && (
        <div role="status" className="code-celebrate relative mb-4 rounded-[var(--radius)] px-4 py-4 sm:px-5">
          <span aria-hidden className="celebrate-dot" style={{ insetInlineStart: "10%", top: "4px" }}>✦</span>
          <span aria-hidden className="celebrate-dot" style={{ insetInlineEnd: "12%", top: "2px", animationDelay: "0.7s" }}>✦</span>
          <div className="flex flex-wrap items-center gap-3">
            <p className="min-w-0 flex-1 text-base font-black leading-relaxed sm:text-lg">
              {lang === "en"
                ? <>✅ تم الربط — your parent approved and your account is activated! Your permanent login code is: <span className="font-mono-num text-xl tracking-[0.2em] text-[var(--gold)]" dir="ltr">{welcomeCode}</span>{welcomeEmailSent ? " (also sent to your email)" : ""}</>
                : <>✅ تم الربط — ولي أمرك وافق وتم تفعيل حسابك بنجاح! كود الدخول الدائم الخاص بك هو: <span className="font-mono-num text-xl tracking-[0.2em] text-[var(--gold)]" dir="ltr">{welcomeCode}</span>{welcomeEmailSent ? " (تم إرساله أيضاً لبريدك الإلكتروني)" : ""}</>}
            </p>
            <button onClick={copyWelcomeCode} className="btn-gold shrink-0 rounded-full px-4 py-2.5 text-sm">
              {welcomeCopied ? (lang === "en" ? "✓ Copied" : "✓ تم نسخ الكود") : (lang === "en" ? "📋 Copy code" : "📋 نسخ الكود")}
            </button>
            <button onClick={() => setWelcomeOff(true)} aria-label={lang === "en" ? "Dismiss the activation welcome card" : "إغلاق بطاقة الترحيب بالتفعيل"}
              className="shrink-0 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-bold text-[var(--dim)]">✕</button>
          </div>
          <p className="mt-2 text-xs font-bold leading-relaxed text-[var(--dim)]">
            {lang === "en"
              ? "Keep this code safe: you sign in with your name + this code only. Your parent got the same code on Telegram."
              : "احفظ الكود ده كويس: دخولك من دلوقتي باسمك وكودك بس — وولي أمرك وصله نفس الكود على تيليجرام."}
          </p>
        </div>
      )}


      {/* Subscription & payment (Mai, 2026-12-16): 50 EGP/month
          after a 1-week free trial, in-platform only — status,
          reminder, transfer steps (disabled until Mai links the
          wallet number) and screenshot upload live in this card. */}
      <StudentPaymentCard lang={lang} />

      {/* Student Telegram link: lecture reminders (30 min before) and
          progress reports reach the student on Telegram once he starts
          the bot from this deep link (student_<code>). */}
      <StudentTelegramCard data={data} lang={lang} units={units} />

      {/* ===== Start order (Mai, 2026-12-10 — foundation course
          REMOVED entirely at her order): (1) the placement exam
          first, (2) explanation begins right after — pitched at
          the level the placement fixed (style, depth and pace).
          There is NO step in between. The server enforces the
          same order at the explanation door; this card makes the
          journey visible. ===== */}
      <section aria-label={lang === "en" ? "Your journey start order" : "ترتيب بداية رحلتك"} className="glass mb-5 rounded-[var(--radius)] p-4">
        <h2 className="font-display mb-1 text-base font-black">🚀 {lang === "en" ? "Start order — placement exam, then lessons open right away" : "بداية رحلتك — امتحان تحديد المستوى، وبعده الشرح على طول"}</h2>
        <p className="mb-3 text-xs font-semibold leading-relaxed text-[var(--dim)]">
          {lang === "en"
            ? "Its result fixes your explanation level — finish it and lessons open right away."
            : "نتيجته بتحدد مستوى شرحك — وأول ما تخلّصه الشرح يتفتح على طول."}
        </p>
        <div className="grid gap-2 md:grid-cols-2">
          <div className={`rounded-xl border p-3 ${data.student.placement.done ? "border-[var(--green)] bg-[var(--accent-soft)]" : "border-[var(--gold)] bg-[var(--surface)]"}`}>
            <p className="text-sm font-black">1️⃣ {lang === "en" ? "Placement exam" : "امتحان تحديد المستوى"}</p>
            {data.student.placement.done ? (
              <p className="mt-1 text-xs font-bold leading-relaxed">✓ {lang === "en" ? `Done — ${data.student.placement.pct}% · your level: ${data.student.placement.level}` : `اتعمل — نتيجتك ${data.student.placement.pct}٪ · مستواك: ${data.student.placement.level}`}</p>
            ) : (
              <>
                <p className="mt-1 text-xs font-semibold leading-relaxed text-[var(--dim)]">{lang === "en" ? "One unified exam for everyone in your grade — it decides where your explanations start." : "امتحان واحد موحّد لكل طلاب صفك — هو اللي بيقرر شرحك يبدأ منين وبأي مستوى."}</p>
                <PlacementRunner data={data} grade={grade} />
              </>
            )}
          </div>
          <div className={`rounded-xl border p-3 ${data.student.placement.done ? "border-[var(--green)] bg-[var(--accent-soft)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
            <p className="text-sm font-black">2️⃣ {lang === "en" ? "Explanation at your level" : "الشرح بمستواك"}</p>
            {data.student.placement.done ? (
              <p className="mt-1 text-xs font-bold leading-relaxed">✓ {lang === "en" ? `Open — every explanation is pitched at your «${data.student.placement.level}» level: its style, depth and pace.` : `مفتوح — كل شرح بيجيلك بمستوى «${data.student.placement.level}»: أسلوبه وعمقه وسرعته متظبطة على نتيجتك.`}</p>
            ) : (
              <p className="mt-1 text-xs font-semibold leading-relaxed text-[var(--dim)]">{lang === "en" ? "Locked until the placement exam is done — then it opens right away." : "مقفول لحد ما امتحان تحديد المستوى يتعمل — وبعده يتفتح على طول."}</p>
            )}
          </div>
        </div>
      </section>

      {/* ===== Progress at a glance (declutter pass): FOUR uniform
          stat cards in one even grid — identical size and padding,
          big readable numbers, ONE short detail line each, no giant
          empty previews and no faint text: completion %, completed
          units/questions, the error notebook's top review point, and
          attendance. Every card is still a real button to the exact
          same section as before (same goSection calls). ===== */}
      <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label={lang === "en" ? "Your progress at a glance — tap a card to open its section" : "تقدمك في لمحة — اضغط أي كارت لفتح قسمه"}>
        {[
          {
            icon: "🎯",
            title: lang === "en" ? "Completion" : "نسبة الإنجاز",
            value: `${pct}%`,
            detail: lang === "en" ? `Mastered ${mastered} of ${units.length} units` : `أتقنت ${mastered} من ${units.length} وحدات`,
            bar: pct, barColor: "#10b981", haloColor: "#10b981",
            go: lang === "en" ? "Open the mastery map" : "افتح خريطة الإتقان",
            onGo: () => goSection("tree", "mastery-map"),
          },
          {
            icon: "📚",
            title: lang === "en" ? "Units & questions" : "الوحدات والأسئلة",
            value: `${mastered} / ${units.length}`,
            detail: lang === "en" ? `${examAttempts} exam attempts so far` : `عملت ${examAttempts} امتحان حتى الآن`,
            bar: pct, barColor: "#a78bfa", haloColor: "#a78bfa",
            go: lang === "en" ? "Open the units list" : "افتح قائمة الوحدات",
            onGo: () => goSection("tree", "units-list"),
          },
          {
            icon: "📕",
            title: lang === "en" ? "Error Notebook" : "دفتر الأخطاء",
            value: `${openMistakes}`,
            detail: topReviewUnit
              ? (lang === "en" ? `Top review point: ${topReviewUnit}` : `أبرز نقطة للمراجعة: ${topReviewUnit}`)
              : (lang === "en" ? "Clean notebook — no open mistakes 🎉" : "دفترك نظيف — لا أخطاء مفتوحة 🎉"),
            bar: null as number | null, barColor: "#f87171", haloColor: "#f87171",
            go: lang === "en" ? "Open the error notebook" : "افتح دفتر الأخطاء",
            onGo: () => goSection("exam", "error-notebook"),
          },
          {
            icon: "📅",
            title: lang === "en" ? "Attendance" : "الحضور",
            value: `${attendancePct}%`,
            detail: lang === "en" ? `Active ${activeDays} days in the last 30 · ${data.student.streak}-day streak` : `نشط ${activeDays} يوم في آخر 30 يوم · سلسلة ${data.student.streak} أيام`,
            bar: attendancePct, barColor: "#34d399", haloColor: "#38bdf8",
            go: lang === "en" ? "Open the lesson schedule & plan" : "افتح جدول الحصص والخطة",
            onGo: () => goSection("plan", "lesson-schedule"),
          },
        ].map((s) => (
          <button key={s.title} type="button" onClick={s.onGo} aria-label={`${s.title}: ${s.go}`}
            // Colored halo AROUND each stat box only (Mai, 2026-12-12
            // evening — «لون حوالين الزراير مش الزرار نفسه»): the ring
            // + glow sit outside the box in its own accent color; the
            // button's fill and text stay exactly as they were.
            style={{ boxShadow: `0 0 0 2px ${s.haloColor}99, 0 0 22px ${s.haloColor}73, 0 0 44px ${s.haloColor}40, 0 12px 32px rgba(3,8,20,0.35)` }}
            className="glass lift flex min-h-[116px] flex-col rounded-[var(--radius)] p-3.5 text-start">
            <span className="flex items-center gap-2">
              <span className="icon-3d h-9 w-9 shrink-0 text-lg" aria-hidden>{s.icon}</span>
              <span className="text-[13px] font-extrabold">{s.title}</span>
              <span className="font-mono-num ms-auto shrink-0 text-[22px] font-black leading-none">{s.value}</span>
            </span>
            <span className="mt-2 line-clamp-2 text-xs font-bold leading-relaxed text-[var(--dim)]">{s.detail}</span>
            {s.bar !== null && (
              <span className="mt-auto block pt-2.5">
                <span className="block h-2 overflow-hidden rounded-full bg-[var(--surface2)]" role="img" aria-label={`${s.bar}%`}>
                  <span className="lux-bar block h-full rounded-full" style={{ width: `${s.bar}%`, background: s.barColor }} />
                </span>
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Section buttons OUTSIDE any box, directly under the four
          stat cards (Mai, 2026-12-13, with her screenshot: «عاوزه
          الزراير من اول الشرح لحد ادوات الطالب تبق ازرار واضحه
          ووبرا المربع دا وتبق تحت الازرار الاحصاءيه الاربعه»):
          «الشرح» through «أدوات الطالب» as big, clear, uniform
          buttons in the open — no surrounding panel. Same handlers
          as before. */}
      <nav className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label={lang === "en" ? "Student sections" : "أقسام الطالب"}>
        {([
          { key: "studio", icon: "🧠", label: lang === "en" ? "Explanation" : "الشرح", active: tab === "studio", go: () => { if (studyUnitTop) openStudio(studyUnitTop.id); else { setTab("studio"); revealById("studio-zone", "start", 140); } } },
          { key: "exam", icon: "❓", label: lang === "en" ? "Questions & Exams" : "الأسئلة والامتحانات", active: tab === "exam", go: () => goSection("exam") },
          { key: "code", icon: "💻", label: lang === "en" ? "Code Editor" : "محرر الأكواد", active: false, go: openCodeEditor },
          { key: "games", icon: "🎮", label: lang === "en" ? "Educational Games" : "الألعاب التعليمية", active: tab === "games", go: () => goSection("games") },
          { key: "videos", icon: "🎬", label: L.videos[lang].replace("🎬 ", ""), active: tab === "videos", go: () => goSection("videos") },
          { key: "homework", icon: "📚", label: lang === "en" ? "Homework" : "واجبات", active: tab === "homework", go: () => goSection("homework") },
          { key: "challenges", icon: "🏆", label: lang === "en" ? "Challenges" : "تحديات", active: tab === "challenges", go: () => goSection("challenges") },
          { key: "tools", icon: "📓", label: lang === "en" ? "Student Tools" : "أدوات الطالب", active: false, go: goStudentTools },
        ]).map((n) => (
          <button key={n.key} type="button" onClick={n.go} aria-current={n.active || undefined}
            className={`flex min-h-[56px] items-center justify-center gap-2 rounded-2xl px-3 py-3 text-center text-base font-black leading-tight shadow-md ${n.active ? "btn-gold" : "border-2 border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"}`}>
            <span aria-hidden className="text-lg leading-none">{n.icon}</span>{n.label}
          </button>
        ))}
      </nav>

      {/* Confirmation right after a code login: the student sees at once
          that he landed on his own registered school year. */}
      {loginGrade && !gradeBannerOff && (
        <div role="status" className="glass neon-glass mb-4 flex items-center gap-3 rounded-[var(--radius)] px-4 py-3">
          <span className="icon-3d h-10 w-10 shrink-0 text-xl" aria-hidden>🎓</span>
          <p className="text-sm font-extrabold leading-relaxed sm:text-base">
            {lang === "en"
              ? `You're in — signed in to ${loginGrade === 1 ? "Grade 1 Secondary" : "Grade 2 Secondary (Baccalaureate)"} · ${data.student.track === "languages" ? "Languages Baccalaureate" : "Arabic Baccalaureate"}. This is your registered year and track; all your units and exams here belong to them, and neither can be switched.`
              : `دخلت على سنة ${loginGrade === 1 ? "أولى ثانوي" : "تانية ثانوي (بكالوريا)"} — ${data.student.track === "languages" ? "بكالوريا لغات" : "بكالوريا عربي"} — دي سنتك وشعبتك المسجلة مع كودك، وكل وحداتك وامتحاناتك هنا خاصة بيهما ومقفولين على حسابك.`}
          </p>
          <button onClick={() => setGradeBannerOff(true)} aria-label={lang === "en" ? "Dismiss the year confirmation" : "إغلاق رسالة تأكيد السنة"}
            className="ms-auto shrink-0 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-bold text-[var(--dim)]">✕</button>
        </div>
      )}

      {/* ===== Horizontal workspace (width pass): ONE full-width
          tools bar across the top + ONE main reading area below it.
          The bar lays the current lesson's steps out as a row of
          chips beside the tool buttons — «مدرّسك الذكي», «الأسئلة»,
          «الألعاب التعليمية» and the rest (Mai, 2026-12-12: the
          «خطة» and «دفتر الأخطاء» buttons were removed from this
          top navigation bar) — all spread horizontally in clear wrapping rows
          instead of one long vertical column, and each tool still
          opens in the main area only. Every button calls the exact
          same handlers as before (setTab / openStudio with the
          strict mastery lock / goSection). ===== */}
      <div id="student-tabs" className="grid scroll-mt-24 items-start gap-5">
        {/* The section buttons moved out of this box to under the
            four stat cards (Mai, 2026-12-13); what stays here is
            only the current lesson's steps, desktop-only as before
            — no empty box is left behind on smaller screens. */}
        {curUnitTop && (
        <aside className="glass hidden rounded-[var(--radius)] p-3 lg:block" aria-label={lang === "en" ? "Lesson steps" : "خطوات الدرس"}>
            <div>
              <p className="text-[11px] font-extrabold text-[var(--gold)]">📍 {lang === "en" ? "CURRENT LESSON" : "الدرس الحالي"} · {lang === "en" ? `Unit ${curUnitTop.orderIdx}` : `الوحدة ${curUnitTop.orderIdx}`} — {en2term(curUnitTop, grade, lang)}</p>
              <p className="lesson-blur font-display mt-1 rounded-2xl px-3 py-2 text-[15px] font-black leading-snug">{lang === "en" && curUnitTop.titleEn ? curUnitTop.titleEn : curUnitTop.title}</p>
              <p className="mt-1 text-xs font-bold leading-relaxed text-[var(--dim)]">
                {nextLessonLocked
                  ? (lang === "en" ? "Next lesson — locked until homework is submitted and its session time comes" : "الدرس الجديد — مقفول لحد تسليم الواجب وميعاد حصته")
                  : data.mistakes.some((m) => !m.resolved && m.nextReview <= Date.now())
                    ? (lang === "en" ? "Session phase: quick review of due mistakes first" : "مرحلة الحصة: مراجعة سريعة للأخطاء المستحقة أولًا")
                    : (lang === "en" ? "Session phase: new explanation" : "مرحلة الحصة: شرح جديد")}
              </p>
              {/* Per-part completion ticks (Mai, 2026-12-10): every
                  part whose explanation finished AND whose
                  comprehension question was answered correctly gets
                  a ✓ next to it AUTOMATICALLY — the ticks track
                  exactly how far the explanation has reached
                  (from the server's part_checks), and a part not
                  yet taught carries no tick. The «الحالي» badge sits
                  on the frontier part — the first one not yet
                  completed — and moves forward on its own as parts
                  are completed. */}
              <ol className="mt-2.5 flex flex-wrap gap-1.5">
                {curUnitTop.lessons.map((l, i) => {
                  const partDone = data.partChecks.some((p) => p.unitId === curUnitTop.id && p.lessonIdx === i + 1 && p.passed);
                  const isFrontier = !partDone && curUnitTop.lessons.slice(0, i).every((_, j) => data.partChecks.some((p) => p.unitId === curUnitTop.id && p.lessonIdx === j + 1 && p.passed));
                  return (
                    <li key={l.title} className={`blur-chip flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold leading-snug ${partDone ? "border border-[var(--green)] bg-[var(--accent-soft)]" : isFrontier ? "border border-[rgba(245,158,11,0.5)] bg-[var(--accent-soft)]" : "border border-[var(--border)] text-[var(--dim)]"}`}>
                      <span className="font-mono-num shrink-0 font-black text-[var(--gold)]">{i + 1}.</span>
                      <span className="min-w-0">{l.title}</span>
                      {partDone
                        ? <span className="shrink-0 rounded-full bg-[var(--green)] px-2 py-0.5 text-[10px] font-black text-white" aria-label={lang === "en" ? "Part completed" : "جزئية مكتملة"}>✓</span>
                        : isFrontier
                          ? <span className="shrink-0 rounded-full bg-[var(--gold)] px-2 py-0.5 text-[10px] font-black text-[#231a02]">{nextLessonLocked ? "🔒 " : ""}{lang === "en" ? "Now" : "الحالي"}</span>
                          : null}
                    </li>
                  );
                })}
              </ol>
            </div>
        </aside>
        )}

        <div className="min-w-0">
          {lockNotice && (
            <p id="lock-notice" className="glass mb-4 scroll-mt-24 rounded-[var(--radius)] px-4 py-3 text-sm font-bold text-[var(--amber)]" role="alert">{lockNotice}</p>
          )}

          {/* Compact current-lesson card: the main area opens with the
              current lesson, its objectives as calm chips, and the one
              start button — the explanation itself and the interactive
              question live in the studio, one tap away. */}
          {curUnitTop && (
            <div className="glass mb-5 rounded-[var(--radius)] p-4" aria-label={lang === "en" ? "Current lesson and its objectives" : "الدرس الحالي وأهدافه"}>
              <div className="flex flex-wrap items-start gap-3">
                <span className="icon-3d h-11 w-11 shrink-0 text-[22px]" aria-hidden>📍</span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-extrabold text-[var(--gold)]">{lang === "en" ? "CURRENT LESSON" : "الدرس الحالي"} · {lang === "en" ? `Unit ${curUnitTop.orderIdx}` : `الوحدة ${curUnitTop.orderIdx}`} — {en2term(curUnitTop, grade, lang)}</p>
                  <h2 className="lesson-blur font-display mt-0.5 rounded-2xl px-3 py-2 text-lg font-black leading-snug">{lang === "en" && curUnitTop.titleEn ? curUnitTop.titleEn : curUnitTop.title}</h2>
                  <p className="mt-0.5 text-sm text-[var(--dim)]">{curUnitTop.subtitle}</p>
                </div>
                <button onClick={() => openStudio(curUnitTop.id)} disabled={!startReady || nextLessonLocked} aria-disabled={!startReady || nextLessonLocked || undefined}
                  aria-label={nextLessonLocked ? `ابدأ الدرس — مقفول: ${nextLessonLockText}` : undefined}
                  className="btn-gold shrink-0 rounded-full px-5 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50">
                  {nextLessonLocked ? "🔒 " : ""}{lang === "en" ? "▶ Start the lesson" : "▶ ابدأ الدرس"}
                </button>
              </div>
              {nextLessonLocked && frontierTop && (
                <div className="mt-3 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5" role="status">
                  <p className="text-xs font-bold leading-relaxed">{nextLessonLockText}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {pendingHwTop && (pendingHwRowTop ? (
                      <button onClick={() => goSection("homework", "homework-zone")} className="btn-gold rounded-full px-4 py-2 text-xs" aria-label={`روح لواجب درس ${pendingHwTop.title} وحلّه وسلّمه`}>
                        📝 روح للواجب وسلّمه ←
                      </button>
                    ) : (
                      <button onClick={() => openStudio(pendingHwTop.unit.id)} className="btn-gold rounded-full px-4 py-2 text-xs" aria-label={`ارجع لنهاية حصة درس ${pendingHwTop.title} واضغط زرار الواجب`}>
                        📝 زرار الواجب في نهاية الحصة ←
                      </button>
                    ))}
                    {frontierTop.gatePending && (
                      <button onClick={() => openStudio(frontierTop.unit.id)} className="rounded-full border border-[var(--gold)] px-4 py-2 text-xs font-extrabold text-[var(--gold)]" aria-label={`كمّل بوابة إتقان وحدة ${frontierTop.unit.title} في محادثة شرحها`}>
                        🚪 بوابة إتقان الوحدة اللي فاتت ←
                      </button>
                    )}
                    {/* Session time has actually come + homework
                        submitted (server canStart): the way to the
                        gate exam lives right here in the locked
                        «ابدأ الدرس» box (Mai, 2026-12-12). */}
                    {gateExamPending && gateExamTop.canStart && (
                      <button onClick={goGateExam} className="btn-gold rounded-full px-4 py-2 text-xs" aria-label="روح لامتحان البوابة التراكمي وحلّه دلوقتي — النجاح من ٥٠٪ عشان الدرس يتفتح">
                        📝 روح لامتحان البوابة وحلّه دلوقتي ←
                      </button>
                    )}
                  </div>
                </div>
              )}
              {!startReady && (
                <p className="mt-3 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-bold leading-relaxed" role="status">
                  {lang === "en"
                    ? "🔒 The lesson-explanation button is locked until you take the placement exam from its own button in the “Start order” card above — its result fixes your explanation level. The moment you finish it, the button works right away."
                    : "🔒 زرار شرح الدرس مقفول لحد ما تعمل امتحان «تحديد المستوى» من زراره الخاص في كارت «بداية رحلتك» فوق — نتيجته هي اللي بتحدد مستوى الشرح المناسب ليك. وأول ما تخلّصه، الزرار هيشتغل على طول."}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-1.5" aria-label={lang === "en" ? "Lesson objectives" : "أهداف الدرس"}>
                {curUnitTop.keyPoints.map((p) => (
                  <span key={p} className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-bold">
                    {p}
                  </span>
                ))}
              </div>
              {/* Per-part completion ticks (Mai, 2026-12-10): the ✓
                  appears ONLY beside a part that was actually
                  explained AND whose comprehension question was
                  answered correctly (the server's part_checks) —
                  never pre-ticked, never fixed. The row re-derives
                  itself on every refresh as the explanation moves
                  from part to part, lesson to lesson, unit to unit;
                  the first not-yet-completed part carries «الحالي». */}
              <ol className="mt-2.5 flex flex-wrap gap-1.5" aria-label={lang === "en" ? "Lesson parts and what is completed" : "جزئيات الدرس وما اكتمل منها"}>
                {curUnitTop.lessons.map((l, i) => {
                  const partDone = data.partChecks.some((p) => p.unitId === curUnitTop.id && p.lessonIdx === i + 1 && p.passed);
                  const isFrontier = !partDone && curUnitTop.lessons.slice(0, i).every((_, j) => data.partChecks.some((p) => p.unitId === curUnitTop.id && p.lessonIdx === j + 1 && p.passed));
                  return (
                    <li key={l.title} className={`blur-chip flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-bold leading-snug ${partDone ? "border border-[var(--green)] bg-[var(--accent-soft)]" : isFrontier ? "border border-[rgba(245,158,11,0.5)] bg-[var(--accent-soft)]" : "border border-[var(--border)] text-[var(--dim)]"}`}>
                      <span className="font-mono-num shrink-0 font-black text-[var(--gold)]">{i + 1}.</span>
                      <span className="min-w-0">{l.title}</span>
                      {partDone
                        ? <span className="shrink-0 rounded-full bg-[var(--green)] px-2 py-0.5 text-[10px] font-black text-white" aria-label={lang === "en" ? "Part completed" : "جزئية مكتملة"}>✓</span>
                        : isFrontier
                          ? <span className="shrink-0 rounded-full bg-[var(--gold)] px-2 py-0.5 text-[10px] font-black text-[#231a02]">{nextLessonLocked ? "🔒 " : ""}{lang === "en" ? "Now" : "الحالي"}</span>
                          : null}
                    </li>
                  );
                })}
              </ol>
            </div>
          )}

      {tab === "tree" && (
        <div>
          {/* Units strip (width pass): the whole curriculum list at a
              glance as wrapping horizontal rows at EVERY width — same
              lock rules, same openStudio guard — above the mastery
              map, which now takes the full width too. */}
          <aside id="units-list" className="glass mb-5 scroll-mt-24 rounded-[var(--radius)] p-3" style={{ border: "1.5px solid rgba(167,139,250,0.55)", boxShadow: "0 0 0 2px #a78bfa99, 0 0 22px #a78bfa73, 0 0 44px #a78bfa40, 0 12px 26px rgba(3,8,20,0.35)" }} aria-label={lang === "en" ? "Curriculum units list" : "قائمة وحدات المنهج"}>
            {/* Light header band (Mai's clarity pass): big short title
                matching the violet units stat card + the unit count. */}
            <p className="lesson-blur font-display mb-3 flex items-center gap-2.5 rounded-2xl px-3.5 py-3 text-lg font-black">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xl" style={{ background: "rgba(255,255,255,0.10)", border: "2px solid rgba(251,191,36,0.7)" }} aria-hidden>📚</span>
              {lang === "en" ? "Units List" : "قائمة الوحدات"}
              <span className="font-mono-num ms-auto rounded-full px-2.5 py-0.5 text-sm font-black" style={{ background: "#f59e0b", color: "#231a02" }}>{units.length}</span>
            </p>
            <ol className="flex flex-wrap gap-2">
              {units.map((u, i) => {
                const st = statusOf(data.progress, u.id);
                const unlocked = unitUnlocked(data, units, i);
                const isCurrent = curUnitTop?.id === u.id;
                const doneUnit = unitCompleted(data, u.id);
                const sessionDoneUnit = partsDoneOf(u);
                const aboutToOpen = isCurrent && nextLessonLocked;
                return (
                  <li key={u.id} className="w-[calc(50%-0.25rem)] sm:w-64">
                    <button onClick={() => openStudio(u.id)} aria-current={isCurrent || undefined}
                      aria-label={unlocked ? `${lang === "en" ? "Open unit" : "فتح وحدة"} ${u.title}` : `${lang === "en" ? "Unit locked" : "وحدة مقفلة"}: ${u.title}`}
                      className={`flex w-full items-center gap-2.5 rounded-xl border px-3 py-2 text-start transition-colors ${isCurrent ? "border-[var(--gold)] bg-[var(--amber-soft)]" : "border-[var(--border)] bg-[var(--surface)]"} ${unlocked ? "" : "opacity-70"}`}>
                      <span className="font-mono-num flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black text-white"
                        style={{ background: doneUnit ? "#10b981" : aboutToOpen ? "#f59e0b" : !unlocked ? "#42586e" : isCurrent ? "#f59e0b" : "#5f748c", color: isCurrent && (unlocked || aboutToOpen) ? "#231a02" : "#fff" }}>
                        {doneUnit ? "✓" : aboutToOpen ? "🔒" : !unlocked ? "🔒" : u.orderIdx}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-bold leading-snug">{lang === "en" && u.titleEn ? u.titleEn : u.title}</span>
                        <span className="block text-[10px] font-semibold text-[var(--dim)]">
                          {grade === 1 ? (lang === "en" ? "Term 1" : "الترم الأول") : u.term === 1 ? "Part One" : "Part Two"}{u.bookPage ? ` · ${lang === "en" ? "p." : "ص"} ${u.bookPage}` : ""} · {doneUnit ? "متقنة ✓" : aboutToOpen ? "على وشك الفتح 🔒" : sessionDoneUnit ? "اكتمل شرحها — بانتظار الواجب والإتقان" : unlocked ? (STATUS_META[st.status]?.label ?? "") : (lang === "en" ? "Locked" : "مقفلة")}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </aside>
          <div id="mastery-map" className="adventure-sea relative min-w-0 scroll-mt-56 overflow-hidden rounded-[2rem] p-3 sm:p-5"
            style={{ border: "2px solid rgba(16,185,129,0.65)", boxShadow: "0 0 0 2px #10b98199, 0 0 22px #10b98173, 0 0 44px #10b98140, 0 18px 40px rgba(3,8,20,0.45), inset 0 0 80px rgba(2,32,64,0.55)" }}>
            {/* The mastery map ONLY (Mai, 2026-12-11): title, the
                state legend and the overall percentage — no extra
                talk. Below it the map itself: a drawn archipelago
                on the deep-emerald sea — every unit a real island,
                every lesson a stepping stone on it, a golden
                sailing route and the student's ship carrying him
                island to island in the book's strict order. */}
            <span aria-hidden className="cloud-drift pointer-events-none absolute start-[6%] top-24 z-0 text-3xl opacity-25">☁️</span>
            <span aria-hidden className="cloud-drift pointer-events-none absolute end-[8%] top-[46%] z-0 text-4xl opacity-20" style={{ animationDelay: "-9s" }}>☁️</span>
            <span aria-hidden className="cloud-drift pointer-events-none absolute start-[10%] top-[78%] z-0 text-3xl opacity-20" style={{ animationDelay: "-16s" }}>☁️</span>
            <span aria-hidden className="pointer-events-none absolute end-4 top-24 z-0 text-xl opacity-60">🧭</span>
            <div className="relative z-10 mb-2 flex flex-wrap items-center gap-3 rounded-[1.6rem] px-4 py-3.5" style={{ background: "linear-gradient(150deg, rgba(14,28,52,0.80), rgba(5,10,24,0.86))", border: "1.5px solid rgba(245,158,11,0.65)", boxShadow: "0 12px 28px rgba(3,8,20,0.45)" }}>
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-[24px]" style={{ background: "radial-gradient(circle at 35% 30%, rgba(251,191,36,0.4), rgba(245,158,11,0.12))", border: "2.5px solid #f59e0b", boxShadow: "0 0 0 4px rgba(245,158,11,0.15), 0 8px 18px rgba(3,8,20,0.5)" }} aria-hidden>🏝️</span>
              <p className="font-display text-xl font-black text-white">{lang === "en" ? "Mastery Map" : "خريطة الإتقان"}</p>
              <span className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(16,185,129,0.18)", color: "#34d399" }}>✓ {lang === "en" ? "Mastered" : "متقنة"}</span>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(245,158,11,0.18)", color: "#fbbf24" }}>● {lang === "en" ? "Current" : "الحالية"}</span>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(245,158,11,0.12)", color: "#f59e0b" }}>🔒 {lang === "en" ? "About to open" : "على وشك الفتح"}</span>
                <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(140,170,205,0.16)", color: "#aec6dc" }}>🔒 {lang === "en" ? "Locked" : "مقفلة"}</span>
              </span>
              <span className="font-mono-num ms-auto rounded-full px-3.5 py-1.5 text-base font-black" style={{ background: "linear-gradient(150deg,#fde68a,#f59e0b)", color: "#231a02", boxShadow: "0 8px 20px rgba(245,158,11,0.4), inset 0 1px 0 rgba(255,255,255,0.7)" }}>💰 {pct}%</span>
            </div>
            <SkillTree data={data} units={units} lang={lang} onStudy={openStudio} currentUnitId={curUnitTop?.id} nextLessonLocked={nextLessonLocked} />
          </div>
        </div>
      )}
      {tab === "plan" && <TimelineView data={data} grade={grade} lang={lang} onOpenStudio={(unitId, ws) => { if (ws) setStudioFocus({ ws, n: Date.now() }); openStudio(unitId); }} />}
      {tab === "studio" && effectiveStudioUnit && (
        <div id="studio-zone" className="scroll-mt-24">
          <Studio data={data} unit={effectiveStudioUnit} gradeUnits={units} lang={lang} onSelectUnit={openStudio} onBack={() => goSection("tree")} onGoHomework={() => goSection("homework", "homework-zone")} focus={studioFocus} />
        </div>
      )}
      {tab === "exam" && <div id="exam-zone" className="scroll-mt-24"><ExamSection data={data} grade={grade} /></div>}
      {tab === "games" && <div id="games-zone" className="scroll-mt-24"><GamesLab key={gameKey} initialGame={gameKey} data={data} /></div>}
      {tab === "videos" && <div id="videos-zone" className="scroll-mt-24"><VideosSection data={data} grade={grade} /></div>}
      {tab === "homework" && <HomeworkPanel data={data} grade={grade} lang={lang} />}
      {tab === "challenges" && <div id="challenges-zone" className="scroll-mt-24"><ChallengesPanel data={data} grade={grade} lang={lang} onPlayGame={playGame} onOpenStudio={(unitId, ws) => { if (ws) setStudioFocus({ ws, n: Date.now() }); openStudio(unitId); }} /></div>}
      {tab === "activities" && <div id="activities-zone" className="scroll-mt-24"><ActivitiesPanel data={data} lang={lang} /></div>}
        </div>
      </div>
    </div>
    </MotivationProvider>
  );
}

/* Student Telegram link card: the deep link student_<code> binds the
   student's own Telegram chat to his account in the bot, so lecture
   reminders (30 minutes before each Sun/Tue/Thu lecture) and progress
   reports can reach him. The button below sends the next lecture's
   reminder through the bridge right now (send_lecture_reminder).
   ONE-TIME CARD (Mai's order): the card is shown ONLY while the
   student has not linked his Telegram yet. NO manual verify step
   (Mai, 2026-12-13: «في اي ربط الربط يتم من غير ما اعمل تحقق من
   الربط وتيجي رساله تم الربط من نفسها»): the platform polls the
   bridge (getStudentTelegramStatus → check_student_telegram) BY
   ITSELF every 5 seconds (and on return to the tab) while the card
   is visible; the moment the bridge confirms the link, a
   «✅ تم الربط» message appears here on its own, the server
   persists telegram_linked=1 on the student's record forever and
   this card disappears permanently — it never reappears, not even
   after sign-out and sign-in again, on any device. A per-device
   localStorage flag mirrors the same permanence on this device. */
function StudentTelegramCard({ data, lang, units }: { data: Bootstrap; lang: Lang; units: Unit[] }) {
  const en = lang === "en";
  const qc = useQueryClient();
  const localKey = `mdrwsk-tg-linked-${data.student.code}`;
  const [, setLocalLinked] = useState<boolean>(false);
  // The SERVER flag is the only authority (linking review,
  // 2026-12-21): the per-device localStorage mirror is keyed by the
  // 4-digit code alone, so after accounts are zeroed/re-registered a
  // NEW student who happens to receive the same code on the same
  // device would never see the link box and could never link. The
  // mirror is still written when the link lands, but never trusted
  // to hide the card by itself.
  const persistedLinked = data.student.telegramLinked;
  const status = useQuery({
    queryKey: ["studentTelegramStatus", data.student.code],
    queryFn: () => api.getStudentTelegramStatus({}),
    enabled: !persistedLinked,
    refetchInterval: (q) => (q.state.data?.linked ? false : 5000),
    refetchOnWindowFocus: true,
  });
  const linkedNow = persistedLinked || status.data?.linked === true;
  // The link landed during THIS session: show the «✅ تم الربط»
  // message by itself (Mai, 2026-12-13) instead of the card just
  // vanishing silently. Already-linked at load → no banner, no card.
  const [justLinked, setJustLinked] = useState(false);
  const [linkedMsgOff, setLinkedMsgOff] = useState(false);
  useEffect(() => {
    if (!status.data?.linked) return;
    setJustLinked(true);
    try { localStorage.setItem(localKey, "1"); } catch { /* storage blocked */ }
    setLocalLinked(true);
    qc.invalidateQueries({ queryKey: ["bootstrap"] });
  }, [status.data?.linked, localKey, qc]);
  const [copied, setCopied] = useState(false);
  const [msg, setMsg] = useState("");
  const link = studentBotLink(data.student.code);
  const nextUnit = units.find((u) => statusOf(data.progress, u.id).status !== "mastered") ?? units[0];
  const reminder = useMutation({
    mutationFn: async () => await api.sendLectureReminder({
      lectureTitle: nextUnit ? (en && nextUnit.titleEn ? nextUnit.titleEn : nextUnit.title) : (en ? "Next ICT lecture" : "محاضرة ICT القادمة"),
      timingText: en ? `Next session: ${data.sessionPlan.nextDate} — Telegram reminder at 4:30 pm, thirty minutes before` : `الحصة القادمة: ${data.sessionPlan.nextDate} — تذكير تيليجرام الساعة ٤:٣٠ المغرب، قبلها بنص ساعة`,
    }),
    onSuccess: (r) => setMsg(r.sent
      ? (en ? "✓ The reminder was sent to your Telegram through the bot." : "✓ اتبعت التنبيه على تيليجرامك عبر البوت.")
      : (en ? "The reminder could not be confirmed — open the bot link above and press Start first, then try again." : "لم يُؤكَّد إرسال التنبيه — افتح رابط البوت فوق واضغط Start الأول، وبعدين جرّب تاني.")),
    onError: (e) => setMsg(e instanceof Error ? e.message : (en ? "Could not send the reminder" : "تعذّر إرسال التنبيه")),
  });
  const copyLink = async () => {
    if (await copyText(link)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };
  // Linked (persisted on the server record, mirrored locally, or just
  // confirmed by the bridge poll): the link card is gone —
  // permanently. If it landed just now in this session, the
  // «✅ تم الربط» message shows by itself first (dismissible).
  if (linkedNow) {
    if (!justLinked || linkedMsgOff) return null;
    return (
      <p className="glass mb-4 flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--green)] px-4 py-3.5 text-sm font-extrabold leading-relaxed" role="status">
        {en
          ? "✅ تم الربط — your Telegram is linked successfully! Session reminders and your progress reports will reach you on the bot from now on."
          : "✅ تم الربط — تيليجرامك اتربط بنجاح! تذكير الحصة وتقارير تقدمك هيوصلوك على البوت من دلوقتي."}
        <button onClick={() => setLinkedMsgOff(true)} aria-label={en ? "Dismiss the linked message" : "إغلاق رسالة تم الربط"} className="ms-auto rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-bold">✕</button>
      </p>
    );
  }
  const verifying = status.data?.verifyState === "verifying";
  return (
    <div className="glass mb-4 rounded-[var(--radius)] px-4 py-3.5" aria-label={en ? "Link Telegram for alerts" : "ربط تيليجرام للتنبيهات"}>
      {verifying && (
        <p className="mb-3 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-sm font-bold leading-relaxed" role="status">
          {en
            ? "🔎 We received your link from the bot and are verifying that a test message truly reached your Telegram — «تم الربط» will appear only after that delivery is confirmed. This box stays visible and we retry automatically every 5 seconds. If you blocked the bot, unblock it, open it and press Start."
            : `🔎 ${status.data?.message ?? "وصلنا ربطك من البوت، ولسه بنتحقق إن رسالة التأكيد وصلت تيليجرامك فعلًا قبل ما نعتمد الربط."}`}
        </p>
      )}
      <p className="font-display text-base font-extrabold">{en ? "📨 Link Telegram for alerts" : "📨 ربط تيليجرام للتنبيهات"}</p>
      <p className="mt-1 text-sm leading-relaxed">
        {en
          ? "Link your own Telegram to the bot once, and the session reminder will reach you at 4:30 pm on Sunday, Tuesday and Thursday — thirty minutes before the 5 pm session — together with your progress reports."
          : "اربط تيليجرامك إنت بالبوت مرة واحدة، وعشان يوصلك تذكير الحصة الساعة ٤:٣٠ المغرب أيام الأحد والثلاثاء والخميس — قبل حصة الساعة ٥ بنص ساعة — وتقارير تقدمك على تيليجرامك."}
      </p>
      <p dir="ltr" className="font-mono-num mt-2.5 break-all rounded-xl border border-[var(--border)] bg-black/25 px-3 py-2 text-left text-xs leading-relaxed">{link}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <a href={link} target="_blank" rel="noreferrer" className="shrink-0 rounded-full bg-[#229ed9] px-4 py-2.5 text-sm font-extrabold text-white transition hover:brightness-110">
          {en ? "🤖 Open the bot" : "🤖 افتح البوت"}
        </a>
        <button onClick={copyLink} className="shrink-0 rounded-full border border-[rgba(34,158,217,0.65)] bg-[rgba(34,158,217,0.12)] px-4 py-2.5 text-sm font-extrabold text-[#7dd3fc] transition hover:bg-[rgba(34,158,217,0.22)]">
          {copied ? (en ? "✓ Student link copied" : "✓ تم نسخ رابط ربط الطالب") : (en ? "📋 Copy student link" : "📋 نسخ رابط ربط الطالب")}
        </button>
        <button onClick={() => reminder.mutate()} disabled={reminder.isPending} className="btn-gold shrink-0 rounded-full px-4 py-2.5 text-sm disabled:opacity-50">
          {reminder.isPending ? (en ? "Sending…" : "جارٍ الإرسال…") : (en ? "⏰ Send next-lecture reminder now" : "⏰ إرسال تنبيه الحصة القادمة الآن")}
        </button>
      </div>
      {/* Link steps + notes side by side (width pass): the four steps
          are cards in one horizontal row and the three notes sit in
          a row under them — same words, same order. */}
      <ol className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        <li className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm leading-relaxed"><span className="font-mono-num me-1 font-black text-[var(--gold)]">1.</span>{en ? "Open the bot from the link above." : "افتح البوت من الرابط اللي فوق."}</li>
        <li className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm leading-relaxed"><span className="font-mono-num me-1 font-black text-[var(--gold)]">2.</span>{en ? "Press Start." : "اضغط Start."}</li>
        <li className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm leading-relaxed"><span className="font-mono-num me-1 font-black text-[var(--gold)]">3.</span>{en ? <>Tap the <b>«Confirm student number»</b> button and share your phone number.</> : <>اضغط زر <b>«تأكيد رقم الطالب»</b> وشارك رقم تليفونك.</>}</li>
        <li className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm leading-relaxed"><span className="font-mono-num me-1 font-black text-[var(--gold)]">4.</span>{en ? <>The bot will send you <b>«تم الربط»</b>, and the same <b>«✅ تم الربط»</b> message will appear here by itself — no verify button to press.</> : <>البوت هيبعت لك رسالة <b>«تم الربط»</b>، ونفس رسالة <b>«✅ تم الربط»</b> هتظهر هنا لوحدها — من غير ما تدوس أي زرار تحقق.</>}</li>
      </ol>
      <div className="mt-2.5 grid gap-2 lg:grid-cols-3">
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-xs leading-relaxed text-[var(--dim)]">
          {en
            ? "⚠️ The number you share must be the same student phone number you entered in step 3 of registration («Student phone number»); if it is different, the bot will tell you the number does not match and will not finish the link."
            : "⚠️ الرقم اللي هتشاركه لازم يكون نفس «رقم هاتف الطالب» اللي كتبته في الخطوة 3 وقت التسجيل؛ لو مختلف، البوت هيقولك إن الرقم مش مطابق ومش هيكمّل الربط."}
        </p>
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-xs leading-relaxed text-[var(--dim)]">
          {en
            ? "ℹ️ We check the link automatically every 5 seconds — the moment it lands, «✅ تم الربط» appears here by itself and this card disappears for good. Nothing for you to verify."
            : "ℹ️ بنتحقق من الربط تلقائيًا كل 5 ثواني — أول ما يتم، رسالة «✅ تم الربط» هتظهر هنا لوحدها والبطاقة دي هتختفي نهائيًا. مش محتاج تعمل أي تحقق بنفسك."}
        </p>
        <p className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-xs leading-relaxed text-[var(--dim)]">
          {en
            ? `Sessions: Sunday / Tuesday / Thursday at 5 pm — next: ${data.sessionPlan.nextDate}. Telegram reminder at 4:30 pm; exam reminder one hour before the exam.`
            : `الحصص: الأحد والثلاثاء والخميس الساعة ٥ المغرب — الجاية: ${data.sessionPlan.nextDate}. تذكير تيليجرام الساعة ٤:٣٠ المغرب، وتذكير الامتحان قبل معاده بساعة.`}
        </p>
      </div>
      {msg && <p className="mt-1.5 text-sm font-bold" role="status">{msg}</p>}
    </div>
  );
}

/* Account deletion with full anonymization (identity separation: the
   operational tables only ever carry the student code). */
function DeleteAccount() {
  const qc = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const del = useMutation({
    mutationFn: async () => await api.deleteMyAccount({ confirm: true }),
    onSuccess: () => { setDone(true); qc.invalidateQueries({ queryKey: ["bootstrap"] }); },
    onError: () => setConfirming(false),
  });
  if (done) return <Chip tone="red">✓ حُذف الحساب وجُهّلت بياناته بالكامل — اضغط «خروج» بالأعلى</Chip>;
  if (!confirming) {
    return (
      <button onClick={() => setConfirming(true)} className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--dim)]">
        🗑️ حذف حسابي وتجهيل بياناتي
      </button>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5 rounded-2xl border border-[var(--red)] bg-[var(--red-soft)] px-3 py-1.5 text-xs font-bold">
      حذف نهائي؟ سيُمسح اسمك وبريدك وتيليجرام ولي أمرك وسجلّاتك بالكامل ولا يمكن التراجع.
      <button onClick={() => del.mutate()} disabled={del.isPending} className="rounded-full bg-[var(--red)] px-3 py-1 text-white disabled:opacity-50">{del.isPending ? "جارٍ الحذف…" : "نعم، احذف وجهّل"}</button>
      <button onClick={() => setConfirming(false)} className="rounded-full border border-[var(--border)] px-3 py-1">تراجع</button>
    </span>
  );
}

/* ---------------- Skill Tree ---------------- */

// Mastery Gate (rules engine) — STRICT FULL CHAIN (Mai, 2026-12-10):
// a unit is unlocked only when EVERY unit before it in the book's
// order is completed (mastered, or its Mastery Gate passed). Checking
// only the immediate predecessor let a stray «mastered» row deep in
// the chain open the LAST unit while the middle ones stood locked —
// the exact map Mai photographed. No unit ever opens before the one
// before it, and no lesson is explained before the previous one.
export function unitUnlocked(data: Bootstrap, units: Unit[], idx: number): boolean {
  for (let j = 0; j < idx; j++) {
    const u = units[j];
    if (!u) return false;
    if (!unitCompleted(data, u.id)) return false;
  }
  return true;
}

// The four fine-skill indicators, derived deterministically from the unit's
// measured score and the student's mistake-notebook state for that unit.
export function skillIndicators(data: Bootstrap, unit: Unit) {
  const st = statusOf(data.progress, unit.id);
  const score = st.score;
  const unitMistakes = data.mistakes.filter((m) => m.unitTitle === unit.title);
  const openMistakes = unitMistakes.filter((m) => !m.resolved).length;
  const understanding = score;
  const application = Math.max(0, Math.round(score * 0.92));
  const recall = Math.max(0, Math.round(score * 0.88) - openMistakes * 6);
  const independence = Math.max(0, Math.round(score * 0.8) - openMistakes * 4);
  const confidence = Math.round((understanding + application + recall + independence) / 4);
  return { understanding, application, recall, independence, confidence, measured: score > 0 };
}

/* THE MASTERY MAP AS A REAL ADVENTURE ARCHIPELAGO (Mai, 2026-12-11 —
   redesign pass: «أشكال أحلى وأفخم تدل على المغامرة وكأنها ترفيه
   للطالب»): the ONE mastery map keeps everything it always showed
   (the strict full-chain sequence, the mastered unit ✓, the one
   about to open, the locked ones, «الحالي» and the check marks, the
   measured skill indicators and the one study button on open
   islands) — only its SHAPE is now a drawn voyage: every unit a
   real illustrated island rising out of the emerald sea (volcano,
   lighthouse, castle, crystal cave, giant tree, waterfall…), a
   golden dashed sailing route winding island to island in the
   book's order, the student's ship bobbing beside the current
   island, a treasure chest and a waving gold flag on every mastered
   island, sunrise glow on the one about to open, and fog + a lock
   medallion on the still-locked ones. Every lesson is a stepping
   stone on its island's path. The shape opens nothing: locked
   islands stay locked under the same strict mastery lock, their
   lesson steps show no titles and no content, and navigation still
   goes through the same guarded onStudy. The section holds the map
   only — no extra talk. */

type IslandState = "done" | "current" | "about" | "locked" | "open";

/* One palm tree of the island scene (trunk + fronds + coconuts). */
function Palm({ x, y, s = 1, flip = false }: { x: number; y: number; s?: number; flip?: boolean }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`}>
      <path d="M0 0 C 3 -22, 7 -40, 14 -54" fill="none" stroke="#8a5a2b" strokeWidth="7" strokeLinecap="round" />
      <path d="M0 0 C 3 -22, 7 -40, 14 -54" fill="none" stroke="#a9743a" strokeWidth="3" strokeLinecap="round" />
      <g fill="none" stroke="#16a34a" strokeWidth="6" strokeLinecap="round">
        <path d="M14 -54 C -6 -66, -24 -64, -36 -52" />
        <path d="M14 -54 C 2 -72, -12 -78, -26 -74" />
        <path d="M14 -54 C 26 -72, 42 -76, 54 -68" />
        <path d="M14 -54 C 34 -62, 48 -56, 56 -44" />
        <path d="M14 -54 C 14 -74, 22 -84, 32 -88" />
      </g>
      <g fill="none" stroke="#4ade80" strokeWidth="2.5" strokeLinecap="round">
        <path d="M14 -54 C -4 -64, -20 -62, -32 -52" />
        <path d="M14 -54 C 28 -68, 42 -70, 52 -64" />
      </g>
      <circle cx="9" cy="-50" r="5" fill="#92400e" />
      <circle cx="19" cy="-49" r="5" fill="#b45309" />
    </g>
  );
}

/* The landmark that crowns each island — six adventure scenes in
   rotation, so no two neighbouring islands look alike. */
function IslandLandmark({ variant, state }: { variant: number; state: IslandState }) {
  const lit = state === "current" || state === "about" || state === "done";
  switch (variant % 6) {
    case 0: // volcano with a lava crown
      return (
        <g>
          <path d="M252 196 L306 92 Q320 74 334 92 L388 196 Z" fill="#475569" />
          <path d="M252 196 L306 92 Q320 74 334 92 L388 196 Z" fill="url(#isl-shade)" opacity="0.35" />
          <path d="M306 92 Q320 74 334 92 L328 108 Q320 100 312 108 Z" fill="#f97316" />
          <path d="M318 104 C 314 130, 322 152, 316 178" fill="none" stroke="#fb923c" strokeWidth="7" strokeLinecap="round" />
          <path d="M330 106 C 336 128, 330 148, 338 170" fill="none" stroke="#f59e0b" strokeWidth="5" strokeLinecap="round" />
          <ellipse cx="320" cy="66" rx="17" ry="10" fill="#e7e2d4" opacity="0.75" className="fog-drift" />
          <ellipse cx="344" cy="54" rx="13" ry="8" fill="#e7e2d4" opacity="0.55" className="fog-drift" />
          <path d="M282 196 L312 128 L330 196 Z" fill="#2c3e57" opacity="0.55" />
        </g>
      );
    case 1: // lighthouse beaming over the sea
      return (
        <g>
          {lit && (
            <g className="beacon-pulse">
              <path d="M320 62 L452 18 L452 96 Z" fill="#fde68a" opacity="0.28" />
              <path d="M320 62 L188 18 L188 96 Z" fill="#fde68a" opacity="0.18" />
            </g>
          )}
          <path d="M296 198 L306 84 L334 84 L344 198 Z" fill="#f8fafc" />
          <path d="M302 140 L338 140 L341 168 L299 168 Z" fill="#dc2626" />
          <path d="M305 104 L335 104 L337 124 L303 124 Z" fill="#dc2626" />
          <rect x="300" y="70" width="40" height="16" rx="4" fill="#1e293b" />
          <circle cx="320" cy="62" r="13" fill={lit ? "#fbbf24" : "#8fa3b5"} className={lit ? "treasure-glow" : undefined} />
          <path d="M300 54 L320 34 L340 54 Z" fill="#b91c1c" />
          <rect x="313" y="176" width="14" height="22" rx="6" fill="#7c2d12" />
        </g>
      );
    case 2: // castle tower with banners
      return (
        <g>
          <rect x="284" y="104" width="72" height="94" rx="6" fill="#8fa3b5" />
          <rect x="284" y="104" width="72" height="94" rx="6" fill="url(#isl-shade)" opacity="0.3" />
          <path d="M280 104 h14 v-14 h14 v14 h24 v-14 h14 v14 h14 v18 h-80 Z" fill="#62788c" />
          <rect x="258" y="140" width="34" height="58" rx="5" fill="#7e93a8" />
          <path d="M254 140 h10 v-11 h10 v11 h10 v-11 h10 v11 h6 v14 h-46 Z" fill="#5f748c" />
          <rect x="348" y="140" width="34" height="58" rx="5" fill="#7e93a8" />
          <path d="M344 140 h10 v-11 h10 v11 h10 v-11 h10 v11 h6 v14 h-46 Z" fill="#5f748c" />
          <path d="M306 198 v-34 a14 14 0 0 1 28 0 v34 Z" fill="#451a03" />
          <rect x="312" y="122" width="16" height="22" rx="8" fill={lit ? "#fbbf24" : "#2c3e57"} className={lit ? "treasure-glow" : undefined} />
          <path d="M320 90 V52" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
          <path d="M320 52 L356 61 L320 72 Z" fill="#f59e0b" className="flag-wave" />
        </g>
      );
    case 3: // crystal cave glowing from inside
      return (
        <g>
          <path d="M244 198 C 252 128, 284 96, 320 96 C 356 96, 388 128, 396 198 Z" fill="#3f4c63" />
          <path d="M244 198 C 252 128, 284 96, 320 96 C 356 96, 388 128, 396 198 Z" fill="url(#isl-shade)" opacity="0.35" />
          <path d="M288 198 C 292 158, 304 140, 320 140 C 336 140, 348 158, 352 198 Z" fill="#0c1d40" />
          <g className={lit ? "treasure-glow" : undefined}>
            <path d="M306 198 L314 158 L324 198 Z" fill="#2dd4bf" opacity="0.95" />
            <path d="M322 198 L334 166 L342 198 Z" fill="#34d399" opacity="0.9" />
            <path d="M296 198 L302 174 L310 198 Z" fill="#a78bfa" opacity="0.9" />
          </g>
          <path d="M268 150 L278 118 L290 150 Z" fill="#2dd4bf" opacity="0.85" />
          <path d="M352 152 L364 116 L376 152 Z" fill="#34d399" opacity="0.8" />
          <circle cx="320" cy="128" r="5" fill="#fde68a" />
        </g>
      );
    case 4: // giant ancient tree with a swing
      return (
        <g>
          <path d="M306 198 C 310 160, 312 138, 306 112 L334 112 C 328 138, 330 160, 334 198 Z" fill="#7c4a21" />
          <path d="M314 140 C 292 128, 276 116, 266 100 M326 136 C 348 124, 364 112, 374 96" fill="none" stroke="#7c4a21" strokeWidth="11" strokeLinecap="round" />
          <circle cx="320" cy="78" r="52" fill="#15803d" />
          <circle cx="268" cy="102" r="34" fill="#16a34a" />
          <circle cx="372" cy="102" r="34" fill="#16a34a" />
          <circle cx="296" cy="58" r="30" fill="#22c55e" />
          <circle cx="350" cy="60" r="28" fill="#22c55e" />
          <circle cx="320" cy="86" r="34" fill="#4ade80" opacity="0.55" />
          <g fill="#f59e0b">
            <circle cx="288" cy="76" r="5" /><circle cx="344" cy="70" r="5" /><circle cx="366" cy="104" r="5" />
            <circle cx="276" cy="112" r="5" /><circle cx="322" cy="48" r="5" />
          </g>
          <path d="M366 118 V158 M390 112 V158" stroke="#d6b25e" strokeWidth="3" />
          <rect x="360" y="158" width="36" height="7" rx="3" fill="#92400e" />
        </g>
      );
    default: // waterfall cliff into a lagoon
      return (
        <g>
          <path d="M258 198 L282 96 Q320 78 358 96 L382 198 Z" fill="#55738c" />
          <path d="M258 198 L282 96 Q320 78 358 96 L382 198 Z" fill="url(#isl-shade)" opacity="0.3" />
          <ellipse cx="320" cy="94" rx="42" ry="13" fill="#22c55e" />
          <path d="M304 100 C 300 138, 302 168, 298 198 L342 198 C 338 168, 340 138, 336 100 Q320 110 304 100 Z" fill="#6ee7b7" opacity="0.92" />
          <path d="M314 108 C 312 142, 313 170, 311 196 M328 108 C 330 142, 329 170, 331 196" fill="none" stroke="#d1fae5" strokeWidth="4" strokeLinecap="round" opacity="0.85" />
          <ellipse cx="320" cy="202" rx="46" ry="9" fill="#a7f3d0" opacity="0.8" />
          <path d="M282 128 q10 -8 20 0 M340 142 q10 -8 20 0" fill="none" stroke="#f0fdf4" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
        </g>
      );
  }
}

/* The drawn island itself: sand shore, green hills, palms, the
   landmark, and the state's crown — treasure + gold flag when
   mastered, beacon ring on the current island, sunrise + lock on
   the one about to open, fog + lock medallion while locked. */
function IslandArt({ uid, variant, state }: { uid: number; variant: number; state: IslandState }) {
  const g = (n: string) => `isl${uid}-${n}`;
  return (
    <svg viewBox="0 0 640 252" className="block h-full w-full" role="img" aria-hidden
      style={state === "locked" ? { filter: "saturate(0.35) brightness(0.78)" } : undefined}>
      <defs>
        <linearGradient id={g("sand")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fde9bb" /><stop offset="55%" stopColor="#f6d38a" /><stop offset="100%" stopColor="#d99a4e" />
        </linearGradient>
        <linearGradient id={g("grass")} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4ade80" /><stop offset="60%" stopColor="#16a34a" /><stop offset="100%" stopColor="#047857" />
        </linearGradient>
        <linearGradient id="isl-shade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.25" /><stop offset="55%" stopColor="#000000" stopOpacity="0" /><stop offset="100%" stopColor="#000000" stopOpacity="0.45" />
        </linearGradient>
        <radialGradient id={g("glow")} cx="0.5" cy="0.42" r="0.55">
          <stop offset="0%" stopColor="#fbbf24" stopOpacity="0.5" /><stop offset="100%" stopColor="#fbbf24" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* distant islets + birds on the horizon */}
      <g opacity="0.5">
        <path d="M28 214 Q70 192 116 214 Q72 224 28 214 Z" fill="#14532d" />
        <path d="M524 208 Q572 184 620 208 Q572 220 524 208 Z" fill="#14532d" />
      </g>
      <g fill="none" stroke="#a7f3d0" strokeWidth="3" strokeLinecap="round" opacity="0.85">
        <path d="M96 52 q9 -9 18 0 q9 -9 18 0" />
        <path d="M492 38 q8 -8 16 0 q8 -8 16 0" />
        <path d="M442 74 q7 -7 14 0 q7 -7 14 0" />
      </g>
      {(state === "current" || state === "about" || state === "done") && (
        <circle cx="320" cy="128" r="150" fill={`url(#${g("glow")})`} className="beacon-pulse" />
      )}

      {/* foam ring where the island meets the sea */}
      <ellipse cx="320" cy="224" rx="252" ry="24" fill="#d1fae5" opacity="0.28" />
      <ellipse cx="320" cy="222" rx="224" ry="19" fill="#f3f7ee" opacity="0.35" />

      {/* sand shore */}
      <path d="M96 222 C 110 188, 196 172, 320 172 C 444 172, 530 188, 544 222 C 500 240, 140 240, 96 222 Z" fill={`url(#${g("sand")})`} />
      <path d="M96 222 C 110 188, 196 172, 320 172 C 444 172, 530 188, 544 222 C 500 240, 140 240, 96 222 Z" fill="url(#isl-shade)" opacity="0.22" />
      {/* green heart of the island */}
      <path d="M150 210 C 168 168, 244 152, 320 152 C 396 152, 472 168, 490 210 C 430 226, 210 226, 150 210 Z" fill={`url(#${g("grass")})`} />
      <path d="M206 196 C 224 164, 272 150, 320 150 C 368 150, 416 164, 434 196 C 384 210, 256 210, 206 196 Z" fill="#22c55e" opacity="0.65" />

      <IslandLandmark variant={variant} state={state} />
      <Palm x={196} y={206} s={0.95} />
      <Palm x={448} y={208} s={1.05} flip />
      <Palm x={160} y={216} s={0.62} />
      <Palm x={486} y={218} s={0.58} flip />

      {/* flowers + rocks sprinkled on the shore */}
      <g>
        <circle cx="238" cy="208" r="4" fill="#f472b6" /><circle cx="404" cy="210" r="4" fill="#fbbf24" />
        <circle cx="276" cy="216" r="3.5" fill="#f8fafc" /><circle cx="368" cy="217" r="3.5" fill="#f472b6" />
        <ellipse cx="128" cy="224" rx="17" ry="8" fill="#62788c" />
        <ellipse cx="514" cy="226" rx="20" ry="9" fill="#62788c" />
        <ellipse cx="508" cy="221" rx="12" ry="6" fill="#8fa3b5" />
      </g>

      {state === "done" && (
        <g>
          {/* waving gold flag of mastery */}
          <path d="M320 196 V104" stroke="#78350f" strokeWidth="6" strokeLinecap="round" />
          <path d="M320 104 L374 117 L320 132 Z" fill="#f59e0b" className="flag-wave" />
          <path d="M320 104 L374 117 L320 132 Z" fill="none" stroke="#b45309" strokeWidth="2" className="flag-wave" />
          <circle cx="320" cy="100" r="7" fill="#fbbf24" className="treasure-glow" />
          {/* open treasure chest spilling gold */}
          <g className="treasure-glow">
            <path d="M414 214 a26 17 0 0 1 52 0 Z" fill="#92400e" transform="rotate(-24 440 214)" />
            <rect x="412" y="212" width="56" height="26" rx="5" fill="#78350f" />
            <rect x="412" y="212" width="56" height="8" rx="4" fill="#b45309" />
            <rect x="434" y="210" width="12" height="16" rx="3" fill="#fbbf24" />
            <circle cx="424" cy="210" r="6" fill="#fde047" /><circle cx="440" cy="206" r="7" fill="#facc15" />
            <circle cx="456" cy="210" r="6" fill="#fde047" /><circle cx="432" cy="214" r="5" fill="#fef08a" />
          </g>
          <g fill="#fde68a" className="beacon-pulse">
            <path d="M238 96 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 Z" />
            <path d="M404 76 l2.5 7 7 2.5 -7 2.5 -2.5 7 -2.5 -7 -7 -2.5 7 -2.5 Z" />
            <path d="M452 140 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2 Z" />
          </g>
        </g>
      )}
      {state === "current" && (
        <ellipse cx="320" cy="222" rx="238" ry="21" fill="none" stroke="#f59e0b" strokeWidth="3.5" strokeDasharray="10 9" className="route-dash" opacity="0.95" />
      )}
      {(state === "locked" || state === "about") && (
        <g>
          {state === "locked" && (
            <g fill="#d6d3cd" className="fog-drift">
              <ellipse cx="240" cy="168" rx="118" ry="24" opacity="0.34" />
              <ellipse cx="408" cy="140" rx="104" ry="20" opacity="0.28" />
              <ellipse cx="320" cy="198" rx="150" ry="22" opacity="0.3" />
            </g>
          )}
          {/* lock medallion guarding the island */}
          <g className={state === "about" ? "treasure-glow" : undefined}>
            <circle cx="320" cy="150" r="34" fill="#0e2242" opacity="0.88" />
            <circle cx="320" cy="150" r="34" fill="none" stroke={state === "about" ? "#f59e0b" : "#9dbad4"} strokeWidth="3.5" />
            <path d="M306 146 v-9 a14 14 0 0 1 28 0 v9" fill="none" stroke={state === "about" ? "#fbbf24" : "#ccd8e8"} strokeWidth="6" />
            <rect x="300" y="144" width="40" height="30" rx="7" fill={state === "about" ? "#f59e0b" : "#42586e"} />
            <circle cx="320" cy="156" r="5.5" fill="#0e2242" />
            <rect x="317.5" y="158" width="5" height="9" rx="2.5" fill="#0e2242" />
          </g>
        </g>
      )}
    </svg>
  );
}

/* The student's little ship, sailing the golden route. */
function VoyageShip({ size = 74 }: { size?: number }) {
  return (
    <svg viewBox="0 0 120 104" width={size} height={Math.round(size * 0.87)} aria-hidden className="ship-bob" style={{ filter: "drop-shadow(0 8px 10px rgba(3,8,20,0.55))" }}>
      <path d="M60 8 V66" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
      <path d="M60 10 L96 34 L60 52 Z" fill="#f8fafc" />
      <path d="M60 10 L96 34 L60 52 Z" fill="none" stroke="#d6d3cd" strokeWidth="2" />
      <path d="M56 18 L28 38 L56 54 Z" fill="#f59e0b" />
      <path d="M60 8 L82 13 L60 20 Z" fill="#dc2626" className="flag-wave" />
      <path d="M14 66 H106 L94 90 Q60 100 26 90 Z" fill="#92400e" />
      <path d="M14 66 H106 L102 76 H18 Z" fill="#b45309" />
      <g fill="#fde68a"><circle cx="40" cy="82" r="4" /><circle cx="60" cy="85" r="4" /><circle cx="80" cy="82" r="4" /></g>
      <path d="M8 98 q10 -7 20 0 q10 7 20 0 q10 -7 20 0 q10 7 20 0 q10 -7 20 0" fill="none" stroke="#6ee7b7" strokeWidth="3.5" strokeLinecap="round" opacity="0.9" />
    </svg>
  );
}

function SkillTree({ data, units, lang, onStudy, currentUnitId, nextLessonLocked }: {
  data: Bootstrap; units: Unit[]; lang: Lang; onStudy: (id: number) => void;
  currentUnitId?: number; nextLessonLocked?: boolean;
}) {
  const en = lang === "en";
  return (
    <ol className="relative z-10" aria-label={en ? "Mastery map — adventure islands in the book's order" : "خريطة الإتقان — جزر مغامرة بترتيب الكتاب"}>
      {units.map((u, i) => {
        const st = statusOf(data.progress, u.id);
        const meta = STATUS_META[st.status] ?? STATUS_META.learning!;
        const unlocked = unitUnlocked(data, units, i);
        const ind = skillIndicators(data, u);
        // Map follows the explanation sequence (Mai, 2026-12-11):
        // a finished unit reads «متقنة ✓» the moment its gate /
        // partial path completes it; the next unit reads «على
        // وشك الفتح» while homework/session time still lock it,
        // and only opens for real after both.
        const doneUnit = unitCompleted(data, u.id);
        const sessionDoneUnit = u.lessons.length > 0
          && u.lessons.every((_, li) => data.partChecks.some((x) => x.unitId === u.id && x.lessonIdx === li + 1 && x.passed));
        const aboutToOpen = Boolean(nextLessonLocked && currentUnitId === u.id);
        const isCurrentUnit = currentUnitId === u.id;
        const lockedIsland = !unlocked && !aboutToOpen && !doneUnit;
        const islandState: IslandState = doneUnit ? "done" : aboutToOpen ? "about" : lockedIsland ? "locked" : isCurrentUnit ? "current" : "open";
        // Lesson steps: a step is done only when its part was
        // actually explained and its comprehension question solved
        // (or the whole island is mastered); the frontier step of
        // the current island carries «الحالي». Locked islands show
        // numbered locked steps only — no lesson titles, no content.
        const stepDone = u.lessons.map((_, li) => doneUnit
          || data.partChecks.some((x) => x.unitId === u.id && x.lessonIdx === li + 1 && x.passed));
        const frontierStep = isCurrentUnit ? stepDone.findIndex((d) => !d) : -1;
        const routeLit = doneUnit || unlocked || aboutToOpen;
        return (
          <li key={u.id} className="relative">
            {i > 0 && (
              /* The golden sailing route winding from the previous
                 island to this one — lit gold where the voyage has
                 already passed, pale where it is still ahead. The
                 ship rides the leg that leads to the current island. */
              <div aria-hidden className="relative mx-auto h-[74px] w-full max-w-[560px]">
                <svg viewBox="0 0 600 74" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                  <path
                    d={i % 2 === 1 ? "M150 -4 C 150 34, 450 40, 450 78" : "M450 -4 C 450 34, 150 40, 150 78"}
                    fill="none" stroke={routeLit ? "#f59e0b" : "rgba(140,170,205,0.5)"}
                    strokeWidth="4.5" strokeLinecap="round" strokeDasharray="2 13" className="route-dash" />
                  <path
                    d={i % 2 === 1 ? "M150 -4 C 150 34, 450 40, 450 78" : "M450 -4 C 450 34, 150 40, 150 78"}
                    fill="none" stroke={routeLit ? "rgba(251,191,36,0.35)" : "rgba(140,170,205,0.16)"}
                    strokeWidth="11" strokeLinecap="round" strokeDasharray="2 13" className="route-dash" />
                </svg>
                {(isCurrentUnit || aboutToOpen) ? (
                  <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"><VoyageShip size={72} /></span>
                ) : (
                  <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-base" style={{ opacity: routeLit ? 0.95 : 0.45 }}>
                    {doneUnit ? "⭐" : "🐚"}
                  </span>
                )}
              </div>
            )}
            <article
              aria-label={doneUnit ? `${en ? "Mastered island" : "جزيرة متقنة"}: ${u.title}` : aboutToOpen ? `${en ? "Island about to open" : "جزيرة على وشك الفتح"}: ${u.title}` : lockedIsland ? `${en ? "Locked island" : "جزيرة مقفلة"}: ${u.title}` : `${en ? "Current island" : "الجزيرة الحالية"}: ${u.title}`}
              className={`relative w-full sm:w-[90%] xl:w-[82%] ${i % 2 === 0 ? "sm:me-auto" : "sm:ms-auto"}`}
              style={{
                borderRadius: i % 2 === 0
                  ? "4.5rem 6rem 3.5rem 5rem / 3.5rem 4.5rem 5rem 3rem"
                  : "6rem 4.5rem 5rem 3.5rem / 4.5rem 3.5rem 3rem 5rem",
                border: aboutToOpen || (isCurrentUnit && !doneUnit) ? "2.5px solid #f59e0b" : doneUnit ? "2.5px solid rgba(16,185,129,0.85)" : "2px solid rgba(110,231,183,0.35)",
                background: "linear-gradient(180deg, rgba(14,38,66,0.55), rgba(5,10,24,0.78) 62%)",
                boxShadow: isCurrentUnit && !doneUnit
                  ? "0 22px 44px rgba(3,8,20,0.6), 0 0 0 5px rgba(245,158,11,0.15), 0 12px 36px rgba(245,158,11,0.28)"
                  : doneUnit
                    ? "0 20px 40px rgba(3,8,20,0.55), 0 10px 30px rgba(16,185,129,0.2)"
                    : "0 18px 38px rgba(3,8,20,0.52)",
                overflow: "hidden",
              }}>
              {/* The drawn island scene crowning the unit. */}
              <div aria-hidden className="island-float relative h-[168px] sm:h-[205px]" style={{ animationDelay: `${(i % 5) * -1.7}s` }}>
                <IslandArt uid={u.id} variant={i} state={islandState} />
                {isCurrentUnit && !doneUnit && !aboutToOpen && (
                  <span className="absolute bottom-1 start-3 sm:start-6"><VoyageShip size={64} /></span>
                )}
                {doneUnit && (
                  <span className="absolute end-4 top-3 flex h-11 w-11 items-center justify-center rounded-full text-[21px] shadow-lg"
                    style={{ background: "linear-gradient(180deg,#fbbf24,#d97706)", border: "2.5px solid #fef3c7" }}>🏆</span>
                )}
              </div>
              {/* The island's signpost panel: name, steps, measures. */}
              <div className="lesson-blur relative mx-3 mb-3 rounded-[2rem] px-4 py-4 sm:mx-4 sm:px-5"
                style={{ background: "linear-gradient(165deg, rgba(12,29,64,0.52), rgba(7,13,29,0.62))", border: "1.5px solid rgba(245,158,11,0.35)", boxShadow: "inset 0 1px 0 rgba(255,255,255,0.08)" }}>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <span className="flex min-w-0 items-center gap-2">
                    <button onClick={() => onStudy(u.id)} disabled={!unlocked && !aboutToOpen} aria-label={aboutToOpen ? `وحدة ${u.title} على وشك الفتح — مقفولة لحد تسليم الواجب وميعاد الحصة` : unlocked ? `فتح وحدة ${u.title} في الاستوديو` : `وحدة ${u.title} مقفلة`}
                      className="font-mono-num flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-[3px] text-sm font-bold text-white shadow-md transition-transform enabled:hover:scale-110 disabled:cursor-not-allowed"
                      style={{
                        background: doneUnit ? "radial-gradient(circle at 35% 30%, #6ee7b7, #059669)" : aboutToOpen ? "radial-gradient(circle at 35% 30%, #fde68a, #d97706)" : !unlocked ? "radial-gradient(circle at 35% 30%, #5f748c, #2a4058)" : "radial-gradient(circle at 35% 30%, #6ee7b7, #0f766e)",
                        borderColor: "rgba(254,243,199,0.85)", color: aboutToOpen ? "#231a02" : "#fff",
                        boxShadow: "0 6px 14px rgba(3,8,20,0.5)",
                      }}>
                      {doneUnit ? "✓" : aboutToOpen ? "🔒" : !unlocked ? "🔒" : u.orderIdx}
                    </button>
                    <span className="truncate text-xs font-bold" style={{ color: "#ccd8e8" }}>{en ? `Island ${u.orderIdx}` : `الجزيرة ${u.orderIdx}`} · {en ? `Term ${u.term}` : `الترم ${u.term === 1 ? "الأول" : "الثاني"}`}{u.bookPage ? ` · ${en ? "p." : "ص"} ${u.bookPage}` : ""}</span>
                  </span>
                  {doneUnit
                    ? <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(16,185,129,0.2)", color: "#34d399", border: "1px solid rgba(52,211,153,0.55)" }}>✓ {en ? "Mastered" : "متقنة"}</span>
                    : aboutToOpen
                      ? <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(245,158,11,0.2)", color: "#fbbf24", border: "1px solid rgba(245,158,11,0.6)" }}>🔒 {en ? "About to open" : "على وشك الفتح"}</span>
                      : sessionDoneUnit
                        ? <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(245,158,11,0.2)", color: "#fbbf24", border: "1px solid rgba(245,158,11,0.6)" }}>{en ? "Explanation complete ✓" : "اكتمل شرحها ✓"}</span>
                        : unlocked
                          ? <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(245,158,11,0.18)", color: "#fbbf24", border: "1px solid rgba(245,158,11,0.55)" }}>{isCurrentUnit ? (en ? "Current" : "الحالية") : meta.label}</span>
                          : <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(140,170,205,0.16)", color: "#aec6dc", border: "1px solid rgba(140,170,205,0.45)" }}>🔒 {en ? "Locked" : "مقفلة"}</span>}
                </div>
                <h3 className="font-display text-lg font-black leading-snug text-white">{en && u.titleEn ? u.titleEn : u.title}</h3>
                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed" style={{ color: "#ccd8e8" }}>{u.subtitle}</p>
                {/* The lesson stepping-stones across this island, in order. */}
                <ol className="mt-3.5 flex flex-wrap items-center gap-x-1.5 gap-y-2" aria-label={en ? `Lesson steps on island ${u.orderIdx}` : `خطوات دروس الجزيرة ${u.orderIdx}`}>
                  {u.lessons.map((l, li) => {
                    const done = stepDone[li] ?? false;
                    const isFrontier = li === frontierStep;
                    const showTitle = !lockedIsland;
                    return (
                      <li key={li} className="flex items-center gap-1.5">
                        {li > 0 && (
                          <span aria-hidden className="flex items-center gap-[3px] px-0.5">
                            {[0, 1, 2].map((d) => (
                              <span key={d} className="h-[5px] w-[5px] rounded-full" style={{ background: done || isFrontier ? "#f59e0b" : "rgba(140,170,205,0.45)", opacity: 1 - d * 0.25 }} />
                            ))}
                          </span>
                        )}
                        <span className="blur-chip relative flex items-center gap-1.5 rounded-full py-1 pe-2.5 ps-1 text-[12px] font-bold leading-snug"
                          style={done
                            ? { background: "linear-gradient(150deg, rgba(16,185,129,0.28), rgba(16,185,129,0.12))", border: "1.5px solid rgba(52,211,153,0.75)", color: "#eef4fc" }
                            : isFrontier
                              ? { background: "linear-gradient(150deg, rgba(245,158,11,0.32), rgba(245,158,11,0.14))", border: "2px solid #f59e0b", color: "#ffffff", boxShadow: "0 0 0 4px rgba(245,158,11,0.18), 0 8px 18px rgba(245,158,11,0.25)" }
                              : { background: "rgba(140,170,205,0.10)", border: "1.5px solid rgba(140,170,205,0.35)", color: "#aec6dc" }}>
                          <span aria-hidden className={`font-mono-num flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-black ${isFrontier && !done ? "step-pulse-ring" : ""}`}
                            style={done
                              ? { background: "radial-gradient(circle at 35% 30%, #6ee7b7, #059669)", color: "#ffffff", boxShadow: "0 4px 10px rgba(5,150,105,0.5)" }
                              : isFrontier
                                ? { background: "radial-gradient(circle at 35% 30%, #fde68a, #d97706)", color: "#231a02", boxShadow: "0 4px 12px rgba(217,119,6,0.55)" }
                                : { background: "radial-gradient(circle at 35% 30%, #5f748c, #2a4058)", color: "#ccd8e8" }}>
                            {done ? "✓" : lockedIsland || (aboutToOpen && isFrontier) ? "🔒" : li + 1}
                          </span>
                          <span className="min-w-0">{showTitle ? l.title : (en ? `Step ${li + 1}` : `خطوة ${li + 1}`)}</span>
                          {done && <span aria-hidden className="shrink-0 text-[11px]">⭐</span>}
                          {isFrontier && !done && (
                            <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black" style={{ background: "linear-gradient(150deg,#fbbf24,#d97706)", color: "#231a02" }}>{en ? "Now" : "الحالي"}</span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ol>
                {unlocked && ind.measured && (
                  <div className="mt-3" aria-label={`مؤشرات المهارات الدقيقة لوحدة ${u.title}`}>
                    <div className="grid grid-cols-4 gap-1 text-center">
                      {([["الفهم", ind.understanding], ["التطبيق", ind.application], ["الاستدعاء", ind.recall], ["الاستقلالية", ind.independence]] as const).map(([label, v]) => (
                        <div key={label}>
                          <div className="h-1.5 overflow-hidden rounded-full bg-black/40"><div className="lux-bar h-full rounded-full" style={{ width: `${v}%`, background: v >= 80 ? "#10b981" : v >= 50 ? "#f59e0b" : "#f87171" }} /></div>
                          <p className="mt-0.5 text-[10px] font-semibold" style={{ color: "#ccd8e8" }}>{label} {v}٪</p>
                        </div>
                      ))}
                    </div>
                    <p className="mt-1 text-[11px] font-bold" style={{ color: "#fbbf24" }}>🎯 ثقة الإتقان: {ind.confidence}٪ · آخر قياس: {st.score}٪ · +{u.xpReward} XP عند الإتقان</p>
                  </div>
                )}
                {aboutToOpen ? (
                  <div className="mt-3">
                    <button onClick={() => onStudy(u.id)} className="rounded-full border px-3.5 py-1.5 text-xs font-extrabold" style={{ borderColor: "#f59e0b", color: "#fbbf24", background: "rgba(245,158,11,0.1)" }} aria-label={`درس ${u.title} على وشك الفتح — اعرف إيه اللي فاضل عشان يتفتح`}>
                      🔒 {en ? "About to open — after the homework and its session time" : "على وشك الفتح — بعد الواجب وميعاد الحصة"}
                    </button>
                  </div>
                ) : unlocked && (
                  <div className="mt-3">
                    <button onClick={() => onStudy(u.id)} className="btn-gold rounded-full px-4 py-1.5 text-xs">{en ? "Study the lesson" : "ادرس الدرس"}</button>
                  </div>
                )}
              </div>
            </article>
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------- Studio (split screen) ---------------- */

/* ---------------- Voice narration (صوت المنصة) ----------------
   The narrator lives in ./tts: the platform's own server-generated
   voice for the exact current text — ONE male teacher voice,
   starting immediately, with the device browser's name-verified
   male voice only as a per-segment fallback. If nothing at all
   can be spoken, onAlert shows the student one clear note (Mai,
   2026-12-10) — never total silence. The language follows the
   TEXT itself: an Arabic explanation is read in Arabic, an English
   one in English, switching inside the same text. The «استمع
   للشرح» buttons and the visual player stay SEPARATE and
   unlinked, exactly as before — they only share this narrator. */
function speak(text: string, onAlert?: (msg: string) => void, onSpeakingChange?: (speaking: boolean) => void) {
  speakText(text, onAlert, onSpeakingChange);
}

/* Renders one tutor chat message: plain text stays plain text, but a
   Markdown pipe-table block (the «جدول مقارنة» answer) becomes a REAL
   table — a header row (وجه المقارنة + one column per compared
   element), bordered cells, one row per aspect — instead of stacked
   text lines. Anything that does not parse as a table falls back to
   plain text unchanged. */
function parseTableBlock(lines: string[]): { head: string[]; rows: string[][] } | null {
  const splitRow = (line: string) => line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
  if (lines.length < 2) return null;
  const head = splitRow(lines[0] ?? "");
  const sep = splitRow(lines[1] ?? "");
  if (head.length < 2 || sep.length !== head.length || !sep.every((c) => /^:?-{2,}:?$/.test(c))) return null;
  const rows = lines.slice(2).map(splitRow).map((r) => {
    const out = [...r];
    while (out.length < head.length) out.push("");
    return out.slice(0, head.length);
  });
  return { head, rows };
}

function ChatMessageBody({ content: rawContent }: { content: string }) {
  // Comprehension-video messages sent before Mai's 2026-12-12 evening
  // order («الفيديو المناسب بس بلاش الدقيقة») still sit in the chat
  // with the minute in their text and &t= in their URL — display
  // that exact message shape without the minute, like new ones.
  const content = rawContent.includes("في أسئلة فهم الجزئية") && rawContent.includes("youtube.com/watch?")
    ? rawContent
      .replace(/&t=\d+s/g, "")
      .replace(/، وبيفتح على الدقيقة [\d:]+ اللي فيها شرح الجزئية دي في الفيديو/g, "، وبيفتح الفيديو من بدايته")
      .replace(/شوف شرح الجزئية في الفيديو من الدقيقة دي/g, "شوف شرح الدرس في الفيديو من أوله")
    : rawContent;
  type Block = { kind: "text"; text: string } | { kind: "table"; head: string[]; rows: string[][] };
  const blocks: Block[] = [];
  const lines = content.split("\n");
  let textBuf: string[] = [];
  const flushText = () => {
    const t = textBuf.join("\n").trim();
    if (t) blocks.push({ kind: "text", text: t });
    textBuf = [];
  };
  let i = 0;
  while (i < lines.length) {
    const line = lines[i] ?? "";
    if (line.trim().startsWith("|")) {
      const tblLines: string[] = [];
      while (i < lines.length && (lines[i] ?? "").trim().startsWith("|")) { tblLines.push(lines[i] ?? ""); i += 1; }
      const parsed = parseTableBlock(tblLines);
      if (parsed) { flushText(); blocks.push({ kind: "table", head: parsed.head, rows: parsed.rows }); }
      else textBuf.push(...tblLines);
    } else { textBuf.push(line); i += 1; }
  }
  flushText();
  return (
    <div>
      {blocks.map((b, bi) => b.kind === "text" ? (
        <p key={bi} className="whitespace-pre-wrap">{b.text}</p>
      ) : (
        <div key={bi} className="my-2 overflow-x-auto rounded-xl border border-[var(--gold)]">
          <table className="w-full border-collapse text-xs leading-relaxed" aria-label="جدول مقارنة">
            <thead>
              <tr>
                {b.head.map((h, hi) => (
                  <th key={hi} scope="col" className="border border-[var(--border)] bg-[var(--amber-soft)] px-2.5 py-2 text-start font-extrabold text-[var(--amber)]">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((r, ri) => (
                <tr key={ri}>
                  {r.map((c, ci) => ci === 0 ? (
                    <th key={ci} scope="row" className="border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-start font-extrabold">{c}</th>
                  ) : (
                    <td key={ci} className="border border-[var(--border)] px-2.5 py-2 align-top">{c}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}

function Studio({ data, unit, gradeUnits, lang = "ar", onSelectUnit, onBack, onGoHomework, focus }: { data: Bootstrap; unit: Unit; gradeUnits: Unit[]; lang?: Lang; onSelectUnit: (id: number) => void; onBack: () => void; onGoHomework: () => void; focus?: { ws?: string; anchor?: string; n: number } }) {
  // Sections-launcher deep link: scroll to the named block inside
  // the studio (notebook / comprehension card) once it has rendered.
  useEffect(() => {
    if (!focus || focus.n === 0 || !focus.anchor) return;
    // The notebook floats now: a deep link to it opens the floating
    // panel instead of scrolling the page down to it.
    if (focus.anchor === "student-notebook") setNbOpen(true);
    revealById(focus.anchor!, "start", 420);
    return () => undefined;
  }, [focus]);
  const qc = useQueryClient();
  const [method, setMethod] = useState<Method>("عامية مصرية");
  const [question, setQuestion] = useState("");
  const [qError, setQError] = useState("");
  const [imgFile, setImgFile] = useState<File | null>(null);
  const [imgUrl, setImgUrl] = useState("");
  const [imgNote, setImgNote] = useState("");
  // The in-chat comprehension cycle for the CURRENT part: the tutor
  // explains, asks ONE check question in the chat and waits; the
  // student answers by choice here. State mirrors the server cycle
  // (answerPartCheck / part_checks): stage ask → reexplain (different
  // method + fresh question) → video (approved YouTube ?t= + final
  // confirmation question) → passed (only then the «كمّل» button).
  const [cycleQId, setCycleQId] = useState<number | null>(null);
  const [cyclePick, setCyclePick] = useState<number | null>(null);
  // The END-OF-EXPLANATION quiz (Mai, 2026-12-09): after every
  // explanation, ONE quiz question — different from the cycle's
  // confirmation question — must be solved before continuing. The
  // served question id comes from askTutor's response (or restores
  // from data.endQuizzes after a reload); the pick and the note are
  // local, the pass itself is server-persisted.
  const [endQId, setEndQId] = useState<number | null>(null);
  const [endPick, setEndPick] = useState<number | null>(null);
  // The BRIEF result of the last answered comprehension question
  // (Mai, 2026-12-10): the moment the student answers — right or
  // wrong — the question itself disappears from the screen for
  // good; only this one short result line (صح / غلط) stays, then
  // the flow continues: a miss is re-taught above by the agent in
  // a new approach and the NEW question appears; a correct answer
  // passes the part and the student's «كمّل الشرح» button appears.
  const [answerResult, setAnswerResult] = useState<{ correct: boolean; text: string } | null>(null);
  // Motivational notifications (Mai, 2026-12-16): wrong answers in
  // this lesson are counted quietly so a correct answer after a
  // wrong one can be cheered by name; part/lesson completion cheer
  // from the same mutation results below. Cooldown lives in the
  // provider, so this never becomes frequent or annoying.
  const { notify: motivate } = useMotivation();
  const wrongStreakRef = useRef(0);
  // The comprehension question is ON DEMAND (Mai, 2026-12-10):
  // after an explanation, NO question card shows itself — the
  // student presses «هات سؤال الفهم» when HE is ready to solve it,
  // and only then does the question appear. Every fresh explanation
  // (a new part, a method re-explanation, a re-teach after a miss)
  // closes the gate again: read first, then press for the question.
  const [qRevealed, setQRevealed] = useState(false);
  const [cycleStage, setCycleStage] = useState<"ask" | "reexplain" | "video">("ask");
  const [cycleVideo, setCycleVideo] = useState<{ url: string; title: string } | null>(null);
  // The cumulative exam gate before the new lesson (Mai,
  // 2026-12-12) — its paper, answers and result live here; the
  // gate state itself is server-persisted (data.gateExam).
  const [gatePaper, setGatePaper] = useState<{ sessionId: number; minutes: number; questions: { id: number; prompt: string; options: string[]; lessonTitle: string; unitTitle: string }[] } | null>(null);
  const [gateAnswers, setGateAnswers] = useState<Record<number, number>>({});
  const [, setGateExamResult] = useState<{ score: number; total: number } | null>(null);
  const [gateExamError, setGateExamError] = useState("");
  const [gateLeft, setGateLeft] = useState(0);
  const [recallPick, setRecallPick] = useState<number | null>(null);
  const [cumPick, setCumPick] = useState<number | null>(null);
  const [recallResult, setRecallResult] = useState<{ correct: boolean; correctIndex: number } | null>(null);
  const [cumResult, setCumResult] = useState<{ correct: boolean; correctIndex: number } | null>(null);
  // The Mastery Gate INSIDE the chat (restored 2026-12-10 at Mai's
  // order — the unlock path returns, the removed page CARD does
  // not): once every part of the unit is explained and its
  // comprehension questions are solved, the chat itself offers the
  // gate step — two independent correct answers only (the reverse
  // summary is abolished platform-wide, Mai 2026-12-10), checked by
  // the server's passGate decision
  // engine. gatePicks/gateHelp are per-question (a helped answer is
  // recorded «صحيحة بمساعدة» and never unlocks); gateShown lists
  // the question ids already presented in failed rounds so a retry
  // always serves brand-new alternative questions; gateDone keeps
  // the success line visible after the bootstrap refresh unmounts
  // the gate step itself.
  const [gatePicks, setGatePicks] = useState<(number | null)[]>([null, null]);
  const [gateHelp, setGateHelp] = useState<boolean[]>([false, false]);
  const [gateResult, setGateResult] = useState<{ passed: boolean; message: string; videoUrl: string; videoTitle: string; failCount: number; rescue: { summaryLines: string[]; videoUrl: string; note: string } | null } | null>(null);
  const [gateError, setGateError] = useState("");
  const [gateDone, setGateDone] = useState(false);
  // Shown only if the platform voice itself cannot be generated
  // (e.g. no connection) — a plain retry message; it NEVER asks the
  // student to change any device settings. Rendered as a fixed toast
  // + inside the chat, so it is visible no matter which copy of the
  // button was pressed.
  const [voiceAlert, setVoiceAlert] = useState("");
  // True while the «استمع للشرح» narration is actually playing.
  const [speakingAloud, setSpeakingAloud] = useState(false);
  // The one handler behind the per-message «استمع للشرح» buttons
  // in the explanation chat (the methods-grid chip was removed at
  // Mai's order, 2026-12-11 — listening lives in the chat only):
  // reads that exact message aloud in the text's own language and
  // surfaces any failure.
  const listenTo = (content: string) => {
    setVoiceAlert("");
    speak(content, (msg) => setVoiceAlert(msg), setSpeakingAloud);
  };
  const chatEndRef = useRef<HTMLDivElement>(null);
  // The CURRENT lesson part (جزئية) the explanation methods act on.
  // (The smart-actions bar that used to sit under the explanation was
  // removed at Mai's request, 2026-12-09, together with its state.)
  // Open on the frontier part — the first part whose comprehension
  // question is not solved yet — so re-entering the lesson lands
  // exactly where the explanation sequence stands.
  const frontierPartIdx = (u: Unit) => {
    const i = u.lessons.findIndex((_, li) => !data.partChecks.some((x) => x.unitId === u.id && x.lessonIdx === li + 1 && x.passed));
    return i >= 0 ? i : Math.max(0, u.lessons.length - 1);
  };
  const [partIdx, setPartIdx] = useState(() => frontierPartIdx(unit));
  const manualReviewRef = useRef(false);
  // Auto-follow the current lesson (Mai, 2026-12-12): when the
  // frontier lesson inside this unit truly opens/begins (session
  // open or already begun) while the page stays open, every
  // method/section moves to it on its own. A locked next lesson
  // never pulls the pointer forward, and a manual review of an
  // earlier lesson is never yanked away.
  useEffect(() => {
    if (manualReviewRef.current) return;
    const frontier = frontierPartIdx(unit);
    if (frontier <= partIdx) return;
    const begun = data.partChecks.some((x) => x.unitId === unit.id && x.lessonIdx === frontier + 1);
    const open = isSessionLessonOpen(data, gradeUnits, unit.id, frontier + 1);
    if (begun || open) setPartIdx(frontier);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, unit.id]);
  // Lesson-tools strip jumps (Mai, 2026-12-09): the prominent
  // strip at the TOP of the lesson page is the one door to every
  // tool — it opens the floating notebook, or steers to a Workspace
  // tab (flashcards / mind map) via this focus signal, or downloads
  // the printable memo at once.
  const [wsJump, setWsJump] = useState<{ tab: string; n: number }>({ tab: "", n: 0 });
  // The work board (مشغل الشرح المرئي · مرجع الكتاب · مختبر 3D ·
  // محرر الأكواد · المعامل · الخريطة والجداول · بطاقات الحفظ) is
  // NO LONGER parked beside the explanation (Mai, 2026-12-09): the
  // explanation owns the page, and the board lives behind one
  // toggle bar — it opens only when the student presses for it
  // (or when a tools/innovative-section button steers him to one
  // of its tabs, or a deep link asks for it).
  const [wsOpen, setWsOpen] = useState(() => Boolean(focus?.ws));
  // A deep link arriving while the studio is already open (e.g.
  // «مرجع الكتاب» / «بطاقات الحفظ» pressed inside «أدوات الطالب»)
  // opens the work board on that tab too, not only on first mount.
  useEffect(() => { if (focus?.ws) setWsOpen(true); }, [focus?.n, focus?.ws]);
  // The student's notebook FLOATS at the explanation (Mai,
  // 2026-12-09): in front of him while the explanation runs — he
  // never scrolls down or up to fetch it. HIDDEN by default (Mai's
  // clarification, 2026-12-09): it appears ONLY when he presses
  // «كراسة الطالب» in the «أدوات الدرس» strip at the top of the
  // lesson page (or a deep link steers him to it).
  const [nbOpen, setNbOpen] = useState(false);
  // The floating notebook is DRAGGABLE (Mai, 2026-12-09): the
  // student pulls it by its handle anywhere inside the interface
  // (mouse or touch), and the spot he leaves it in is remembered
  // on this device — the key deliberately lives OUTSIDE the
  // `mdrwsk-ldhky-` prefix (like the dark/light mode key) so the
  // app's storage wipe never erases it — and restored the next
  // time he opens the lesson. null = the default corner spot.
  const NB_POS_KEY = "mdrwsk-nb-pos";
  const [nbPos, setNbPos] = useState<{ x: number; y: number } | null>(() => {
    try {
      const raw = localStorage.getItem(NB_POS_KEY);
      if (!raw) return null;
      const p = JSON.parse(raw) as { x?: unknown; y?: unknown };
      if (typeof p.x === "number" && typeof p.y === "number" && typeof window !== "undefined"
        && p.x >= 0 && p.y >= 0 && p.x < window.innerWidth - 60 && p.y < window.innerHeight - 60) {
        return { x: p.x, y: p.y };
      }
    } catch { /* storage blocked / bad value */ }
    return null;
  });
  const nbPanelRef = useRef<HTMLDivElement>(null);
  const nbDragRef = useRef<{ dx: number; dy: number } | null>(null);
  const nbDragStart = (e: ReactPointerEvent) => {
    const panel = nbPanelRef.current;
    if (!panel) return;
    const rect = panel.getBoundingClientRect();
    nbDragRef.current = { dx: e.clientX - rect.left, dy: e.clientY - rect.top };
    setNbPos({ x: rect.left, y: rect.top });
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const nbDragMove = (e: ReactPointerEvent) => {
    const drag = nbDragRef.current;
    const panel = nbPanelRef.current;
    if (!drag || !panel) return;
    // Keep the whole panel reachable inside the interface: it can
    // be pulled anywhere, but never lost off an edge.
    const maxX = Math.max(0, window.innerWidth - panel.offsetWidth);
    const maxY = Math.max(0, window.innerHeight - 56);
    setNbPos({
      x: Math.min(Math.max(0, e.clientX - drag.dx), maxX),
      y: Math.min(Math.max(0, e.clientY - drag.dy), maxY),
    });
  };
  const nbDragEnd = () => {
    if (!nbDragRef.current) return;
    nbDragRef.current = null;
    setNbPos((p) => {
      if (p) { try { localStorage.setItem(NB_POS_KEY, JSON.stringify(p)); } catch { /* storage blocked */ } }
      return p;
    });
  };
  const jumpToId = (id: string) => {
    revealById(id, "start", 80);
  };
  const jumpToWorkspaceTab = (tab: string) => {
    setWsOpen(true);
    // Every press must move the board, even two presses inside the
    // same millisecond (Mai, 2026-12-15 — the innovative-section
    // buttons looked like they all led to the same result): the
    // jump number always increases, never repeats.
    setWsJump((prev) => ({ tab, n: Math.max(Date.now(), prev.n + 1) }));
    jumpToId("lesson-workspace");
  };

  // Switching units restarts the part pointer and stops any narration.
  useEffect(() => {
    manualReviewRef.current = false;
    setPartIdx(frontierPartIdx(unit));
    narrator().stop();
    // The in-chat Mastery Gate restarts with the unit too: no picks,
    // shown-question memory or result carries across units.
    setGatePicks([null, null]);
    setGateHelp([false, false]);
    setGateResult(null);
    setGateError("");
    setGateDone(false);
  }, [unit.id]);

  const invalidate = () => qc.invalidateQueries({ queryKey: ["bootstrap"] });
  // Explanation pre-preparation (Mai, 2026-12-16): after every
  // explanation, comprehension answer and gate-exam submission, the
  // server re-prepares behind the scenes for the state the student
  // is now in (next جزئية base + methods + questions), so the next
  // «كمّل الشرح» / method press answers instantly. Fire-and-forget —
  // nothing prepared is shown before the student's own press, and a
  // preparation miss simply generates live as before.
  const firePrewarm = () => {
    api.prewarmExplanations({
      auth: { name: data.student.name, code: data.student.code },
      scope: "current",
    }).catch(() => { /* background only — live generation covers any miss */ });
  };
  // Mai's rule (2026-12-09): a lesson locked by the session plan is
  // NEVER shown as an error. The server's plan message (starts with
  // 📅) is shown exactly as written — friendly, with the lesson's
  // session day name + date — with no technical prefix and no
  // «خطأ» wording anywhere; other failures keep their plain text,
  // and the bare fallback never says «حدث خطأ» either.
  const errText = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
  const planAwareErr = (e: unknown, prefix: string, fallback: string) => {
    const m = e instanceof Error ? e.message : "";
    if (m.startsWith("📅")) return m;
    return m ? `${prefix}: ${m}` : fallback;
  };
  // START ORDER inside the studio too (Mai, 2026-12-10 —
  // foundation course REMOVED entirely at her order): every
  // explanation control stays locked until the placement exam is
  // done — and opens the moment it is done, with no step in
  // between. The lock card below says exactly what is missing and
  // where it lives; the server enforces the same order in
  // askTutor, so no path can slip past it.
  const startLocked = !data.student.placement.done;
  const startLockMsg = "📋 ترتيب البداية: قبل أي شرح لازم تعمل امتحان «تحديد المستوى» الأول من زراره الخاص في كارت «بداية رحلتك» — نتيجته هي اللي بتحدد مستوى الشرح المناسب ليك (أسلوبه وعمقه وسرعته)، وبعده زرار الشرح هيشتغل على طول.";
  type AskAction = "ask" | "detail" | "another" | "not-understood" | "practical" | "story" | "rival";
  type AskVars = { q: string; m?: Method; lessonIdx?: number; action?: AskAction; picked?: boolean };
  const ask = useMutation({
    mutationFn: async (v: AskVars) => await api.askTutor({
      unitId: unit.id, method: v.m ?? method, question: v.q.trim(),
      lessonIdx: v.lessonIdx, action: v.action ?? "ask",
      // methodPicked is true ONLY for an explicit methods-grid chip
      // press (askMethod). A plain «اشرح الآن» / «كمّل» / free
      // question sends false, and the server then explains in the
      // agent's OWN free creative approach — never a grid method.
      methodPicked: v.picked ?? false,
    }),
    onSuccess: (r, v) => {
      setQuestion("");
      // Live patch: the explanation and its served questions land
      // NOW, from this response — no bootstrap wait, no refresh.
      patchBootstrap(qc, (d) => {
        let out = withChat(d, [
          { role: "user", method: v.m ?? method, content: v.q.trim() },
          { role: "assistant", method: r.methodUsed, content: r.answer },
        ]);
        out = withServedQuestions(out, [r.cycleQuestion, r.endQuiz ? {
          id: r.endQuiz.id, unitId: unit.id, lessonIdx: v.lessonIdx ?? partIdx + 1,
          prompt: r.endQuiz.prompt, options: r.endQuiz.options, correctIndex: -1,
        } : null]);
        if (v.lessonIdx) {
          out = withPartCheck(out, unit.id, v.lessonIdx, r.cycleQuestion ? { currentQId: r.cycleQuestion.id } : {});
          // The جزئية just explained (Mai, 2026-12-12): its unified
          // division and cycle row land now, so its comprehension
          // questions — and «كمّل الشرح» after them — flow with no
          // refresh at any step.
          out = withLessonPlan(out, unit.id, v.lessonIdx, r.lessonParts);
          if (r.subPart) {
            out = withSubPart(out, unit.id, v.lessonIdx, r.subPart.subIdx, {
              currentQId: r.cycleQuestion?.id ?? 0,
            });
          }
          if (r.endQuiz) out = withEndQuiz(out, unit.id, v.lessonIdx, r.endQuiz.id, false, r.subPart?.subIdx ?? 1);
        }
        return out;
      });
      setCyclePick(null);
      setEndPick(null);
      // When the server genuinely switched the explanation style
      // («طريقة تانية» / «لم أفهم»), the method chips
      // follow it so the student sees which style is active now.
      if (r.methodUsed && (METHODS as readonly string[]).includes(r.methodUsed)) setMethod(r.methodUsed as Method);
      // END-OF-EXPLANATION QUIZ: every fresh explanation of an
      // unpassed part serves its own quiz question (different from
      // the cycle's) — it becomes the card the student must solve
      // before the cycle's confirmation question appears.
      if (r.endQuiz) { setEndQId(r.endQuiz.id); setEndPick(null); }
      if (r.cycleQuestion) setCycleQId(r.cycleQuestion.id);
      // A fresh explanation just landed: its comprehension question
      // stays hidden until the student presses «هات سؤال الفهم»,
      // and the previous question's brief result line is done.
      setQRevealed(false);
      setAnswerResult(null);
      invalidate();
      firePrewarm();
    },
    onError: (e) => {
      // A lock answer (pre-check / homework / session time) means
      // the server state moved: refetch in the background so the
      // gate card / lock state appears on its own.
      invalidate();
      setQError(errText(e, "تعذّر بدء الشرح دلوقتي — جرّب تاني بعد لحظة"));
    },
  });
  const askImg = useMutation({
    mutationFn: async () => {
      if (!imgFile) throw new Error("اختر صورة أولًا");
      const { dataBase64, mimeType } = await fileToBase64(imgFile);
      return await api.askFromImage({ unitId: unit.id, dataBase64, mimeType, note: imgNote.trim() });
    },
    onSuccess: (r) => {
      patchBootstrap(qc, (d) => withChat(d, [
        { role: "user", method: "اسأل من صورة", content: imgNote.trim() ? `سؤال من صورة: ${imgNote.trim()}` : "سؤال من صورة (تمرين من الكتاب)" },
        { role: "assistant", method: "اسأل من صورة", content: r.answer },
      ]));
      setImgFile(null); setImgUrl(""); setImgNote(""); setQRevealed(false); setAnswerResult(null); invalidate();
    },
    onError: (e) => setQError(errText(e, "تعذّر تحليل الصورة")),
  });
  const award = useMutation({
    mutationFn: async (v: { points: number; awardKey: string }) => await api.awardGameXp(v),
    onSuccess: (r) => {
      if (r.xpAwarded > 0) patchBootstrap(qc, (d) => ({ ...d, student: { ...d.student, xp: d.student.xp + r.xpAwarded } }));
      invalidate();
    },
  });
  // The agent's comprehension loop: every structured check answer is
  // recorded by the server — a wrong one lands in the error notebook
  // (review tomorrow) and, for the main lesson check, the agent
  // re-explains the same book content in a COMPLETELY different method,
  // which then becomes the selected method here.
  const compCheck = useMutation({
    mutationFn: async (v: { unitId: number; questionId: number; chosenIndex: number; context: "main" | "recall" | "cumulative" }) =>
      await api.answerComprehension({ ...v, currentMethod: method }),
    onSuccess: (r, v) => {
      if (v.context === "recall") {
        setRecallResult({ correct: r.correct, correctIndex: r.correctIndex });
        if (r.correct) award.mutate({ points: 5, awardKey: `recall:${v.questionId}` });
      }
      if (v.context === "cumulative") {
        setCumResult({ correct: r.correct, correctIndex: r.correctIndex });
        if (r.correct) award.mutate({ points: 5, awardKey: `cumulative:${v.questionId}` });
      }
      if (!r.correct && r.newMethod && (METHODS as readonly string[]).includes(r.newMethod)) setMethod(r.newMethod as Method);
      if (r.newExplanation) patchBootstrap(qc, (d) => withChat(d, [{ role: "assistant", method: "إعادة شرح", content: r.newExplanation }]));
      invalidate();
    },
    // A failed recording must never be silent: the student sees that
    // the answer shown on the card could not be saved and can retry
    // from the chat's «اشرح لي» flow / by re-entering the lesson.
    onError: (e, v) => {
      if (v.context === "recall") setRecallPick(null);
      if (v.context === "cumulative") setCumPick(null);
      setQError(planAwareErr(e, "تعذّر تسجيل إجابة فحص الفهم", "تعذّر تسجيل إجابة فحص الفهم — حاول مرة أخرى"));
    },
  });

  // THE comprehension cycle, fully automatic from the agent's side:
  // ONE answer from the student drives everything — the server
  // records it, logs a mistake into the spaced-review notebook,
  // re-explains the same part in a completely different method, or
  // sends the approved YouTube video at the exact minute, or passes
  // the part. The student never has to ask for any of these steps,
  // and the tutor NEVER moves to a new part on its own: after a
  // correct answer only the student's own «كمّل» button advances.
  // The current جزئية inside the lesson (Mai, 2026-12-12): the
  // first unpassed one of the unified division — the same rule the
  // server applies, so client and server never disagree.
  const subIdxNow = (): number => {
    const plan = data.lessonPlans.find((x) => x.unitId === unit.id && x.lessonIdx === partIdx + 1);
    const total = plan?.parts.length ?? 1;
    for (let i = 1; i <= total; i++) {
      if (!data.subParts.some((x) => x.unitId === unit.id && x.lessonIdx === partIdx + 1 && x.subIdx === i && x.passed)) return i;
    }
    return total;
  };
  const partCheck = useMutation({
    mutationFn: async (v: { questionId: number; chosenIndex: number }) =>
      await api.answerPartCheck({ unitId: unit.id, lessonIdx: partIdx + 1, subIdx: subIdxNow(), questionId: v.questionId, chosenIndex: v.chosenIndex, currentMethod: method }),
    onSuccess: (r, v) => {
      // Live patch: passed part / re-teach / next question / armed
      // pre-check all land from this response — «كمّل الشرح» (or
      // the session-complete + homework button) appears at once.
      patchBootstrap(qc, (d) => {
        let out = withServedQuestions(d, [r.nextQuestion]);
        if (r.newExplanation) out = withChat(out, [{ role: "assistant", method: r.stage === "video" ? "فيديو معتمد" : "إعادة شرح", content: r.newExplanation }]);
        const row = out.partChecks.find((x) => x.unitId === unit.id && x.lessonIdx === partIdx + 1);
        // The LESSON passes only on its LAST جزئية (r.partPassed);
        // a correct answer mid-lesson passes just this جزئية and
        // «كمّل الشرح» for the next one appears below at once.
        out = withPartCheck(out, unit.id, partIdx + 1, {
          passed: r.partPassed,
          stage: r.stage,
          attempts: r.attempt,
          currentQId: r.nextQuestionId || row?.currentQId || 0,
          usedIds: [...new Set([...(row?.usedIds ?? []), v.questionId])],
        });
        out = withLessonPlan(out, unit.id, partIdx + 1, r.lessonParts);
        if (r.subPart) {
          out = withSubPart(out, unit.id, partIdx + 1, r.subPart.subIdx, {
            passed: r.correct, stage: r.correct ? "passed" : r.stage,
            attempts: r.attempt, currentQId: r.nextQuestionId || 0,
          });
        }
        return out;
      });
      setCyclePick(null);
      if (!r.correct) wrongStreakRef.current += 1;
      // The answered question is GONE from the screen either way —
      // only the brief result line remains (answerResult banner).
      if (r.correct && r.stage === "subpassed") {
        motivate(wrongStreakRef.current > 0 ? "correctAfterWrong" : "partComplete");
        wrongStreakRef.current = 0;
        award.mutate({ points: 5, awardKey: `part:${unit.id}:${partIdx + 1}:${r.subPart?.subIdx ?? "final"}` });
        setQRevealed(false);
        setCycleQId(null);
        setEndQId(null);
        setAnswerResult({ correct: true, text: `🎉 صح! إجابتك صحيحة ✓ +5 XP — خلّصت الجزئية ${r.subPart?.subIdx ?? ""} من ${r.subPart?.total ?? ""} «${r.subPart?.title ?? ""}». زرار «كمّل الشرح» للجزئية اللي بعدها «${r.subPart?.nextTitle ?? ""}» ظهر تحت على طول — اضغطه والشرح يكمّل، وبعده سؤال فهم الجزئية الجديدة، كده لحد ما الدرس يخلص وييجي الواجب.` });
        revealById("sub-continue-card", "center", 450);
      } else if (r.correct) {
        motivate("lessonComplete");
        wrongStreakRef.current = 0;
        award.mutate({ points: 5, awardKey: `part:${unit.id}:${partIdx + 1}:final` });
        setQRevealed(false);
        setAnswerResult({ correct: true, text: "🎉 صح! إجابتك صحيحة ✓ +5 XP — فهمت درس حصة النهاردة وخلّصت كل جزئياته، واكتمل شرح الحصة: زرار واجب الدرس ظهر تحت، حلّه وسلّمه، وفي الحصة الجاية هتحل الامتحان التراكمي على الدروس اللي فاتت قبل شرح الدرس اللي بعده." });
      } else if (r.stage === "video") {
        // Still not clear after the re-teach: the agent sends the
        // suitable approved video from its start, and the final
        // confirmation question APPEARS with it (the answered one
        // has already disappeared).
        setQRevealed(true);
        setCycleStage("video");
        setCycleVideo(r.videoUrl ? { url: r.videoUrl, title: r.videoTitle } : null);
        setAnswerResult({ correct: false, text: r.videoUrl
          ? (r.videoUrl.includes("/channel/")
            ? "❌ غلط — اتسجّلت في دفتر أخطائك. لسه الجزئية مش واضحة: الايجنت بعتلك رابط قناة المنصة على يوتيوب تحت، شوف فيها فيديو الدرس ده، وبعده سؤال التأكيد الأخير."
            : `❌ غلط — اتسجّلت في دفتر أخطائك. لسه الجزئية مش واضحة: الايجنت بعتك لفيديو «${r.videoTitle}» اللي بيشرح درس الجزئية اللي غلطت فيها على نفس سنتك ومسارك، تحت وبيفتح من بدايته، وبعده سؤال التأكيد الأخير.`)
          : "❌ غلط — اتسجّلت في دفتر أخطائك. مفيش فيديو معتمد مربوط بالجزئية دي، فالايجنت هيكمّل معاك بسؤال التأكيد الأخير تحت على طول." });
        if (r.nextQuestionId) { setCycleQId(r.nextQuestionId); setCyclePick(null); }
        else setCyclePick(null);
        revealById("cycle-check-card", "center", 450);
      } else {
        // Re-explanation of the MISSED POINT only, in a free approach
        // the agent chose for this mistake — the server returns no
        // grid method anymore, and the student's selected method in
        // the methods grid is deliberately left untouched. The agent
        // re-teaches automatically above, and then the brand-NEW
        // confirmation question APPEARS (Mai, 2026-12-10).
        setQRevealed(true);
        setCycleStage(r.videoUrl ? "video" : "reexplain");
        setCycleVideo(r.videoUrl ? { url: r.videoUrl, title: r.videoTitle } : null);
        setAnswerResult({ correct: false, text: r.videoUrl
          ? (r.videoUrl.includes("/channel/")
            ? "❌ غلط — اتسجّلت في دفتر أخطائك. دي تالت غلطة أو أكتر في أسئلة فهم نفس الجزئية، فالايجنت بعتلك رابط قناة المنصة على يوتيوب تحت — شوف فيها فيديو الدرس ده وبعدين جاوب سؤال التأكيد الجديد."
            : `❌ غلط — اتسجّلت في دفتر أخطائك. دي تالت غلطة أو أكتر في أسئلة فهم نفس الجزئية، فالايجنت بعتلك رابط فيديو «${r.videoTitle}» من قناة اليوتيوب تحت، وهو فيديو درس الجزئية اللي غلطت فيها على نفس سنتك ومسارك وبيفتح من بدايته — شوفه وبعدين جاوب سؤال التأكيد الجديد.`)
          : "❌ غلط — اتسجّلت في دفتر أخطائك. الايجنت ركّز فوق على النقطة اللي غلطت فيها بس وشرحها بأسلوب جديد، وسؤال التأكيد الجديد جاهز تحت — مختلف تمامًا عن اللي غلطت فيه." });
        if (r.nextQuestionId) { setCycleQId(r.nextQuestionId); setCyclePick(null); }
        else setCyclePick(null);
        revealById("cycle-check-card", "center", 450);
      }
      invalidate();
      firePrewarm();
    },
    onError: (e) => { setCyclePick(null); invalidate(); setQError(planAwareErr(e, "تعذّر تسجيل إجابة سؤال الفهم", "تعذّر تسجيل إجابة سؤال الفهم — حاول مرة أخرى")); },
  });

  // The end-of-explanation quiz answer: correct → the quiz is
  // passed (server-persisted) and the cycle's confirmation question
  // is revealed; wrong → the missed point was re-taught above in a
  // fresh creative approach and a brand-new quiz question replaces
  // this one. Instant checking, real buttons — the student solves
  // it to continue, exactly as Mai required.
  const endQuizMut = useMutation({
    mutationFn: async (v: { questionId: number; chosenIndex: number }) =>
      await api.answerEndQuiz({ unitId: unit.id, lessonIdx: partIdx + 1, subIdx: subIdxNow(), questionId: v.questionId, chosenIndex: v.chosenIndex }),
    onSuccess: (r, v) => {
      // Live patch: a correct quiz immediately reveals the cycle's
      // confirmation question; a miss immediately shows the
      // re-teach and the brand-new quiz question.
      patchBootstrap(qc, (d) => {
        let out = d;
        if (r.newExplanation) out = withChat(out, [{ role: "assistant", method: "إعادة شرح", content: r.newExplanation }]);
        if (r.endQuiz) {
          out = withServedQuestions(out, [{
            id: r.endQuiz.id, unitId: unit.id, lessonIdx: partIdx + 1,
            prompt: r.endQuiz.prompt, options: r.endQuiz.options, correctIndex: -1,
          }]);
          const prevEnd = d.endQuizzes.find((x) => x.unitId === unit.id && x.lessonIdx === partIdx + 1 && x.subIdx === subIdxNow());
          out = withEndQuiz(out, unit.id, partIdx + 1, r.endQuiz.id, false, subIdxNow(), (prevEnd?.attempts ?? 0) + 1, (prevEnd?.wrongCount ?? 0) + 1);
        } else if (r.correct) {
          out = withEndQuiz(out, unit.id, partIdx + 1, v.questionId, true, subIdxNow());
        }
        return out;
      });
      setEndPick(null);
      // The answered quiz question disappears either way — only the
      // brief result line remains.
      if (r.correct) {
        if (wrongStreakRef.current > 0) motivate("correctAfterWrong");
        wrongStreakRef.current = 0;
        award.mutate({ points: 5, awardKey: `endquiz:${v.questionId}` });
        setAnswerResult({ correct: true, text: "🎉 صح! عديت اختبار فهم الشرح ✓ +5 XP — ودلوقتي سؤال تأكيد فهم الجزئية نفسها تحت، وهو اللي بيقفل الجزئية وبيظهر بعده زرار «كمّل الشرح» للجزئية اللي بعدها." });
        setEndQId(null);
        setQRevealed(true);
        revealById("cycle-check-card", "center", 450);
      } else {
        wrongStreakRef.current += 1;
        if (r.videoUrl) setCycleVideo({ url: r.videoUrl, title: r.videoTitle });
        setAnswerResult({ correct: false, text: r.videoUrl
          ? (r.videoUrl.includes("/channel/")
            ? `❌ غلط — اتسجّلت في دفتر أخطائك. دي الغلطة رقم ${r.wrongCount} في أسئلة فهم نفس الجزئية، فالايجنت بعتلك رابط قناة المنصة على يوتيوب في كارت السؤال تحت — شوف فيها فيديو الدرس ده وبعدين جاوب سؤال الاختبار الجديد.`
            : `❌ غلط — اتسجّلت في دفتر أخطائك. دي الغلطة رقم ${r.wrongCount} في أسئلة فهم نفس الجزئية، فالايجنت بعتلك رابط فيديو «${r.videoTitle}» من قناة اليوتيوب في كارت السؤال تحت، وهو فيديو درس الجزئية اللي غلطت فيها على نفس سنتك ومسارك وبيفتح من بدايته — شوفه وبعدين جاوب سؤال الاختبار الجديد.`)
          : "❌ غلط — اتسجّلت في دفتر أخطائك. الايجنت ركّز فوق على النقطة اللي غلطت فيها بس وشرحها بأسلوب جديد خالص، وسؤال الاختبار الجديد جاهز تحت — مختلف تمامًا عن اللي غلطت فيه." });
        // The agent re-taught the missed point above automatically;
        // the brand-new quiz question APPEARS right after it.
        setQRevealed(Boolean(r.endQuiz));
        if (r.endQuiz) { setEndQId(r.endQuiz.id); setEndPick(null); }
        else setEndPick(null);
        revealById("end-quiz-card", "center", 450);
      }
      invalidate();
      firePrewarm();
    },
    onError: (e) => { setEndPick(null); invalidate(); setQError(planAwareErr(e, "تعذّر تسجيل إجابة اختبار الفهم", "تعذّر تسجيل إجابة اختبار الفهم — حاول مرة أخرى")); },
  });

  // THE cumulative exam gate before the new lesson (Mai,
  // 2026-12-12): at the session start, after the previous
  // homework is submitted, the student solves the exam on all
  // previous lessons (the whole finished unit at a unit
  // boundary). PASS MARK 50% (Mai's correction): only 50% correct
  // or more opens the new lesson's explanation at once, in this
  // same session, with no refresh — below 50% the due lesson
  // stays locked and the exam card stays with a retake button
  // serving brand-new Agent-invented questions, until he reaches
  // 50%. Auto-graded, wrong answers to the error notebook.
  const startGateExamMut = useMutation({
    mutationFn: async () => await api.startGateExam({}),
    onSuccess: (r) => {
      setGateExamError("");
      patchBootstrap(qc, (d) => withGateExam(d, r.gateExam));
      if (r.consumed) {
        setGatePaper(null);
        setAnswerResult({ correct: true, text: "✓ نجحت في امتحان البوابة قبل كده (٥٠٪ على الأقل) — شرح الدرس الجديد مفتوح ليك في حصته." });
        return;
      }
      setGateAnswers({});
      setGateExamResult(null);
      setGateLeft(r.minutes * 60);
      setGatePaper({ sessionId: r.sessionId, minutes: r.minutes, questions: r.questions });
      revealById("gate-exam-card", "center", 300);
      invalidate();
    },
    onError: (e) => { invalidate(); setGateExamError(planAwareErr(e, "تعذّر بدء امتحان البوابة", "تعذّر بدء امتحان البوابة — حاول مرة أخرى")); },
  });
  const submitGateExamMut = useMutation({
    mutationFn: async () => {
      if (!gatePaper) throw new Error("مفيش ورقة امتحان مفتوحة");
      return await api.submitGateExam({
        sessionId: gatePaper.sessionId,
        answers: gatePaper.questions.map((q) => ({ questionId: q.id, chosenIndex: gateAnswers[q.id] ?? -1 })),
      });
    },
    onSuccess: (r) => {
      setGateExamError("");
      setGatePaper(null);
      setGateExamResult({ score: r.score, total: r.total });
      // Live patch, no refresh: at 50% or more the gate reads
      // satisfied NOW and the start-lesson button replaces the
      // exam card; below 50% the gate stays unsatisfied, the due
      // lesson stays locked, and the exam card returns with the
      // retake button (brand-new questions) in this same session.
      patchBootstrap(qc, (d) => withGateExam(d, r.gateExam));
      if (r.passed) {
        setAnswerResult({ correct: true, text: `🎉 نجحت في الامتحان التراكمي: ${r.score}/${r.total} (${r.percent}٪ — ٥٠٪ على الأقل ✓) — الغلطات راحت دفتر أخطائك للمراجعة، وشرح الدرس الجديد اتفتح دلوقتي في الحصة: اضغط زرار بدء الشرح تحت.` });
        revealById("lesson-start-card", "center", 450);
      } else {
        setAnswerResult({ correct: false, text: `📝 نتيجتك في الامتحان التراكمي: ${r.score}/${r.total} (${r.percent}٪) — أقل من ٥٠٪، فالدرس اللي عليه الدور لسه مقفول ومش هيتفتح غير لما تجيب ٥٠٪ على الأقل صح. الغلطات راحت دفتر أخطائك للمراجعة، واضغط زرار إعادة الامتحان تحت وهتجيلك أسئلة جديدة لحد ما تجيب ٥٠٪.` });
        revealById("gate-exam-card", "center", 450);
      }
      invalidate();
      firePrewarm();
    },
    onError: (e) => { invalidate(); setGateExamError(planAwareErr(e, "تعذّر تسليم امتحان البوابة", "تعذّر تسليم امتحان البوابة — حاول مرة أخرى")); },
  });

  // وضع ليلة الامتحان (Mai, 2026-12-12): EVERY exam — placement,
  // the cumulative gate / unit exam, and the periodic stations —
  // opens in the focused exam-night screen alone with its timer
  // and questions, no distractions; the platform returns to
  // normal after submission. The gate exam timer counts down
  // here and submits itself when time runs out, like the
  // station exams.
  useEffect(() => {
    if (!gatePaper) return;
    if (gateLeft <= 0) { submitGateExamMut.mutate(); return; }
    const t = setTimeout(() => setGateLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gatePaper?.sessionId, gateLeft]);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }, [data.chat.length]);

  // The comprehension-cycle question pool for the CURRENT part:
  // approved, non-suspicious bank MCQs of this exact part first,
  // unit-level ones as fallback. The cycle's persistent state comes
  // from the server (data.partChecks): attempts, stage, passed.
  const unitQs = data.questions.filter((q) => q.unitId === unit.id && q.type === "mcq" && q.approved === 1 && !q.suspicious);
  const partQs = unitQs.filter((q) => q.lessonIdx === partIdx + 1);
  const cyclePool = partQs.length ? partQs : unitQs;
  const partRow = data.partChecks.find((p) => p.unitId === unit.id && p.lessonIdx === partIdx + 1);
  const partPassed = partRow?.passed ?? false;
  /* ONE LESSON PER SESSION (Mai, 2026-12-12) — client mirror of
     the server's assertInTodaysPlan: a passed lesson is review and
     a begun lesson is continuation on any day; a brand-new lesson
     opens only when the previous lesson's homework is submitted
     AND it is exactly today's open session lesson. The friendly
     reason is shown in the chat instead of a dead button. */
  const partLockFor = (idx: number): string => {
    const lesson = unit.lessons[idx];
    if (!lesson) return "";
    if (data.partChecks.some((p) => p.unitId === unit.id && p.lessonIdx === idx + 1)) return "";
    const pending = pendingHomeworkLesson(data, gradeUnits, unit.id, idx + 1);
    if (pending) {
      return `🔒 شرح درس «${lesson.title}» مقفول لحد ما واجب درس «${pending.title}» يتحل ويتسلّم، وبعدها في بداية حصته يوم ${data.sessionPlan.nextDate} تحل الامتحان التراكمي على الدروس اللي فاتت ولازم تجيب فيه ٥٠٪ على الأقل صح، وبعدها يتفتح الشرح — كل حصة درس واحد بس، وواجبه بعد كل درس.`;
    }
    // THE exam gate (Mai, 2026-12-12): homework done is not
    // enough — the cumulative exam over all previous lessons
    // (the whole finished unit at a unit boundary) must be
    // solved and submitted at the session start first.
    const ge = data.gateExam;
    if (ge.required && !ge.satisfied && ge.targetUnitId === unit.id && ge.targetLessonIdx === idx + 1) {
      return ge.sessionOpen
        ? `📝 قبل شرح درس «${lesson.title}» لازم تحل ${ge.isUnitExam ? `امتحان وحدة «${ge.prevUnitTitle}» التراكمي على الوحدة كلها وكل اللي قبلها` : `الامتحان التراكمي على الدروس اللي فاتت (${ge.prevCount} درس)`} وتجيب فيه ٥٠٪ على الأقل صح — الامتحان في الكارت اللي تحت، وأول ما تجيب ٥٠٪ أو أكتر الشرح يتفتح على طول، وأقل من كده الدرس يفضل مقفول وتعيد بأسئلة جديدة.`
        : `🔒 شرح درس «${lesson.title}» مقفول لحد معاد حصته يوم ${data.sessionPlan.nextDate} — وفي بداية الحصة هتحل الأول ${ge.isUnitExam ? `امتحان وحدة «${ge.prevUnitTitle}» التراكمي` : "الامتحان التراكمي على الدروس اللي فاتت"} ولازم تجيب فيه ٥٠٪ على الأقل صح، وبعدها يتفتح الشرح.`;
    }
    if (isSessionLessonOpen(data, gradeUnits, unit.id, idx + 1)) return "";
    const frontier = frontierLessonClient(data, gradeUnits);
    if (frontier && !frontier.allDone && (frontier.unit.id !== unit.id || frontier.lessonIdx !== idx + 1)) {
      return `🔒 درس «${lesson.title}» لسه دوره مجاش — الشرح بالترتيب الصارم وكل حصة درس واحد بس، والدرس اللي عليه الدور هو «${frontier.title}».`;
    }
    return `📅 درس «${lesson.title}» معاده لسه مجاش — ده مش في معاد الدرس: حصته يوم ${data.sessionPlan.nextDate} الساعة ٥ المغرب، وكل حصة درس واحد بس. النهاردة تقدر تراجع اللي اتشرح وتحل الواجب 😊`;
  };
  const partBegun = Boolean(partRow);
  const partLockText = partLockFor(partIdx);
  const partLocked = Boolean(partLockText);
  const pendingHwStudio = pendingHomeworkLesson(data, gradeUnits, unit.id, partIdx + 1);
  const pendingHwStudioRow = pendingHwStudio
    ? data.bankHomework.find((h) => h.unitId === pendingHwStudio.unit.id && h.lessonIdx === pendingHwStudio.lessonIdx)
    : undefined;
  // THE جزئيات inside the current lesson (Mai, 2026-12-12): the
  // unified division (once the lesson has begun) and each
  // جزئية's cycle row. The current جزئية is the first unpassed
  // one; its explanation + comprehension questions must finish
  // before «كمّل الشرح» explains the next — automatically, in
  // this same chat, with no refresh between steps.
  const lessonPlan = data.lessonPlans.find((x) => x.unitId === unit.id && x.lessonIdx === partIdx + 1);
  const subRows = data.subParts.filter((x) => x.unitId === unit.id && x.lessonIdx === partIdx + 1);
  const passedSubs = subRows.filter((x) => x.passed).map((x) => x.subIdx).sort((a, b) => a - b);
  const curSubIdx = subIdxNow();
  const curSubRow = subRows.find((x) => x.subIdx === curSubIdx);
  const curSubBegun = Boolean(curSubRow);
  const curSubDef = lessonPlan?.parts[curSubIdx - 1];
  const nextSubDef = lessonPlan?.parts[curSubIdx];
  const subTotal = lessonPlan?.parts.length ?? 0;
  const gateExamHere = Boolean(data.gateExam.required && !data.gateExam.satisfied
    && data.gateExam.targetUnitId === unit.id && data.gateExam.targetLessonIdx === partIdx + 1);
  const cycleQ = data.questions.find((q) => q.id === (cycleQId ?? curSubRow?.currentQId ?? partRow?.currentQId ?? 0))
    ?? cyclePool.find((q) => !(partRow?.usedIds ?? []).includes(q.id))
    ?? cyclePool[0];
  // The end-of-explanation quiz for the CURRENT part: the row is
  // server-persisted (data.endQuizzes); the live question comes from
  // the mutation flow (endQId) or restores from the row after a
  // reload. It is ACTIVE — and therefore hides the cycle's
  // confirmation question — until it is solved correctly.
  const endRow = data.endQuizzes.find((r) => r.unitId === unit.id && r.lessonIdx === partIdx + 1 && r.subIdx === curSubIdx);
  const endQ = data.questions.find((q) => q.id === (endQId ?? endRow?.questionId ?? 0));
  const endQuizActive = Boolean(endQ) && curSubBegun && !partPassed && !(endRow?.passed && endQId === null);
  // The approved video for this unit (for restoring the video stage
  // after a reload): the link is rebuilt exactly like the server's —
  // the question's stored minute first, else the video's timestamp.
  const approvedVideo = data.videos.find((v) => v.status === "approved" && v.unitTitle === unit.title && v.grade === unit.grade && v.track === data.student.track && v.lessonIdx === partIdx + 1)
    ?? data.videos.find((v) => v.status === "approved" && v.unitTitle === unit.title && v.grade === unit.grade && v.track === data.student.track && v.lessonIdx === 0);
  // Wrongs in THIS جزئية's comprehension questions count together
  // (end quiz + cycle, Mai 2026-12-12): from the 3rd wrong on, the
  // suitable approved YouTube video for this lesson shows in the
  // question card itself, opened from the START of the video — no
  // minute (Mai, 2026-12-12 evening: «يدخل على الفيديو المناسب بس
  // بلاش الدقيقة»). Derived from the persisted rows too, so a
  // student already past 3 wrongs sees it on open, no new miss
  // needed. Any &t= a stale cached response might still carry is
  // stripped here so this card's link never lands on a minute.
  const compWrongs = (endRow?.wrongCount ?? 0) + (curSubRow?.attempts ?? 0);
  const compVideoUrl = compWrongs >= 3
    ? (approvedVideo ? `https://www.youtube.com/watch?v=${approvedVideo.youtubeId}` : data.youtubeChannelUrl)
    : "";
  const cycleVideoUrl = (cycleVideo?.url || compVideoUrl
    || (cycleStage === "video" && approvedVideo ? `https://www.youtube.com/watch?v=${approvedVideo.youtubeId}` : ""))
    .replace(/([?&])t=\d+s?(&|$)/, (_, sep: string, tail: string) => (tail === "&" ? sep : ""));
  // True only when the channel has no video of this student's own
  // grade+track for this lesson yet — then the card honestly links
  // the channel itself instead of calling it the part's video.
  const cycleVideoIsChannel = cycleVideoUrl.includes("/channel/");
  const lastAssistant = [...data.chat].reverse().find((m) => m.role === "assistant");

  // Switching parts restarts the local cycle view from the SERVER's
  // persisted stage for the new part (a part left at the video stage
  // reopens at the video stage; a passed part reopens passed).
  useEffect(() => {
    setCycleQId(null);
    setCyclePick(null);
    setCycleVideo(null);
    setAnswerResult(null);
    setCycleStage(partRow?.stage === "video" ? "video" : partRow?.stage === "reexplain" ? "reexplain" : "ask");
    setEndQId(null);
    setEndPick(null);
    setQRevealed(false);
    setGatePaper(null);
    setGateAnswers({});
    setGateExamResult(null);
    setGateExamError("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unit.id, partIdx]);

  /* ——— Part-scoped tutor asks: the explanation-method chips above the
     chat ask the tutor about the CURRENT part (الجزئية الحالية) with the
     matching server action/method. ——— */
  const askPart = (idx: number, action: AskAction, m?: Method) => {
    const lesson = unit.lessons[idx];
    if (!lesson) return;
    // Start-order lock: no explanation of any kind before the
    // placement exam is done — explanation opens right after it.
    if (startLocked) { setQError(startLockMsg); return; }
    const lock = partLockFor(idx);
    if (lock) { setQError(lock); revealById("lesson-lock-card", "center", 120); return; }
    setQError("");
    const qByAction: Record<AskAction, string> = {
      ask: `اشرح درس «${lesson.title}» من وحدة «${unit.title}» — الجزئية اللي عليها الدور بس`,
      detail: `اشرح بالتفصيل من الكتاب الجزئية الحالية من درس «${lesson.title}» من وحدة «${unit.title}»`,
      another: `اشرح لي الجزئية الحالية من درس «${lesson.title}» بطريقة تانية مختلفة تمامًا عن الشرح اللي فات`,
      "not-understood": `لم أفهم الجزئية الحالية من درس «${lesson.title}» — اشرحها لي من الأول بأسلوب مختلف تمامًا وأبسط`,
      practical: `اديني سؤال تطبيقي عملي على الجزئية الحالية من درس «${lesson.title}» من وحدة «${unit.title}»`,
      story: `احكي لي الجزئية الحالية من درس «${lesson.title}» كقصة ومهمة — أنا البطل والمهمة لازم تخلص بفكرة الجزئية دي`,
      rival: `اعمل تحدي صديق وهمي على الجزئية الحالية من درس «${lesson.title}»: العب دور طالب بيغلط وأنا أصححله`,
    };
    revealById("explanation-card", "start", 60);
    ask.mutate({ q: qByAction[action], m, lessonIdx: idx + 1, action, picked: m !== undefined });
  };
  const askMethod = (m: Method) => {
    setMethod(m);
    askPart(partIdx, "ask", m);
  };
  // Phase 1 recall: a question from the previous unit; Phase 4 cumulative:
  // a question from any older unit of the same grade.
  const prevUnit = gradeUnits.filter((u) => u.orderIdx < unit.orderIdx).slice(-1)[0];
  const olderUnits = gradeUnits.filter((u) => u.orderIdx < unit.orderIdx);
  const recallQ = prevUnit ? data.questions.find((q) => q.unitId === prevUnit.id && q.type === "mcq" && q.approved === 1) : undefined;
  const cumQ = olderUnits.length > 1
    ? data.questions.find((q) => q.unitId === olderUnits[0]!.id && q.type === "mcq" && q.approved === 1 && q.id !== recallQ?.id)
    : undefined;
  const phase1Done = !recallQ || recallResult?.correct === true;
  const phase2Done = Boolean(lastAssistant);
  const phase3Done = !cycleQ || partPassed;
  const phase4Done = !cumQ || cumResult?.correct === true;
  // The fixed lesson sequence (never reordered): quick review → new
  // explanation → gate assessment → cumulative assessment, with the
  // mistake notebook and progress updating automatically underneath.
  const phases: [string, boolean][] = [
    ["1️⃣ مراجعة سريعة — تذكير بالدرس السابق", phase1Done],
    ["2️⃣ شرح جديد — بخطوات متدرجة (تشبيه ← مفهوم دقيق ← مثال ← سؤال فهم واحد)", phase2Done],
    ["3️⃣ تقييم البوابة — Mastery Gate", phase3Done],
    ["4️⃣ تقييم تراكمي — من الدروس السابقة", phase4Done],
  ];
  // Simplified explanation-area navigation (display + the part pointer
  // only — the same askPart / onSelectUnit calls as before): the
  // current part, the next part inside this unit, and the next unit
  // when it is already unlocked by the strict mastery lock.
  const curPart = unit.lessons[partIdx];
  const nextPartIdx = partIdx + 1 < unit.lessons.length ? partIdx + 1 : -1;
  const nextPart = nextPartIdx >= 0 ? unit.lessons[nextPartIdx] : undefined;
  const unitIdxInGrade = gradeUnits.findIndex((u) => u.id === unit.id);
  const nextUnit = unitIdxInGrade >= 0 ? gradeUnits[unitIdxInGrade + 1] : undefined;
  const nextUnitUnlocked = nextUnit ? unitUnlocked(data, gradeUnits, unitIdxInGrade + 1) : false;
  // Advancing WITHIN today's session lesson is earned by the
  // comprehension cycle alone: the current part understood (its
  // check question answered correctly in the chat) — or the part
  // has no bank question at all. The «كمّل» button appears
  // IMMEDIATELY on the correct answer and is NEVER hidden behind
  // homework (Mai's bug report: «حليت صح، زرار كمّل مظهرش»).
  // Homework has its own place and time (Mai's correction,
  // 2026-12-09 — nothing cancels anything): its button appears
  // when today's parts are ALL understood, and the mastery lock's
  // homework layer guards only the NEXT lesson / next session —
  // the server enforces that in assertHomeworkGate. curHwDone here
  // means the student's own duty is done: solved AND submitted
  // (grading is the agent's automatic job, never his blocker).
  const nextPartLock = nextPartIdx >= 0 ? partLockFor(nextPartIdx) : "";
  const nextPartOpen = nextPartIdx >= 0 && !nextPartLock;
  const pendingBeforeNextUnit = nextUnit ? pendingHomeworkLesson(data, gradeUnits, nextUnit.id, 1) : null;
  const nextUnitSessionOpen = nextUnit ? isSessionLessonOpen(data, gradeUnits, nextUnit.id, 1) : false;
  // Passed lessons of THIS unit whose own homework is still
  // missing/unsubmitted (one homework after every lesson).
  const pendingHwLessons = unit.lessons
    .map((l, i) => ({ title: l.title, lessonIdx: i + 1 }))
    .filter((x) => partPassedClient(data, unit.id, x.lessonIdx) && !homeworkSatisfiedClient(data, unit.id, x.lessonIdx))
    .map((x) => ({ ...x, row: data.bankHomework.find((h) => h.unitId === unit.id && h.lessonIdx === x.lessonIdx) }));
  const curHomework = data.bankHomework.find((h) => h.unitId === unit.id && h.lessonIdx === partIdx + 1);
  const curHwDone = !curHomework || curHomework.status !== "assigned";
  const canAdvance = partPassed || cyclePool.length === 0;
  // This lesson's bank homework as a whole: any part's task still
  // unsolved/unsubmitted keeps the NEXT lesson locked (the client
  // mirrors the server gate so the student sees why, and the
  // homework button takes him straight to it).
  // The lesson counts as FINISHED when every part's comprehension
  // cycle passed (or the unit is mastered / its gate passed) — that
  // is what makes the printable memo appear automatically.
  const goNextPart = () => {
    if (nextPartIdx < 0) return;
    if (nextPartLock) {
      setPartIdx(nextPartIdx);
      setQError(nextPartLock);
      revealById("lesson-lock-card", "center", 250);
      return;
    }
    setPartIdx(nextPartIdx);
    askPart(nextPartIdx, "ask");
  };
  // ===== The Mastery Gate, back INSIDE the chat (Mai, 2026-12-10) =====
  // The unlock path — two independent
  // correct answers only (the reverse summary is abolished
  // platform-wide, Mai 2026-12-10),
  // checked by the server's passGate decision engine — but it lives
  // HERE, at the end of the explanation chat, and appears ONLY once
  // every part of the unit has been explained and its comprehension
  // questions solved (never before any explanation, never as a page
  // card). The partial exam at 70%+ stays the second, parallel path
  // (submitExam records the same gate pass server-side); the unit
  // being «mastered» opens the next lesson too, exactly as before.
  const gatePassedForUnit = data.gates.some((g) => g.unitId === unit.id && g.passed);
  const unitMastered = data.progress.some((p) => p.unitId === unit.id && p.status === "mastered");
  const allPartsPassed = unit.lessons.length > 0 && unit.lessons.every((_, i) => data.partChecks.some((p) => p.unitId === unit.id && p.lessonIdx === i + 1 && p.passed));
  // Gate questions are BRAND-NEW questions the AGENT generates for
  // this student at serve time (Mai, 2026-12-10 — the agent is the
  // question bank): serveGateQuestions never repeats anything he
  // already met in this unit, and a failed round refetches a fresh
  // pair — a retry always faces brand-new alternatives.
  const gateBaseAvailable = Boolean(nextUnit) && allPartsPassed && !gatePassedForUnit && !unitMastered;
  const gateQQuery = useQuery({
    queryKey: ["gate-questions", unit.id],
    queryFn: () => api.serveGateQuestions({ unitId: unit.id }),
    enabled: gateBaseAvailable,
  });
  const gateQs = gateQQuery.data?.questions ?? [];
  const gateAvailable = gateBaseAvailable && gateQs.length >= 2;
  const gateCanSubmit = gateQs.length >= 2 && gatePicks[0] !== null && gatePicks[0] !== undefined && gatePicks[1] !== null && gatePicks[1] !== undefined;
  // One submit drives the whole gate: the server re-checks both
  // answers itself (the client never decides correctness), records
  // the gate row, files wrong answers in the error notebook, and
  // answers with the pass/fail message, the approved video at the
  // exact minute on a miss, and the rescue card after 3 failures.
  const gateMut = useMutation({
    mutationFn: async () => await api.passGate({
      unitId: unit.id,
      answers: gateQs.map((q, i) => ({ questionId: q.id, chosenIndex: gatePicks[i] ?? -1, assisted: gateHelp[i] ?? false })),
    }),
    onSuccess: (r) => {
      setGateError("");
      setGateResult(r);
      if (r.passed) {
        // Live patch: the unit reads «متقنة ✓» on the map and the
        // next unit stands «على وشك الفتح» immediately.
        patchBootstrap(qc, (d) => ({
          ...d,
          gates: [...d.gates.filter((g) => g.unitId !== unit.id), { unitId: unit.id, passed: true }],
          progress: d.progress.some((x) => x.unitId === unit.id)
            ? d.progress.map((x) => (x.unitId === unit.id ? { ...x, status: "mastered", score: 100, updatedAt: Date.now() } : x))
            : [...d.progress, { unitId: unit.id, status: "mastered", score: 100, updatedAt: Date.now() }],
        }));
        setGateDone(true);
        award.mutate({ points: 10, awardKey: `gate:${unit.id}` });
        revealById("gate-check-card", "center", 450);
      } else {
        // A failed round retires its two questions: the retry below
        // fetches a brand-new agent-generated pair from the server.
        void qc.invalidateQueries({ queryKey: ["gate-questions", unit.id] });
        setGatePicks([null, null]);
        setGateHelp([false, false]);
      }
      invalidate();
    },
    onError: (e) => setGateError(planAwareErr(e, "تعذّر التحقق من بوابة الإتقان", "تعذّر التحقق من بوابة الإتقان — حاول مرة أخرى")),
  });
  // ===== Session homework — created ONLY by this press (Mai,
  // 2026-12-10) ===== The homework button at the end of the
  // completed session is the ONLY door to a homework: pressing it
  // asks the server to create THE one homework of this lesson —
  // its questions invented by the Agent itself, never from the
  // bank — and then takes the student to the homework box, where
  // that single homework (and nothing before its time) appears.
  // If the homework already exists, the press just navigates.
  const [hwReqError, setHwReqError] = useState("");
  const requestHw = useMutation({
    mutationFn: async (lessonIdx: number) => await api.requestSessionHomework({ unitId: unit.id, lessonIdx }),
    onSuccess: (r) => {
      // Live patch: the homework is already in the box when the
      // student lands there — no empty box, no refresh.
      patchBootstrap(qc, (d) => withHomework(d, r.homework));
      setHwReqError("");
      invalidate();
      onGoHomework();
    },
    onError: (e) => setHwReqError(planAwareErr(e, "تعذّر تجهيز الواجب", "تعذّر تجهيز الواجب — اضغط الزرار مرة تانية")),
  });
  const goHomeworkNow = (lessonIdx: number) => {
    const existing = data.bankHomework.find((h) => h.unitId === unit.id && h.lessonIdx === lessonIdx);
    if (existing) { onGoHomework(); return; }
    requestHw.mutate(lessonIdx);
  };
  // The completion block appears BY ITSELF (Mai, 2026-12-10): the
  // moment the last comprehension question is answered correctly
  // and every part of the session stands passed, the block below
  // renders and the view scrolls to it — the student presses
  // nothing and takes no extra step for the message and the
  // homework button to show up.
  const completeShownRef = useRef(false);
  useEffect(() => {
    if (pendingHwLessons.length > 0 && !completeShownRef.current) {
      completeShownRef.current = true;
      revealById("session-complete-card", "center", 500);
    } else if (pendingHwLessons.length === 0) {
      completeShownRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingHwLessons.length]);
  const METHOD_ICONS: Record<string, string> = {
    "عامية مصرية": "🗣️",
    "مثال عملي": "🛠️",
    "تشبيه": "🎭",
    "خطوة بخطوة": "🔢",
    "جدول مقارنة": "📊",
    "أسئلة سقراطية": "❓",
  };

  /* THE methods grid — rendered in ONE place only (Mai,
     2026-12-10): the single strip at the top of the lesson page,
     directly under the «أدوات الدرس» strip. There is deliberately
     no second copy anywhere below (not at the end of the chat, not
     as a separate card). The six method chips in a 3-wide grid —
     two rows — icon + short title only; every chip is an explicit
     method press (askMethod → methodPicked). The «استمع للشرح»
     chip that used to sit beside the methods was REMOVED at Mai's
     order (2026-12-11): listening lives ONLY in the explanation
     chat, where every message keeps its own «استمع للشرح» button
     (man's voice, from the platform itself, reading that exact
     message in its own language, with stop working).
     `chipBg` only adapts the chip fill to the strip's surface. */
  /* ALL «طرق الشرح» buttons big, clear and EXACTLY the same size
     (Mai, 2026-12-13 — «طرق الشرح الزراير اللي فيها تبق كبيره
     وواضحه وقد بعض»): the six methods plus «قصة ومهمة» and
     «تحدي صديق وهمي» in ONE uniform grid — every button the same
     width and height, big icon, big dark label, clear frame. */
  const methodGrid = (chipBg: string) => (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="طرق الشرح — إعادة شرح نفس الجزئية">
        {METHODS.map((m) => (
          <button key={m} onClick={() => askMethod(m)} disabled={ask.isPending || startLocked} aria-pressed={method === m}
            aria-label={`إعادة الشرح بطريقة: ${m === "خطوة بخطوة" ? "خطوات محلولة" : m}`}
            className={`flex h-[92px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl px-2 py-2 text-base font-black leading-tight ${method === m ? "btn-gold" : `border-2 border-[var(--border)] ${chipBg} text-[var(--text)]`}`}>
            <span aria-hidden className="text-[26px] leading-none">{METHOD_ICONS[m]}</span>
            <span className="w-full text-center">{m === "خطوة بخطوة" ? "خطوات محلولة" : m}</span>
          </button>
        ))}
        <button onClick={() => askPart(partIdx, "story")} disabled={ask.isPending || startLocked}
          className="flex h-[92px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-[var(--gold)] bg-[var(--amber-soft)] px-2 py-2 text-base font-black leading-tight text-[var(--text)]"
          aria-label={`اشرح درسك الحالي «${curPart?.title ?? unit.title}» كقصة ومهمة — أنت البطل`}>
          <span aria-hidden className="text-[26px] leading-none">📖</span>
          <span className="w-full text-center">قصة ومهمة</span>
        </button>
        <button onClick={() => askPart(partIdx, "rival")} disabled={ask.isPending || startLocked}
          className="flex h-[92px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-[var(--gold)] bg-[var(--amber-soft)] px-2 py-2 text-base font-black leading-tight text-[var(--text)]"
          aria-label={`تحدي صديق وهمي عن درسك الحالي «${curPart?.title ?? unit.title}» — الايجنت يلعب دور طالب بيغلط وأنت تصححله`}>
          <span aria-hidden className="text-[26px] leading-none">🤝</span>
          <span className="w-full text-center">تحدي صديق وهمي</span>
        </button>
      </div>
      {speakingAloud && (
        <p className="mt-1.5 text-center text-[11px] font-extrabold text-[var(--green)]" role="status">🔊 جارٍ قراءة الشرح بصوت عالٍ… اضغط «إيقاف الاستماع» تحت رسالة الشرح في المحادثة لو عاوز توقّفه.</p>
      )}
    </>
  );


  return (
    <div>
      {/* Voice-failure toast: FIXED on screen so a platform-voice
          failure notice is seen wherever the student is when he
          presses a per-message «استمع للشرح» button in the chat.
          The in-chat copy below stays as a record. */}
      {voiceAlert && (
        <div className="fixed inset-x-3 bottom-24 z-50 mx-auto max-w-xl rounded-2xl border border-[var(--amber)] bg-[var(--surface)] px-4 py-3 text-sm font-bold leading-relaxed shadow-2xl" role="alert">
          {voiceAlert}
          <button onClick={() => setVoiceAlert("")} aria-label="إغلاق تنبيه الصوت" className="ms-2 underline">إغلاق</button>
        </div>
      )}
      {/* ===== Explanation area header (simplified, Mai 2026-12-09):
          ONE unmistakable title — «الشرح» / «مدرّسك الذكي بيشرحلك» —
          so anyone can tell at a glance this is the explanation area
          (not questions, not an exam, not a lab), the current lesson
          and part in one short line, the lesson goals as small chips,
          and ONE slim step strip for the session's four phases. All
          long repeated texts that used to stack here are gone. ===== */}
      <div className="glass neon-glass mb-4 rounded-[var(--radius)] p-4" aria-label="منطقة الشرح">
        <div className="flex flex-wrap items-center gap-3">
          <span className="icon-3d flex h-12 w-12 shrink-0 items-center justify-center text-2xl" aria-hidden>📖</span>
          <div className="lesson-blur min-w-0 flex-1 rounded-2xl px-3 py-2">
            <h2 className="font-display text-2xl font-black leading-tight">الشرح</h2>
            <p className="mt-0.5 truncate text-sm font-extrabold text-[var(--gold)]">مدرّسك الذكي بيشرحلك: {unit.title}</p>
            {curPart && <p className="mt-0.5 text-xs font-bold text-[var(--dim)]">الدرس {partIdx + 1} من {unit.lessons.length}: {curPart.title}{lessonPlan ? ` — متقسم ${subTotal} جزئيات، وإنت في الجزئية ${Math.min(curSubIdx, subTotal)}${curSubDef ? `: ${curSubDef.title}` : ""}` : " — الدرس متقسم جوه الشرح لجزئيات، بين كل جزئية أسئلة فهمها"}</p>}
            {lessonPlan && (
              <div className="mt-1.5 flex flex-wrap gap-1.5" aria-label="جزئيات الدرس">
                {lessonPlan.parts.map((sp, i) => {
                  const n = i + 1;
                  const done = passedSubs.includes(n) || partPassed;
                  const current = !done && n === curSubIdx;
                  return (
                    <span key={n} className={`blur-chip rounded-full px-2.5 py-1 text-[11px] font-extrabold ${done ? "bg-[var(--accent-soft)] text-[var(--green)]" : current ? "border border-[var(--gold)] bg-[var(--amber-soft)] text-[var(--amber)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
                      {done ? "✓ " : current ? "📍 الحالي: " : "🔒 "}الجزئية {n}: {sp.title}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
          <button onClick={onBack} className="shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-extrabold text-[var(--dim)]" aria-label="رجوع إلى خريطة التعلم">
            → رجوع
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="أهداف الدرس">
          <span className="text-[11px] font-extrabold text-[var(--amber)]">🎯 هتتعلم:</span>
          {(lessonKeyPoints(unit, partIdx).length ? lessonKeyPoints(unit, partIdx) : (curPart ? [curPart.summary] : [])).map((p) => (
            <span key={p} className="rounded-full bg-[var(--surface2)] px-2.5 py-1 text-[11px] font-semibold">{p}</span>
          ))}
        </div>
        <ol className="mt-3 flex flex-wrap items-center gap-1.5" aria-label="خطوات الحصة">
          {phases.map(([label, done], i) => (
            <li key={label} className={`rounded-full px-3 py-1.5 text-[11px] font-extrabold ${done ? "bg-[var(--accent-soft)] text-[var(--green)]" : i === phases.findIndex((p) => !p[1]) ? "border border-[var(--gold)] bg-[var(--amber-soft)] text-[var(--amber)]" : "bg-[var(--surface2)] text-[var(--dim)]"}`}>
              {done ? "✓ " : ""}{["تذكير سريع", "الشرح", "فحص فهم", "تراكمي"][i]}
            </li>
          ))}
          <li className="ms-auto">
            <label htmlFor="studio-unit" className="sr-only">الوحدة الحالية</label>
            <select id="studio-unit" value={unit.id} onChange={(e) => onSelectUnit(Number(e.target.value))}
              className="max-w-[220px] rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-[11px] font-bold" aria-label="اختيار الوحدة (المقفلة لا تُفتح بقفل الإتقان الصارم)">
              {gradeUnits.map((u, i) => {
                const locked = !unitUnlocked(data, gradeUnits, i);
                return <option key={u.id} value={u.id} disabled={locked}>{u.orderIdx}. {u.title}{locked ? " 🔒" : ""}</option>;
              })}
            </select>
          </li>
        </ol>
        {/* The weekly session plan the agent follows automatically
            (same rhythm as «جدول الحصص والخطة»): teaching sessions
            Sun/Tue/Thu, the weekly Friday challenge at 17:00 on
            those three sessions' lessons (entry only for whoever
            attended all three and submitted their homework and
            exams), self-study Mon/Wed, rest Sat. On a teaching day the agent runs THIS session's plan
            in order — quick recall → new explanation with the
            comprehension cycle on every part → check on the new
            lesson → short cumulative check → Mastery Gate — and
            after the session it automatically assigns the homework,
            error-notebook review and challenges. */}
        <p className="mt-2.5 rounded-xl bg-[var(--surface2)] px-3 py-2 text-[11px] font-bold leading-relaxed" role="status">
          {(() => {
            const d = new Date().getDay(); // 0=Sunday … 6=Saturday
            // The server's Cairo-based session plan decides whether
            // today is a teaching day; the local weekday only labels
            // the non-teaching days (challenge / self-study / rest).
            const kind = data.sessionPlan.teachingDay ? "teach" : d === 5 ? "challenge" : d === 1 || d === 3 ? "self" : "rest";
            return kind === "teach"
              ? "🗓️ النهاردة حصة شرح أساسية في خطة الأسبوع (أحد · ثلاثاء · خميس) — الايجنت ماشي عليها تلقائيًا: تذكير سريع ← شرح درس واحد بس (سؤال فهم، وإعادة شرح بطريقة مختلفة وسؤال جديد عند الخطأ لحد الإجابة الصحيحة) ← تقييم تراكمي قصير، وبعد الحصة واجب الدرس والمراجعة والتحديات بتتجهز تلقائيًا — والدرس اللي بعده بعد تسليم الواجب وفي الحصة الجاية."
              : kind === "challenge"
                ? "🗓️ النهاردة الجمعة — يوم تحدي الجمعة بين الطلبة الساعة ٥ المغرب، عن دروس حصص الأحد والتلات والخميس اللي قبلها. الدخول بس للي حضر الحصص التلاتة وسلّم واجباتها وامتحاناتها، وترتيب التحدي بيبان في قسم التحديات بس."
                : kind === "self"
                  ? "🗓️ النهاردة يوم تدريب ومذاكرة ذاتية في خطة الأسبوع (الاثنين والأربعاء) — حصص الشرح الأساسية أحد وثلاثاء وخميس الساعة ٥ المغرب، وتحدي الجمعة الساعة ٥ عن دروس الأسبوع للي حضر الحصص وسلّم واجباتها وامتحاناتها؛ راجع دفتر أخطائك وواجبك، أو كمّل شرح من هنا لو حابب."
                  : "🗓️ النهاردة يوم راحة واستعداد في خطة الأسبوع (السبت) — حصص الشرح الأساسية أحد وثلاثاء وخميس الساعة ٥ المغرب، وتحدي الجمعة الجاية الساعة ٥ عن دروس حصص أسبوعها.";
          })()}
        </p>
      </div>

      {/* ===== Lesson tools strip (Mai, 2026-12-09): the notebook,
          flashcards, mind map and printable memo all live on THIS
          lesson page, and this strip sits CLEAR and PROMINENT at
          the very top of the lesson page — big, clearly named
          buttons — so the student knows these tools exist and finds
          them at once. The notebook button is the ONLY door to the
          floating notebook: it stays hidden until he presses it
          here, then floats in front of him, draggable anywhere. ===== */}
      {/* «أدوات الطالب» only (Mai, 2026-12-13, with her screenshot:
          «شيل الكلام اللي جنب ادوات الطالب خليها ادوات الطالب بس
          وحط زرار مرجع الكتاب هنا جنبهم مش فوق كراسه الطالب»):
          the title stands alone with no words beside it, and
          «مرجع الكتاب» sits HERE in this button row, beside
          «كراسة الطالب» and «مذكرة درس الحصة» — not above the
          notebook in the floating tools dialog. */}
      <nav id="student-tools-strip" aria-label="أدوات الطالب" className="mb-4 scroll-mt-24 rounded-[var(--radius)] border-2 border-[var(--gold)] bg-[var(--surface)] px-3.5 py-3 shadow-lg">
        <p className="mb-2.5 text-sm font-black text-[var(--gold)]">
          🧰 أدوات الطالب
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setNbOpen((v) => !v)} aria-expanded={nbOpen} aria-controls="floating-notebook" className="btn-gold rounded-full px-4 py-2.5 text-sm" aria-label="كراسة الطالب — اضغط لفتح الكراسة العائمة قدامك عند الشرح، وتقدر تسحبها وتحركها براحتك جوه الواجهة">
            📓 كراسة الطالب {nbOpen ? "▲" : ""}
          </button>
          <button type="button" onClick={() => jumpToWorkspaceTab("book")} className="rounded-full border-2 border-[var(--gold)] px-4 py-2.5 text-sm font-extrabold text-[var(--gold)]" aria-label="افتح مرجع الكتاب — كتاب مدرستك على درسك الحالي">
            📖 مرجع الكتاب
          </button>
          <MemoDownloadButton unitId={unit.id} lessonIdx={partIdx + 1} label="🖨️ مذكرة درس الحصة" className="rounded-full border-2 border-[var(--gold)] px-4 py-2.5 text-sm font-extrabold text-[var(--gold)]" ariaLabel="حمّل مذكرة درس الحصة الحالي PDF — شرح كامل وأسئلة محلولة" />
        </div>
      </nav>

      {/* ===== Explanation methods — ONE place only (Mai,
          2026-12-10): directly under the «أدوات الدرس» strip at
          the very top of the lesson page, and NOWHERE below: no
          copy inside the explanation card, none at the end of the
          chat, no separate methods card further down. The
          innovative explanation sections sit DIRECTLY BELOW this
          strip (Mai, 2026-12-10) — divided, each in its own clear
          tile, in one ordered place the student sees together with
          the methods. A plain «اشرح الآن»
          does NOT use any of these — the agent opens in its own
          free approach; these chips explain with the chosen method
          only when the student presses one himself. ===== */}
      <section aria-label="طرق الشرح" className="mb-4 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5">
        <p className="mb-2.5 flex items-center gap-1.5 text-base font-black">
          <span aria-hidden>🎨</span> طرق الشرح
          {ask.isPending && <span className="font-bold text-[var(--sky)]" role="status">بيشرح…</span>}
        </p>
        {/* «قصة ومهمة» sits BESIDE the explanation methods, in the
            same strip/row (Mai, 2026-12-11): its button moved out
            of the «أقسام الشرح المبتكرة» grid below and lives here
            next to the method chips — same press, same function
            (askPart "story": the current part explained as a
            mission story with the student as hero), same disabled
            rules. The other innovative sections stay where they
            are, below. */}
        {methodGrid("bg-[var(--surface2)]")}
      </section>

        {/* ===== The innovative explanation sections (Mai,
            2026-12-09; placement fixed 2026-12-10) — DIVIDED and
            sitting DIRECTLY UNDER the explanation-methods strip
            above, each in its own clear tile, never parked in a
            separate place further down the page: the student sees
            the methods and the innovative sections together, in
            order, and uses them at once. «قصة ومهمة» moved OUT of
            this grid to beside the explanation methods above
            (Mai, 2026-12-11) — same function; the sections below
            stay exactly where they were; «تحدي صديق وهمي» likewise
            moved OUT to «طرق الشرح» beside «قصة ومهمة» (Mai,
            2026-12-12). (1) محاكاة حية — the live PROCESS
            simulation of the current lesson (its own "sim" tab,
            NOT the 3D lab — fixed 2026-12-14 after Mai found it
            opening the same 3D model): the student changes the
            inputs and watches the lesson's stages run, queue and
            finish. The three are three DIFFERENT activities
            (Mai, 2026-12-15 — they all led to the same result):
            «محاكاة حية» runs the lesson's process over time,
            «المعمل ثلاثي الأبعاد» explores its rotatable model
            and component definitions, and «مختبر 3D التفاعلي»
            is the experiment bench — predict, set the lesson's
            conditions, run the test in the 3D chamber and read
            the measured report. Each follows the current lesson
            and changes with it automatically.
            (2) محرر الأكواد — the standalone code
            editor, shown ONLY when the current unit is genuinely
            code-related (Programming / Web Applications) and never
            in a unit with no code; (3) بودكاست المراجعة الصوتية — the
            automatic per-unit audio review (مستر ICT + عمر).
            «مشروع حقيقي» and the old
            adventure-map tile are abolished (Mai, 2026-12-11): the
            mastery map itself now carries the adventure-islands
            shape, so there is ONE map only. */}
        <section aria-label="أقسام الشرح المبتكرة" className="mb-4 rounded-[var(--radius)] border-2 border-[var(--gold)] bg-[var(--surface)]">
          <h3 className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3 text-base font-black">أقسام الشرح المبتكرة — كلها على درسك الحالي «{curPart?.title ?? unit.title}»</h3>
          {/* The work-board buttons, raised up here (Mai,
              2026-12-13 — «ارفعلي الزراير دي عند طرق الشرح
              الابتكاريه»): بودكاست المراجعة الصوتية ·
              مختبر 3D التفاعلي · محرر الأكواد (code units only) ·
              معمل الأنظمة العددية now live HERE at
              («بطاقات الحفظ» هنا بس في طرق الشرح الابتكارية،
              و«مرجع الكتاب» لأ — ده في «أدوات الطالب» بس،
              Mai 2026-12-13)
              the innovative explanation sections, not down in the
              work board — the tab bar down there is gone. Each
              button opens the work board on its own tab and takes
              the student straight to it. */}
          {/* ALL buttons here big, clear and EXACTLY the same size
              (Mai, 2026-12-13 — «زراير اللي موجوده كلها في اقسام
              شرح ابتكاريه تبق كلها واضحه وقد بعض»): one uniform
              grid, every button the same width and height, big
              icon and big dark label. «بطاقات الحفظ» here only;
              «مرجع الكتاب» is NOT here — it lives in «أدوات
              الطالب» only. */}
          <div className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-3" role="group" aria-label="أزرار أقسام الشرح المبتكرة">
            {([
              ["player", "🎙️", "بودكاست المراجعة الصوتية"],
              ["sim", "🖥️", "محاكاة حية"],
              ["lab3d", "🧊", "المعمل ثلاثي الأبعاد"],
              ["bench3d", "🔬", "مختبر 3D التفاعلي"],
              ...(isCodeUnit(unit) ? [["code", "💻", "محرر الأكواد"]] as const : []),
              ["labs", "🔢", "معمل الأنظمة العددية"],
              ["cards", "🃏", "بطاقات الحفظ"],
            ] as const).map(([t, icon, label]) => (
              <button key={label} onClick={() => jumpToWorkspaceTab(t)}
                aria-label={`افتح ${label} لدرسك الحالي «${curPart?.title ?? unit.title}»`}
                className="flex h-[104px] min-w-0 flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-[var(--border)] bg-[var(--surface2)] px-2 py-2 text-base font-black leading-tight text-[var(--text)]">
                <span aria-hidden className="text-[28px] leading-none">{icon}</span>
                <span className="w-full text-center">{label}</span>
              </button>
            ))}
          </div>
        </section>


      {/* The explanation OWNS the page now (Mai, 2026-12-09): one
          wide column — the explanation chat is the biggest thing on
          screen; the work board moved behind its own toggle bar
          below, and the notebook floats over the page. */}
      <div className="flex flex-col gap-4">
        {/* Explanation column — ONE card only: the explanation
            itself (Mai, 2026-12-10). The old «٢ · سؤال فهم سريع»
            card that used to sit under it is removed for good —
            every comprehension question is generated inside this
            card's chat, at the end of each part's explanation. */}
        <div className="flex min-w-0 flex-col gap-4">
        {/* ===== Card 1: the explanation itself ===== */}
        <section id="explanation-card" aria-label="الشرح" className="flex scroll-mt-24 flex-col rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
          <h3 className="flex items-center gap-2 border-b border-[var(--border)] px-4 py-3 text-base font-black">
            <span aria-hidden>📖</span> الشرح
            {curPart && <span className="min-w-0 truncate text-xs font-bold text-[var(--dim)]">— {curPart.title}</span>}
          </h3>
          {/* The explanation flows IN the page (Mai, 2026-12-10):
              no inner scroll box and no fixed height anymore — the
              chat grows with the page itself, so on a touch phone a
              swipe anywhere on the explanation scrolls naturally
              (touch up moves up, touch down moves down) instead of
              hunting for the narrow scrollbar of a trapped inner
              region, and the movement never sticks or stutters
              against a nested scroller. touch-pan-y guarantees
              vertical touch gestures here are always page scroll. */}
          <div className="space-y-3 p-3 touch-pan-y">
            {voiceAlert && (
              <div className="rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-bold leading-relaxed" role="alert">
                {voiceAlert}
                <button onClick={() => setVoiceAlert("")} aria-label="إغلاق تنبيه الصوت العربي" className="ms-2 underline">إغلاق</button>
              </div>
            )}
            {/* Start-order lock card (Mai, 2026-12-10): while the
                placement exam is unfinished, the explanation
                controls are locked and THIS card says exactly what
                is missing and where it lives. The moment the
                placement exam is done, explanation opens — no
                step in between. */}
            {startLocked && (
              <div className="rounded-xl border-2 border-[var(--amber)] bg-[var(--amber-soft)] p-3" role="status" aria-label="شرح الدرس مقفول لحد ما امتحان تحديد المستوى يتعمل">
                <p className="text-sm font-black">🔒 شرح الدرس مقفول لحد ما امتحان تحديد المستوى يتعمل</p>
                <p className="mt-1 text-xs font-bold leading-relaxed">{startLockMsg}</p>
              </div>
            )}
            {/* Phase 1 — recall of the previous lesson. The card stays
                on screen after a CORRECT answer too (recallPick set):
                hiding it the instant the student solves it swallowed
                the «🎉 تذكّرتها!» result — the press looked dead. */}
            {recallQ && (!phase1Done || recallPick !== null) && (
              <div className="rounded-xl border-2 border-dashed border-[var(--gold)] bg-[var(--amber-soft)] p-3">
                <p className="mb-1 text-xs font-extrabold text-[var(--amber)]">1️⃣ تذكير سريع — سؤال من الدرس السابق «{prevUnit?.title}» قبل أن نبدأ الجديد</p>
                <p className="mb-2 text-sm font-semibold">{recallQ.prompt}</p>
                <div className="space-y-1.5">
                  {recallQ.options.map((op, i) => (
                    <button key={i} disabled={recallPick !== null} onClick={() => { setRecallPick(i); compCheck.mutate({ unitId: recallQ.unitId, questionId: recallQ.id, chosenIndex: i, context: "recall" }); }}
                      className={`block w-full rounded-lg border px-3 py-2 text-start text-sm ${recallResult && i === recallResult.correctIndex ? "border-[var(--green)] bg-[var(--accent-soft)] font-bold" : recallResult && recallPick === i ? "border-[var(--red)] bg-[var(--red-soft)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                      {op}
                    </button>
                  ))}
                </div>
                {recallResult && <p className="mt-2 text-xs">{recallResult.correct ? "🎉 تذكّرتها! +5 XP — نبدأ الدرس الجديد" : `الإجابة الصحيحة: ${recallQ.options[recallResult.correctIndex] ?? ""} — 📕 سجّلتها في دفتر أخطائك وهراجعها معاك بكرة.`}</p>}
              </div>
            )}
            {data.chat.map((m) => (
              <div key={m.id} className={`flex ${m.role === "user" ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[88%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${m.role === "user" ? "bg-[var(--accent)] text-[var(--on-accent)] rounded-br-sm" : "bg-[var(--surface2)] text-[var(--text)] rounded-bl-sm"}`}>
                  {m.role === "assistant" && m.method && <span className="mb-1 block text-[11px] font-bold text-[var(--amber)]">بطريقة: {m.method}</span>}
                  {m.role === "assistant" ? <ChatMessageBody content={m.content} /> : m.content}
                  {m.role === "assistant" && (
                    <button onClick={() => listenTo(m.content)} aria-label="استمع إلى هذا الشرح صوتيًا بلغة النص نفسه — زرار تشغيل وإيقاف: لو الصوت شغال اضغطه هيقف" className="mt-1.5 block text-xs font-bold text-[var(--accent)] underline">
                      {speakingAloud ? "⏸️ إيقاف الاستماع" : "🔊 استمع للشرح"}
                    </button>
                  )}
                </div>
              </div>
            ))}
            {(ask.isPending || askImg.isPending) && (
              <p className="flex items-center gap-2.5 text-sm font-bold text-[var(--sky)]" role="status" aria-live="polite">
                <span className="agent-live-dot" aria-hidden />
                مدرّسك الذكي بيشرح دلوقتي
                <span className="typing-dots" aria-hidden><i /><i /><i /></span>
              </p>
            )}

            {/* ===== بداية درس الحصة / قفله (Mai, 2026-12-12) =====
                One lesson per session: a brand-new lesson shows ONE
                clear start button at its session time (after the
                pre-check gate when armed), and before that — or
                while the previous lesson's homework is unsubmitted
                — a friendly lock card with the way to the homework.
                Review/continuation lessons never see this card. */}
            {gateExamHere && !startLocked && !data.gateExam.canStart && !gatePaper && (
              <div id="lesson-lock-card" className="rounded-2xl rounded-bl-sm border-2 border-[var(--amber)] bg-[var(--amber-soft)] p-3" role="status" aria-label="الدرس الجديد مقفول لحد وقته">
                <p className="text-sm font-black leading-relaxed">{partLockText}</p>
                {pendingHwStudio && pendingHwStudioRow && (
                  <button onClick={onGoHomework} className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm" aria-label={`روح لواجب درس ${pendingHwStudio.title} وحلّه وسلّمه`}>
                    📝 روح للواجب وسلّمه ←
                  </button>
                )}
              </div>
            )}
            {gateExamHere && !startLocked && (data.gateExam.canStart || gatePaper) && (
              <div id="gate-exam-card" className="rounded-2xl rounded-bl-sm border-2 border-[var(--gold)] bg-[var(--amber-soft)] p-3" aria-label="امتحان البوابة التراكمي قبل الدرس الجديد">
                <p className="text-sm font-black">📝 {data.gateExam.isUnitExam ? `امتحان وحدة «${data.gateExam.prevUnitTitle}» التراكمي — على الوحدة كلها وكل اللي قبلها` : `الامتحان التراكمي على الدروس اللي فاتت (${data.gateExam.prevCount} درس)`}</p>
                <p className="mt-0.5 text-xs font-semibold leading-relaxed text-[var(--dim)]">
                  جه وقت الامتحان: قبل شرح درس «{curPart?.title}» لازم تحل الامتحان ده وتجيب فيه ٥٠٪ على الأقل صح — {data.gateExam.questionCount} سؤال في حوالي {Math.ceil(data.gateExam.questionCount * 1.5)} دقيقة، والتصحيح تلقائي والغلطات بتروح دفتر أخطائك. لو جبت ٥٠٪ أو أكتر شرح الدرس الجديد يتفتح على طول في الحصة، ولو أقل من ٥٠٪ الدرس يفضل مقفول وتعيد الامتحان بأسئلة جديدة لحد ما تجيب ٥٠٪.
                </p>
                {data.gateExam.lastFailed && (
                  <p className="mt-1.5 rounded-xl border border-[var(--amber)] bg-[var(--surface)] px-3 py-2 text-xs font-extrabold leading-relaxed" role="status">
                    📝 آخر محاولة: {data.gateExam.score}/{data.gateExam.total} ({data.gateExam.total ? Math.round((data.gateExam.score / data.gateExam.total) * 100) : 0}٪) — أقل من ٥٠٪، فالدرس اللي عليه الدور لسه مقفول. عيد الامتحان دلوقتي بأسئلة جديدة بيبتكرها الايجنت، وكل إعادة بأسئلة مختلفة لحد ما تجيب ٥٠٪ على الأقل.
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5" aria-label="شروط فتح الدرس الجديد">
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${data.gateExam.homeworkPendingTitle ? "bg-[var(--surface)] text-[var(--amber)]" : "bg-[var(--accent-soft)] text-[var(--green)]"}`}>
                    {data.gateExam.homeworkPendingTitle ? `🔒 واجب درس «${data.gateExam.homeworkPendingTitle}» لسه ما اتسلّمش` : "✓ الواجب اتسلّم"}
                  </span>
                  {data.gateExam.unitGatePendingTitle && (
                    <span className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--amber)]">🔒 إثبات إتقان وحدة «{data.gateExam.unitGatePendingTitle}» لسه</span>
                  )}
                  <span className={`rounded-full px-2.5 py-1 text-[11px] font-extrabold ${data.gateExam.sessionOpen ? "bg-[var(--accent-soft)] text-[var(--green)]" : "bg-[var(--surface)] text-[var(--amber)]"}`}>
                    {data.gateExam.sessionOpen ? "✓ معاد الحصة جه" : `📅 الحصة يوم ${data.sessionPlan.nextDate} الساعة ٥`}
                  </span>
                  <span className="rounded-full bg-[var(--surface)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--amber)]">{data.gateExam.lastFailed ? `📝 الامتحان التراكمي لسه — آخر محاولة ${data.gateExam.score}/${data.gateExam.total} (أقل من ٥٠٪)` : "📝 الامتحان التراكمي لسه — النجاح من ٥٠٪"}</span>
                </div>
                {data.gateExam.homeworkPendingTitle && pendingHwStudioRow && (
                  <button onClick={onGoHomework} className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm" aria-label="روح للواجب وحلّه وسلّمه قبل الامتحان">
                    📝 روح للواجب وسلّمه الأول ←
                  </button>
                )}
                {!gatePaper && (
                  <button onClick={() => startGateExamMut.mutate()} disabled={!data.gateExam.canStart || startGateExamMut.isPending}
                    className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm disabled:opacity-50"
                    aria-label={data.gateExam.lastFailed ? "عيد الامتحان التراكمي بأسئلة جديدة دلوقتي" : "ابدأ الامتحان التراكمي على الدروس اللي فاتت دلوقتي"}>
                    {startGateExamMut.isPending ? "بيجهّز ورقة الامتحان…" : data.gateExam.canStart ? (data.gateExam.lastFailed ? "↻ عيد الامتحان بأسئلة جديدة" : "▶ ابدأ الامتحان التراكمي دلوقتي") : "🔒 الامتحان مقفول لحد ما الشروط اللي فوق تخلص"}
                  </button>
                )}
                {gatePaper && (
                  <div className="no-scrollbar fixed inset-0 z-50 overflow-y-auto exam-veil p-4 touch-pan-y" role="dialog" aria-label="وضع ليلة الامتحان — الامتحان التراكمي">
                    <div className="mx-auto max-w-3xl">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <span className="font-display text-lg font-extrabold">🌙 وضع ليلة الامتحان — {data.gateExam.isUnitExam ? `امتحان وحدة «${data.gateExam.prevUnitTitle}» التراكمي` : "الامتحان التراكمي على الدروس اللي فاتت"}</span>
                      <span className="ms-auto rounded-full border border-[var(--gold)] bg-[var(--amber-soft)] px-3 py-1.5 text-sm font-black text-[var(--amber)]" role="timer" aria-label="الوقت المتبقي للامتحان">
                        ⏱️ {String(Math.floor(gateLeft / 60)).padStart(2, "0")}:{String(gateLeft % 60).padStart(2, "0")}
                      </span>
                    </div>
                    <p className="mb-3 text-xs font-extrabold text-[var(--dim)]">{gatePaper.questions.length} سؤال — جاوبت {gatePaper.questions.filter((q) => gateAnswers[q.id] !== undefined).length} منهم. جاوب الكل وبعدين سلّم، والمنصة ترجع لطبيعتها بعد التسليم.</p>
                    <div className="space-y-3">
                    {gatePaper.questions.map((q, qi) => (
                      <div key={q.id} className="rounded-xl bg-[var(--surface)] p-2.5">
                        <p className="mb-1 text-[11px] font-extrabold text-[var(--dim)]">{qi + 1}. {q.unitTitle}{q.lessonTitle ? ` — ${q.lessonTitle}` : ""}</p>
                        <p className="mb-2 text-sm font-semibold">{q.prompt}</p>
                        <div className="space-y-1.5" role="group" aria-label={`اختيارات السؤال ${qi + 1} من الامتحان التراكمي`}>
                          {q.options.map((op, i) => {
                            const picked = gateAnswers[q.id] === i;
                            return (
                              <button key={i} disabled={submitGateExamMut.isPending} aria-pressed={picked}
                                aria-label={`اختيار الإجابة ${i + 1} للسؤال ${qi + 1} من الامتحان التراكمي`}
                                onClick={() => setGateAnswers((a) => ({ ...a, [q.id]: i }))}
                                className={`block w-full rounded-lg border px-3 py-2 text-start text-sm ${picked ? "border-[var(--gold)] bg-[var(--amber-soft)] font-bold" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                                {op}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                    <button onClick={() => submitGateExamMut.mutate()}
                      disabled={submitGateExamMut.isPending || gatePaper.questions.some((q) => gateAnswers[q.id] === undefined)}
                      className="btn-gold rounded-full px-5 py-2.5 text-sm disabled:opacity-50"
                      aria-label="سلّم الامتحان التراكمي — النجاح من خمسين في المية على الأقل">
                      {submitGateExamMut.isPending ? "بيصحّح الامتحان…" : "📤 سلّم الامتحان (النجاح من ٥٠٪)"}
                    </button>
                    {gatePaper.questions.some((q) => gateAnswers[q.id] === undefined) && (
                      <p className="text-[11px] font-semibold text-[var(--dim)]">جاوب كل الأسئلة — وبعدها يشتغل زرار التسليم.</p>
                    )}
                    </div>
                    </div>
                  </div>
                )}
                {gateExamError && <p className="mt-1.5 text-xs font-bold leading-relaxed text-[var(--red)]" role="alert">{gateExamError}</p>}
              </div>
            )}
            {!partBegun && !startLocked && !gateExamHere && (partLocked ? (
              <div id="lesson-lock-card" className="rounded-2xl rounded-bl-sm border-2 border-[var(--amber)] bg-[var(--amber-soft)] p-3" role="status" aria-label="درس جديد مقفول — السبب وطريق الواجب">
                <p className="text-sm font-black leading-relaxed">{partLockText}</p>
                {pendingHwStudio && (pendingHwStudioRow ? (
                  <button onClick={onGoHomework} className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm" aria-label={`روح لواجب درس ${pendingHwStudio.title} وحلّه وسلّمه`}>
                    📝 روح للواجب وسلّمه ←
                  </button>
                ) : pendingHwStudio.unit.id !== unit.id ? (
                  <button onClick={() => onSelectUnit(pendingHwStudio.unit.id)} className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm" aria-label={`ارجع لنهاية حصة درس ${pendingHwStudio.title} واضغط زرار الواجب`}>
                    📝 زرار الواجب في نهاية حصة الدرس اللي فات ←
                  </button>
                ) : null)}
              </div>
            ) : (
              <div id="lesson-start-card" className="rounded-2xl rounded-bl-sm border-2 border-[var(--gold)] bg-[var(--surface)] p-3" aria-label="ابدأ شرح درس حصة اليوم">
                <p className="text-sm font-black">📍 درس حصة النهاردة: «{curPart?.title}»</p>
                <p className="mt-0.5 text-xs font-semibold leading-relaxed text-[var(--dim)]">كل حصة درس واحد بس، والدرس متقسم جوه الشرح لجزئيات: نشرح جزئية، وبعدها أسئلة فهمها، والجزئية اللي بعدها مش هتتشرح غير لما تحل أسئلتها صح — ولو غلطت أعيد شرح الجزئية بطريقة مختلفة وسؤال جديد لحد ما تجاوب صح، وتكرار الغلط يجيبلك رابط فيديو معتمد لشرح الجزء اللي غلطت فيه. كده جزئية ورا جزئية لحد ما الدرس يخلص ويظهر واجبه.</p>
                <button onClick={() => askPart(partIdx, "ask")} disabled={ask.isPending}
                  className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm disabled:opacity-50"
                  aria-label={`ابدأ شرح درس ${curPart?.title ?? ""} الآن`}>
                  {ask.isPending ? "بيجهّز الشرح…" : `▶ ابدأ شرح درس «${curPart?.title}» الآن`}
                </button>
              </div>
            ))}

            {/* ===== دورة الفهم الكاملة — داخل محادثة الشرح نفسها =====
                After every explanation the tutor's ONE check question
                for the current part appears HERE, in the chat, and the
                tutor waits: the student answers by choice, and that
                single answer automatically drives the whole cycle —
                wrong → the same part is re-explained above in a
                completely different method + a fresh confirmation
                question; still wrong → the approved YouTube video at
                the exact minute of this part + a final confirmation
                question; correct → a clear «صح» and ONLY then the
                student's own «كمّل» button. The tutor never explains
                a new part on its own. The cycle repeats for every
                part of every lesson of the student's grade/track
                curriculum, in order, under the strict mastery lock.
                ANSWERED = GONE (Mai, 2026-12-10): the moment any of
                these questions is answered — right or wrong — it
                disappears from the screen; only the brief
                answerResult line (صح / غلط) remains, the agent
                re-teaches a miss automatically above, and the NEW
                question then appears on its own. */}
            {/* ===== «هات سؤال الفهم» — the question comes ONLY when
                the student asks for it (Mai, 2026-12-10) ===== After
                an explanation, neither the end-of-explanation quiz
                nor the cycle's confirmation question shows itself:
                this one button is the door. Pressing it reveals the
                pending question (the quiz first, then the cycle's
                confirmation question, in the same order as before);
                a correct answer passes the part and the student's
                own «كمّل الشرح» button appears — part after part,
                until the session's parts are done and the homework
                button takes its turn. */}
            {/* ===== نتيجة الإجابة باختصار (Mai, 2026-12-10) =====
                The answered question itself is gone; ONLY this
                brief result line (صح / غلط) remains where it was,
                until the next explanation or answer replaces it. */}
            {answerResult && lastAssistant && (
              <p role="status" className={`rounded-2xl rounded-bl-sm border-2 p-3 text-sm font-black leading-relaxed ${answerResult.correct ? "border-[var(--green)] bg-[var(--accent-soft)] text-[var(--green)]" : "border-[var(--red)] bg-[var(--red-soft)]"}`}>
                {answerResult.text}
              </p>
            )}
            {lastAssistant && partBegun && curSubBegun && !partPassed && !qRevealed && !ask.isPending && (endQuizActive || cycleQ) && (
              <div className="rounded-2xl rounded-bl-sm border-2 border-dashed border-[var(--gold)] bg-[var(--surface)] p-3" aria-label="سؤال الفهم جاهز — اضغط عشان ييجي وتحلّه">
                <p className="text-sm font-black">✅ شرح الجزئية {curSubIdx} من {subTotal || "…"} «{curSubDef?.title ?? curPart?.title}» خلص</p>
                <p className="mt-0.5 text-xs font-semibold leading-relaxed text-[var(--dim)]">سؤال الفهم مش هيظهر من نفسه — لما تكون جاهز اضغط الزرار وهو ييجي فورًا عشان تحلّه. ولو حليت صح، يظهر لك زرار «كمّل الشرح» للجزئية اللي بعدها على طول، وآخر جزئية بعدها يظهر واجب الدرس — كل حصة درس واحد بس متقسم جزئيات.</p>
                <button onClick={() => { setQRevealed(true); revealById(endQuizActive ? "end-quiz-card" : "cycle-check-card", "center", 120); }}
                  className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm" aria-label="هات سؤال الفهم — اعرض سؤال فهم الجزئية الحالية عشان أحلّه">
                  ❓ هات سؤال الفهم
                </button>
              </div>
            )}
            {/* ===== سؤال اختبار الفهم — في آخر كل شرح (Mai,
                2026-12-09) ===== After EVERY explanation, this ONE
                quiz question is served: it is a
                DIFFERENT question from the cycle's confirmation
                question below, with real answer buttons and instant
                checking. The student must solve it to continue —
                only then does the cycle's confirmation question
                appear. A miss re-teaches the missed point above in
                a fresh creative approach and swaps in a brand-new
                quiz question here. The card renders only after the
                student's «هات سؤال الفهم» press — EXCEPT after a
                miss, when the new question appears on its own right
                after the automatic re-teach; and once answered
                (right or wrong) the question disappears, leaving
                only the brief result line. */}
            {lastAssistant && partBegun && curSubBegun && endQuizActive && endQ && qRevealed && (endPick === null || endQuizMut.isPending) && (
              <div id="end-quiz-card" className="rounded-2xl rounded-bl-sm border-2 border-[var(--gold)] bg-[var(--surface)] p-3" aria-label="سؤال اختبار الفهم بعد الشرح — حلّه عشان تكمّل">
                <p className="mb-1 text-xs font-extrabold text-[var(--gold)]">
                  🧪 سؤال اختبار الفهم — آخر الشرح، قبل ما نكمّل · الجزئية {curSubIdx} «{curSubDef?.title ?? curPart?.title}»
                </p>
                {endPick === null ? (
                  <>
                    <p className="mb-2 text-[11px] font-semibold leading-relaxed text-[var(--dim)]">ده سؤال الاختبار بتاع الشرح اللي فات — مختلف عن سؤال تأكيد الفهم بتاع دورة الجزئية. حلّه صح عشان تكمّل، ولو غلطت الايجنت هيركّز معاك على نقطة غلطتك بأسلوب جديد ويدّيك سؤال اختبار جديد. أول ما تجاوب — صح أو غلط — السؤال بيختفي وتظهر النتيجة باختصار بس.</p>
                    {cycleVideoUrl && compWrongs >= 3 && (
                      <div className="mb-2 rounded-xl bg-[var(--surface2)] p-2.5">
                        <p className="text-xs font-bold leading-relaxed">🎬 غلطت {compWrongs} مرات في أسئلة فهم الجزئية دي — {cycleVideoIsChannel ? "ده رابط قناة المنصة على يوتيوب، شوف فيها فيديو الدرس ده" : `ده رابط فيديو «${approvedVideo?.title ?? cycleVideo?.title ?? ""}» من قناة اليوتيوب، وهو فيديو درس الجزئية اللي غلطت فيها على نفس سنتك ومسارك، وبيفتح من بدايته`}. شوفه وبعدين ارجع جاوب:</p>
                        <a href={cycleVideoUrl} target="_blank" rel="noreferrer" className="btn-gold mt-1.5 inline-block rounded-full px-4 py-1.5 text-xs">
                          {cycleVideoIsChannel ? "▶ افتح قناة المنصة على يوتيوب" : "▶ شاهد فيديو الجزئية على قناة اليوتيوب من بدايته"}
                        </a>
                      </div>
                    )}
                    <p className="mb-2 text-sm font-semibold">{endQ.prompt}</p>
                    <div className="space-y-1.5">
                      {endQ.options.map((op, i) => (
                        <button key={i} disabled={endQuizMut.isPending} onClick={() => { setEndPick(i); endQuizMut.mutate({ questionId: endQ.id, chosenIndex: i }); }}
                          className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-start text-sm">
                          {op}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="mt-1 text-xs font-bold text-[var(--sky)]" role="status">بيتحقق من إجابتك…</p>
                )}
              </div>
            )}
            {lastAssistant && partBegun && curSubBegun && cycleQ && !partPassed && !endQuizActive && qRevealed && (cyclePick === null || partCheck.isPending) && (
              <div id="cycle-check-card" className="rounded-2xl rounded-bl-sm border-2 border-dashed border-[var(--amber)] bg-[var(--amber-soft)] p-3" aria-label="سؤال فهم الجزئية الحالية — جاوب هنا في المحادثة">
                <p className="mb-1 text-xs font-extrabold text-[var(--amber)]">
                  ❓ سؤال فهم قبل ما نكمّل — الجزئية {curSubIdx} «{curSubDef?.title ?? curPart?.title}»
                  {cycleStage === "reexplain" && " · سؤال تأكيد جديد — مختلف تمامًا عن اللي غلطت فيه، بعد ما الايجنت ركّز معاك على نقطة غلطتك"}
                  {cycleStage === "video" && " · سؤال تأكيد أخير بعد الفيديو"}
                </p>
                {cyclePick === null ? (
                  <>
                    {cycleVideoUrl && compWrongs >= 3 && (
                      <div className="mb-2 rounded-xl bg-[var(--surface)] p-2.5">
                        <p className="text-xs font-bold leading-relaxed">🎬 {cycleVideoIsChannel ? "الايجنت بعتك لرابط قناة المنصة على يوتيوب — شوف فيها فيديو الدرس ده" : `الايجنت بعتك لرابط فيديو «${approvedVideo?.title ?? cycleVideo?.title ?? ""}» اللي بيشرح درس الجزئية ${curSubIdx} «${curSubDef?.title ?? curPart?.title}» على نفس سنتك ومسارك`}: شوفه من بدايته، وبعدين ارجع جاوب سؤال التأكيد الأخير:</p>
                        <a href={cycleVideoUrl} target="_blank" rel="noreferrer" className="btn-gold mt-1.5 inline-block rounded-full px-4 py-1.5 text-xs">
                          {cycleVideoIsChannel ? "▶ افتح قناة المنصة على يوتيوب" : "▶ شاهد فيديو الجزئية من بدايته"}
                        </a>
                      </div>
                    )}
                    <p className="mb-2 text-sm font-semibold">{cycleQ.prompt}</p>
                    <div className="space-y-1.5">
                      {cycleQ.options.map((op, i) => (
                        <button key={i} disabled={partCheck.isPending} onClick={() => { setCyclePick(i); partCheck.mutate({ questionId: cycleQ.id, chosenIndex: i }); }}
                          className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-start text-sm">
                          {op}
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p className="mt-1 text-xs font-bold text-[var(--sky)]" role="status">بيتحقق من إجابتك…</p>
                )}
              </div>
            )}
            {/* جزئية خلصت — «كمّل الشرح» للجزئية اللي بعدها يظهر
                لوحده تلقائيًا (Mai, 2026-12-12): the correct answer
                that closes a جزئية makes this card land at once —
                no refresh — and the student's own press explains
                the next جزئية, then its comprehension questions,
                until the lesson ends and the homework button
                takes its turn. */}
            {lastAssistant && partBegun && !partPassed && lessonPlan && passedSubs.length > 0 && passedSubs.length < subTotal && !curSubBegun && (
              <div id="sub-continue-card" className="rounded-2xl rounded-bl-sm border-2 border-[var(--green)] bg-[var(--accent-soft)] p-3" aria-label="خلّصت جزئية — كمّل الشرح للجزئية اللي بعدها">
                <p className="text-sm font-black text-[var(--green)]">🎉 صح! خلّصت الجزئية {passedSubs.length} من {subTotal} من درس «{curPart?.title}» ✓</p>
                <p className="mt-0.5 text-xs font-semibold text-[var(--dim)]">الجزئية اللي بعدها «{nextSubDef?.title ?? curSubDef?.title}» مش هتتشرح غير بزرارك — اضغط «كمّل الشرح» والشرح يكمّل على طول، وبعده أسئلة فهم الجزئية الجديدة.</p>
                <button onClick={() => askPart(partIdx, "ask")} disabled={ask.isPending || startLocked}
                  className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm disabled:opacity-50"
                  aria-label={`كمّل الشرح — الجزئية اللي بعدها: ${nextSubDef?.title ?? curSubDef?.title ?? ""}`}>
                  {ask.isPending ? "بيجهّز الشرح…" : `كمّل الشرح: ${nextSubDef?.title ?? curSubDef?.title} ←`}
                </button>
              </div>
            )}
            {/* Part understood: a clear «صح» + the student's OWN
                continue button — the only way forward. The tutor
                waits; nothing new is explained until he presses it. */}
            {lastAssistant && partPassed && (
              <div className="rounded-2xl rounded-bl-sm border-2 border-[var(--green)] bg-[var(--accent-soft)] p-3" aria-label="الجزئية مفهومة — كمّل بنفسك">
                <p className="text-sm font-black text-[var(--green)]">🎉 صح! فهمت درس «{curPart?.title}» وخلّصت كل جزئياته ✓</p>
                <p className="mt-0.5 text-xs font-semibold text-[var(--dim)]">كل حصة درس واحد بس — الدرس اللي بعده بيفتح بعد تسليم واجب الدرس ده، وحل الامتحان التراكمي على الدروس اللي فاتت في بداية الحصة الجاية وجايب فيه ٥٠٪ على الأقل صح.</p>
                {!curHwDone && curHomework && (
                  <p className="mt-1.5 text-xs font-bold leading-relaxed">📝 واجب الدرس لسه عليك في قسم «واجبات» — الدرس اللي بعده مش هيتفتح غير لما الواجب يتحل ويتسلّم وييجي معاد حصته.</p>
                )}
                {/* The session-complete message + homework button
                    live in their OWN standalone block right below
                    (Mai, 2026-12-10): they appear AUTOMATICALLY the
                    moment every part's comprehension question is
                    answered correctly — they are no longer nested
                    inside this per-part card, where they could be
                    missed entirely. */}
                {nextPart && nextPartOpen ? (
                  <button onClick={goNextPart} disabled={ask.isPending || startLocked} className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm" aria-label={"كمّل الشرح — الدرس اللي بعده: " + nextPart.title}>
                    كمّل الشرح: {nextPart.title} ←
                  </button>
                ) : nextPart ? (
                  <p className="mt-1.5 text-xs font-bold leading-relaxed">{nextPartLock}</p>
                ) : nextUnit && nextUnitUnlocked && pendingBeforeNextUnit ? (
                  <p className="mt-1.5 text-xs font-bold">🔒 الدرس اللي بعده «{nextUnit.lessons[0]?.title ?? nextUnit.title}» مش هيتفتح غير لما تحل وتسلّم واجب درس «{pendingBeforeNextUnit.title}» — زرار الواجب ظاهر تحت 👇 في وقته الصح، وبعده ييجي معاد الحصة الجاية يوم {data.sessionPlan.nextDate}.</p>
                ) : nextUnit && nextUnitUnlocked && nextUnitSessionOpen ? (
                  <button onClick={() => onSelectUnit(nextUnit.id)} className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm" aria-label={`روح للدرس اللي بعده: ${nextUnit.title}`}>
                    روح للدرس اللي بعده: {nextUnit.title} ←
                  </button>
                ) : nextUnit && nextUnitUnlocked ? (
                  <p className="mt-1.5 text-xs font-bold">📅 خلّصت درس حصة النهاردة ✓ — الدرس اللي بعده «{nextUnit.lessons[0]?.title ?? nextUnit.title}» معاده لسه مجاش: ميعاده الحصة الجاية يوم {data.sessionPlan.nextDate}، حتى لو خلّصت بدري مفيش درس جديد قبل ميعاده.</p>
                ) : nextUnit ? (
                  <>
                    <p className="mt-1.5 text-xs font-bold">✓ خلّصت جزئيات الدرس ده — الدرس اللي بعده «{nextUnit.title}» بيفتح بمسارين: بوابة الإتقان هنا في المحادثة (إجابتان صحيحتان مستقلتان)، أو اجتياز «امتحان الجزئية» للدرس ده بنسبة ٧٠٪ فأكثر من تبويب الامتحانات.</p>
                    {gateAvailable && (
                      <button onClick={() => jumpToId("gate-check-card")} className="btn-gold mt-2 rounded-full px-4 py-2 text-xs" aria-label="انزل لبوابة الإتقان هنا في محادثة الشرح — إجابتان صحيحتان مستقلتان">
                        🚪 كمّل بوابة الإتقان هنا في المحادثة ↓
                      </button>
                    )}
                  </>
                ) : (
                  <p className="mt-1.5 text-xs font-bold">🎉 دي آخر جزئية في آخر درس متاح في منهجك — أحسنت!</p>
                )}
              </div>
            )}

            {/* ===== اكتمال الحصة — يظهر لوحده تلقائيًا (Mai,
                2026-12-10) ===== The moment EVERY part of today's
                session is explained AND every comprehension
                question is answered correctly, THIS block appears
                on its own — the message first, then the homework
                button — with no press and no extra step from the
                student. It stands on its own (not nested inside
                the per-part «صح» card): its only condition is
                allPartsPassed, recomputed from the server's
                part_checks on every bootstrap refresh, so the
                correct answer that closes the last part makes it
                land immediately. The homework button is the ONLY
                door to the homework: pressing it creates THE one
                homework of this lesson (Agent-invented questions)
                and opens the homework box on it. */}
            {pendingHwLessons.length > 0 && (
              <div id="session-complete-card" className="rounded-2xl rounded-bl-sm border-2 border-[var(--gold)] bg-[var(--amber-soft)] p-3" role="status" aria-label="اكتمل شرح حصة اليوم — جه وقت الواجب">
                <p className="text-sm font-black">🎉 اكتمل شرح حصة اليوم</p>
                <p className="mt-0.5 text-xs font-semibold leading-relaxed text-[var(--dim)]">كل حصة درس واحد بس، وواجبه بعد كل درس — اضغط زرار الواجب، حلّه وسلّمه، والدرس اللي بعده يفتح في الحصة الجاية يوم {data.sessionPlan.nextDate}.</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {pendingHwLessons.map((x) => (
                    <button key={x.lessonIdx} onClick={() => goHomeworkNow(x.lessonIdx)} disabled={requestHw.isPending}
                      className="btn-gold rounded-full px-5 py-2.5 text-sm disabled:opacity-50"
                      aria-label={`واجب درس ${x.title} — الايجنت هيجهّزه من عنده ويظهر في مربع الواجبات`}>
                      {requestHw.isPending ? "الايجنت بيجهّز الواجب…" : `📝 واجب درس «${x.title}» ←`}
                    </button>
                  ))}
                </div>
                {hwReqError && <p className="mt-1.5 text-xs font-bold leading-relaxed text-[var(--red)]" role="alert">{hwReqError}</p>}
              </div>
            )}

            {/* Phase 4 (cumulative question) and the session-
                complete note live INSIDE the chat now (Mai,
                2026-12-10): they used to sit in the separate
                «سؤال فهم سريع» card below the chat — that card
                is removed for good, so every question on this
                page appears only inside the conversation, after
                the explanation it belongs to. Same conditions,
                same compCheck recording as before. */}
            {/* Phase 4 — cumulative question from older lessons. It
                shows ONLY until it is answered (Mai, 2026-12-10): a
                solved question never stays on the page — after the
                pick, only the one-line result below remains. */}
            {phase3Done && cumQ && cumPick === null && (
              <div className="rounded-xl border-2 border-dashed border-[var(--border)] bg-[var(--surface2)] p-3">
                <p className="mb-1 text-xs font-extrabold text-[var(--dim)]">4️⃣ تقييم تراكمي — سؤال من درس أقدم «{olderUnits[0]?.title}»</p>
                <p className="mb-2 text-sm font-semibold">{cumQ.prompt}</p>
                <div className="space-y-1.5">
                  {cumQ.options.map((op, i) => (
                    <button key={i} disabled={cumPick !== null} onClick={() => { setCumPick(i); compCheck.mutate({ unitId: cumQ.unitId, questionId: cumQ.id, chosenIndex: i, context: "cumulative" }); }}
                      className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-start text-sm">
                      {op}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {phase3Done && cumQ && cumResult && (
              <p className="rounded-xl bg-[var(--accent-soft)] p-3 text-xs font-bold leading-relaxed" role="status">
                {cumResult.correct
                  ? "🎉 ممتاز — ذاكرتك التراكمية قوية +5 XP"
                  : `الإجابة الصحيحة كانت: ${cumQ.options[cumResult.correctIndex] ?? ""} — 📕 سجّلتها في دفتر أخطائك وهراجعها معاك بكرة.`}
              </p>
            )}
            {/* ===== بوابة الإتقان — جوه محادثة الشرح نفسها =====
                The unlock path, restored INSIDE the chat (Mai,
                2026-12-10): this step appears ONLY here, at the end
                of the conversation, after every part of the unit was
                explained and its end-of-explanation comprehension
                question solved — never before an explanation and
                never as a card on the lesson page (the old page
                cards stay removed for good). The rule: TWO
                independent correct
                answers open the next lesson (the reverse summary
                is abolished, Mai 2026-12-10), checked server-side by
                passGate; a helped answer is «صحيحة بمساعدة» and
                never unlocks; a miss keeps the lock, files the
                mistake, points at the approved video at the exact
                minute, and the retry below serves brand-new
                alternative questions. The partial exam at 70%+
                remains the second path to the same gate pass. */}
            {(gateAvailable || gateDone) && (
              <div id="gate-check-card" className="rounded-2xl rounded-bl-sm border-2 border-[var(--gold)] bg-[var(--surface)] p-3" aria-label="بوابة الإتقان داخل محادثة الشرح — إجابتان صحيحتان مستقلتان لفتح الدرس التالي">
                {gateDone ? (
                  <>
                    <p className="text-sm font-black text-[var(--green)]">🎉 أحسنت! إجابتان صحيحتان مستقلتان — بوابة الإتقان اتفتحت والدرس اللي بعده بقى متاحًا (بشرط خطة الحصة والواجب زي ما هما).</p>
                    <p className="mt-1 text-xs font-bold leading-relaxed text-[var(--dim)]">زرار «روح للدرس اللي بعده» ظاهر في كارت الجزئية المفهومة فوق، وخريطة التعلم اتفتح فيها الدرس التالي.</p>
                  </>
                ) : (
                  <>
                    <p className="mb-1 text-xs font-extrabold text-[var(--gold)]">
                      🚪 بوابة الإتقان — الخطوة الأخيرة هنا في المحادثة قبل الدرس اللي بعده «{nextUnit?.title}»
                    </p>
                    <p className="mb-2 text-[11px] font-semibold leading-relaxed text-[var(--dim)]">خلّصت شرح كل جزئيات الدرس وحلّيت أسئلة فهمها — فاضل إثبات الإتقان: جاوب السؤالين دول لوحدك (استقلال كامل)، والدرس اللي بعده يتفتح فورًا. ده مسار من مسارين لفتح الدرس اللي بعده — المسار التاني: «امتحان الجزئية» للدرس ده بنسبة ٧٠٪ فأكثر من تبويب الامتحانات.</p>
                    {gateResult && !gateResult.passed && (
                      <div className="mb-2 rounded-xl bg-[var(--amber-soft)] p-2.5" role="status">
                        <p className="text-xs font-bold leading-relaxed text-[var(--amber)]">{gateResult.message}</p>
                        {gateResult.videoUrl && (
                          <a href={gateResult.videoUrl} target="_blank" rel="noreferrer" className="btn-gold mt-1.5 inline-block rounded-full px-4 py-1.5 text-xs">
                            ▶ شاهد شرح الجزئية في الفيديو المعتمد عند الدقيقة المحددة{gateResult.videoTitle ? ` — ${gateResult.videoTitle}` : ""}
                          </a>
                        )}
                        {gateResult.rescue && (
                          <div className="mt-2 rounded-xl bg-[var(--surface)] p-2.5">
                            <p className="text-xs font-extrabold">🛟 بطاقة إنقاذ — ملخص الدرس في سطرين:</p>
                            {gateResult.rescue.summaryLines.map((l, i) => (
                              <p key={i} className="mt-0.5 text-xs font-semibold leading-relaxed">{i + 1}. {l}</p>
                            ))}
                            <p className="mt-1 text-[11px] font-semibold leading-relaxed text-[var(--dim)]">{gateResult.rescue.note}</p>
                          </div>
                        )}
                        <p className="mt-1.5 text-[11px] font-extrabold">🔁 دي أسئلة بديلة جديدة تمامًا — جرّب تاني:</p>
                      </div>
                    )}
                    {gateQs.map((q, qi) => (
                      <div key={q.id} className="mb-2.5">
                        <p className="mb-1 text-[11px] font-extrabold text-[var(--gold)]">{qi === 0 ? "1️⃣ السؤال الأول — إجابة مستقلة:" : "2️⃣ السؤال الثاني — إجابة مستقلة:"}</p>
                        <p className="mb-2 text-sm font-semibold">{q.prompt}</p>
                        <div className="space-y-1.5">
                          {q.options.map((op, i) => {
                            const picked = gatePicks[qi] === i;
                            return (
                              <button key={i} disabled={gateMut.isPending} onClick={() => setGatePicks((p) => { const n = [...p]; n[qi] = i; return n; })}
                                aria-pressed={picked} aria-label={`اختيار الإجابة ${i + 1} للسؤال ${qi + 1} من بوابة الإتقان`}
                                className={`block w-full rounded-lg border px-3 py-2 text-start text-sm ${picked ? "border-[var(--gold)] bg-[var(--amber-soft)] font-bold" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                                {op}
                              </button>
                            );
                          })}
                        </div>
                        <button onClick={() => setGateHelp((h) => { const n = [...h]; n[qi] = !n[qi]; return n; })} aria-pressed={gateHelp[qi] ?? false}
                          className="mt-1.5 text-[11px] font-bold text-[var(--amber)] underline">
                          💡 أحتاج مساعدة في هذا السؤال (تُسجَّل الإجابة «صحيحة بمساعدة» ولا تفتح البوابة لوحدها)
                        </button>
                        {gateHelp[qi] && (
                          <p className="mt-1 rounded-lg bg-[var(--surface2)] px-2.5 py-2 text-[11px] font-semibold leading-relaxed">تلميح من الكتاب: {q.explanation}</p>
                        )}
                      </div>
                    ))}
                    <button onClick={() => { setGateError(""); gateMut.mutate(); }} disabled={!gateCanSubmit || gateMut.isPending}
                      className="btn-gold mt-2 rounded-full px-5 py-2.5 text-sm disabled:opacity-50" aria-label="تحقق من بوابة الإتقان — إجابتان صحيحتان مستقلتان لفتح الدرس التالي">
                      {gateMut.isPending ? "بيتحقق من البوابة…" : "🚪 تحقّق وافتح الدرس اللي بعده"}
                    </button>
                    {!gateCanSubmit && (
                      <p className="mt-1.5 text-[11px] font-semibold text-[var(--dim)]">اختر إجابة للسؤالين — وبعدها يشتغل زرار التحقق.</p>
                    )}
                    {gateError && <p className="mt-1.5 text-xs font-bold leading-relaxed text-[var(--red)]" role="alert">{gateError}</p>}
                  </>
                )}
              </div>
            )}

            {/* No methods copy at the end of the chat anymore
                (Mai, 2026-12-10): the methods live ONCE, at the top
                of the lesson page under the tools strip. «اشرح لي
                بطريقة تانية» and «لم أفهم» stay in the ask bar
                below — they are actions, not a methods grid. */}

            <div ref={chatEndRef} />
          </div>

          {/* Ask bar — the footer of Card 1 (الشرح): free question
              and «اسأل من صورة» (the mic-input button was removed
              for good at Mai's request, 2026-12-11; the placeholder
              is just «اسأل»). The old
              smart-actions bar stays removed (Mai, 2026-12-09); the
              explanation methods live ONCE at the top of the page,
              directly under the «أدوات الدرس» strip (Mai, 2026-12-10). */}
          <div className="border-t border-[var(--border)] p-3">
            {imgUrl && (
              <div className="mb-2 flex items-start gap-2">
                <img src={imgUrl} alt="معاينة صورة التمرين المرفوعة" className="h-20 w-20 rounded-lg border border-[var(--border)] object-cover" />
                <div className="flex-1">
                  <label htmlFor="img-note" className="mb-1 block text-xs font-bold text-[var(--dim)]">اكتب رقم التمرين أو سؤالك عنه (اختياري)</label>
                  <input id="img-note" {...FIELDS.askFromImage.note} value={imgNote} onChange={(e) => setImgNote(e.target.value)} placeholder="مثال: حل التمرين رقم 3"
                    className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" />
                </div>
                <button onClick={() => askImg.mutate()} disabled={askImg.isPending || startLocked} className="rounded-full bg-[var(--amber)] px-3 py-2 text-xs font-extrabold text-white">
                  {askImg.isPending ? "بيحلّل…" : "حلّه خطوة بخطوة"}
                </button>
              </div>
            )}
            <div className="flex items-end gap-2">
              <label className="flex cursor-pointer items-center gap-1 rounded-full border border-[var(--amber)] px-3 py-2 text-xs font-extrabold text-[var(--amber)]">
                📷 اسأل من صورة
                <input type="file" accept="image/*" className="sr-only" aria-label="رفع صورة تمرين من الكتاب"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) { setImgFile(f); setImgUrl(URL.createObjectURL(f)); }
                  }} />
              </label>
              <label htmlFor="chat-q" className="sr-only">اكتب سؤالك للمدرّس الذكي</label>
              <textarea id="chat-q" {...FIELDS.askTutor.question} value={question} rows={1} placeholder="اسأل"
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); if (startLocked) { setQError(startLockMsg); return; } if (partLocked) { setQError(partLockText); return; } if (!question.trim()) { setQError("اكتب سؤالك أولًا"); return; } setQError(""); ask.mutate({ q: question.trim(), lessonIdx: partIdx + 1 }); } }}
                className="flex-1 resize-none rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" />
              <button onClick={() => { if (startLocked) { setQError(startLockMsg); return; } if (partLocked) { setQError(partLockText); return; } if (!question.trim()) { setQError("اكتب سؤالك أولًا"); return; } setQError(""); ask.mutate({ q: question.trim(), lessonIdx: partIdx + 1 }); }}
                disabled={ask.isPending || startLocked} className="btn-gold rounded-full px-4 py-2 text-sm">
                {ask.isPending ? "…" : "اشرح لي"}
              </button>
            </div>
            {/* The two restored quick buttons (Mai's decision):
                «اشرح لي بطريقة تانية» re-explains THIS part in a
                genuinely different method (style, example and order
                all change server-side — never a repeat), and «لم
                أفهم» restarts the part from zero in the simplest
                style (micro-steps / plain dialect, never a table). */}
            {lastAssistant && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button onClick={() => askPart(partIdx, "another")} disabled={ask.isPending || startLocked}
                  className="rounded-full border border-[var(--gold)] px-3.5 py-2 text-xs font-extrabold text-[var(--gold)]">
                  🔀 اشرح لي بطريقة تانية
                </button>
                <button onClick={() => askPart(partIdx, "not-understood")} disabled={ask.isPending || startLocked}
                  className="rounded-full border border-[var(--border)] bg-[var(--surface2)] px-3.5 py-2 text-xs font-extrabold text-[var(--dim)]">
                  😕 لم أفهم — من الأول بأبسط أسلوب
                </button>
              </div>
            )}
            {qError && (qError.startsWith("📅") || qError.startsWith("🔒") || qError.startsWith("📋") || qError.startsWith("🌱") ? (
              <p className="mt-2 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-bold leading-relaxed" role="status">{qError}</p>
            ) : (
              <p className="mt-1.5 text-xs font-semibold text-[var(--red)]">{qError}</p>
            ))}
          </div>
        </section>

        {/* The student's notebook is NOT here anymore: it FLOATS
            over the lesson page (rendered at the end of the Studio)
            so it stays in front of the student while the explanation
            runs — he never scrolls down or up to fetch it. */}

        {/* No separate methods card down here anymore (Mai,
            2026-12-10): the methods grid exists ONCE, at the top of
            the lesson page directly under the «أدوات الدرس» strip —
            every method lives and works there exactly as before
            (askMethod); «استمع للشرح» lives only in the chat, one
            button per message (Mai, 2026-12-11). */}

        {/* NO separate «سؤال فهم سريع» card and NO «بوابة الإتقان»
            PAGE card on this page (Mai, 2026-12-10 — the cards
            were removed completely at her explicit demand, do not
            re-add them as page cards): comprehension questions are
            generated ONLY inside the explanation chat above, at
            the end of each part's explanation — never before the
            part is explained — and a part whose question was
            already solved shows no card or question anywhere on
            this page. The Mastery Gate UNLOCK PATH itself is
            restored (Mai, 2026-12-10, later the same day) exactly
            where she ordered it: INSIDE the chat above, after the
            parts' comprehension questions — two independent
            correct answers only (the reverse summary was
            abolished platform-wide later that day), checked by the
            server's passGate engine — in parallel with the second
            path, the partial exam at 70%+ (recorded on the server
            as the same gate pass). The strict mastery lock, the
            session plan and every other workflow are exactly as
            they were. */}

        {/* ===== Printable lesson memo — appears AUTOMATICALLY when
            the lesson is finished (all its parts understood + its
            questions answered, or the unit mastered / gate passed):
            the whole lesson in one clean print-ready page from the
            book, with a clear download button. ===== */}
        {partPassed && (
          <section aria-label="مذكرة درس الحصة الموحّدة" className="rounded-[var(--radius)] border-2 border-[var(--gold)] bg-[var(--amber-soft)] p-4">
            <h3 className="font-display text-base font-black">🎉 خلّصت درس حصة النهاردة «{curPart?.title}» — مذكّرة الدرس جاهزة</h3>
            <p className="mt-1 text-xs font-bold leading-relaxed text-[var(--dim)]">مذكرة واحدة موحّدة لدرس الحصة ده لكل طلاب سنتك ومسارك: شرح كامل + أسئلة محلولة بإجاباتها وتعليلها — مش مذكرة وحدة كاملة ومش أسماء دروس ونقاط بس. نزّلها PDF من هنا، وهي بتتبعت لوحدها على تيليجرامك المرتبط بعد انتهاء الحصة.</p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <MemoDownloadButton unitId={unit.id} lessonIdx={partIdx + 1} label="⬇ تحميل مذكرة درس الحصة PDF" className="btn-gold rounded-full px-5 py-2.5 text-sm" ariaLabel="حمّل مذكرة درس الحصة PDF — شرح كامل وأسئلة محلولة" />
              <LessonSummaryButton data={data} unit={unit} lessonIdx={partIdx + 1} />
            </div>
          </section>
        )}

        {/* ===== Bottom navigation: ONE clear back button and ONE
            clear next button (next part, else the next unlocked
            lesson) — same askPart / onSelectUnit calls as before. ===== */}
        <nav className="flex flex-wrap items-center gap-2" aria-label="التنقل بين الدروس">
          <button onClick={onBack} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-extrabold text-[var(--dim)]" aria-label="رجوع إلى خريطة التعلم">
            → رجوع لخريطة التعلم
          </button>
          {partIdx > 0 && (
            <button onClick={() => { const p = partIdx - 1; manualReviewRef.current = true; setPartIdx(p); askPart(p, "ask"); }} disabled={ask.isPending || startLocked}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-bold text-[var(--dim)]">
              → الدرس السابق
            </button>
          )}
          {!canAdvance ? (
            <span className="ms-auto rounded-full bg-[var(--surface2)] px-4 py-2.5 text-xs font-bold text-[var(--dim)]">🔒 كمّل جزئيات درس الحصة دي: اشرح جزئية وحل أسئلة فهمها صح، وبعدها «كمّل الشرح» للجزئية اللي بعدها — وآخر جزئية بعدها يظهر واجب الدرس على طول</span>
          ) : nextPart && nextPartOpen ? (
            <button onClick={goNextPart} disabled={ask.isPending || startLocked} className="btn-gold ms-auto rounded-full px-5 py-2.5 text-sm" aria-label={"كمّل الشرح — الدرس اللي بعده: " + nextPart.title}>
              كمّل الشرح: {nextPart.title} ←
            </button>
          ) : nextPart ? (
            <span className="ms-auto rounded-full bg-[var(--surface2)] px-4 py-2.5 text-xs font-bold text-[var(--dim)]">{nextPartLock}</span>
          ) : nextUnit && nextUnitUnlocked && pendingBeforeNextUnit ? (
            <button onClick={() => pendingBeforeNextUnit.unit.id === unit.id ? goHomeworkNow(pendingBeforeNextUnit.lessonIdx) : onSelectUnit(pendingBeforeNextUnit.unit.id)} disabled={requestHw.isPending} className="btn-gold ms-auto rounded-full px-5 py-2.5 text-sm disabled:opacity-50" aria-label="روح لواجب الدرس اللي فات — الدرس اللي بعده مقفول لحد ما الواجب يتحل ويتسلّم">
              {requestHw.isPending ? "الايجنت بيجهّز الواجب…" : "📝 واجب الدرس اللي فات أولًا — الدرس اللي بعده مقفول لحد ما يتحل ويتسلّم ←"}
            </button>
          ) : nextUnit && nextUnitUnlocked && nextUnitSessionOpen ? (
            <button onClick={() => onSelectUnit(nextUnit.id)} className="btn-gold ms-auto rounded-full px-5 py-2.5 text-sm" aria-label={`روح للدرس اللي بعده: ${nextUnit.title}`}>
              روح للدرس اللي بعده: {nextUnit.title} ←
            </button>
          ) : nextUnit && nextUnitUnlocked ? (
            <span className="ms-auto rounded-full bg-[var(--surface2)] px-4 py-2.5 text-xs font-bold text-[var(--dim)]">📅 الدرس اللي بعده معاده لسه مجاش — ميعاده الحصة الجاية يوم {data.sessionPlan.nextDate}، وخطة الحصة مقفولة على درس النهاردة</span>
          ) : nextUnit ? (
            <span className="ms-auto rounded-full bg-[var(--surface2)] px-4 py-2.5 text-xs font-bold text-[var(--dim)]">🔒 الدرس التالي مقفول — اجتز بوابة إتقان الدرس ده الأول</span>
          ) : (
            <span className="ms-auto rounded-full bg-[var(--accent-soft)] px-4 py-2.5 text-xs font-bold">🎉 ده آخر درس متاح في منهجك</span>
          )}
        </nav>
        </div>

        {/* ===== The work board — behind ONE toggle bar (Mai,
            2026-12-09) ===== مشغل الشرح المرئي · مرجع الكتاب ·
            مختبر 3D · محرر الأكواد · معمل الأنظمة العددية ·
            بطاقات الحفظ: all still here and fully working,
            but they no longer sit beside the explanation — the board
            opens only when the student presses this bar (the tools
            strip and the innovative-sections buttons open it too,
            steered to the right tab). */}
        <div className="scroll-mt-24">
          <button onClick={() => { const next = !wsOpen; setWsOpen(next); if (next) revealById("lesson-workspace", "start", 160); }} aria-expanded={wsOpen} aria-controls="workspace-panel"
            className="flex w-full flex-wrap items-center gap-2 rounded-[var(--radius)] border-2 border-dashed border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-start">
            <span className="text-sm font-black">🧰 لوح العمل وأدوات الدرس</span>
            <span className="text-[11px] font-bold leading-relaxed text-[var(--dim)]">🎙️ بودكاست المراجعة الصوتية · 🖥️ محاكاة حية · 🧊 المعمل ثلاثي الأبعاد · 🔬 مختبر 3D التفاعلي{isCodeUnit(unit) ? " · 💻 محرر الأكواد" : ""} · 🔢 معمل الأنظمة العددية · 🃏 بطاقات الحفظ</span>
            <span className="ms-auto rounded-full bg-[var(--surface2)] px-3 py-1.5 text-xs font-extrabold text-[var(--gold)]">{wsOpen ? "إخفاء ▲" : "إظهار ▼"}</span>
          </button>
          {wsOpen && (
            <div id="workspace-panel" className="mt-3">
              <Workspace unit={unit} data={data} lang={lang} lessonIdx={partIdx} focusTab={wsJump.n >= (focus?.n ?? 0) ? wsJump.tab : focus?.ws} focusNonce={Math.max(wsJump.n, focus?.n ?? 0)} />
            </div>
          )}
        </div>
      </div>

      {/* ===== The FLOATING, DRAGGABLE student notebook (Mai,
          2026-12-09) ===== The notebook floats at the explanation
          itself — in front of the student while the explanation
          runs, with no scrolling down or up to fetch it. It is
          HIDDEN until he presses «كراسة الطالب» in the «أدوات
          الدرس» strip at the top of the page (there is deliberately
          no other opener). Once open, he drags it by its gold
          handle anywhere inside the interface (mouse or touch);
          where he leaves it is saved on this device and restored
          when he opens the lesson again. Same notebook, same
          saving, same agent reading — only its place changed. */}
      {nbOpen && (
        <div id="floating-notebook" ref={nbPanelRef}
          className={`fixed z-50 flex max-h-[78vh] w-[min(92vw,400px)] flex-col overflow-hidden rounded-[var(--radius)] shadow-2xl ${nbPos ? "" : "bottom-safe-offset-4 start-4"}`}
          style={nbPos ? { left: nbPos.x, top: nbPos.y } : undefined}
          role="dialog" aria-label="كراسة الطالب العائمة — قدامك عند الشرح، واسحبها من المقبض الذهبي لتحريكها">
          <div
            onPointerDown={nbDragStart} onPointerMove={nbDragMove} onPointerUp={nbDragEnd} onPointerCancel={nbDragEnd}
            className="flex cursor-grab touch-none select-none items-center gap-2 border-b border-black/25 bg-[var(--gold)] px-3 py-2 text-[#231a04] active:cursor-grabbing"
            role="button" tabIndex={0} aria-label="مقبض تحريك كراسة الطالب — اسحب بالماوس أو اللمس لتحريك الكراسة داخل الواجهة"
            title="اسحب من هنا لتحريك الكراسة">
            <span aria-hidden className="text-base leading-none">⠿</span>
            <span className="text-xs font-black">📓 كراسة الطالب — اسحب من هنا وحرّكها براحتك</span>
            <button type="button" onClick={() => setNbOpen(false)} onPointerDown={(e) => e.stopPropagation()}
              className="ms-auto flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-black/20 text-sm font-black text-white"
              aria-label="اقفل كراسة الطالب">
              ✕
            </button>
          </div>
          <div className="no-scrollbar min-h-0 flex-1 overflow-y-auto touch-pan-y">
            <StudentNotebook key={`${unit.id}:${partIdx}`} data={data} unitId={unit.id} lessonIdx={partIdx + 1} lessonTitle={curPart?.title ?? unit.title} />
          </div>
        </div>
      )}
    </div>
  );
}

/* Lesson quiz — opens only when the lesson's bank meets the completeness
   minimum (10 MCQ / 3 TF / 3 fill / 3 essay / 1 problem). Draws 5 objective
   questions from this lesson's own coded bank. */
export function LessonQuiz({ data, unitId, lessonIdx, lessonTitle }: { data: Bootstrap; unitId: number; lessonIdx: number; lessonTitle: string }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [finished, setFinished] = useState(false);
  const [results, setResults] = useState<Record<number, { correct: boolean; correctIndex: number; explanation: string }>>({});
  const [serverScore, setServerScore] = useState<{ score: number; total: number } | null>(null);
  // Every finished run is graded and recorded on the server
  // (recordLessonQuiz) so this lesson keeps a dated attempt history.
  const record = useMutation({
    mutationFn: async (answers: { questionId: number; chosenIndex: number }[]) => await api.recordLessonQuiz({ unitId, lessonIdx, answers }),
    onSuccess: (r) => {
      setResults(Object.fromEntries(r.results.map((x) => [x.questionId, x])));
      setServerScore({ score: r.score, total: r.total });
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
    },
  });
  const history = useMemo(
    () => data.attempts.filter((a) => a.examKey === `lesson:u${unitId}:l${lessonIdx}`).sort((a, b) => b.createdAt - a.createdAt),
    [data.attempts, unitId, lessonIdx],
  );
  const historyBlock = history.length > 0 ? (
    <div className="mt-2">
      <p className="mb-1 text-[11px] font-extrabold text-[var(--dim)]">📅 محاولاتك السابقة في اختبار الدرس ده ({history.length})</p>
      <div className="flex flex-wrap gap-1.5">
        {history.slice(0, 6).map((a) => (
          <span key={a.id} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-bold">
            الدرجة {a.score}/{a.total} · {fmtDate(a.createdAt)}
          </span>
        ))}
      </div>
    </div>
  ) : null;
  const qs = useMemo(() => {
    const pool = data.questions.filter((q) => q.unitId === unitId && q.lessonIdx === lessonIdx && q.type === "mcq" && q.approved === 1 && !q.suspicious);
    return [...pool].sort((a, b) => ((a.id * 31 + lessonIdx) % 17) - ((b.id * 31 + lessonIdx) % 17)).slice(0, 5);
  }, [data.questions, unitId, lessonIdx]);
  const correctCount = serverScore?.score ?? 0;
  if (qs.length === 0) return null;
  if (!open) {
    return (
      <div>
        <button onClick={() => setOpen(true)} className="btn-gold mt-2 rounded-full px-4 py-1.5 text-xs">📝 ابدأ اختبار درس «{lessonTitle}» (5 أسئلة من بنك الدرس)</button>
        {historyBlock}
      </div>
    );
  }
  return (
    <div className="mt-2 rounded-xl border border-[var(--gold)] bg-black/25 p-3">
      <p className="mb-2 text-xs font-extrabold text-[var(--gold)]">اختبار الدرس — أسئلة مكدّدة من بنك الدرس نفسه</p>
      <div className="space-y-3">
        {qs.map((q, qi) => (
          <div key={q.id}>
            <p className="mb-1 text-sm font-semibold">{qi + 1}. {q.prompt} <span className="font-mono-num text-[10px] text-[var(--dim)]" dir="ltr">{q.code}</span></p>
            <div className="space-y-1">
              {q.options.map((op, i) => {
                const revealed = results[q.id] !== undefined;
                return (
                  <button key={i} disabled={finished} onClick={() => setPicks({ ...picks, [q.id]: i })}
                    className={`block w-full rounded-lg border px-3 py-1.5 text-start text-xs ${revealed && i === results[q.id]?.correctIndex ? "border-[var(--green)] bg-[var(--accent-soft)] font-bold" : revealed && picks[q.id] === i ? "border-[var(--red)] bg-[var(--red-soft)]" : picks[q.id] === i ? "border-[var(--gold)] bg-[var(--amber-soft)] font-bold" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                    {op}
                  </button>
                );
              })}
            </div>
            {results[q.id] && <p className="mt-1 text-[11px] leading-relaxed text-[var(--dim)]">{results[q.id]!.explanation}</p>}
            {q.qtype === "code" && <PracticalToggle question={q} lessonLabel={lessonTitle} />}
          </div>
        ))}
      </div>
      {!finished ? (
        <button disabled={qs.some((q) => picks[q.id] === undefined) || record.isPending} onClick={() => { setFinished(true); record.mutate(qs.map((q) => ({ questionId: q.id, chosenIndex: picks[q.id] ?? -1 }))); }}
          className="btn-gold mt-2 rounded-full px-4 py-1.5 text-xs disabled:opacity-50">إنهاء اختبار الدرس</button>
      ) : (
        <>
          <p className="mt-2 text-sm font-bold">نتيجتك: {correctCount} من {qs.length} — {correctCount >= 4 ? "إتقان ممتاز للدرس 🎉" : correctCount >= 3 ? "جيد — راجع التفسيرات بالأعلى" : "أعد قراءة مرجع الكتاب ثم جرّب من خريطة التعلم"}</p>
          <p className="mt-1 text-[11px] font-semibold text-[var(--dim)]">اتسجلت المحاولة دي بدرجتها وتاريخها في سجل محاولات الدرس تحت.</p>
        </>
      )}
      {historyBlock}
    </div>
  );
}

/* Unified memo PDF on Telegram (Mai, 2026-12-11): the SAME memo
   the student downloads — full explanation + solved partial and
   cumulative questions, one agreed memo for every student of the
   grade/track/lesson — sent to his own linked Telegram. The whole
   lesson's memo (lessonIdx = 0) is also sent automatically the
   moment the lesson completes; this button resends it (or sends a
   completed part's memo). Every status is surfaced honestly. */
function LessonSummaryButton({ data, unit, lessonIdx }: { data: Bootstrap; unit: Unit; lessonIdx: number }) {
  const [msg, setMsg] = useState("");
  const send = useMutation({
    mutationFn: async () => await api.sendLessonSummaryPdf({ unitId: unit.id, lessonIdx }),
    onSuccess: (r) => {
      setMsg(
        r.status === "sent" ? "✅ اتبعتت المذكرة PDF على تيليجرامك المرتبط — شرح كامل وأسئلة محلولة جزئية وتراكمية."
        : r.status === "sent_text" ? "✅ اتبعتت المذكرة كاملة على تيليجرامك المرتبط — شرح كامل وأسئلة محلولة جزئية وتراكمية."
        : r.status === "already_sent" ? "📄 المذكرة بتتبعت على تيليجرامك دلوقتي — بص عليه بعد ثواني."
        : r.status === "not_completed" ? (lessonIdx === 0 ? "📕 مذكرة الدرس كله بتتبعت بعد إتمام كل جزئياته وأسئلتها بس." : "📕 مذكرة الجزئية دي بتتبعت بعد إتمامها وحل سؤال فهمها صح بس.")
        : r.status === "no_student_telegram" ? "اربط تيليجرامك الأول من بطاقة الربط فوق عشان المذكرة توصلك."
        : r.status === "needs_bridge_update" ? "المذكرة جاهزة بس إرسالها على تيليجرام متعطل مؤقتًا من ناحية المنصة — نزّلها PDF من زرار التحميل لحد ما الإرسال يرجع."
        : r.status === "demo" ? "وضع التجربة مفعّل — الإرسال الفعلي بيتم مع الجسر الحقيقي."
        : `متبعتتش (حالة الإرسال: ${r.status}) — حاول تاني بعد شوية، أو نزّل المذكرة PDF من زرار التحميل.`,
      );
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : "تعذّر الإرسال"),
  });
  const unitDone = statusOf(data.progress, unit.id).status === "mastered"
    || data.gates.some((g) => g.unitId === unit.id && g.passed)
    || (unit.lessons.length > 0 && unit.lessons.every((_, i) => data.partChecks.some((p) => p.unitId === unit.id && p.lessonIdx === i + 1 && p.passed)));
  const done = lessonIdx === 0 ? unitDone
    : unitDone || data.partChecks.some((p) => p.unitId === unit.id && p.lessonIdx === lessonIdx && p.passed);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button onClick={() => send.mutate()} disabled={send.isPending}
        className="rounded-full border border-[var(--gold)] px-3 py-1.5 text-xs font-extrabold text-[var(--gold)] disabled:opacity-50"
        aria-label={lessonIdx === 0 ? "ابعت مذكرة الدرس كله PDF على تيليجرامي" : "ابعت مذكرة الجزئية دي PDF على تيليجرامي"}>
        {send.isPending ? "بيبعت…" : lessonIdx === 0 ? "📄 مذكرة الدرس كله PDF على تيليجرامي" : "📄 مذكرة الجزئية دي PDF على تيليجرامي"}
      </button>
      {!done && <span className="text-[11px] font-semibold text-[var(--dim)]">{lessonIdx === 0 ? "بتتبعت لوحدها أول ما الدرس يخلص" : "يُفعّل بعد إتمام الجزئية"}</span>}
      {msg && <span className="text-xs font-semibold" role="status">{msg}</span>}
    </div>
  );
}

/* The student's private per-lesson notebook — saved to his account and
   shown back at review. */
export function LessonNote({ data, unitId, lessonIdx }: { data: Bootstrap; unitId: number; lessonIdx: number }) {
  const qc = useQueryClient();
  const existing = data.notes.find((n) => n.unitId === unitId && n.lessonIdx === lessonIdx);
  const [text, setText] = useState(existing?.note ?? "");
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: async () => await api.saveLessonNote({ unitId, lessonIdx, note: text }),
    onSuccess: () => { setSaved(true); window.setTimeout(() => setSaved(false), 2500); qc.invalidateQueries({ queryKey: ["bootstrap"] }); },
  });
  return (
    <div className="mt-2">
      <label htmlFor={`note-${unitId}-${lessonIdx}`} className="mb-1 block text-[11px] font-extrabold text-[var(--dim)]">📝 نوتتك الخاصة في الدرس ده (بتظهر لك وقت المراجعة)</label>
      <div className="flex gap-2">
        <textarea id={`note-${unitId}-${lessonIdx}`} {...FIELDS.saveLessonNote.note} rows={2} value={text} onChange={(e) => setText(e.target.value)}
          placeholder="اكتب ملخصك بكلماتك أو أي نقطة عاوز تفتكرها…"
          className="flex-1 rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2 text-sm" />
        <button onClick={() => { if (!text.trim() && !existing) return; save.mutate(); }} disabled={save.isPending}
          className="self-start rounded-full bg-[var(--accent)] px-3.5 py-2 text-xs font-bold text-white disabled:opacity-50">
          {saved ? "✓ اتحفظت" : save.isPending ? "…" : "حفظ النوتة"}
        </button>
      </div>
      {save.error && <p className="mt-1 text-xs font-semibold text-[var(--red)]">{save.error instanceof Error ? save.error.message : "تعذّر الحفظ"}</p>}
    </div>
  );
}

/* Interactive cipher lab: encode / decode your own message with a Caesar
   shift (Latin + Arabic letters), from the book's encryption lessons. */
function CipherLab() {
  const [text, setText] = useState("HELLO ICT");
  const [shift, setShift] = useState(3);
  const [mode, setMode] = useState<"enc" | "dec">("enc");
  const AR = "ابتثجحخدذرزسشصضطظعغفقكلمنهوي";
  const run = (s: string, sh: number, dir: 1 | -1) => s.split("").map((ch) => {
    const up = ch.toUpperCase();
    if (up >= "A" && up <= "Z") {
      const base = up.charCodeAt(0) - 65;
      const v = (((base + dir * sh) % 26) + 26) % 26;
      const out = String.fromCharCode(65 + v);
      return ch === up ? out : out.toLowerCase();
    }
    const ai = AR.indexOf(ch);
    if (ai >= 0) return AR[(((ai + dir * sh) % AR.length) + AR.length) % AR.length]!;
    return ch;
  }).join("");
  const out = run(text, shift, mode === "enc" ? 1 : -1);
  return (
    <div>
      <p className="mb-3 text-sm text-[var(--dim)]">🔐 معمل التشفير التفاعلي — شفّر رسالتك بنفسك أو فكّ شفرة رسالة وصلتك (شفرة قيصر من دروس أمن المعلومات والتشفير في الكتاب).</p>
      <label htmlFor="cipher-text" className="mb-1 block text-sm font-bold">رسالتك</label>
      <input id="cipher-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={120}
        className="mb-3 w-full rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2 text-sm" />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <label htmlFor="cipher-shift" className="text-sm font-bold">مقدار الإزاحة (المفتاح)</label>
        <input id="cipher-shift" type="number" min={1} max={25} value={shift}
          onChange={(e) => setShift(Math.max(1, Math.min(25, Number(e.target.value) || 1)))}
          className="font-mono-num w-20 rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2 text-sm" dir="ltr" />
        <div className="flex gap-1.5" role="group" aria-label="وضع التشفير أو فك الشفرة">
          <button onClick={() => setMode("enc")} aria-pressed={mode === "enc"} className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${mode === "enc" ? "btn-gold" : "border border-[var(--border)] text-[var(--dim)]"}`}>🔒 تشفير</button>
          <button onClick={() => setMode("dec")} aria-pressed={mode === "dec"} className={`rounded-full px-3.5 py-1.5 text-xs font-bold ${mode === "dec" ? "btn-gold" : "border border-[var(--border)] text-[var(--dim)]"}`}>🔓 فك الشفرة</button>
        </div>
      </div>
      <p className="mb-1 text-xs font-extrabold text-[var(--dim)]">{mode === "enc" ? "النص المشفّر" : "النص بعد فك الشفرة"}</p>
      <p className="font-mono-num break-all rounded-xl bg-black/30 p-3 text-center text-lg font-bold tracking-wider text-[var(--gold)]">{out || "—"}</p>
      <p className="mt-2 text-xs text-[var(--dim)]">تذكّر من الكتاب: شفرة قيصر ضعيفة لأن مفاتيحها 25 بس — التشفير الحديث بيستخدم مفاتيح طويلة جدًا يستحيل تجربتها كلها.</p>
    </div>
  );
}

/* «كراسة الطالب» — the student's own notebook for THIS lesson,
   rendered inside the FLOATING panel that opens from the «أدوات
   الدرس» strip over the explanation itself (Mai's decision: never
   buried in a menu or another page). Four fields —
   what he understood, what he still doesn't, his questions, and his
   own summary — saved per lesson (JSON in the existing note row),
   restored when he returns, and read by the agent: askTutor hands
   «لسه مش فاهم» + his questions to the tutor so the explanation
   treats his real weak points. */
function StudentNotebook({ data, unitId, lessonIdx, lessonTitle }: { data: Bootstrap; unitId: number; lessonIdx: number; lessonTitle: string }) {
  const qc = useQueryClient();
  const existing = data.notes.find((n) => n.unitId === unitId && n.lessonIdx === lessonIdx);
  type Nb = { understood: string; unclear: string; questions: string; summary: string };
  const parse = (raw?: string): Nb => {
    if (!raw) return { understood: "", unclear: "", questions: "", summary: "" };
    try {
      const j = JSON.parse(raw) as Partial<Nb>;
      if (j && typeof j === "object") return { understood: j.understood ?? "", unclear: j.unclear ?? "", questions: j.questions ?? "", summary: j.summary ?? "" };
    } catch { /* a legacy plain note is his summary */ }
    return { understood: "", unclear: "", questions: "", summary: raw };
  };
  const [f, setF] = useState<Nb>(() => parse(existing?.note));
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: async () => await api.saveLessonNote({ unitId, lessonIdx, note: JSON.stringify(f) }),
    onSuccess: () => { setSaved(true); window.setTimeout(() => setSaved(false), 2500); qc.invalidateQueries({ queryKey: ["bootstrap"] }); },
    onError: () => { /* the error renders below the save button */ },
  });
  const field = (key: keyof Nb, label: string, ph: string) => (
    <div>
      <label htmlFor={`nb-${unitId}-${lessonIdx}-${key}`} className="mb-1 block text-[11px] font-extrabold text-[var(--dim)]">{label}</label>
      <textarea id={`nb-${unitId}-${lessonIdx}-${key}`} rows={2} maxLength={1400} value={f[key]}
        onChange={(e) => setF({ ...f, [key]: e.target.value })} placeholder={ph}
        className="w-full rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2 text-sm" />
    </div>
  );
  return (
    <section id="student-notebook" aria-label="كراسة الطالب" className="scroll-mt-24 rounded-[var(--radius)] border-2 border-dashed border-[var(--gold)] bg-[var(--surface)]">
      <h3 className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-3 text-base font-black">
        <span aria-hidden>📓</span> كراسة الطالب
        <span className="min-w-0 truncate text-xs font-bold text-[var(--dim)]">— درس «{lessonTitle}» · جنب الشرح على طول، اكتب وانت بتسمع</span>
      </h3>
      <div className="space-y-2.5 p-3">
        {field("understood", "✅ اللي فهمته", "اكتب اللي وصلك من الشرح بكلماتك…")}
        {field("unclear", "❓ اللي لسه مش فاهمه", "النقطة اللي واقفة معاك — الايجنت هيشوفها ويوضّحها في شرحه الجاي…")}
        {field("questions", "✋ أسئلتي للمدرّس", "أي سؤال عاوز تسأله عن الدرس ده…")}
        {field("summary", "✍️ ملاحظاتي الحرة", "اكتب أي نقطة من الدرس عاوز تفتكرها أو أي ملحوظة من عندك…")}
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => save.mutate()} disabled={save.isPending}
            className="btn-gold rounded-full px-4 py-2 text-xs">
            {saved ? "✓ اتحفظت في كراستك" : save.isPending ? "بيحفظ…" : "💾 حفظ الكراسة"}
          </button>
          <span className="text-[11px] font-semibold text-[var(--dim)]">بتتحفظ مع الدرس ده وترجعلك لما تفتحه تاني — والايجنت بيقرأ «اللي لسه مش فاهمه» وأسئلتك وبيعالجهم في الشرح.</span>
        </div>
        {save.error && <p className="text-xs font-semibold text-[var(--red)]">{save.error instanceof Error ? save.error.message : "تعذّر حفظ الكراسة"}</p>}
      </div>
    </section>
  );
}


/* Lesson-binding helpers (Mai, 2026-12-11): flashcards and the book
   reference belong to the student's CURRENT lesson only and change
   automatically lesson by lesson — unit material (key points, book
   text, analogy, example) enters only when it belongs to this
   lesson, never a later one, so nothing locked ever leaks. */
const LESSON_STOP = new Set(["في", "من", "إلى", "على", "أن", "إن", "ما", "لا", "هو", "هي", "مع", "عن", "بعد", "قبل", "عند", "بين", "غير", "كل", "the", "and", "for", "with", "that", "this", "from"]);
function lessonTokens(s: string): Set<string> {
  return new Set(s.replace(/[ً-ٰٟ]/g, "").replace(/[إأآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((t) => t.length >= 3 && !LESSON_STOP.has(t)));
}
function lessonRelevance(text: string, lesson: { title: string; summary: string } | undefined): number {
  if (!lesson) return 0;
  const lt = lessonTokens(`${lesson.title} ${lesson.summary}`);
  let score = 0;
  lessonTokens(text).forEach((t) => { if (lt.has(t)) score += 1; });
  return score;
}
function belongsToLesson(text: string, unit: Unit, lessonIdx: number, min = 2): boolean {
  const cur = lessonRelevance(text, unit.lessons[lessonIdx]);
  if (cur < min) return false;
  return unit.lessons.every((l, i) => i <= lessonIdx || lessonRelevance(text, l) < cur);
}
function lessonKeyPoints(unit: Unit, lessonIdx: number): string[] {
  // Lesson scope only (Mai, 2026-12-12): never fall back to the
  // unit's first key points — they may belong to a locked lesson.
  return unit.keyPoints.filter((p) => belongsToLesson(p, unit, lessonIdx, 1));
}
/* Flashcards for one lesson (Mai's decision): small cards built ONLY
   from the book — bank questions of this exact lesson (front: the
   question; back: the book's correct answer + explanation), the
   lesson's key points, the book's analogy and its practical example.
   The student flips each card and reviews himself quickly. */
function LessonFlashcards({ unit, data, lessonIdx = 0 }: { unit: Unit; data?: Bootstrap; lessonIdx?: number }) {
  /* Bound to the student's CURRENT lesson (Mai, 2026-12-11): the
     cards are about this lesson itself, change automatically when
     the current lesson changes (the workspace remounts this with
     key unit:lesson), and there is NO lesson picker — a future
     lesson's cards can never be opened early. */
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [seed, setSeed] = useState(0);
  const lesson = unit.lessons[lessonIdx] ?? unit.lessons[0];
  type Card = { front: string; back: string; tag: string; questionId?: number };
  const [revealed, setRevealed] = useState<Record<number, string>>({});
  const reveal = useMutation({
    mutationFn: async (questionId: number) => await api.revealPracticeAnswer({ questionId }),
    onSuccess: (r, questionId) => setRevealed((prev) => ({ ...prev, [questionId]: `الإجابة الصحيحة من الكتاب: ${r.correctText}\n\n${r.explanation}` })),
  });
  const base: Card[] = [];
  if (lesson) {
    base.push({ front: `إيه الفكرة الأساسية لدرس «${lesson.title}»؟ قولها بكلماتك قبل ما تقلب`, back: lesson.summary, tag: "🎯 فكرة الدرس الحالي" });
  }
  for (const q of (data?.questions ?? []).filter((x) => x.unitId === unit.id && x.lessonIdx === lessonIdx + 1 && x.approved === 1 && x.type === "mcq")) {
    base.push({ front: q.prompt, back: revealed[q.id] ?? "بنجهّز إجابة الكتاب…", tag: "❓ سؤال من بنك الكتاب", questionId: q.id });
  }
  for (const p of lessonKeyPoints(unit, lessonIdx)) {
    base.push({ front: `اشرح النقطة دي بكلماتك قبل ما تقلب: «${p}»`, back: lesson?.summary ?? unit.subtitle, tag: "⭐ نقطة أساسية من الكتاب" });
  }
  if (belongsToLesson(unit.analogy, unit, lessonIdx)) {
    base.push({ front: "إيه تشبيه الكتاب للدرس ده؟ فكّر وبعدين اقلب", back: unit.analogy, tag: "🎭 تشبيه الكتاب" });
  }
  if (belongsToLesson(unit.example, unit, lessonIdx)) {
    base.push({ front: "إيه المثال العملي اللي الكتاب جابه على الدرس ده؟", back: unit.example, tag: "🌍 مثال الكتاب" });
  }
  const cards = seed === 0 ? base : [...base].sort((a, b) => {
    const h = (s: string) => { let x = seed; for (let i = 0; i < s.length; i++) x = (x * 31 + s.charCodeAt(i)) % 9973; return x; };
    return h(a.front) - h(b.front);
  });
  const card = cards[Math.min(pos, Math.max(cards.length - 1, 0))];
  const go = (d: number) => { setFlipped(false); setPos((p) => (cards.length ? (p + d + cards.length) % cards.length : 0)); };
  return (
    <div>
      <p className="mb-2 text-xs font-extrabold text-[var(--amber)]">🃏 بطاقات حفظ درسك الحالي «{lesson?.title ?? unit.title}» — وكلها من الكتاب: اقلب البطاقة وراجع نفسك بسرعة</p>
      {card ? (
        <>
          <button onClick={() => { if (!flipped && card.questionId && !revealed[card.questionId]) reveal.mutate(card.questionId); setFlipped((v) => !v); }} aria-label={flipped ? "إظهار وجه البطاقة" : "قلب البطاقة لإظهار الإجابة"}
            className="block w-full rounded-2xl border-2 border-[var(--gold)] bg-[var(--surface2)] p-5 text-start shadow transition-transform duration-300"
            style={{ transform: flipped ? "rotateY(180deg)" : "none" }}>
            <span className="mb-2 inline-block rounded-full bg-[var(--amber-soft)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--amber)]">{card.tag}</span>
            <span className="block whitespace-pre-wrap text-[15px] font-bold leading-relaxed" style={{ transform: flipped ? "rotateY(180deg)" : "none" }}>
              {flipped ? card.back : card.front}
            </span>
            <span className="mt-3 block text-center text-[11px] font-bold text-[var(--dim)]">{flipped ? "اضغط لرجوع السؤال" : "اضغط لقلب البطاقة ورؤية الإجابة"}</span>
          </button>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button onClick={() => go(-1)} className="rounded-full border border-[var(--border)] px-4 py-2 text-xs font-extrabold text-[var(--dim)]">→ السابقة</button>
            <span className="text-xs font-bold text-[var(--dim)]">بطاقة {Math.min(pos + 1, cards.length)} من {cards.length}</span>
            <button onClick={() => go(1)} className="rounded-full border border-[var(--border)] px-4 py-2 text-xs font-extrabold text-[var(--dim)]">التالية ←</button>
            <button onClick={() => { setSeed((s) => s + 1); setPos(0); setFlipped(false); }} className="ms-auto rounded-full border border-[var(--gold)] px-4 py-2 text-xs font-extrabold text-[var(--gold)]">🔀 اخلط البطاقات</button>
          </div>
        </>
      ) : (
        <p className="py-6 text-center text-sm font-bold text-[var(--dim)]">لا توجد بطاقات لهذا الدرس بعد.</p>
      )}
    </div>
  );
}

/* The unified lesson memo (Mai, 2026-12-11 — «اعمل دي على طول بلاش
   الأولى»): ONE agreed memo for every student of the same
   grade/track/lesson, with a FULL explanation plus solved partial
   and cumulative questions — never lesson names and points only.
   It differs by the part/lesson it is downloaded for (lessonIdx > 0
   = that part, 0 = the whole lesson) and downloads as a real PDF
   rendered on the server, with the printable HTML page only as an
   honest fallback if PDF rendering is unavailable. The same memo
   PDF is sent to the student's linked Telegram after the lesson. */
function MemoDownloadButton({ unitId, lessonIdx, label, className, ariaLabel }: {
  unitId: number;
  lessonIdx: number;
  label: string;
  className: string;
  ariaLabel: string;
}) {
  const [msg, setMsg] = useState("");
  const download = useMutation({
    mutationFn: async () => await api.getLessonMemo({ unitId, lessonIdx }),
    onSuccess: (r) => {
      let blob: Blob;
      let name = r.fileName;
      if (r.pdfBase64) {
        const bin = atob(r.pdfBase64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        blob = new Blob([bytes], { type: "application/pdf" });
      } else {
        blob = new Blob([r.html], { type: "text/html;charset=utf-8" });
        name = name.replace(/\.pdf$/, ".html");
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.click();
      URL.revokeObjectURL(url);
      setMsg(r.pdfBase64
        ? `✅ نزلت مذكرة «${r.scopeLabel}» PDF — شرح كامل و${r.questionCount} سؤال محلول جزئي وتراكمي.`
        : `✅ نزلت مذكرة «${r.scopeLabel}» صفحة قابلة للطباعة — شرح كامل و${r.questionCount} سؤال محلول جزئي وتراكمي (افتحها واحفظها PDF من جهازك).`);
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : "تعذّر تنزيل المذكرة"),
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button onClick={() => download.mutate()} disabled={download.isPending} className={`${className} disabled:opacity-50`} aria-label={ariaLabel}>
        {download.isPending ? "بيجهّز المذكرة…" : label}
      </button>
      {msg && <span className="text-xs font-semibold" role="status">{msg}</span>}
    </span>
  );
}

/* The standalone code editor (Mai, 2026-12-11): «مشروع حقيقي» is
   abolished, and the editor returns as its own tool — rendered ONLY
   for a genuinely code-related unit (Grade 1 Programming, Grade 2
   Web Applications; see ./codeUnit), never in a unit with no code.
   It opens on the current opened lesson with a working starter (or
   the student's own saved code for that lesson), runs live, and
   saves his code under that lesson. The server enforces the same
   code-unit classification and the accessible frontier on save. */
function CodeEditorTool({ data, unit, lessonIdx, lang }: { data: Bootstrap; unit: Unit; lessonIdx: number; lang: Lang }) {
  const en = lang === "en";
  const qc = useQueryClient();
  const lesson = unit.lessons[lessonIdx] ?? unit.lessons[0];
  const saved = data.projects.find((p) => p.unitId === unit.id && p.lessonIdx === lessonIdx + 1 && p.projectKind === "code");
  const [code, setCode] = useState(() => saved
    ? { html: saved.html, css: saved.css, js: saved.js }
    : codeStarter(unit, lessonIdx, lang));
  const [note, setNote] = useState("");
  const save = useMutation({
    mutationFn: async () => await api.saveProject({
      unitId: unit.id, lessonIdx: lessonIdx + 1,
      title: en ? `Code — ${lesson?.title ?? unit.title}` : `كود درس «${lesson?.title ?? unit.title}»`,
      projectKind: "code", activity: "",
      html: code.html, css: code.css, js: code.js,
    }),
    onSuccess: () => {
      setNote(en ? "✅ Your code is saved under this lesson." : "✅ اتحفظ كودك تحت الدرس ده.");
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
    },
    onError: (e) => setNote(e instanceof Error ? e.message : (en ? "Could not save your code" : "تعذّر حفظ الكود")),
  });
  if (!data.student.placement.done) {
    return (
      <div className="rounded-xl border-2 border-[var(--amber)] bg-[var(--amber-soft)] p-4" role="status"
        aria-label={en ? "Code editor is locked until the placement exam" : "محرر الأكواد مقفول لحد امتحان تحديد المستوى"}>
        <p className="text-sm font-black">🔒 {en ? "The code editor opens after the placement exam" : "محرر الأكواد بيفتح بعد امتحان تحديد المستوى"}</p>
        <p className="mt-1 text-xs font-bold leading-relaxed">
          {en
            ? "Finish the placement exam first, and the editor for your current code lesson opens right away."
            : "خلّص امتحان تحديد المستوى الأول، ومحرر أكواد درسك الحالي هيفتح على طول."}
        </p>
      </div>
    );
  }
  return (
    <div aria-label={en ? `Code editor — ${lesson?.title ?? unit.title}` : `محرر الأكواد — ${lesson?.title ?? unit.title}`}>
      <p className="mb-1 text-sm font-extrabold">💻 {en ? "Code editor" : "محرر الأكواد"} — {lesson?.title ?? unit.title}</p>
      <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
        {saved
          ? (en ? "You are continuing your saved code for this lesson — edit it, run it, and save again whenever you like." : "انت بتكمّل كودك المحفوظ للدرس ده — عدّل عليه وشغّله واحفظه تاني وقت ما تحب.")
          : (en ? "It starts with a working skeleton for this lesson — change it, run it, make it yours, then save it." : "بيبدأ بهيكل شغّال خاص بالدرس ده — عدّل عليه وشغّله وخلّيه بتاعك، وبعدين احفظه.")}
      </p>
      <CodeStudio
        ids={{ html: `code-html-${unit.id}-${lessonIdx}`, css: `code-css-${unit.id}-${lessonIdx}`, js: `code-js-${unit.id}-${lessonIdx}` }}
        value={code}
        onChange={(v) => { setCode(v); setNote(""); }}
        fieldProps={{ html: FIELDS.saveProject.html, css: FIELDS.saveProject.css, js: FIELDS.saveProject.js }}
        previewTitle={en ? "Live code result" : "نتيجة الكود الحية"}
        resultLabel={en ? "⚡ Live result" : "⚡ النتيجة الحية"}
      />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button onClick={() => save.mutate()} disabled={save.isPending} className="btn-gold rounded-full px-5 py-2 text-sm disabled:opacity-50">
          {save.isPending ? (en ? "Saving…" : "بيحفظ…") : (en ? "💾 Save my code" : "💾 احفظ الكود")}
        </button>
        <button onClick={() => { setCode(codeStarter(unit, lessonIdx, lang)); setNote(""); }}
          className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-bold">
          ↺ {en ? "Back to the starter skeleton" : "رجوع لهيكل البداية"}
        </button>
        {note && <span className="text-xs font-bold" role="status">{note}</span>}
      </div>
    </div>
  );
}

function Workspace({ unit, data, lang = "ar", lessonIdx = 0, playerSignal = 0, focusTab, focusNonce = 0 }: { unit: Unit; data?: Bootstrap; lang?: Lang; lessonIdx?: number; playerSignal?: number; focusTab?: string; focusNonce?: number }) {
  const [wtab, setWtab] = useState<"player" | "book" | "sim" | "lab3d" | "bench3d" | "code" | "labs" | "cards">("player");
  // Sections-launcher deep link: jump straight to the named
  // workspace tab (flashcards / mind map / code lab / book memo…).
  useEffect(() => {
    if (focusNonce > 0 && focusTab && ["player", "book", "sim", "lab3d", "bench3d", "code", "labs", "cards"].includes(focusTab)) {
      // The standalone code editor (Mai, 2026-12-11) exists ONLY in
      // a genuinely code-related unit (Programming / Web
      // Applications): a "code" deep link into any other unit lands
      // on the podcast instead — no editor ever shows there.
      setWtab(focusTab === "code" && !isCodeUnit(unit) ? "player" : (focusTab as typeof wtab));
    }
    // Depend on the tab itself too, not only the jump number: a
    // press that names a different tab must switch the board even
    // if the number somehow repeats.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusNonce, focusTab]);
  // Dormant hook (its trigger button in the smart-actions bar was
  // removed at Mai's request, 2026-12-09): if a signal ever arrives,
  // bring the podcast tab forward.
  useEffect(() => { if (playerSignal > 0) setWtab("player"); }, [playerSignal]);
  /* Every tool press lands on that tool's TOP (Mai, 2026-12-21 —
     «البودكاست مش شغال»): the board's inner scroll box kept the
     previous tool's scroll position, so pressing «بودكاست» after
     scrolling another tool opened the panel already scrolled past
     its player — the press looked like it did nothing. Reset the
     inner scroll on every tab/jump change. */
  const wsScrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (wsScrollRef.current) wsScrollRef.current.scrollTop = 0; }, [wtab, focusNonce]);
  useEffect(() => { if (wtab === "code" && !isCodeUnit(unit)) setWtab("player"); }, [unit, wtab]);
  return (
    <section id="lesson-workspace" aria-label="لوح العمل الذكي" className="glass neon-glass flex min-h-[480px] scroll-mt-[248px] flex-col rounded-[var(--radius)] lg:scroll-mt-28">
      {/* No tab bar here anymore (Mai, 2026-12-13): these buttons
          were raised up to «أقسام الشرح المبتكرة» above; this board
          only shows the tab the student opened from up there. */}
      {/* The work board keeps its original size and shape (Mai,
          2026-12-10, correction): the inner scroll box (max-height
          560) stays exactly as it was — the ONLY change is that its
          narrow scrollbar is hidden (no-scrollbar), so the content
          moves freely by touch with no visible bar. */}
      <div ref={wsScrollRef} className="no-scrollbar flex-1 overflow-y-auto p-4 touch-pan-y" style={{ maxHeight: 560 }}>
        {wtab === "player" && data && <PodcastPanel data={data} lang={lang} focusUnitId={unit.id} focusLessonIdx={lessonIdx + 1} />}
        {wtab === "sim" && data && <LiveSimulation key={`${unit.id}:${lessonIdx}`} data={data} unit={unit} lessonIdx={lessonIdx} lang={lang} />}
        {wtab === "lab3d" && data && <Lab3D key={`${unit.id}:${lessonIdx}`} data={data} unit={unit} lessonIdx={lessonIdx} lang={lang} />}
        {wtab === "bench3d" && data && <InteractiveLab3D key={`${unit.id}:${lessonIdx}`} data={data} unit={unit} lessonIdx={lessonIdx} lang={lang} />}
        {wtab === "book" && (
          /* «مرجع الكتاب» (Mai, 2026-12-13 — corrected): ONLY the
             actual school book itself — its real pages, opened
             automatically on the current lesson's page and changing
             automatically with the lesson — plus the book download
             button. Nothing else appears in the reference: no
             header, breadcrumb, key points, bank status, quiz,
             memo, analogy, example, summary or notes. */
          <BookReference
            key={`${unit.id}:${lessonIdx}`}
            unit={unit}
            lessonIdx={lessonIdx}
            lang={lang}
            track={data?.student.track === "languages" ? "languages" : "arabic"}
            auth={data ? { name: data.student.name, code: data.student.code } : undefined}
          />
        )}
        {wtab === "code" && data && isCodeUnit(unit) && (
          <CodeEditorTool key={`${unit.id}:${lessonIdx}`} data={data} unit={unit} lessonIdx={lessonIdx} lang={lang} />
        )}
        {wtab === "labs" && (
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <CipherLab key={`cipher-${unit.id}`} />
            <div className="border-t border-[var(--border)] pt-4 xl:border-s xl:border-t-0 xl:ps-6 xl:pt-0"><NumberLab key={unit.id} /></div>
          </div>
        )}
        {wtab === "cards" && <LessonFlashcards key={`${unit.id}:${lessonIdx}`} unit={unit} data={data} lessonIdx={lessonIdx} />}
      </div>
    </section>
  );
}

/* Number systems & data-size lab (وحدة تصميم المعلومات والأنظمة العددية) */
function NumberLab() {
  const [dec, setDec] = useState("42");
  const [sizeVal, setSizeVal] = useState("2048");
  const [sizeUnit, setSizeUnit] = useState<"KB" | "MB" | "GB">("KB");
  const n = Math.max(0, Math.min(1048575, Math.floor(Number(dec) || 0)));
  const bits = n.toString(2).padStart(8, "0");
  const sizeBytes = (Number(sizeVal) || 0) * (sizeUnit === "KB" ? 1024 : sizeUnit === "MB" ? 1024 ** 2 : 1024 ** 3);
  return (
    <div>
      <p className="mb-3 text-sm text-[var(--dim)]">معمل تفاعلي من دروس «النظام الثنائي وكمية البيانات» و«النظام الست عشري» — جرّب بنفسك وشاهد البتات تتغير.</p>
      <label htmlFor="lab-dec" className="mb-1 block text-sm font-bold">عدد عشري (0 – 1048575)</label>
      <input id="lab-dec" type="number" min={0} max={1048575} value={dec} onChange={(e) => setDec(e.target.value)}
        className="font-mono-num mb-3 w-full rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2 text-sm" dir="ltr" />
      <div className="grid gap-2 sm:grid-cols-3" dir="ltr">
        {[["Binary ثنائي", bits], ["Octal ثماني", n.toString(8)], ["Hex ست عشري", n.toString(16).toUpperCase()]].map(([label, v]) => (
          <div key={label} className="rounded-xl bg-black/30 p-3 text-center">
            <p className="font-mono-num break-all text-lg font-bold text-[var(--gold)]">{v}</p>
            <p className="mt-0.5 text-[11px] font-semibold text-[var(--dim)]">{label}</p>
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-center gap-1" dir="ltr" aria-hidden>
        {bits.split("").map((b, i) => (
          <span key={i} className={`font-mono-num flex h-8 w-8 items-center justify-center rounded-md text-sm font-bold text-white ${b === "1" ? "bg-[var(--green)]" : "bg-[#42586e]"}`}>{b}</span>
        ))}
      </div>
      <div className="mt-5 border-t border-[var(--border)] pt-4">
        <label htmlFor="lab-size" className="mb-1 block text-sm font-bold">حجم بيانات — حوّل بين الوحدات</label>
        <div className="flex gap-2">
          <input id="lab-size" type="number" min={0} value={sizeVal} onChange={(e) => setSizeVal(e.target.value)}
            className="font-mono-num flex-1 rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2 text-sm" dir="ltr" />
          <select aria-label="وحدة الحجم المدخلة" value={sizeUnit} onChange={(e) => setSizeUnit(e.target.value as "KB" | "MB" | "GB")}
            className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
            <option value="KB">KB</option><option value="MB">MB</option><option value="GB">GB</option>
          </select>
        </div>
        <p className="font-mono-num mt-2 text-sm font-bold" dir="ltr">
          = {sizeBytes.toLocaleString("en")} Byte = {(sizeBytes * 8).toLocaleString("en")} bit
        </p>
        <p className="mt-1 text-xs text-[var(--dim)]">تذكّر من الكتاب: البايت = 8 بت، وكل وحدة أكبر تساوي 1024 من التي قبلها (KB ← MB ← GB).</p>
      </div>
    </div>
  );
}

/* Practical code editor tied to ONE practical question and the current
   lesson: when a question is «عملي/كود», the student opens this editor
   right under the question, applies the code himself in HTML/CSS/JS and
   watches the result instantly in the live preview — without leaving
   the lesson or the exam. The editor is his hands-on scratch space; the
   graded answer is still the option he picks (or his essay text). */
function PracticalEditor({ question, lessonLabel }: { question: Question; lessonLabel: string }) {
  const starter = useMemo(() => {
    const p = question.prompt;
    if (/HTML|وسم|رابط|صفحة|CSS|تنسيق|ويب/i.test(p)) {
      return {
        html: `<!-- المطلوب: ${p} -->\n<h1>عنوان الصفحة</h1>\n<p>جرّب هنا: ابنِ الجزء المطلوب في السؤال بنفسك</p>`,
        css: `body { font-family: sans-serif; text-align: center; background: #edf2fa; }\nh1 { color: #14532d; }`,
        js: `// أضف التفاعل هنا لو السؤال طلبه`,
      };
    }
    if (/كود|اطبع|متغير|دالة|JavaScript|خوارزم/i.test(p)) {
      return {
        html: `<h2>نتيجة تنفيذ الكود</h2>\n<p id="out">…</p>`,
        css: `body { font-family: sans-serif; text-align: center; background: #edf2fa; }\n#out { font-size: 22px; font-weight: bold; color: #14532d; }`,
        js: `// المطلوب: ${p}\n// نفّذ الحل هنا بنفسك، واكتب النتيجة في العنصر #out\n// مثال: document.getElementById('out').textContent = 6;`,
      };
    }
    return {
      html: `<h1>تطبيقي العملي</h1>\n<p>جرّب المطلوب في السؤال هنا بنفسك</p>\n<button onclick="run()">تشغيل</button>\n<p id="out"></p>`,
      css: `body { font-family: sans-serif; text-align: center; background: #edf2fa; }\nbutton { background: #d97706; color: white; border: 0; padding: 8px 18px; border-radius: 999px; cursor: pointer; }`,
      js: `function run() {\n  document.getElementById('out').textContent = 'نفّذت المطلوب بنفسي 🎉';\n}`,
    };
  }, [question.prompt]);
  const [html, setHtml] = useState(starter.html);
  const [css, setCss] = useState(starter.css);
  const [js, setJs] = useState(starter.js);
  return (
    <div className="mt-2 rounded-xl border border-[var(--sky)] bg-black/30 p-3" aria-label={`محرر الأكواد العملي — ${lessonLabel}`}>
      <p className="mb-1 text-xs font-extrabold text-[var(--sky)]">💻 محرر الأكواد — مرتبط بسؤال «{lessonLabel}» العملي</p>
      <p className="mb-2 text-[11px] leading-relaxed text-[var(--dim)]">طبّق المطلوب بنفسك هنا (HTML/CSS/JS) — النتيجة بتتحدث فورًا وانت بتكتب، من غير ما تخرج من الدرس. بعد ما تتأكد من فهمك، اختار إجابتك من الاختيارات فوق.</p>
      <CodeStudio
        ids={{ html: `pe-html-${question.id}`, css: `pe-css-${question.id}`, js: `pe-js-${question.id}` }}
        value={{ html, css, js }}
        onChange={(v) => { setHtml(v.html); setCss(v.css); setJs(v.js); }}
        previewTitle="نتيجة الكود الفورية"
        resultLabel="⚡ النتيجة الفورية (بتتحدث وانت بتكتب)"
        paneHeightClass="h-52"
      />
    </div>
  );
}

/* Toggle that opens the practical editor under a «عملي/كود» question. */
function PracticalToggle({ question, lessonLabel }: { question: Question; lessonLabel: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="mt-2 rounded-full border border-[var(--sky)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--sky)]">
        {open ? "💻 إخفاء محرر الأكواد" : "💻 طبّق عمليًا في محرر الأكواد"}
      </button>
      {open && <PracticalEditor question={question} lessonLabel={lessonLabel} />}
    </div>
  );
}

const LEVELS = [
  { label: "تحديد المستوى", count: 20, minutes: 25, desc: "20 سؤالًا + تشخيص تكيفي لكل وحدة (حتى 15 سؤالًا عبر امتحانات الجزئية)" },
  { label: "جزئي", count: 8, minutes: 10, desc: "5–10 أسئلة على وحدة واحدة — بوابة الإتقان" },
  { label: "شهري", count: 30, minutes: 45, desc: "امتحان الشهر الرسمي" },
  { label: "مراجعة", count: 20, minutes: 30, desc: "امتحانات أيام المراجعة قبل النهائي — كذا امتحان ورا بعض" },
  { label: "نهائي", count: 30, minutes: 60, desc: "المحاكاة الشاملة — نماذج الترم الثلاثة تأتي من هذه المحطة" },
] as const;
type ExamLevel = (typeof LEVELS)[number]["label"];

function DiagnosisPanel({ data, grade }: { data: Bootstrap; grade: number }) {
  const units = data.units.filter((u) => u.grade === grade);
  // Diagnosis is for the CURRENT frontier unit only (Mai,
  // 2026-12-12) — future units are locked and unselectable, and
  // the server enforces the identical rule.
  const frontier = frontierLessonClient(data, units);
  const effUnit = frontier && !frontier.allDone ? frontier.unit.id : 0;
  type DiagState = {
    question: { id: number; prompt: string; options: string[] } | null;
    skill: string; askedTotal: number; cap: number; done: boolean;
    verdicts: { skill: string; verdict: string; asked: number }[];
  };
  const [session, setSession] = useState<DiagState | null>(null);
  const [lastCorrect, setLastCorrect] = useState<boolean | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(600);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!session || session.done) return;
    if (secondsLeft <= 0) { setSession({ ...session, done: true, question: null }); return; }
    const t = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [session, secondsLeft]);

  const start = useMutation({
    mutationFn: async () => await api.startDiagnosis({ unitId: effUnit }),
    onSuccess: (r) => { setSession(r); setLastCorrect(null); setSecondsLeft(600); setErr(""); },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر بدء التشخيص"),
  });
  const answer = useMutation({
    mutationFn: async (v: { questionId: number; chosenIndex: number }) => await api.answerDiagnosis({ unitId: effUnit, ...v }),
    onSuccess: (r) => { setSession(r); setLastCorrect(r.correct); },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّرت الإجابة"),
  });
  // Sequence lock (Mai, 2026-12-10): the diagnosis's time is the
  // start of a unit — after the placement exam, never before it.
  const diagLocked = !data.student.placement.done || !effUnit;
  const verdictLabel = (v: string) => v === "mastered" ? "✓ متقنة" : v === "needs-work" ? "تحتاج شرحًا" : "غير محسوم";
  const verdictColor = (v: string) => v === "mastered" ? "var(--green)" : v === "needs-work" ? "var(--red)" : "var(--amber)";

  return (
    <div className="glass neon-glass mt-6 rounded-[var(--radius)] p-4" aria-label="التشخيص التكيفي لبداية الوحدة">
      <h3 className="font-display text-lg font-black">🧭 التشخيص التكيفي — بداية كل وحدة</h3>
      <p className="mt-0.5 text-sm leading-relaxed text-[var(--dim)]">
        قواعد المحرك: بحد أقصى 3 أسئلة لكل مهارة دقيقة، ويتوقف التفرّع عند إجابتين متتاليتين في الاتجاه نفسه، وبسقف 15 سؤالًا أو 10 دقائق للوحدة — وما لم يُحسم يبقى «غير محسوم» ولا يُخمَّن.
      </p>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <div className="min-w-56 flex-1">
          <label htmlFor="diag-unit" className="mb-1 block text-xs font-bold text-[var(--dim)]">الوحدة المراد تشخيصها</label>
          <select id="diag-unit" value={effUnit} onChange={() => setSession(null)} aria-label="وحدة التشخيص — وحدتك الحالية فقط، وباقي الوحدات مقفولة"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold">
            {units.map((u) => <option key={u.id} value={u.id} disabled={u.id !== effUnit}>{u.id === effUnit ? `${u.orderIdx}. ${u.title} — وحدتك الحالية` : "🔒 وحدة مقفولة — التشخيص لوحدتك الحالية بس"}</option>)}
          </select>
        </div>
        <button onClick={() => start.mutate()} disabled={start.isPending || diagLocked} className="btn-gold rounded-full px-5 py-2.5 text-sm disabled:opacity-50">
          {diagLocked ? "🔒 مقفول — لحد معاده" : start.isPending ? "بيجهّز…" : session ? "↻ إعادة التشخيص" : "ابدأ التشخيص"}
        </button>
        {session && !session.done && (
          <span className="font-mono-num rounded-full bg-[var(--surface2)] px-3 py-1.5 text-sm font-bold" aria-label="مؤقت التشخيص">
            ⏱ {String(Math.floor(secondsLeft / 60)).padStart(2, "0")}:{String(secondsLeft % 60).padStart(2, "0")} · سؤال {session.askedTotal} من {session.cap}
          </span>
        )}
      </div>
      {diagLocked && <p className="mt-2 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2 text-xs font-bold leading-relaxed" role="status">🔒 التشخيص التكيفي مقفول لسه: وقته بييجي لوحدتك الحالية بس — بعد امتحان «تحديد المستوى» الأول. الوحدات الجاية مقفولة ومش بتتفتح من هنا.</p>}
      {err && <p className="mt-2 text-sm font-semibold text-[var(--red)]">{err}</p>}
      {session && (
        <div className="mt-3">
          <div className="mb-3 flex flex-wrap gap-1.5" aria-label="حالة المهارات الدقيقة">
            {session.verdicts.map((v) => (
              <span key={v.skill} className="rounded-full border px-2.5 py-1 text-xs font-bold" style={{ borderColor: verdictColor(v.verdict), color: verdictColor(v.verdict) }}>
                {v.skill}: {verdictLabel(v.verdict)} ({v.asked}/3)
              </span>
            ))}
          </div>
          {lastCorrect !== null && !session.done && (
            <p className={`mb-2 text-sm font-bold ${lastCorrect ? "text-[var(--green)]" : "text-[var(--red)]"}`}>{lastCorrect ? "✓ إجابة صحيحة — نتابع التفرّع" : "✗ إجابة غير صحيحة — نتابع التفرّع"}</p>
          )}
          {session.done ? (
            <div className="rounded-xl border border-[var(--gold)] bg-[var(--amber-soft)] p-3">
              <p className="font-display font-extrabold">انتهى تشخيص الوحدة — خريطة مهاراتك الدقيقة:</p>
              <ul className="mt-1.5 space-y-1 text-sm">
                {session.verdicts.map((v) => (
                  <li key={v.skill} className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{v.skill}</span>
                    <span style={{ color: verdictColor(v.verdict) }} className="font-bold">{verdictLabel(v.verdict)}</span>
                    <span className="text-xs text-[var(--dim)]">{v.verdict === "mastered" ? "تستطيع تخطي شرحها الأساسي" : v.verdict === "needs-work" ? "ابدأ بها في الاستوديو أولًا" : "لم تُحسم بعد — ستتضح مع امتحان الجزئية"}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : session.question ? (
            <div className="rounded-xl border border-[var(--border)] bg-black/25 p-3.5">
              <p className="mb-1 text-xs font-extrabold text-[var(--amber)]">مهارة دقيقة: {session.skill}</p>
              <p className="mb-2 font-bold">{session.question.prompt}</p>
              <div className="space-y-1.5">
                {session.question.options.map((op, i) => (
                  <button key={i} disabled={answer.isPending} onClick={() => answer.mutate({ questionId: session.question!.id, chosenIndex: i })}
                    className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-start text-sm font-semibold disabled:opacity-60">
                    {op}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/* The student's own essays: structured rubric grades with verbatim quotes,
   plus the «راجع إجابتي» objection (re-check, or a second independent
   review — both by the Agent, who is the teacher; the human supervisor
   never grades). */
function MyEssays({ data }: { data: Bootstrap }) {
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const appeal = useMutation({
    mutationFn: async (v: { essayId: number; mode: "recheck" | "escalate" }) => await api.appealEssay(v),
    onSuccess: (r, v) => {
      setMsg(v.mode === "recheck" ? `أُعيد فحص إجابتك بنظام العناصر — الدرجة النهائية الجديدة: ${r.newScore ?? "—"}` : `راجع الوكيل إجابتك مرة ثانية بفحص مستقل — درجتك النهائية بعد المراجعة: ${r.newScore ?? "—"}`);
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : "تعذّر تنفيذ الاعتراض"),
  });
  const own = data.essays.filter((e) => e.studentId === data.student.id);
  if (own.length === 0) return null;
  return (
    <div className="mt-6" aria-label="مقالاتي ودرجاتها واعتراضاتي">
      <SectionTitle sub="التقييم مهيكل عنصرًا بعنصر مع اقتباس حرفي من كلامك كدليل، والمجموع محسوب برمجيًا — ولا تُخصم أي درجة على الإملاء أو الأسلوب">
        ✍️ مقالاتي — التقييم بالعناصر وحق الاعتراض «راجع إجابتي»
      </SectionTitle>
      <div className="space-y-3">
        {own.map((e) => (
          <article key={e.id} className="glass rounded-[var(--radius)] p-4">
            <p className="text-sm font-bold">{e.questionPrompt}</p>
            <blockquote className="mt-1.5 rounded-lg bg-[var(--surface2)] p-2.5 text-sm leading-relaxed text-[var(--dim)]">«{e.answer}»</blockquote>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {e.status === "approved" && <Chip tone="green">الدرجة النهائية من المعلم الذكي (الوكيل): {e.teacherScore}/{e.maxScore}</Chip>}
              {e.status === "rejected" && <Chip tone="red">طلب الوكيل إعادة الكتابة</Chip>}
              {e.status === "pending" && e.provisionalScore !== null && <Chip tone="amber">درجة الوكيل بالعناصر: {e.provisionalScore}/{e.maxScore}</Chip>}
              {e.status === "pending" && e.provisionalScore === null && <Chip>بانتظار تصحيح المعلم الذكي (الوكيل)</Chip>}
              {e.appealStatus === 2 && <Chip tone="amber">🔁 اعترضت فأعاد الوكيل فحصها مرة ثانية — الدرجة المعروضة هي النهائية</Chip>}
            </div>
            {e.rubric.length > 0 && (
              <div className="mt-2 space-y-1.5">
                {e.rubric.map((r, i) => (
                  <div key={i} className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm">
                    <span className="font-bold">{r.element}</span>
                    <span className="font-mono-num ms-2 font-black text-[var(--gold)]">{r.awarded}/{r.max}</span>
                    {r.quote ? <span className="mt-0.5 block text-xs leading-relaxed text-[var(--dim)]">الدليل من كلامك حرفيًا: «{r.quote}»</span>
                      : <span className="mt-0.5 block text-xs text-[var(--red)]">لا دليل في إجابتك على هذا العنصر</span>}
                  </div>
                ))}
              </div>
            )}
            {e.feedback && <p className="mt-1.5 text-xs text-[var(--dim)]">ملاحظة: {e.feedback}</p>}
            {e.appealStatus !== 2 && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="text-xs font-extrabold">راجع إجابتي:</span>
                <button onClick={() => appeal.mutate({ essayId: e.id, mode: "recheck" })} disabled={appeal.isPending} className="rounded-full border border-[var(--gold)] px-3 py-1.5 text-xs font-bold text-[var(--gold)] disabled:opacity-50">🔁 إعادة الفحص بنظام العناصر</button>
                <button onClick={() => appeal.mutate({ essayId: e.id, mode: "escalate" })} disabled={appeal.isPending} className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-bold disabled:opacity-50">🔺 اطلب مراجعة ثانية مستقلة من الوكيل</button>
              </div>
            )}
          </article>
        ))}
      </div>
      {msg && <p className="mt-2 text-sm font-semibold">{msg}</p>}
    </div>
  );
}

type ExamState = {
  sessionId: number;
  qs: Question[];
  idx: number;
  answers: Record<number, number | null>;
  essays: Record<number, string>;
  marked: Set<number>;
  left: number;
  level: string;
  unitId?: number;
  examKey?: string;
};


/* ===== STANDALONE PLACEMENT EXAM (Mai, 2026-12-10) =====
   The placement exam does NOT live inside the «Questions & Exams»
   box and is NOT one of its stations: its button stands alone in
   the journey-start card, and pressing it starts the exam
   IMMEDIATELY in its own full-screen place (this runner's overlay)
   — no navigation into the exams tab, ever. Same server paper and
   one-attempt rule as every exam (startExam / submitExam with
   level «تحديد المستوى»). */
function PlacementRunner({ data, grade }: { data: Bootstrap; grade: number }) {
  const qc = useQueryClient();
  const [exam, setExam] = useState<ExamState | null>(null);
  const [note, setNote] = useState("");
  const [result, setResult] = useState<{ score: number; total: number } | null>(null);

  const submit = useMutation({
    mutationFn: async (ex: ExamState) => await api.submitExam({
      grade: grade as 1 | 2,
      level: "تحديد المستوى",
      sessionId: ex.sessionId,
      answers: ex.qs.map((q) => ({
        questionId: q.id,
        chosenIndex: q.type === "mcq" ? (ex.answers[q.id] ?? null) : null,
        essayText: q.type === "essay" ? (ex.essays[q.id] ?? "") : "",
      })),
    }),
    onSuccess: (r) => {
      setResult({ score: r.score, total: r.total });
      setExam(null);
      // Live patch: explanation unlocks the moment placement is
      // submitted — no refresh before «ابدأ الدرس» works.
      const pct = r.total ? Math.round((r.score / r.total) * 100) : 0;
      patchBootstrap(qc, (d) => ({
        ...d,
        student: { ...d.student, placement: { done: true, pct, level: pct >= 80 ? "متقدم" : pct >= 50 ? "متوسط" : "تأسيسي" } },
        attempts: [{ id: Math.max(0, ...d.attempts.map((a) => a.id)) + 1, grade: d.student.grade, level: "تحديد المستوى", examKey: "", score: r.score, total: r.total, createdAt: Date.now() }, ...d.attempts],
      }));
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
    },
    onError: (e) => { setNote(e instanceof Error ? e.message : "تعذّر تسليم الامتحان"); setExam(null); },
  });

  useEffect(() => {
    if (!exam) return;
    if (exam.left <= 0) { submit.mutate(exam); return; }
    const t = setTimeout(() => setExam((e) => (e ? { ...e, left: e.left - 1 } : e)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam?.left, exam === null]);

  const start = useMutation({
    mutationFn: async () => await api.startExam({ grade: grade as 1 | 2, level: "تحديد المستوى" }),
    onSuccess: (r) => {
      if (r.consumed) { setNote("امتحان تحديد المستوى اتعمل قبل كده — محاولة واحدة فقط (No Retake)، ونتيجته هي اللي حدّدت مستواك وفتحت لك الشرح."); return; }
      const qs = (r.questions.length ? r.questions : r.questionIds.map((id) => data.questions.find((q) => q.id === id)).filter((q): q is Question => Boolean(q))) as Question[];
      if (qs.length === 0) { setNote("لا توجد أسئلة معتمدة كافية لامتحان تحديد المستوى بعد"); return; }
      setNote("");
      setResult(null);
      setExam({ sessionId: r.sessionId, qs, idx: 0, answers: {}, essays: {}, marked: new Set(), left: r.minutes * 60, level: "تحديد المستوى" });
    },
    onError: (e) => setNote(e instanceof Error ? e.message : "تعذّر بدء امتحان تحديد المستوى"),
  });

  return (
    <div>
      <button onClick={() => start.mutate()} disabled={start.isPending} className="btn-gold mt-2 rounded-full px-4 py-2 text-xs disabled:opacity-50" aria-label="ابدأ امتحان تحديد المستوى الآن — بيبدأ فورًا في مكانه الخاص">
        {start.isPending ? "بيجهّز ورقة الامتحان…" : "📝 ابدأ امتحان تحديد المستوى"}
      </button>
      {note && <p className="mt-2 text-xs font-bold leading-relaxed text-[var(--amber)]" role="status">{note}</p>}
      {result && (
        <p className="mt-2 rounded-xl border border-[var(--green)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-bold leading-relaxed" role="status">
          ✓ خلّصت امتحان تحديد المستوى: نتيجتك {result.total ? Math.round((result.score / result.total) * 100) : 0}٪ — اتحدد مستواك، والشرح اتفتح لك على طول بمستواك. ابدأ من كارت الدرس الحالي!
        </p>
      )}
      {/* FULL-PAGE placement environment (Mai, 2026-12-10): the
          exam opens across the WHOLE page from its first question
          until the student submits, then the page returns to its
          normal shape. It is portaled to the document root on
          purpose: rendered in place, a transformed ancestor (tilt /
          glass cards) would trap the fixed layer into a partial
          box with its own narrow scrollbar and dead empty space —
          the exact defect in Mai's photo. */}
      {exam && createPortal(
        <div className="no-scrollbar fixed inset-0 z-50 overflow-y-auto exam-veil p-4 touch-pan-y" role="dialog" aria-label="وضع ليلة الامتحان — بيئة امتحان تحديد المستوى">
          <div className="mx-auto max-w-3xl">
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="font-display text-lg font-extrabold">🌙 وضع ليلة الامتحان — 📝 امتحان تحديد المستوى — {grade === 1 ? "أولى ثانوي" : "تانية ثانوي"}</span>
              <span className={`font-mono-num ms-auto rounded-full px-3 py-1 text-lg font-bold ${exam.left <= 60 ? "bg-[var(--red-soft)] text-[var(--red)]" : "bg-[var(--surface2)]"}`} aria-label="الوقت المتبقي">
                ⏱ {String(Math.floor(exam.left / 60)).padStart(2, "0")}:{String(exam.left % 60).padStart(2, "0")}
              </span>
              <button onClick={() => submit.mutate(exam)} disabled={submit.isPending} className="rounded-full bg-[var(--red)] px-4 py-2 text-sm font-extrabold text-white">
                {submit.isPending ? "بيصحّح…" : "تسليم الامتحان"}
              </button>
            </div>
            <div className="mb-3 flex flex-wrap gap-1.5" aria-label="شريط أرقام الأسئلة">
              {exam.qs.map((q, i) => {
                const answered = q.type === "essay" ? Boolean(exam.essays[q.id]?.trim()) : exam.answers[q.id] !== undefined && exam.answers[q.id] !== null;
                return (
                  <button key={q.id} onClick={() => setExam({ ...exam, idx: i })} aria-label={`السؤال ${i + 1}${answered ? " تمت إجابته" : " غير مُجاب"}`}
                    className={`font-mono-num h-9 w-9 rounded-lg text-sm font-bold ${answered ? "bg-[var(--green)] text-white" : "bg-[#d6d3cd] text-[#555]"} ${exam.idx === i ? "ring-2 ring-[var(--text)] ring-offset-2" : ""}`}>
                    {i + 1}
                  </button>
                );
              })}
            </div>
            {(() => {
              const q = exam.qs[exam.idx];
              if (!q) return (
                <article className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4" role="status">
                  <p className="text-sm font-bold leading-relaxed">أسئلة الامتحان بتتجهّز دلوقتي — لو الورقة مظهرتش كاملة، سلّم الامتحان وابدأه من جديد من زرار «ابدأ امتحان تحديد المستوى».</p>
                </article>
              );
              const unit = data.units.find((u) => u.id === q.unitId);
              return (
                <article className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="mb-1 text-xs font-bold text-[var(--dim)]">السؤال {exam.idx + 1} من {exam.qs.length} · وحدة: {unit?.title ?? ""} · نوعه: {QTYPE_LABEL[q.qtype] ?? "اختيار من متعدد"} · مستواه: {q.levelTag} · {q.points} درجات</p>
                  <h3 className="font-display mb-3 text-lg font-extrabold leading-relaxed">{q.prompt}</h3>
                  {q.type === "mcq" ? (
                    <div className="space-y-2" role="radiogroup" aria-label="اختيارات السؤال">
                      {q.options.map((op, i) => (
                        <button key={i} role="radio" aria-checked={exam.answers[q.id] === i}
                          onClick={() => setExam({ ...exam, answers: { ...exam.answers, [q.id]: i } })}
                          className={`block w-full rounded-xl border px-4 py-3 text-start text-sm font-semibold ${exam.answers[q.id] === i ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                          {["أ", "ب", "ج", "د", "هـ", "و"][i]} — {op}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="placement-essay-answer" className="mb-1 block text-sm font-bold">إجابتك المقالية</label>
                      <textarea id="placement-essay-answer" {...FIELDS.submitExam.answers.essayText} rows={6} value={exam.essays[q.id] ?? ""}
                        onChange={(e) => setExam({ ...exam, essays: { ...exam.essays, [q.id]: e.target.value } })}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm leading-relaxed" placeholder="اكتب إجابتك منظمة: تعريف، شرح، مثال…" />
                    </div>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button disabled={exam.idx === 0} onClick={() => setExam({ ...exam, idx: exam.idx - 1 })} className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-bold disabled:opacity-40">السابق</button>
                    <button disabled={exam.idx >= exam.qs.length - 1} onClick={() => setExam({ ...exam, idx: exam.idx + 1 })} className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-bold disabled:opacity-40">التالي</button>
                  </div>
                </article>
              );
            })()}
          </div>
        </div>
      , document.body)}
    </div>
  );
}

function ExamSection({ data, grade }: { data: Bootstrap; grade: number }) {
  const qc = useQueryClient();
  const [level, setLevel] = useState<(typeof LEVELS)[number]>(LEVELS[2]);
  const [partialUnitId, setPartialUnitId] = useState<number>(0);
  const [exam, setExam] = useState<ExamState | null>(null);
  const [nightMode, setNightMode] = useState(false);
  const [startErr, setStartErr] = useState("");
  // Exam reminder (Mai, 2026-12-12): AUTOMATIC — every exam has
  // a fixed announced hour (17:00 Cairo on its due day; the gate
  // exam with the next lesson's session), and the platform calls
  // the Telegram reminder itself at 16:00, one hour before, to
  // the student and his parent through the existing script
  // action. No manual button: the box only announces the hour.
  const [result, setResult] = useState<{ score: number; total: number; level: string; results: { questionId: number; correct: boolean; isEssay: boolean; correctIndex: number; explanation: string }[] } | null>(null);
  const gradeUnits = data.units.filter((u) => u.grade === grade);
  const firstDuePartial = gradeUnits.find((u) => (data.examLocks ?? []).some((x) => x.level === "جزئي" && x.unitId === u.id && !x.lock));
  const effPartialUnit = partialUnitId && gradeUnits.some((u) => u.id === partialUnitId) ? partialUnitId : (firstDuePartial?.id ?? gradeUnits[0]?.id ?? 0);

  const consumedFor = (lv: ExamLevel, unitId?: number): boolean => {
    const now = new Date();
    const dateStr = now.toISOString().slice(0, 10);
    const sessions = data.examSessions.filter((s) => s.grade === grade && s.status === "submitted");
    if (lv === "تحديد المستوى") return sessions.some((s) => s.examKey === `g${grade}:placement:once`);
    if (lv === "نهائي") return sessions.some((s) => s.examKey === `g${grade}:final:once`);
    if (lv === "جزئي") return sessions.some((s) => s.examKey === `g${grade}:partial:u${unitId ?? 0}:${dateStr}`);
    if (lv === "شهري") return false; // monthly by occurrence — the server lock says when all are done
    if (lv === "مراجعة") return sessions.filter((s) => s.level === "مراجعة" && s.status === "submitted").length >= 3;
    return false; // daily: the open slot is carried over, never blocked
  };

  // EXAM STATIONS LOCKED UNTIL DUE (Mai, 2026-12-12): the locks
  // shown here are computed by the SERVER (data.examLocks) with
  // the identical rule startExam enforces — placement alone open
  // for a new student; جزئي after the whole unit taught +
  // homework, شهري after a full month of lessons, مراجعة after
  // the whole grade + monthly (one per review day), نهائي after
  // all three review days. A cached bootstrap without examLocks
  // locks everything rather than opening it.
  const stationLock = (lv: ExamLevel, unitId?: number): string | null => {
    if (lv === "تحديد المستوى") {
      return data.student.placement.done ? "🔒 امتحان تحديد المستوى اتعمل خلاص — محاولة واحدة فقط." : null;
    }
    const row = (data.examLocks ?? []).find((x) => x.level === lv && x.unitId === (lv === "جزئي" ? (unitId ?? 0) : 0));
    if (!row) return "🔒 مقفول لحد معاده — الامتحان ده مش هيتفتح قبل وقته المستحق.";
    return row.lock;
  };
  const selLock = stationLock(level.label, level.label === "جزئي" ? effPartialUnit : undefined);
  // The placement exam is NOT a station of this box (Mai, 2026-12-10):
  // it lives alone in the journey-start card and starts there at
  // once — this grid holds only the five timed stations.
  const STATIONS = LEVELS.filter((l) => l.label !== "تحديد المستوى");
  // On first open, preselect the first station that can actually be
  // started (never a locked or consumed one).
  useEffect(() => {
    const firstOpen = STATIONS.find((l) => !stationLock(l.label, l.label === "جزئي" ? effPartialUnit : undefined) && !consumedFor(l.label, l.label === "جزئي" ? effPartialUnit : undefined));
    if (firstOpen && (stationLock(level.label, level.label === "جزئي" ? effPartialUnit : undefined) || consumedFor(level.label, level.label === "جزئي" ? effPartialUnit : undefined))) {
      setLevel(firstOpen);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Scroll-to-target: a started exam / a fresh result scrolls into
  // view and flashes, so the press is visibly answered.
  useEffect(() => { if (exam) revealById("exam-paper", "start", 130); }, [exam?.sessionId]);
  useEffect(() => { if (result) revealById("exam-result", "start", 130); }, [result]);

  const submit = useMutation({
    mutationFn: async (ex: ExamState) => await api.submitExam({
      grade: grade as 1 | 2,
      level: ex.level as ExamLevel,
      sessionId: ex.sessionId,
      answers: ex.qs.map((q) => ({
        questionId: q.id,
        chosenIndex: q.type === "mcq" ? (ex.answers[q.id] ?? null) : null,
        essayText: q.type === "essay" ? (ex.essays[q.id] ?? "") : "",
      })),
    }),
    onSuccess: (r, ex) => {
      setResult({ ...r, level: ex.level });
      setExam(null);
      // Live patch: a partial exam at 70%+ marks its unit
      // «متقنة ✓» on the map immediately.
      patchBootstrap(qc, (d) => {
        let out: Bootstrap = {
          ...d,
          attempts: [{ id: Math.max(0, ...d.attempts.map((a) => a.id)) + 1, grade: d.student.grade, level: ex.level, examKey: ex.examKey ?? "", score: r.score, total: r.total, createdAt: Date.now() }, ...d.attempts],
        };
        if (ex.level === "جزئي" && ex.unitId && r.total && r.score / r.total >= 0.7) {
          out = {
            ...out,
            gates: [...out.gates.filter((g) => g.unitId !== ex.unitId), { unitId: ex.unitId, passed: true }],
            progress: out.progress.some((x) => x.unitId === ex.unitId)
              ? out.progress.map((x) => (x.unitId === ex.unitId ? { ...x, status: "mastered", score: 100, updatedAt: Date.now() } : x))
              : [...out.progress, { unitId: ex.unitId, status: "mastered", score: 100, updatedAt: Date.now() }],
          };
        }
        return out;
      });
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
    },
    onError: (e) => { setStartErr(e instanceof Error ? e.message : "تعذّر تسليم الامتحان"); setExam(null); },
  });

  useEffect(() => {
    if (!exam) return;
    if (exam.left <= 0) { submit.mutate(exam); return; }
    const t = setTimeout(() => setExam((e) => (e ? { ...e, left: e.left - 1 } : e)), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam?.left, exam === null]);

  const startMut = useMutation({
    mutationFn: async () => await api.startExam({
      grade: grade as 1 | 2,
      level: level.label,
      unitId: level.label === "جزئي" ? effPartialUnit : undefined,
    }),
    onSuccess: (r) => {
      if (r.consumed) { setStartErr("هذا الامتحان استُهلكت محاولته الوحيدة — نظام المنصة يمنع إعادة أي امتحان بعد تسليمه أو انتهاء وقته (No Retake)."); return; }
      const qs = (r.questions.length ? r.questions : r.questionIds.map((id) => data.questions.find((q) => q.id === id)).filter((q): q is Question => Boolean(q))) as Question[];
      if (qs.length === 0) { setStartErr("لا توجد أسئلة معتمدة كافية لهذا الامتحان بعد"); return; }
      setStartErr("");
      setResult(null);
      setExam({ sessionId: r.sessionId, qs, idx: 0, answers: {}, essays: {}, marked: new Set(), left: r.minutes * 60, level: level.label, unitId: level.label === "جزئي" ? effPartialUnit : undefined });
    },
    onError: (e) => setStartErr(e instanceof Error ? e.message : "تعذّر بدء الامتحان"),
  });

  const review = useMutation({
    mutationFn: async (v: { mistakeId: number; remembered: boolean }) => await api.reviewMistake(v),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["bootstrap"] }),
  });
  const dueMistakes = data.mistakes.filter((m) => !m.resolved);
  const resolvedCount = data.mistakes.filter((m) => m.resolved).length;

  return (
    <div>
      <SectionTitle sub="كل امتحان بوضع ليلة الامتحان، وأسئلته بيبتكرها المعلم الذكي (الوكيل) بنفسه من كتاب المدرسة — أسئلة أفكار وتفكير بمستويات متدرجة، مش من بنك أسئلة جاهز">📝 محاكاة بيئة الامتحان الرسمي — Exam Sandbox</SectionTitle>

      {data.gateExam.required && !data.gateExam.satisfied && data.gateExam.canStart && (
        <div className="mb-4 rounded-[var(--radius)] border-2 border-[var(--gold)] bg-[var(--amber-soft)] p-4" role="status" aria-label="امتحان البوابة التراكمي قبل الدرس الجديد">
          <p className="text-sm font-black">📝 جه وقت {data.gateExam.isUnitExam ? `امتحان وحدة «${data.gateExam.prevUnitTitle}» التراكمي` : "الامتحان التراكمي على الدروس اللي فاتت"} — قبل شرح درس «{data.gateExam.targetTitle}»</p>
          <p className="mt-0.5 text-xs font-semibold leading-relaxed text-[var(--dim)]">
            ده امتحان بداية الحصة: {data.gateExam.questionCount} سؤال على {data.gateExam.prevCount} درس سابق{data.gateExam.isUnitExam ? " (الوحدة المشروحة كلها وكل اللي قبلها)" : ""}، وبيتحل في محادثة الشرح نفسها دلوقتي — معاد الحصة جه والواجب اتسلّم، ولازم تجيب فيه ٥٠٪ على الأقل صح عشان شرح الدرس الجديد يتفتح؛ أقل من كده الدرس يفضل مقفول وتعيد الامتحان بأسئلة جديدة.
          </p>
        </div>
      )}

      {!exam && !result && (
        <div className="glass rounded-[var(--radius)] p-4">
          <p className="mb-3 text-sm text-[var(--dim)]">محطات القياس لصفّك الحالي ({grade === 1 ? "أولى ثانوي" : "تانية ثانوي بكالوريا"}) — كل ورقة بيبتكرها الوكيل بنفسه من الدروس المشروحة بس، بأسئلة أفكار وتفكير غير مباشر متدرجة المستويات (سهل ومتوسط وصعب تحليلي) وبأنواع متنوعة. 🔒 <b>وكل امتحان هنا مقفول ومش قابل للضغط لحد ما ييجي وقته في التسلسل</b>، ولكل امتحان ساعة محددة معلنة: <b>الساعة ٥ المغرب في يومه المستحق</b> (وامتحان البوابة مع حصة الدرس اللي بعده الساعة ٥)، والمنصة بتبعت تنبيه تيليجرام تلقائيًا <b>الساعة ٤ المغرب، قبلها بساعة</b>، للطالب وولي الأمر. (امتحان تحديد المستوى مش هنا أصلًا — مكانه زراره الخاص في كارت «بداية رحلتك» فوق، وبيبدأ من هناك فورًا.)</p>
          <div className="mb-4 grid grid-cols-2 gap-2 lg:grid-cols-3" role="group" aria-label="محطات الامتحان">
            {STATIONS.map((l) => {
              const consumed = consumedFor(l.label, l.label === "جزئي" ? effPartialUnit : undefined);
              const lock = stationLock(l.label, l.label === "جزئي" ? effPartialUnit : undefined);
              return (
                <button key={l.label} onClick={() => { setLevel(l); revealById("exam-start-controls", "center", 110); }} aria-pressed={level.label === l.label} disabled={consumed || lock !== null} aria-disabled={consumed || lock !== null || undefined}
                  className={`rounded-xl border p-3 text-start ${level.label === l.label ? "border-[var(--gold)] bg-[var(--accent-soft)]" : "border-[var(--border)] bg-[var(--surface)]"} ${consumed || lock ? "cursor-not-allowed opacity-55" : ""}`}>
                  <span className="font-display block text-base font-extrabold">{lock ? "🔒 " : ""}{l.label} {consumed && <span className="text-xs text-[var(--red)]">🔒 استُهلكت المحاولة</span>}</span>
                  <span className="block text-xs leading-relaxed text-[var(--dim)]">{l.desc}</span>
                  {lock && <span className="mt-1 block text-xs font-bold leading-relaxed text-[var(--amber)]">{lock}</span>}
                  <span className="font-mono-num mt-1 block text-xs font-bold">{l.count} سؤال · {l.minutes} دقيقة · محاولة واحدة فقط</span>
                  <span className="mt-0.5 block text-[11px] font-extrabold text-[var(--gold)]">🕔 معاده الساعة ٥ المغرب في يومه المستحق · 🔔 تنبيه تلقائي ٤ المغرب ليك ولولي أمرك</span>
                </button>
              );
            })}
          </div>
          {level.label === "جزئي" && (
            <div className="mb-3">
              <label htmlFor="partial-unit" className="mb-1 block text-sm font-bold">وحدة امتحان الجزئية (اجتيازه 70٪+ أحد مسارَي فتح الوحدة التالية — المسار التاني بوابة الإتقان في محادثة الشرح: إجابتان صحيحتان مستقلتان)</label>
              <select id="partial-unit" value={effPartialUnit} onChange={(e) => setPartialUnitId(Number(e.target.value))}
                className="w-full max-w-md rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-semibold">
                {gradeUnits.map((u) => {
                  const lock = stationLock("جزئي", u.id);
                  return <option key={u.id} value={u.id}>{lock ? "🔒 " : ""}{u.orderIdx}. {u.title}{lock ? " — مقفول لحد ما الوحدة كلها تتشرح وواجباتها تتسلّم" : " — جه معاده"}</option>;
                })}
              </select>
            </div>
          )}
          <div id="exam-start-controls" className="flex scroll-mt-24 flex-wrap items-center gap-2">
            <button onClick={() => startMut.mutate()} disabled={startMut.isPending || selLock !== null || consumedFor(level.label, level.label === "جزئي" ? effPartialUnit : undefined)} className="btn-gold rounded-full px-6 py-2.5 text-sm disabled:opacity-50">
              {selLock ? `🔒 امتحان ${level.label} مقفول لسه` : startMut.isPending ? "الوكيل بيبتكر أسئلة الامتحان…" : `🚀 ابدأ امتحان ${level.label}`}
            </button>
            <button onClick={() => setNightMode((n) => !n)} aria-pressed={nightMode} className={`rounded-full border px-4 py-2.5 text-sm font-bold ${nightMode ? "border-[var(--gold)] text-[var(--gold)]" : "border-[var(--border)] text-[var(--dim)]"}`}>
              🌙 وضع ليلة الامتحان {nightMode ? "مفعّل" : ""}
            </button>
            <span className="rounded-full border border-[var(--gold)] bg-[var(--amber-soft)] px-4 py-2.5 text-sm font-extrabold text-[var(--gold)]" role="status">
              🔔 كل امتحان معاده الساعة ٥ المغرب في يومه المستحق — والتنبيه بيتبعت تلقائيًا من المنصة الساعة ٤ المغرب، قبلها بساعة، ليك ولولي أمرك على تيليجرام
            </span>
          </div>
          {selLock && <p className="mt-2 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2 text-xs font-bold leading-relaxed" role="status">🔒 {selLock} — الامتحانات بتتفتح بالترتيب لما ييجي وقتها بس، مش قبل كده أبدًا.</p>}
          {startErr && <p className="mt-2 text-sm font-semibold text-[var(--red)]">{startErr}</p>}
          
          {nightMode && <Flashcards data={data} grade={grade} />}
          {data.attempts.some((a) => a.level !== "اختبار درس") && (
            <div className="mt-4 border-t border-[var(--border)] pt-3">
              <h4 className="mb-2 text-sm font-extrabold">محاولاتك السابقة</h4>
              <div className="flex flex-wrap gap-2">
                {data.attempts.filter((a) => a.level !== "اختبار درس").slice(0, 8).map((a) => (
                  <Chip key={a.id}>{a.level}: {a.total ? Math.round((a.score / a.total) * 100) : 0}٪ · {fmtDate(a.createdAt)}</Chip>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {result && (
        <div id="exam-result" className="scroll-mt-24 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className="font-display text-2xl font-black">{result.total ? Math.round((result.score / result.total) * 100) : 0}٪</span>
            <span className="text-sm text-[var(--dim)]">درجة الأسئلة الموضوعية: {result.score} من {result.total} — الأسئلة المقالية تُرسل للمدرس لاعتماد درجتها.</span>
            <button onClick={() => setResult(null)} className="ms-auto rounded-full bg-[var(--accent)] px-4 py-2 text-sm font-bold text-white">امتحان جديد</button>
          </div>
          {result.level === "تحديد المستوى" && (
            <div className="mb-4 rounded-xl border border-[var(--gold)] bg-[var(--amber-soft)] p-3">
              <p className="mb-2 text-sm font-extrabold">🧭 التشخيص التكيفي لكل وحدة — من أين تبدأ رحلتك؟</p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {gradeUnits.map((u) => {
                  const rs = result.results.filter((r) => { const q = data.questions.find((x) => x.id === r.questionId); return q?.unitId === u.id && !r.isEssay; });
                  if (rs.length === 0) return <p key={u.id} className="text-xs text-[var(--dim)]">{u.title}: لا أسئلة في هذه الورقة — شخّصها بامتحان جزئية (حتى 15 سؤالًا تشخيصيًا عبر الجزئيات)</p>;
                  const pctU = Math.round((rs.filter((r) => r.correct).length / rs.length) * 100);
                  return (
                    <p key={u.id} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface)] px-2.5 py-1.5 text-xs font-bold">
                      <span>{u.title}</span>
                      <span style={{ color: pctU >= 80 ? "#10b981" : pctU >= 50 ? "#f59e0b" : "#f87171" }}>{pctU}٪ — {pctU >= 80 ? "ابدأ بما بعدها" : pctU >= 50 ? "راجع سريعًا ثم تقدّم" : "ابدأ شرحها من الاستوديو"}</span>
                    </p>
                  );
                })}
              </div>
            </div>
          )}
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {result.results.map((r, i) => {
              const q = data.questions.find((x) => x.id === r.questionId);
              if (!q) return null;
              return (
                <article key={r.questionId} className={`rounded-xl border p-3 ${r.isEssay ? "border-[var(--amber)] bg-[var(--amber-soft)]" : r.correct ? "border-[var(--green)] bg-[var(--accent-soft)]" : "border-[var(--red)] bg-[var(--red-soft)]"}`}>
                  <p className="text-sm font-bold">{i + 1}. {q.prompt}</p>
                  <p className="mt-1 text-sm">
                    {r.isEssay ? "✍️ إجابة مقالية — بيصححها المعلم الذكي (الوكيل) بنظام العناصر ودرجتها النهائية هتظهر في «مقالاتي»." : r.correct ? "✅ إجابة صحيحة." : `❌ الإجابة الصحيحة: ${q.options[r.correctIndex] ?? ""} — وأُضيف السؤال إلى دفتر أخطائك للمراجعة المتباعدة.`}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">التفسير من الكتاب: {r.explanation}</p>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Full-page exam environment, portaled to the document root
          for the same reason as the placement runner: no transformed
          ancestor can trap it into a partial scroll box. It covers
          the whole page until the student submits. */}
      {exam && createPortal(
        <div id="exam-paper" className="no-scrollbar fixed inset-0 z-50 overflow-y-auto exam-veil p-4 touch-pan-y" role="dialog" aria-label="وضع ليلة الامتحان — بيئة الامتحان">
          <div className="mx-auto max-w-3xl">
            <div className="mb-3 flex flex-wrap items-center gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3">
              <span className="font-display text-lg font-extrabold">🌙 وضع ليلة الامتحان — امتحان {exam.level} — {grade === 1 ? "أولى ثانوي" : "تانية ثانوي"}</span>
              <span className={`font-mono-num ms-auto rounded-full px-3 py-1 text-lg font-bold ${exam.left <= 60 ? "bg-[var(--red-soft)] text-[var(--red)]" : "bg-[var(--surface2)]"}`} aria-label="الوقت المتبقي">
                ⏱ {String(Math.floor(exam.left / 60)).padStart(2, "0")}:{String(exam.left % 60).padStart(2, "0")}
              </span>
              <button onClick={() => submit.mutate(exam)} disabled={submit.isPending} className="rounded-full bg-[var(--red)] px-4 py-2 text-sm font-extrabold text-white">
                {submit.isPending ? "بيصحّح…" : "تسليم الامتحان"}
              </button>
            </div>

            {/* Question number strip */}
            <div className="mb-3 flex flex-wrap gap-1.5" aria-label="شريط أرقام الأسئلة">
              {exam.qs.map((q, i) => {
                const answered = q.type === "essay" ? Boolean(exam.essays[q.id]?.trim()) : exam.answers[q.id] !== undefined && exam.answers[q.id] !== null;
                const marked = exam.marked.has(q.id);
                const cls = marked ? "bg-[#f59e0b] text-white" : answered ? "bg-[var(--green)] text-white" : "bg-[#d6d3cd] text-[#555]";
                return (
                  <button key={q.id} onClick={() => setExam({ ...exam, idx: i })} aria-label={`السؤال ${i + 1}${marked ? " مؤجل للمراجعة" : answered ? " تمت إجابته" : " غير مُجاب"}`}
                    className={`font-mono-num h-9 w-9 rounded-lg text-sm font-bold ${cls} ${exam.idx === i ? "ring-2 ring-[var(--text)] ring-offset-2" : ""}`}>
                    {i + 1}
                  </button>
                );
              })}
              <span className="ms-2 flex items-center gap-2 self-center text-[11px] text-[var(--dim)]">
                <span className="inline-block h-3 w-3 rounded bg-[var(--green)]" /> مُجاب
                <span className="inline-block h-3 w-3 rounded bg-[#f59e0b]" /> مؤجل للمراجعة
                <span className="inline-block h-3 w-3 rounded bg-[#d6d3cd]" /> غير مُجاب
              </span>
            </div>

            {(() => {
              const q = exam.qs[exam.idx];
              if (!q) return null;
              const unit = data.units.find((u) => u.id === q.unitId);
              return (
                <article className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
                  <p className="mb-1 text-xs font-bold text-[var(--dim)]">السؤال {exam.idx + 1} من {exam.qs.length} · وحدة: {unit?.title ?? ""} · نوعه: {QTYPE_LABEL[q.qtype] ?? "اختيار من متعدد"} · مستواه: {q.levelTag} · صعوبته المعايَرة: {q.difficulty === 1 ? "سهل" : q.difficulty === 3 ? "صعب" : "متوسط"} · {q.points} درجات {q.code && <>· كوده الثابت: <span className="font-mono-num" dir="ltr">{q.code}</span></>}</p>
                  <h3 className="font-display mb-3 text-lg font-extrabold leading-relaxed">{q.prompt}</h3>
                  {q.type === "mcq" ? (
                    <div className="space-y-2" role="radiogroup" aria-label="اختيارات السؤال">
                      {q.options.map((op, i) => (
                        <button key={i} role="radio" aria-checked={exam.answers[q.id] === i}
                          onClick={() => setExam({ ...exam, answers: { ...exam.answers, [q.id]: i } })}
                          className={`block w-full rounded-xl border px-4 py-3 text-start text-sm font-semibold ${exam.answers[q.id] === i ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                          {["أ", "ب", "ج", "د", "هـ", "و"][i]} — {op}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <div>
                      <label htmlFor="essay-answer" className="mb-1 block text-sm font-bold">إجابتك المقالية (بيصححها المعلم الذكي (الوكيل) نهائيًا بنظام عناصر الإجابة Rubric مع اقتباس الدليل من إجابتك)</label>
                      <textarea id="essay-answer" {...FIELDS.submitExam.answers.essayText} rows={6} value={exam.essays[q.id] ?? ""}
                        onChange={(e) => setExam({ ...exam, essays: { ...exam.essays, [q.id]: e.target.value } })}
                        className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm leading-relaxed" placeholder="اكتب إجابتك منظمة: تعريف، شرح، مثال…" />
                    </div>
                  )}
                  {q.qtype === "code" && <PracticalToggle question={q} lessonLabel={unit?.title ?? "الدرس الحالي"} />}
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button disabled={exam.idx === 0} onClick={() => setExam({ ...exam, idx: exam.idx - 1 })} className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-bold disabled:opacity-40">السابق</button>
                    <button disabled={exam.idx >= exam.qs.length - 1} onClick={() => setExam({ ...exam, idx: exam.idx + 1 })} className="rounded-full border border-[var(--border)] px-4 py-2 text-sm font-bold disabled:opacity-40">التالي</button>
                    <button onClick={() => {
                      const marked = new Set(exam.marked);
                      if (marked.has(q.id)) marked.delete(q.id); else marked.add(q.id);
                      setExam({ ...exam, marked });
                    }} aria-pressed={exam.marked.has(q.id)}
                      className={`rounded-full px-4 py-2 text-sm font-bold ${exam.marked.has(q.id) ? "bg-[#f59e0b] text-white" : "border border-[#f59e0b] text-[var(--amber)]"}`}>
                      🚩 {exam.marked.has(q.id) ? "إلغاء التأجيل" : "تأجيل للمراجعة"}
                    </button>
                  </div>
                </article>
              );
            })()}
          </div>
        </div>
      , document.body)}

      {!exam && <DiagnosisPanel data={data} grade={grade} />}
      <MyEssays data={data} />

      {/* Mistake notebook — framed in the error card's own red so the
          section reads as one separated block when the student lands
          here from the «أخطاء في دفتر الأخطاء» stat card. */}
      <div id="error-notebook" className="mt-6 scroll-mt-24 rounded-[var(--radius)] p-3.5 sm:p-4"
        style={{ border: "1.5px solid rgba(242,109,109,0.55)", background: "linear-gradient(170deg, rgba(255,250,250,0.84), rgba(253,238,238,0.84))", boxShadow: "0 0 0 2px #f8717199, 0 0 22px #f8717173, 0 0 44px #f8717140, 0 12px 26px rgba(3,8,20,0.35)" }}>
        {/* Light header band (Mai's clarity pass): big short title
            matching the red mistakes stat card + count chips, and the
            spaced-review rhythm shown as day chips instead of an
            explanation paragraph. */}
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3.5" style={{ background: "linear-gradient(150deg, #ffffff, #fdeeee)", border: "1.5px solid rgba(242,109,109,0.6)" }}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[22px]" style={{ background: "#ffffff", border: "2px solid #f87171" }} aria-hidden>📕</span>
          <p className="font-display text-xl font-black" style={{ color: "#16324f" }}>دفتر الأخطاء</p>
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "#fbdede", color: "#d63a3a" }}>🔔 {data.mistakes.filter((m) => !m.resolved && m.nextReview <= Date.now()).length} مستحقة الآن</span>
            {resolvedCount > 0 && <span className="rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "#dff5e6", color: "#0f9d4c" }}>✓ {resolvedCount} اتقنتها نهائيًا</span>}
          </span>
        </div>
        <div className="mb-3.5 flex flex-wrap items-center gap-1.5" aria-label="مواعيد المراجعة المتباعدة">
          <span className="text-xs font-black" style={{ color: "#4a6076" }}>🔁 المراجعة بعد:</span>
          {[1, 3, 7, 14, 30].map((d) => (
            <span key={d} className="font-mono-num rounded-full px-2.5 py-0.5 text-[11px] font-black" style={{ background: "rgba(242,109,109,0.10)", color: "#d63a3a", border: "1px solid rgba(214,58,58,0.45)" }}>{d} {d === 1 ? "يوم" : "أيام"}</span>
          ))}
        </div>
        {/* Visual error log: which concepts the student errs in most */}
        {(() => {
          const byUnit = new Map<string, number>();
          for (const m of data.mistakes) byUnit.set(m.unitTitle || "أخرى", (byUnit.get(m.unitTitle || "أخرى") ?? 0) + 1);
          const rows = [...byUnit.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
          const max = rows[0]?.[1] ?? 1;
          if (rows.length === 0) return null;
          return (
            <div className="glass mb-4 rounded-[var(--radius)] p-3.5" aria-label="المخطط البصري للأخطاء حسب الوحدة">
              <p className="font-display mb-2 text-sm font-extrabold">📊 مخطط أخطائك البصري — أكتر مفاهيم بتغلط فيها</p>
              <div className="grid gap-x-5 gap-y-1.5 lg:grid-cols-2">
                {rows.map(([title, count]) => (
                  <div key={title} className="flex items-center gap-2 text-xs">
                    <span className="w-36 shrink-0 truncate font-semibold">{title}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-black/30">
                      <div className="lux-bar h-full rounded-full bg-[var(--red)]" style={{ width: `${Math.round((count / max) * 100)}%` }} />
                    </div>
                    <span className="font-mono-num font-bold">{count}</span>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-[var(--dim)]">الأخطاء دي بتتجدول تلقائيًا في المراجعة المتباعدة (1، 3، 7، 14، 30 يوم) وبتفضل ترجع لحد ما تتقنها نهائيًا.</p>
            </div>
          );
        })()}
        {dueMistakes.length === 0 ? (
          <EmptyNote>لا توجد أخطاء بانتظار المراجعة — دفتر أخطائك نظيف. أخطاء الامتحانات القادمة ستظهر هنا تلقائيًا.</EmptyNote>
        ) : (
          <div className="grid items-start gap-3 lg:grid-cols-2">
            {dueMistakes.map((m) => {
              const due = m.nextReview <= Date.now();
              return (
                <article key={m.id} className={`rounded-[var(--radius)] border p-3.5 ${due ? "border-[var(--red)] bg-[var(--surface)]" : "border-[var(--border)] bg-[var(--surface)] opacity-80"}`}>
                  <div className="mb-1 flex flex-wrap items-center gap-2">
                    <Chip tone={due ? "red" : "amber"}>{due ? "🔔 مستحقة الآن" : `⏳ ${dueLabel(m.nextReview)}`}</Chip>
                    <Chip>{m.unitTitle}</Chip>
                    <span className="text-xs text-[var(--dim)]">مرحلة التكرار {m.stage + 1} من 5</span>
                  </div>
                  <p className="text-sm font-bold">{m.prompt}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">
                    إجابتك الخاطئة: {m.chosenIndex >= 0 ? (m.options[m.chosenIndex] ?? "—") : "لم تُجب"} · الصحيحة: <b className="text-[var(--green)]">{m.options[m.correctIndex] ?? ""}</b>
                    <br />{m.explanation}
                  </p>
                  {due && (
                    <div className="mt-2 flex gap-2">
                      <span className="self-center text-xs font-bold">هل تذكّرت الإجابة الصحيحة قبل رؤيتها؟</span>
                      <button onClick={() => review.mutate({ mistakeId: m.id, remembered: true })} className="rounded-full bg-[var(--green)] px-3 py-1.5 text-xs font-bold text-white">نعم، تذكّرتها ✓</button>
                      <button onClick={() => review.mutate({ mistakeId: m.id, remembered: false })} className="rounded-full border border-[var(--red)] px-3 py-1.5 text-xs font-bold text-[var(--red)]">لا، أعدها غدًا</button>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* Exam-night flashcards (Mai, 2026-12-12): ONLY lessons already
   taught — never the whole grade's key points, so a locked
   lesson's content can never leak through the exams box. */
function Flashcards({ data, grade }: { data: Bootstrap; grade: number }) {
  const cards = useMemo(() => {
    const out: { front: string; back: string; unit: string }[] = [];
    for (const u of data.units.filter((x) => x.grade === grade)) {
      u.lessons.forEach((lesson, li) => {
        if (!data.partChecks.some((x) => x.unitId === u.id && x.lessonIdx === li + 1 && x.passed)) return;
        out.push({ front: `درس «${lesson.title}» — إيه فكرته الأساسية؟`, back: lesson.summary, unit: u.title });
        for (const p of lessonKeyPoints(u, li)) {
          const [head, ...rest] = p.split(":");
          out.push({ front: `${lesson.title} — ${head?.trim() ?? p}`, back: rest.join(":").trim() || p, unit: u.title });
        }
      });
    }
    return out.slice(0, 24);
  }, [data, grade]);
  const [idx, setIdx] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const card = cards[idx];
  if (!card) return (
    <div className="mt-4 rounded-2xl border border-[var(--gold)] bg-black/25 p-4" role="status">
      <p className="text-sm font-extrabold text-[var(--gold)]">🌙 بطاقات ليلة الامتحان مقفولة لسه — بتتفتح على الدروس اللي اتشرحت بس، ولسه مفيش درس مشروح يتعمل عليه بطاقات.</p>
    </div>
  );
  return (
    <div className="mt-4 rounded-2xl border border-[var(--gold)] bg-black/25 p-4">
      <p className="mb-2 text-sm font-extrabold text-[var(--gold)]">🌙 بطاقات التلخيص (Flashcards) — اضغط البطاقة لقلبها · بطاقة {idx + 1} من {cards.length}</p>
      <div className="flip-persp mx-auto max-w-md">
        <button onClick={() => setFlipped((f) => !f)} aria-label={`بطاقة تلخيص: ${card.front} — اضغط لعرض الإجابة`}
          className="block w-full text-start">
          <div className={`flip-inner min-h-36 ${flipped ? "flipped" : ""}`}>
            <div className="flip-face glass flex min-h-36 items-center justify-center rounded-2xl p-5 text-center">
              <p className="font-display text-lg font-extrabold leading-relaxed">{card.front}</p>
            </div>
            <div className="flip-face flip-back flex min-h-36 items-center justify-center rounded-2xl border border-[var(--gold)] bg-[var(--amber-soft)] p-5 text-center">
              <p className="text-base font-bold leading-relaxed">{card.back}</p>
            </div>
          </div>
        </button>
      </div>
      <div className="mt-3 flex justify-center gap-2">
        <button onClick={() => { setIdx(Math.max(0, idx - 1)); setFlipped(false); }} disabled={idx === 0} className="rounded-full border border-[var(--border)] px-4 py-1.5 text-xs font-bold disabled:opacity-40">السابق</button>
        <button onClick={() => { setIdx(Math.min(cards.length - 1, idx + 1)); setFlipped(false); }} disabled={idx >= cards.length - 1} className="btn-gold rounded-full px-4 py-1.5 text-xs disabled:opacity-40">التالي</button>
      </div>
    </div>
  );
}

/* ---------------- Videos ---------------- */

function VideosSection({ data, grade }: { data: Bootstrap; grade: number }) {
  const qc = useQueryClient();
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [results, setResults] = useState<Record<number, { correct: boolean; correctIndex: number }>>({});
  const answer = useMutation({
    mutationFn: async (v: { videoId: number; chosenIndex: number }) => await api.answerPractice({ context: "video", ...v }),
    onSuccess: (r, v) => { setResults((prev) => ({ ...prev, [v.videoId]: r })); qc.invalidateQueries({ queryKey: ["bootstrap"] }); },
  });
  // ONLY the student's own grade AND track (Mai, 2026-12-15:
  // «لما بنضغط على زر اللي بيظهر فيديوهات القناة عاوزاه على نفس
  // المسار والسنة»), in curriculum order — unit by unit, lesson by
  // lesson — never the other grade's or the other track's videos.
  const unitOrder = new Map(data.units.filter((u) => u.grade === grade).map((u) => [u.title, u.orderIdx]));
  const videos = data.videos
    .filter((v) => v.grade === grade && v.track === data.student.track && v.status === "approved")
    .sort((a, b) => (unitOrder.get(a.unitTitle) ?? 99) - (unitOrder.get(b.unitTitle) ?? 99) || a.lessonIdx - b.lessonIdx || a.id - b.id);
  const gradeTrackLabel = `${grade === 1 ? "أولى ثانوي" : "تانية ثانوي"} — ${data.student.track === "languages" ? "لغات" : "عربي"}`;
  return (
    <div>
      <SectionTitle sub={`فيديوهات قناة المنصة على يوتيوب الخاصة بـ${gradeTrackLabel} بس، مرتبة بترتيب دروسك — اضغط أي فيديو وهيتنقل بيك للفيديو نفسه على قناة اليوتيوب، وبعد كل فيديو فحص فهم سريع هنا`}>
        🎬 فيديوهات الشرح المعتمدة
      </SectionTitle>
      {videos.length === 0 ? (
        <EmptyNote>لا توجد فيديوهات على قناة المنصة لـ{gradeTrackLabel} بعد. أول ما ينزل فيديو على القناة لسنتك ومسارك هيظهر هنا تلقائيًا مربوط بدرسه.</EmptyNote>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {videos.map((v) => (
            <article key={v.id} className="overflow-hidden rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
              {/* No internal playback (Mai, 2026-12-12): pressing the
                  video takes the student OUT of the platform to the
                  video itself on the YouTube channel — the whole
                  cover, the title and the button are that link
                  (with ?t= when the lesson's minute is known). */}
              <a href={`https://www.youtube.com/watch?v=${v.youtubeId}${v.timestampSec > 0 ? `&t=${v.timestampSec}s` : ""}`}
                target="_blank" rel="noreferrer"
                aria-label={`افتح فيديو «${v.title}» على قناة اليوتيوب`}
                className="relative block aspect-video w-full overflow-hidden bg-[var(--surface2)]">
                {/* The video's OWN real YouTube thumbnail (Mai,
                    2026-12-12), owned in platform storage server-side. */}
                {v.thumbnailUrl ? (
                  <img src={v.thumbnailUrl} alt={`الصورة المصغرة لفيديو «${v.title}» من يوتيوب`} className="absolute inset-0 h-full w-full object-cover" loading="lazy" />
                ) : null}
                <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/25 px-4 text-center">
                  <span className="flex h-16 w-16 items-center justify-center rounded-full bg-[#ff0000] text-2xl text-white shadow-[0_0_22px_rgba(255,0,0,0.45)]" aria-hidden>▶</span>
                  <span className="text-sm font-extrabold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">اضغط واتنقل للفيديو على يوتيوب ←</span>
                  {v.durationLabel && <span className="text-xs font-bold text-white/90 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">⏱ {v.durationLabel}</span>}
                </span>
              </a>
              <div className="p-3.5">
                <h3 className="font-display font-extrabold leading-snug">
                  <a href={`https://www.youtube.com/watch?v=${v.youtubeId}${v.timestampSec > 0 ? `&t=${v.timestampSec}s` : ""}`}
                    target="_blank" rel="noreferrer" className="hover:text-[var(--gold)] hover:underline">
                    {v.title}
                  </a>
                </h3>
                <p className="mt-0.5 text-xs text-[var(--dim)]">{v.unitTitle}{v.durationLabel ? ` · ${v.durationLabel}` : ""}</p>
                <a href={`https://www.youtube.com/watch?v=${v.youtubeId}${v.timestampSec > 0 ? `&t=${v.timestampSec}s` : ""}`}
                  target="_blank" rel="noreferrer"
                  aria-label={`شاهد «${v.title}» على قناة اليوتيوب${v.timestampSec > 0 ? ` من الدقيقة ${Math.floor(v.timestampSec / 60)}:${String(v.timestampSec % 60).padStart(2, "0")}` : ""}`}
                  className="btn-gold mt-2 inline-block rounded-full px-4 py-2 text-xs">
                  ▶ شاهد على قناة اليوتيوب{v.timestampSec > 0 ? ` من الدقيقة ${Math.floor(v.timestampSec / 60)}:${String(v.timestampSec % 60).padStart(2, "0")}` : ""} ←
                </a>
                {v.quizQ && (
                  <div className="mt-3 rounded-xl bg-[var(--surface2)] p-3">
                    <p className="mb-2 text-xs font-extrabold text-[var(--amber)]">✅ فحص فهم بعد الفيديو</p>
                    <p className="mb-2 text-sm font-semibold">{v.quizQ}</p>
                    <div className="space-y-1.5">
                      {v.quizOptions.map((op, i) => {
                        const picked = picks[v.id] === i;
                        const revealed = results[v.id] !== undefined;
                        return (
                          <button key={i} disabled={picks[v.id] !== undefined || answer.isPending} onClick={() => {
                            setPicks({ ...picks, [v.id]: i });
                            answer.mutate({ videoId: v.id, chosenIndex: i });
                          }}
                            className={`block w-full rounded-lg border px-3 py-2 text-start text-sm ${revealed && i === results[v.id]?.correctIndex ? "border-[var(--green)] bg-[var(--accent-soft)] font-bold" : revealed && picked ? "border-[var(--red)] bg-[var(--red-soft)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                            {op}
                          </button>
                        );
                      })}
                    </div>
                    {results[v.id] && <p className="mt-1.5 text-xs">{results[v.id]!.correct ? "🎉 إجابة صحيحة +10 XP" : "راجع الفيديو مرة أخرى وستثبت المعلومة."}</p>}
                  </div>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
