import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import {
Chip, EmptyNote, SectionTitle, challengePlayable, challengeUnits, challengeUnlocked, fmtDate, statusOf, unitCompleted,
type Bootstrap, type Lang, type Question, type Unit,
} from "./shared";


/* واجبات + تحديات طالب ضد طالب + مراجعة — the homework panel is the
   in-platform Agent homework (created only by the homework button
   at the end of a completed session); the challenges board talks to
   the real bridge action (get_challenge_leaderboard). When the
   bridge does not answer, each panel says so honestly instead of
   inventing rows. */

/* ---------- Challenges-only leaderboard (privacy-scoped) ---------- */
export function ChallengeBoard({ data }: { data: Bootstrap }) {
  const board = useQuery({ queryKey: ["challenge-board"], queryFn: () => api.getChallengeBoard({ auth: { name: data.student.name, code: data.student.code } }) });
  return (
    <div className="glass neon-glass rounded-[var(--radius)] p-4">
      <h3 className="font-display mb-1 font-extrabold">🏆 ترتيب التحديات بين الطلاب</h3>
      <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
        التحديات مواجهة بين طالب وطالب على الدروس المخلصة، والترتيب والنقط دي بتتشاف هنا في التحديات بس — درجات الامتحانات والتقدم العام لكل طالب بتفضل خاصة: كل طالب شايف بتاعته بس، والمعلم شايف الكل.
      </p>
      {board.isPending && <p className="text-sm text-[var(--dim)]">جارٍ جلب ترتيب التحديات من الجسر…</p>}
      {board.data && !board.data.bridgeOk && (
        <EmptyNote>تعذّر جلب ترتيب التحديات من الجسر دلوقتي — نقاطك جوه المنصة محفوظة وبتتزامن مع شيت التحديات مع كل فوز.</EmptyNote>
      )}
      {board.data && board.data.bridgeOk && board.data.board.length === 0 && (
        <EmptyNote>لسه مفيش نقاط تحديات مسجلة — العب أي تحدي مفتوح ليك وهيظهر اسمك هنا بنقاطك.</EmptyNote>
      )}
      {board.data && board.data.board.length > 0 && (
        <ol className="grid gap-2 lg:grid-cols-2">
          {board.data.board.map((b, i) => (
            <li key={`${i}-${b.studentName}`} className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm ${b.isMe ? "border-[var(--gold)] bg-[var(--amber-soft)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
              <span className="font-mono-num font-black">{i + 1}.</span>
              <span className="font-bold">{b.studentName || "طالب"}</span>
              {b.isMe && <Chip tone="amber">أنت</Chip>}
              <span className="ms-auto flex gap-1.5">
                <Chip tone="green">⭐ {b.points} نقطة</Chip>
                <Chip>🔥 سلسلة {b.streak}</Chip>
              </span>
            </li>
          ))}
        </ol>
      )}
      <button onClick={() => board.refetch()} className="mt-3 rounded-full border border-[var(--border)] px-4 py-1.5 text-xs font-bold">🔄 تحديث الترتيب</button>
    </div>
  );
}

/* ---------- The session homework (in-platform) ----------
   THE homework box (Mai, 2026-12-10): completely EMPTY until the
   student finishes a session and presses the homework button at
   its end — only then does the ONE homework of that finished
   lesson appear here, invented by the Agent itself for that
   lesson (never from the question bank), exactly once, never
   duplicated, and with NO explanatory text above it: the box
   simply says this is the homework. The student answers here and
   presses «تسليم الواجب» at its end — the button stays disabled
   until every question is answered; on submit the Agent grades
   automatically (objective instantly, the essay by the book's
   answer elements); wrong answers go to the error notebook with
   spaced review (1/3/7/14/30 days). The old bridge-Sheet homework
   list that used to fill this box with per-part cards before
   their time is gone from the student view entirely. */
function BankHomeworkPanel({ data }: { data: Bootstrap }) {
  const qc = useQueryClient();
  const [picks, setPicks] = useState<Record<string, number>>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const submit = useMutation({
    mutationFn: async (v: { homeworkId: number; answers: { questionId: number; chosenIndex: number; text: string }[] }) =>
      await api.submitBankHomework(v),
    onSuccess: (r) => {
      setNote(`✅ اتسلّم الواجب وصحّحه الايجنت تلقائيًا — درجتك دلوقتي ${r.score}/${r.total}${r.status === "submitted" ? " (السؤال المقالي لسه بيتصحح وهيكمل تلقائيًا)" : ""}. الدرس الجديد بقى على وشك الفتح، وشرحه هيتفتح في معاد حصته.`);
      // Live patch: the submitted homework, its grade and the
      // next-lesson lock state update everywhere at once.
      qc.setQueryData<Bootstrap>(["bootstrap"], (old) => (old ? {
        ...old,
        bankHomework: old.bankHomework.some((h) => h.id === r.homework.id)
          ? old.bankHomework.map((h) => (h.id === r.homework.id ? r.homework : h))
          : [r.homework, ...old.bankHomework],
      } : old));
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
    },
    onError: (e) => setNote(e instanceof Error ? `تعذّر تسليم الواجب: ${e.message}` : "تعذّر تسليم الواجب — حاول مرة أخرى"),
  });
  const list = data.bankHomework;
  return (
    <div className="glass neon-glass rounded-[var(--radius)] p-4">
      <h3 className="font-display mb-1 font-extrabold">📝 الواجب</h3>
      {note && <p className="mb-3 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-bold leading-relaxed" role="status">{note}</p>}
      {list.length === 0 && (
        <p className="rounded-xl bg-[var(--surface2)] px-3 py-3 text-sm font-bold leading-relaxed text-[var(--dim)]" role="status">
          لسه مفيش واجب — الواجب بيظهر هنا لوحده بعد ما تخلّص شرح درس الحصة وتضغط زر الواجب.
        </p>
      )}
      <div className="space-y-3">
        {list.map((h) => {
          const resultOf = (qid: number) => h.results.find((r) => r.questionId === qid);
          const allAnswered = h.questions.every((q) => q.type === "essay"
            ? (texts[`${h.id}:${q.id}`] ?? "").trim().length >= 5
            : picks[`${h.id}:${q.id}`] !== undefined);
          return (
            <div key={h.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
              <p className="flex flex-wrap items-center gap-2 text-sm font-extrabold">
                📝 واجب درس «{h.lessonTitle}»
                <span className="ms-auto flex gap-1.5">
                  <Chip tone="amber">⏰ التسليم قبل {fmtDate(h.dueAt)}</Chip>
                  {h.status === "graded" ? <Chip tone="green">الدرجة {h.score}/{h.total}</Chip>
                    : h.status === "submitted" ? <Chip>اتسلّم — المقالي بيتصحح</Chip>
                      : <Chip tone="red">لسه متحلّش</Chip>}
                </span>
              </p>
              <div className="mt-2 space-y-3">
                {h.questions.map((q, qi) => {
                  const res = resultOf(q.id);
                  return (
                    <div key={q.id}>
                      <p className="mb-1.5 text-sm font-semibold">{qi + 1}. {q.prompt}</p>
                      {q.type === "essay" ? (
                        h.status === "assigned" ? (
                          <>
                            <label htmlFor={`hw-essay-${h.id}-${q.id}`} className="sr-only">إجابتك المقالية</label>
                            <textarea id={`hw-essay-${h.id}-${q.id}`} rows={3} value={texts[`${h.id}:${q.id}`] ?? ""}
                              onChange={(e) => setTexts((t) => ({ ...t, [`${h.id}:${q.id}`]: e.target.value }))}
                              placeholder="اكتب إجابتك بعناصر منظمة زي ما الكتاب قالها…"
                              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface2)] px-3 py-2 text-sm leading-relaxed" />
                          </>
                        ) : (
                          <p className="rounded-lg bg-[var(--surface2)] px-3 py-2 text-xs font-bold">{res ? (res.awarded === null ? "✍️ المقالي لسه بيتصحح من الايجنت…" : `✍️ المقالي: ${res.awarded}/${res.max} — ${res.note}`) : ""}</p>
                        )
                      ) : (
                        <div className="space-y-1.5">
                          {q.options.map((op, i) => {
                            const picked = picks[`${h.id}:${q.id}`] === i;
                            const revealed = h.status !== "assigned";
                            const right = q.correctIndex === i;
                            return (
                              <button key={i} disabled={revealed} onClick={() => setPicks((p) => ({ ...p, [`${h.id}:${q.id}`]: i }))}
                                className={`block w-full rounded-lg border px-3 py-2 text-start text-sm ${revealed && right ? "border-[var(--green)] bg-[var(--accent-soft)] font-bold" : revealed && picked ? "border-[var(--red)] bg-[var(--red-soft)]" : picked ? "border-[var(--gold)] bg-[var(--amber-soft)] font-bold" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                                {op}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {h.status !== "assigned" && res && q.type !== "essay" && (
                        <p className="mt-1 text-[11px] font-bold leading-relaxed">{res.correct ? "✓ صح" : "✗ غلط — راحت لدفتر أخطائك بمراجعة متباعدة"} · {res.note}</p>
                      )}
                    </div>
                  );
                })}
              </div>
              {h.status === "assigned" && (
                <button disabled={!allAnswered || submit.isPending}
                  onClick={() => submit.mutate({
                    homeworkId: h.id,
                    answers: h.questions.map((q) => ({
                      questionId: q.id,
                      chosenIndex: q.type === "essay" ? -1 : (picks[`${h.id}:${q.id}`] ?? -1),
                      text: q.type === "essay" ? (texts[`${h.id}:${q.id}`] ?? "") : "",
                    })),
                  })}
                  className="btn-gold mt-3 rounded-full px-5 py-2 text-sm disabled:opacity-50">
                  {submit.isPending ? "بيتسلّم وبيتصحح…" : "تسليم الواجب"}
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}


/* ---------- Weekly Friday challenge (Mai, 2026-12-12) ----------
   Every Friday at 17:00, student against student, questions ONLY
   about the lessons taught in the three sessions before that
   Friday (Sunday, Tuesday, Thursday). Entry is earned: attended
   all three sessions + submitted their homework + passed their
   gate exams (50%+) — whoever missed any of that is forbidden
   from entering, and the card shows exactly what is missing.
   The server enforces the same rule in startFridayChallenge;
   this card only mirrors it. Ranking/points show here, inside
   the challenges section, only. */
export function FridayChallengePanel({ data }: { data: Bootstrap }) {
  const qc = useQueryClient();
  const fc = data.fridayChallenge;
  const [paper, setPaper] = useState<{ sessionId: number; minutes: number; questions: { id: number; prompt: string; options: string[]; lessonTitle: string; unitTitle: string }[] } | null>(null);
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [left, setLeft] = useState(0);
  const [note, setNote] = useState("");
  const patchFc = (next: Bootstrap["fridayChallenge"]) =>
    qc.setQueryData<Bootstrap>(["bootstrap"], (old) => (old ? { ...old, fridayChallenge: next } : old));
  const start = useMutation({
    mutationFn: async () => await api.startFridayChallenge({}),
    onSuccess: (r) => {
      patchFc(r.fridayChallenge);
      if (r.consumed) {
        setPaper(null);
        setNote(`✓ لعبت تحدي الجمعة دي خلاص — نتيجتك ${r.fridayChallenge.myScore}/${r.fridayChallenge.myTotal}، وترتيبك في لوحة التحدي تحت.`);
        return;
      }
      setNote("");
      setAnswers({});
      setLeft(r.minutes * 60);
      setPaper({ sessionId: r.sessionId, minutes: r.minutes, questions: r.questions });
    },
    onError: (e) => setNote(e instanceof Error ? e.message : "تعذّر بدء تحدي الجمعة — حاول مرة أخرى"),
  });
  const submit = useMutation({
    mutationFn: async () => {
      if (!paper) throw new Error("مفيش ورقة تحدي مفتوحة");
      return await api.submitFridayChallenge({
        sessionId: paper.sessionId,
        answers: paper.questions.map((q) => ({ questionId: q.id, chosenIndex: answers[q.id] ?? -1 })),
      });
    },
    onSuccess: (r) => {
      setPaper(null);
      patchFc(r.fridayChallenge);
      setNote(`🏆 خلّصت تحدي الجمعة: ${r.score}/${r.total} — ${r.points} نقطة تحدي اتضافت لحسابك، وترتيبك بين الطلبة في لوحة التحدي تحت (الترتيب بيبان هنا في التحديات بس).`);
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
      qc.invalidateQueries({ queryKey: ["challenge-board"] });
    },
    onError: (e) => setNote(e instanceof Error ? e.message : "تعذّر تسليم تحدي الجمعة — حاول مرة أخرى"),
  });
  // Exam-night style countdown: time out submits the paper itself.
  useEffect(() => {
    if (!paper) return;
    if (left <= 0) { submit.mutate(); return; }
    const t = setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paper?.sessionId, left]);

  // A pre-Friday-challenge offline cache has no fridayChallenge
  // yet — show a calm loading card until live data lands.
  if (!fc) {
    return (
      <div className="glass neon-glass rounded-[var(--radius)] p-4" aria-label="تحدي الجمعة الأسبوعي بين الطلبة">
        <h3 className="font-display mb-1 font-extrabold">🏆 تحدي الجمعة — طالب ضد طالب</h3>
        <p className="text-xs leading-relaxed text-[var(--dim)]">بيجهّز تحدي الجمعة وشروط دخوله…</p>
      </div>
    );
  }
  // No exceptions for any student (Mai, 2026-12-12: «الغي
  // الاستثناء»): entry waits for the Friday window with full
  // eligibility, for everyone alike.
  const canEnter = fc.open && fc.eligible && !fc.alreadyPlayed;
  return (
    <div className="glass neon-glass rounded-[var(--radius)] border-2 border-[var(--gold)] p-4" aria-label="تحدي الجمعة الأسبوعي بين الطلبة">
      <h3 className="font-display mb-1 font-extrabold">🏆 تحدي الجمعة — طالب ضد طالب</h3>
      <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
        كل يوم جمعة الساعة ٥ المغرب تحدي بين الطلبة، أسئلته عن اللي اتشرح في حصص الأحد والتلات والخميس اللي قبل الجمعة بس.
        الدخول مشروط: تحضر الحصص التلاتة وتسلّم واجباتها وامتحاناتها — اللي ميدخلش الحصص ولا يسلّم واجباتها ولا امتحاناتها ممنوع يدخل التحدي.
        الترتيب والنقط بتتشاف هنا في التحديات بس.
      </p>
      <p className="mb-2 flex flex-wrap items-center gap-1.5 text-xs font-extrabold">
        <Chip tone="amber">📅 {fc.fridayLabel}</Chip>
        <Chip>{fc.questionCount} سؤال عن دروس الأسبوع</Chip>
        {fc.alreadyPlayed
          ? <Chip tone="green">✓ لعبت تحدي الجمعة دي — {fc.myScore}/{fc.myTotal}</Chip>
          : fc.open
              ? (fc.eligible ? <Chip tone="green">✓ مستوفٍ شروط الدخول — التحدي مفتوح دلوقتي</Chip> : <Chip tone="red">🔒 ممنوع الدخول — شروط الدخول مش كاملة</Chip>)
              : <Chip tone="amber">⏳ التحدي مقفول لحد معاده يوم {fc.fridayLabel}</Chip>}
      </p>
      <div className="mb-3 space-y-1.5" aria-label="شروط دخول تحدي الجمعة — حصة حصة">
        {fc.sessions.map((s) => (
          <p key={s.dateKey} className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold">
            <span>📖 حصة {s.dayLabel}{s.lessonTitle ? ` — درس «${s.lessonTitle}»` : " — لسه ما اتشرحتش"}</span>
            <span className="ms-auto flex flex-wrap gap-1.5">
              <Chip tone={s.attended ? "green" : "red"}>{s.attended ? "✓ حضرت" : "✗ ما حضرتش"}</Chip>
              <Chip tone={s.homeworkDone ? "green" : "red"}>{s.homeworkDone ? "✓ الواجب اتسلّم" : "✗ الواجب لسه"}</Chip>
              {s.examRequired
                ? <Chip tone={s.examDone ? "green" : "red"}>{s.examDone ? "✓ الامتحان اتحل (٥٠٪+)" : "✗ الامتحان لسه"}</Chip>
                : <Chip>أول درس — مفيش امتحان قبله</Chip>}
            </span>
          </p>
        ))}
      </div>
      {!fc.eligible && fc.missing.length > 0 && (
        <p className="mb-3 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2 text-xs font-extrabold leading-relaxed" role="status">
          🔒 عشان تدخل تحدي الجمعة لازم تكمّل: {fc.missing.join(" · ")}.
        </p>
      )}
      {note && <p className="mb-3 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-xs font-bold leading-relaxed" role="status">{note}</p>}
      {!paper && !fc.alreadyPlayed && (
        <button onClick={() => start.mutate()} disabled={!canEnter || start.isPending}
          className="btn-gold rounded-full px-5 py-2.5 text-sm disabled:opacity-50"
          aria-label="ادخل تحدي الجمعة الأسبوعي دلوقتي">
          {start.isPending ? "بيجهّز أسئلة التحدي…"
            : canEnter ? "⚔️ ادخل تحدي الجمعة دلوقتي"
            : !fc.open ? `🔒 التحدي يفتح يوم ${fc.fridayLabel}`
            : "🔒 ممنوع الدخول — كمّل شروط الحصص والواجبات والامتحانات"}
        </button>
      )}
      {fc.board.length > 0 && (
        <div className="mt-4" aria-label="ترتيب تحدي الجمعة بين الطلبة">
          <h4 className="font-display mb-1.5 text-sm font-extrabold">🏆 ترتيب تحدي الجمعة دي</h4>
          <ol className="grid gap-2 lg:grid-cols-2">
            {fc.board.map((b, i) => (
              <li key={`${b.studentName}-${i}`} className={`flex flex-wrap items-center gap-2 rounded-xl border px-3 py-2 text-sm ${b.isMe ? "border-[var(--gold)] bg-[var(--amber-soft)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                <span className="font-mono-num font-black">{i + 1}.</span>
                <span className="font-bold">{b.studentName}</span>
                {b.isMe && <Chip tone="amber">أنت</Chip>}
                <span className="ms-auto"><Chip tone="green">⭐ {b.points} نقطة ({b.score}/{b.total})</Chip></span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {paper && (
        <div className="no-scrollbar fixed inset-0 z-50 overflow-y-auto exam-veil p-4 touch-pan-y" role="dialog" aria-label="تحدي الجمعة — أسئلة دروس حصص الأسبوع">
          <div className="mx-auto max-w-3xl">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className="font-display text-lg font-extrabold">🏆 تحدي الجمعة — عن دروس حصص الأحد والتلات والخميس</span>
              <span className="ms-auto rounded-full border border-[var(--gold)] bg-[var(--amber-soft)] px-3 py-1.5 text-sm font-black text-[var(--amber)]" role="timer" aria-label="الوقت المتبقي للتحدي">
                ⏱️ {String(Math.floor(left / 60)).padStart(2, "0")}:{String(left % 60).padStart(2, "0")}
              </span>
            </div>
            <p className="mb-3 text-xs font-extrabold text-[var(--dim)]">{paper.questions.length} سؤال — جاوبت {paper.questions.filter((q) => answers[q.id] !== undefined).length} منهم. جاوب الكل وبعدين سلّم، ونقطك وترتيبك هيبانوا في التحديات بس.</p>
            <div className="space-y-3">
              {paper.questions.map((q, qi) => (
                <div key={q.id} className="rounded-xl bg-[var(--surface)] p-2.5">
                  <p className="mb-1 text-[11px] font-extrabold text-[var(--dim)]">{qi + 1}. {q.unitTitle}{q.lessonTitle ? ` — ${q.lessonTitle}` : ""}</p>
                  <p className="mb-2 text-sm font-semibold">{q.prompt}</p>
                  <div className="space-y-1.5" role="group" aria-label={`اختيارات السؤال ${qi + 1} من تحدي الجمعة`}>
                    {q.options.map((op, i) => {
                      const picked = answers[q.id] === i;
                      return (
                        <button key={i} disabled={submit.isPending} aria-pressed={picked}
                          aria-label={`اختيار الإجابة ${i + 1} للسؤال ${qi + 1} من تحدي الجمعة`}
                          onClick={() => setAnswers((a) => ({ ...a, [q.id]: i }))}
                          className={`block w-full rounded-lg border px-3 py-2 text-start text-sm ${picked ? "border-[var(--gold)] bg-[var(--amber-soft)] font-bold" : "border-[var(--border)] bg-[var(--surface2)]"}`}>
                          {op}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
              <button onClick={() => submit.mutate()}
                disabled={submit.isPending || paper.questions.some((q) => answers[q.id] === undefined)}
                className="btn-gold rounded-full px-5 py-2.5 text-sm disabled:opacity-50"
                aria-label="سلّم تحدي الجمعة واحسب نقطك وترتيبك">
                {submit.isPending ? "بيصحّح التحدي…" : "📤 سلّم التحدي"}
              </button>
              {paper.questions.some((q) => answers[q.id] === undefined) && (
                <p className="text-[11px] font-semibold text-[var(--dim)]">جاوب كل الأسئلة — وبعدها يشتغل زرار التسليم.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Student-vs-student challenges on finished lessons
   (Mai, 2026-12-12: challenges are one student against another on
   completed lessons only, and ranking/points are visible inside
   challenges only). ---------- */
export function GradeChallenges({ data, grade }: { data: Bootstrap; grade: number }) {
  const list = data.challenges.filter((c) => c.grade === grade);
  return (
    <div className="glass neon-glass rounded-[var(--radius)] p-4">
      <h3 className="font-display mb-1 font-extrabold">⚔️ تحديات طالب ضد طالب</h3>
      <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
        كل تحدي مواجهة بين طالب وطالب على دروس خلّصتها فعلًا، وبيتلعب في تحدي الجمعة الساعة ٥ المغرب — الدخول بس للي حضر حصص الأحد والتلات والخميس وسلّم واجباتها وامتحاناتها. التحدي مبيفتحش درس جديد ولا بيكسر قفل الإتقان، والترتيب والنقط بتتشاف هنا بس.
      </p>
      {list.length === 0 && <EmptyNote>لسه مفيش تحديات لصفك.</EmptyNote>}
      <div className="space-y-2">
        {list.map((c) => {
          const unlocked = challengeUnlocked(data, c);
          const playable = challengePlayable(data, c);
          const units = challengeUnits(data, c);
          return (
            <div key={c.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3">
              <p className="flex flex-wrap items-center gap-2 text-sm font-extrabold">
                <span aria-hidden>{c.icon}</span> {c.title}
                {playable ? <Chip tone="green">متاح دلوقتي</Chip> : unlocked ? <Chip tone="amber">مفتوح — في تحدي الجمعة ٥ المغرب للي حضر حصص الأسبوع وسلّم واجباتها وامتحاناتها</Chip> : <Chip>🔒 مقفول</Chip>}
                <span className="ms-auto"><Chip tone="amber">⭐ {c.xpReward} نقطة</Chip></span>
              </p>
              {c.description && <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">{c.description}</p>}
              {!unlocked && units.length > 0 && (
                <p className="mt-1 text-xs text-[var(--dim)]">بيتفتح بعد إتقان: {units.map((u: Unit) => u.title).join(" + ")}</p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Pre-exam review week: spaced-review mistakes due ---------- */
function ReviewWeek({ data, grade }: { data: Bootstrap; grade: number }) {
  const due = data.mistakes.filter((m) => !m.resolved);
  const units = data.units.filter((u) => u.grade === grade);
  return (
    <div className="glass neon-glass rounded-[var(--radius)] p-4">
      <h3 className="font-display mb-1 font-extrabold">🗓️ مراجعة ما قبل الامتحان</h3>
      <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
        أخطاؤك بتتراجع بجدول متباعد (١، ٣، ٧، ١٤، ٣٠ يوم) من دفتر الأخطاء — ودي الوحدات اللي محتاجة تركيز قبل الامتحان.
      </p>
      {due.length === 0 && <EmptyNote>مفيش أخطاء مستنية مراجعة دلوقتي — كمّل بنفس المستوى 💪</EmptyNote>}
      {due.length > 0 && (
        <p className="mb-2 text-sm font-bold">عندك {due.length} خطأ في دفتر الأخطاء مستني مراجعته في معاده.</p>
      )}
      <div className="space-y-1.5">
        {units.map((u) => {
          const st = statusOf(data.progress, u.id);
          if (st.status !== "weak" && st.status !== "review") return null;
          return (
            <p key={u.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
              <span className="font-bold">{u.title}</span>
              <span className="ms-auto"><Chip tone={st.status === "weak" ? "red" : "amber"}>{st.status === "weak" ? "تحتاج تركيزًا" : "تحتاج مراجعة"}</Chip></span>
            </p>
          );
        })}
      </div>
    </div>
  );
}

/* ---------- Curriculum chain map (strict sequence) ---------- */
function LinkMap({ data, grade }: { data: Bootstrap; grade: number }) {
  const units = data.units.filter((u) => u.grade === grade);
  return (
    <div className="glass neon-glass rounded-[var(--radius)] p-4">
      <h3 className="font-display mb-1 font-extrabold">🔗 سلسلة المنهج بالترتيب</h3>
      <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">
        الوحدات ماشية بالترتيب الصارم: مفيش وحدة جديدة بتتفتح غير بعد إتقان اللي قبلها وامتحانها وواجبها.
      </p>
      <div className="mb-3 flex flex-wrap items-center gap-1.5" aria-label="سلسلة وحدات المنهج بالترتيب">
        {units.map((u, i) => {
          const st = statusOf(data.progress, u.id);
          const done = st.status === "mastered" || data.gates.some((g) => g.unitId === u.id && g.passed);
          return (
            <span key={u.id} className="flex items-center gap-1.5">
              <span className={`rounded-full border px-2.5 py-1 text-xs font-bold ${done ? "border-[var(--accent)] bg-[var(--accent-soft)]" : "border-[var(--border)] bg-[var(--surface)] text-[var(--dim)]"}`}>
                {done ? "✓ " : ""}{u.title}
              </span>
              {i < units.length - 1 && <span aria-hidden className="text-[var(--dim)]">←</span>}
            </span>
          );
        })}
      </div>
      <p className="text-xs text-[var(--dim)]">آخر تحديث للتقدم: {fmtDate(Date.now())}</p>
    </div>
  );
}

/* «واجبات» — its own top-nav section (Mai, 2026-12-12): the Agent
   homework only, plus pre-exam review and the curriculum chain.
   Challenges live in their own separate section below. */
export function HomeworkPanel({ data, grade, lang }: { data: Bootstrap; grade: number; lang: Lang }) {
  const en = lang === "en";
  return (
    <div className="space-y-4">
      <SectionTitle sub={en
        ? "Your lesson homework from the smart teacher (the Agent creates and grades it), plus pre-exam review"
        : "واجب كل درس من المعلم الذكي (الوكيل هو اللي بيبتكره وبيصححه)، ومراجعة ما قبل الامتحان"}>
        {en ? "📚 Homework" : "📚 واجبات"}
      </SectionTitle>
      <div id="homework-zone" className="scroll-mt-24 space-y-4">
        <BankHomeworkPanel data={data} />
      </div>
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <ReviewWeek data={data} grade={grade} />
        <LinkMap data={data} grade={grade} />
      </div>
    </div>
  );
}

/* «تحديات» — its own top-nav section (Mai, 2026-12-12): student vs
   student only — the Friday 5pm challenge, the playable challenge
   cards, and the challenges-only ranking. Nothing else is merged
   in here, and grades/progress stay private outside it. */
export function ChallengesPanel({ data, grade, lang, onPlayGame, onOpenStudio }: {
  data: Bootstrap; grade: number; lang: Lang;
  onPlayGame: (gameKey: string) => void;
  onOpenStudio: (unitId: number, ws?: string) => void;
}) {
  const en = lang === "en";
  const challenges = data.challenges.filter((c) => c.grade === grade);
  return (
    <div className="space-y-4">
      <SectionTitle sub={en
        ? "Student vs student only: the Friday 5pm challenge on the Sun/Tue/Thu lessons, and the ranking you can see here and nowhere else"
        : "طالب ضد طالب بس: تحدي الجمعة الساعة ٥ المغرب عن دروس حصص الأحد والتلات والخميس، والترتيب اللي بيبان هنا بس ومش في أي حتة تانية"}>
        {en ? "🏆 Challenges" : "🏆 تحديات"}
      </SectionTitle>
      <FridayChallengePanel data={data} />
      <div className="grid items-start gap-4 xl:grid-cols-2">
        <GradeChallenges data={data} grade={grade} />
        <ChallengeBoard data={data} />
      </div>
      {challenges.length > 0 && (
        <section aria-label={en ? "Playable challenges" : "التحديات القابلة للعب"}>
          <h3 className="font-display mb-2 text-lg font-black">{en ? "⚔️ Play a challenge" : "⚔️ العب تحدي"}</h3>
          <div className="grid gap-2.5 md:grid-cols-2">
            {challenges.map((c) => (
              <ChallengeCard key={c.id} data={data} challenge={c} lang={lang} onPlayGame={onPlayGame} onOpenStudio={onOpenStudio} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

type Challenge = Bootstrap["challenges"][number];

function ChallengeCard({ data, challenge, lang, onPlayGame, onOpenStudio }: {
  data: Bootstrap;
  challenge: Challenge;
  lang: Lang;
  onPlayGame: (gameKey: string) => void;
  onOpenStudio: (unitId: number, ws?: string) => void;
}) {
  const en = lang === "en";
  const [running, setRunning] = useState(false);
  const isGame = challenge.gameKey === "three" || challenge.gameKey === "binary" || challenge.gameKey === "caesar";
  const isCodeChallenge = challenge.gameKey === "project";
  // STRICT lock: challenges open only when the lessons they are built on
  // are completed — they never unlock new content themselves.
  const unlocked = challengeUnlocked(data, challenge);
  // Playing also waits for the Friday challenge window (Friday 17:00,
  // attended Sun/Tue/Thu + homework and exams submitted).
  const playable = challengePlayable(data, challenge);
  const missingTitles = challengeUnits(data, challenge)
    .filter((u) => !unitCompleted(data, u.id)).map((u) => u.title).join("، ");

  const play = () => {
    if (!playable) return;
    if (isGame) { onPlayGame(challenge.gameKey); return; }
    if (isCodeChallenge) {
      const prog = data.units.find((u) => u.grade === challenge.grade && (u.title.includes("البرمجة") || u.title.includes("تطبيقات الويب")));
      if (prog) onOpenStudio(prog.id, "code");
      return;
    }
    setRunning(true);
  };

  return (
    <article className="glass rounded-[var(--radius)] p-4">
      <div className="flex items-start gap-3">
        <span className="text-3xl" aria-hidden>{challenge.icon}</span>
        <div className="min-w-0 flex-1">
          <h4 className="font-display font-extrabold leading-snug">{en && challenge.titleEn ? challenge.titleEn : challenge.title}</h4>
          <p className="mt-0.5 text-sm leading-relaxed text-[var(--dim)]">{challenge.description}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Chip tone="amber">+{challenge.xpReward} XP</Chip>
            <Chip>{challenge.kind === "game" ? "لعبة تفاعلية" : challenge.kind === "project" ? "تحدي أكواد" : "تحدي أسئلة من بنك الكتاب"}</Chip>
            <button onClick={play} disabled={!playable} className="btn-gold ms-auto rounded-full px-4 py-1.5 text-xs disabled:opacity-50">
              {playable ? (isCodeChallenge ? "💻 افتح محرر الأكواد" : "▶ العب التحدي") : !unlocked ? "🔒 مقفل — أكمل دروسه أولًا" : "⏳ اللعب في تحدي الجمعة الساعة ٥ المغرب للي حضر حصص الأسبوع وسلّم واجباتها وامتحاناتها"}
            </button>
            {!playable && !unlocked && missingTitles && (
              <p className="w-full text-[11px] font-bold text-[var(--dim)]">يفتح بعد إتمام: {missingTitles} — التحديات لا تفتح محتوى جديدًا ولا تتجاوز قفل الإتقان.</p>
            )}
          </div>
        </div>
      </div>
      {running && <ChallengeRunner data={data} challenge={challenge} onClose={() => setRunning(false)} />}
    </article>
  );
}

/* Playable quiz challenge: 5 questions drawn only from the approved bank of
   the challenge's units; XP is awarded by score through the games action. */
function ChallengeRunner({ data, challenge, onClose }: { data: Bootstrap; challenge: Challenge; onClose: () => void }) {
  const qc = useQueryClient();
  const [results, setResults] = useState<Record<number, { correct: boolean; correctIndex: number; explanation: string; xpAwarded: number }>>({});
  const answer = useMutation({
    mutationFn: async (v: { questionId: number; chosenIndex: number; totalQuestions: number }) =>
      await api.answerPractice({ context: "challenge", challengeId: challenge.id, ...v }),
    onSuccess: (r, v) => { setResults((prev) => ({ ...prev, [v.questionId]: r })); qc.invalidateQueries({ queryKey: ["bootstrap"] }); },
  });
  const qs = useMemo<Question[]>(() => {
    const orders = challenge.gameKey.replace("quiz:", "").split(",").map(Number);
    const unitIds = data.units.filter((u) => u.grade === challenge.grade && orders.includes(u.orderIdx)).map((u) => u.id);
    const pool = data.questions.filter((q) => q.approved === 1 && unitIds.includes(q.unitId) && q.type === "mcq");
    return [...pool].sort(() => Math.random() - 0.5).slice(0, 5);
  }, [data, challenge]);
  const [idx, setIdx] = useState(0);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [finished, setFinished] = useState(false);
  const q = qs[idx];
  const correctCount = qs.filter((x) => results[x.id]?.correct).length;
  const xpEarned = qs.reduce((sum, x) => sum + (results[x.id]?.xpAwarded ?? 0), 0);

  if (qs.length === 0) return <EmptyNote>لا توجد أسئلة معتمدة كافية لهذا التحدي بعد.</EmptyNote>;
  return (
    <div className="mt-3 rounded-2xl border border-[var(--border)] bg-black/25 p-3.5">
      {!finished && q ? (
        <div>
          <p className="mb-1 text-xs font-bold text-[var(--dim)]">سؤال {idx + 1} من {qs.length} · صح حتى الآن: {correctCount}</p>
          <p className="mb-2 font-bold">{q.prompt}</p>
          <div className="space-y-1.5">
            {q.options.map((op, i) => {
              const picked = picks[q.id] === i;
              const revealed = results[q.id] !== undefined;
              return (
                <button key={i} disabled={picks[q.id] !== undefined || answer.isPending} onClick={() => { setPicks({ ...picks, [q.id]: i }); answer.mutate({ questionId: q.id, chosenIndex: i, totalQuestions: qs.length }); }}
                  className={`block w-full rounded-lg border px-3 py-2 text-start text-sm ${revealed && i === results[q.id]?.correctIndex ? "border-[var(--green)] bg-[var(--accent-soft)] font-bold" : revealed && picked ? "border-[var(--red)] bg-[var(--red-soft)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                  {op}
                </button>
              );
            })}
          </div>
          {results[q.id] && (
            <div className="mt-2 flex items-center gap-2">
              <p className="flex-1 text-xs text-[var(--dim)]">{results[q.id]!.explanation}</p>
              <button onClick={() => { if (idx + 1 >= qs.length) setFinished(true); else setIdx(idx + 1); }}
                className="btn-gold shrink-0 rounded-full px-4 py-1.5 text-xs">{idx + 1 >= qs.length ? "إنهاء التحدي" : "التالي ←"}</button>
            </div>
          )}
        </div>
      ) : (
        <div className="text-center">
          <p className="font-display text-lg font-black">{correctCount === qs.length ? "🏆 تحدٍّ مُتقن بالكامل!" : `أنهيت التحدي: ${correctCount} من ${qs.length} صحيحة`}</p>
          <p className="mt-1 text-sm text-[var(--dim)]">{`حصلت على ${xpEarned} XP من أصل ${challenge.xpReward}`}</p>
          <button onClick={onClose} className="btn-gold mt-2 rounded-full px-4 py-1.5 text-xs">إغلاق</button>
        </div>
      )}
    </div>
  );
}
