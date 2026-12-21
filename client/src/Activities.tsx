import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api } from "./api";
import { LiveSimulation } from "./LiveSimulation";
import { PodcastPanel } from "./Podcast";
import { accessibleLesson, lessonAccessible } from "./lessonLab";
import {
Chip, EmptyNote, SectionTitle, revealById, unitCompleted,
type Bootstrap, type Lang, type Question, type Unit,
} from "./shared";

type View = "home" | "story" | "sim" | "voice" | "friend";

/* The four innovative activities, each in its OWN separate section with
   its own entry button, title and one-line description (Mai's
   organization rule: no crowding, no confusion — the student always
   knows where he is and how to get back). Everything here is training
   on already-open content only: the strict mastery lock is mirrored
   exactly (a unit is selectable only when it is unlocked), and nothing
   here opens new lesson content. */

function gradeUnits(data: Bootstrap): Unit[] {
  return data.units.filter((u) => u.grade === data.student.grade);
}

function BackBar({ onBack, title }: { onBack: () => void; title: string }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3">
      <button onClick={onBack} className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-extrabold">
        ⬅ رجوع لكل الأنشطة
      </button>
      <h3 className="font-display text-lg font-black">{title}</h3>
    </div>
  );
}

/* Current-lesson binding for every innovative section (Mai,
   2026-12-12): defaults to the accessible current lesson and
   moves automatically when it changes; earlier REACHED lessons
   may be reviewed, locked lessons are generic and unselectable
   with no title or content shown. */
function useCurrentLesson(data: Bootstrap, units: Unit[]) {
  const acc = accessibleLesson(data, units);
  const accKey = acc ? `${acc.unit.id}:${acc.lessonIdx}` : "";
  const [manual, setManual] = useState<{ unitId: number; lessonIdx: number; atKey: string } | null>(null);
  const manualUnitIndex = manual ? units.findIndex((u) => u.id === manual.unitId) : -1;
  const manualOpen = Boolean(manual && manual.atKey === accKey && manualUnitIndex >= 0
    && lessonAccessible(data, units, manualUnitIndex, manual.lessonIdx));
  const unit = manualOpen && manual ? units[manualUnitIndex]! : acc?.unit;
  const lessonIdx = manualOpen && manual ? manual.lessonIdx : (acc?.lessonIdx ?? 0);
  const pick = (unitId: number, li: number) => setManual({ unitId, lessonIdx: li, atKey: accKey });
  return { acc, unit, lessonIdx, pick };
}
function LessonPicker({ data, units, unit, lessonIdx, lang, onPick, label }: {
  data: Bootstrap; units: Unit[]; unit: Unit; lessonIdx: number; lang: Lang;
  onPick: (unitId: number, lessonIdx: number) => void; label: string;
}) {
  const en = lang === "en";
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <span className="rounded-full border border-[rgba(245,197,66,0.55)] bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-black text-[var(--gold)]">
        📍 {en ? "Current lesson" : "الدرس الحالي"}: {unit.lessons[lessonIdx]?.title ?? unit.title}
      </span>
      <label htmlFor={`lesson-picker-${label}`} className="text-xs font-extrabold text-[var(--dim)]">{en ? "Reached lessons" : "دروس وصلت لها"}</label>
      <select id={`lesson-picker-${label}`} value={`${unit.id}:${lessonIdx}`}
        aria-label={en ? "Choose a reached lesson; locked lessons cannot be opened" : "اختر درسًا وصلت له؛ الدروس المقفولة لا تُفتح"}
        onChange={(e) => { const [uid, li] = e.target.value.split(":").map(Number); if (uid !== undefined && li !== undefined) onPick(uid, li); }}
        className="min-w-0 flex-1 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs font-bold sm:max-w-md">
        {units.map((u, ui) => {
          const anyOpen = u.lessons.some((_, li) => lessonAccessible(data, units, ui, li));
          return (
            <optgroup key={u.id} label={anyOpen ? `${en ? "Unit" : "الوحدة"} ${u.orderIdx}: ${en && u.titleEn ? u.titleEn : u.title}` : (en ? "🔒 Locked unit" : "🔒 وحدة مقفولة")}>
              {u.lessons.map((l, li) => {
                const open = lessonAccessible(data, units, ui, li);
                return <option key={`${u.id}:${li}`} value={`${u.id}:${li}`} disabled={!open}>{open ? `✓ ${l.title}` : (en ? "🔒 Locked lesson" : "🔒 درس مقفول")}</option>;
              })}
            </optgroup>
          );
        })}
      </select>
    </div>
  );
}

const SECTIONS: { key: Exclude<View, "home">; icon: string; title: string; titleEn: string; tag: string; tagEn: string; desc: string; descEn: string; accent: string }[] = [
  { key: "story", icon: "📖", title: "قصة ومهمة", titleEn: "Story & Mission", tag: "مغامرة قصصية", tagEn: "Story adventure", desc: "قصة ومهمة على درسك الحالي نفسه — انت البطل، وحلّ أسئلة المهمة عشان تكمل الحكاية.", descEn: "A story mission on your current lesson itself — you are the hero; solve it to continue.", accent: "#a78bfa" },
  { key: "sim", icon: "🛰️", title: "محاكاة حية", titleEn: "Live Simulation", tag: "جرّب بنفسك", tagEn: "Try it live", desc: "شغّل عملية درسك الحالي بنفسك: غيّر عدد العناصر ومعدل الدخول والقدرة، وشوف الطوابير والنتيجة بيتغيروا قدامك.", descEn: "Run your current lesson's process yourself: change the element count, entry rate and capacity, and watch the queues and the outcome change.", accent: "#34d399" },
  { key: "voice", icon: "🎙️", title: "بودكاست المراجعة الصوتية", titleEn: "Audio Review Podcast", tag: "حلقة لكل درس", tagEn: "An episode for every lesson", desc: "حلقة صوتية لدرسك الحالي — مستر ICT بيشرح وعمر بيسأل أسئلة الطالب، من الكتاب بس وبالفصحى.", descEn: "An audio episode for your current lesson — Mr ICT explains and Omar asks, from your book only.", accent: "#f59e0b" },
  { key: "friend", icon: "🤪", title: "تحدي صديق وهمي", titleEn: "Fake-Friend Challenge", tag: "صحّح الغلط", tagEn: "Fix his mistake", desc: "صاحب وهمي بيجاوب غلط في درسك الحالي وبثقة كبيرة — وانت المدرس اللي يصححله ويقنعه بالصح من الكتاب.", descEn: "A fake friend answers your current lesson wrong with total confidence — you correct him from the book.", accent: "#f472b6" },
];

export function ActivitiesPanel({ data, lang }: {
  data: Bootstrap; lang: Lang;
}) {
  const [view, setView] = useState<View>("home");
  const units = gradeUnits(data);
  const back = () => setView("home");

  if (view !== "home") {
    const sec = SECTIONS.find((s) => s.key === view)!;
    return (
      <section id="activity-view" className="scroll-mt-24" aria-label={lang === "en" ? sec.titleEn : sec.title}>
        <BackBar onBack={back} title={`${sec.icon} ${lang === "en" ? sec.titleEn : sec.title}`} />
        {view === "story" && <StoryMission data={data} lang={lang} units={units} />}
        {view === "sim" && <LiveSim data={data} lang={lang} units={units} />}
        {view === "voice" && <VoiceDraw data={data} lang={lang} units={units} />}
        {view === "friend" && <FakeFriend data={data} lang={lang} units={units} />}
      </section>
    );
  }

  return (
    <section aria-label={lang === "en" ? "Adventure & interactive activities" : "المغامرة والأنشطة التفاعلية"}>
      <SectionTitle sub={lang === "en" ? "Four separate sections — each has its own place and its own button. Pick one and enter." : "أربعة أقسام منفصلة — كل قسم في مكانه وله زرّه. اختر قسمًا وادخله."}>
        🧭 {lang === "en" ? "Adventure & Interactive Activities" : "المغامرة والأنشطة التفاعلية"}
      </SectionTitle>
      {/* The four sections as a horizontal card grid (width pass):
          side by side in clear rows — same order, same buttons —
          instead of one long vertical stack; on phones the grid
          falls back to two columns, then one. */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {SECTIONS.map((s) => (
          <article key={s.key} className="glass lift rounded-[var(--radius)] p-5" style={{ borderInlineStart: `5px solid ${s.accent}` }}>
            <div className="flex h-full flex-col items-start gap-3">
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl" style={{ background: `${s.accent}26`, border: `1.5px solid ${s.accent}` }} aria-hidden>{s.icon}</span>
              <div className="min-w-0">
                <h3 className="font-display text-lg font-black">{lang === "en" ? s.titleEn : s.title}</h3>
                <p className="text-xs font-extrabold" style={{ color: s.accent }}>{lang === "en" ? s.tagEn : s.tag}</p>
                <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">{lang === "en" ? s.descEn : s.desc}</p>
              </div>
              <button onClick={() => { setView(s.key); revealById("activity-view", "start", 120); }} className="btn-gold mt-auto shrink-0 rounded-full px-6 py-2.5 text-sm"
                aria-label={`${lang === "en" ? "Open" : "افتح"} ${lang === "en" ? s.titleEn : s.title}`}>
                {lang === "en" ? "Open" : "افتح"} {s.icon}
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

/* ---------- 1) Story & Mission ---------- */

function StoryMission({ data, lang, units }: { data: Bootstrap; lang: Lang; units: Unit[] }) {
  const qc = useQueryClient();
  const { unit, lessonIdx, pick } = useCurrentLesson(data, units);
  const [picks, setPicks] = useState<Record<number, number>>({});
  const [results, setResults] = useState<Record<number, { correct: boolean; correctIndex: number; explanation: string; xpAwarded: number }>>({});
  const answer = useMutation({
    mutationFn: async (v: { questionId: number; chosenIndex: number }) => await api.answerPractice({ context: "story", ...v }),
    onSuccess: (r, v) => { setResults((prev) => ({ ...prev, [v.questionId]: r })); qc.invalidateQueries({ queryKey: ["bootstrap"] }); },
  });
  useEffect(() => { setPicks({}); setResults({}); }, [unit?.id, lessonIdx]);

  if (!unit) return <EmptyNote>لا توجد وحدات بعد في صفك.</EmptyNote>;
  const lesson = unit.lessons[lessonIdx];
  const missionQs: Question[] = data.questions.filter(
    (q) => q.unitId === unit.id && q.lessonIdx === lessonIdx + 1 && q.type === "mcq" && q.approved === 1,
  ).slice(0, 5);
  const answered = missionQs.filter((q) => results[q.id] !== undefined);
  const correctCount = missionQs.filter((q) => results[q.id]?.correct).length;
  const xpEarned = missionQs.reduce((sum, q) => sum + (results[q.id]?.xpAwarded ?? 0), 0);
  const missionDone = missionQs.length > 0 && answered.length === missionQs.length && correctCount === missionQs.length;

  const hero = data.student.name.split(" ")[0] || "بطلنا";
  return (
    <div>
      <LessonPicker data={data} units={units} unit={unit} lessonIdx={lessonIdx} lang={lang} onPick={pick} label="story" />
      {lesson && (
        <div className="glass rounded-[var(--radius)] p-5" style={{ border: "1.5px solid rgba(167,139,250,0.55)" }}>
          <p className="mb-1 text-xs font-extrabold text-[#a78bfa]">📖 {lang === "en" ? `Chapter ${lessonIdx + 1} of the adventure` : `الفصل ${lessonIdx + 1} من الحكاية`}</p>
          <p className="text-sm leading-loose">
            {lang === "en"
              ? <>In the Digital Knowledge City, the hero <b>{hero}</b> stood before the gate of «{unit.title}». The gate opens only for whoever understands the secret of this lesson: <b>«{lesson.title}»</b>. {lesson.summary} Your mission, hero: answer every mission question correctly and light the way to the next lesson.</>
              : <>في مدينة المعرفة الرقمية، وقف البطل <b>{hero}</b> قدام بوابة «{unit.title}»، والبوابة دي مش بتفتح غير للي يفهم سرّ الدرس ده: <b>«{lesson.title}»</b>. {lesson.summary} مهمتك يا بطل: جاوب أسئلة المهمة كلها صح، ونوّر الطريق للدرس اللي بعده.</>}
          </p>
          {unitCompleted(data, unit.id) && <p className="mt-2"><Chip tone="green">🏆 {lang === "en" ? "You already mastered this whole unit — the treasure is open!" : "انت أتقنت الوحدة دي كلها أصلًا — الكنز مفتوح!"}</Chip></p>}
        </div>
      )}
      <div className="mt-4 space-y-3">
        <h4 className="font-display font-extrabold">🎯 {lang === "en" ? "Mission questions" : "أسئلة المهمة"}</h4>
        {missionQs.length === 0 && <EmptyNote>{lang === "en" ? "No mission questions stored for this lesson yet — study it in the Studio first." : "لا توجد أسئلة مهمة مخزّنة لهذا الدرس بعد — ادرسه في الاستوديو أولًا."}</EmptyNote>}
        {missionQs.map((q, qi) => {
          const pick = picks[q.id];
          return (
            <div key={q.id} className="glass rounded-[var(--radius)] p-4">
              <p className="mb-2 text-sm font-bold">{qi + 1}. {q.prompt}</p>
              <div className="space-y-1.5">
                {q.options.map((op, i) => {
                  const revealed = results[q.id] !== undefined;
                  const right = i === results[q.id]?.correctIndex;
                  return (
                    <button key={i} disabled={pick !== undefined || answer.isPending} onClick={() => { setPicks((p) => ({ ...p, [q.id]: i })); answer.mutate({ questionId: q.id, chosenIndex: i }); }}
                      className={`block w-full rounded-lg border px-3 py-2 text-start text-sm ${revealed && right ? "border-[var(--green)] bg-[var(--accent-soft)] font-bold" : revealed && pick === i ? "border-[var(--red)] bg-[var(--red-soft)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                      {op}
                    </button>
                  );
                })}
              </div>
              {results[q.id] && (
                <p className="mt-2 text-xs leading-relaxed">{results[q.id]!.correct ? "✅ صح يا بطل! " : "❌ مش دي — "}{results[q.id]!.explanation}</p>
              )}
            </div>
          );
        })}
        {missionQs.length > 0 && answered.length === missionQs.length && (
          <p className={`rounded-[var(--radius)] p-4 text-center text-sm font-extrabold ${missionDone ? "bg-[var(--accent-soft)] text-[var(--green)]" : "bg-[var(--amber-soft)] text-[var(--amber)]"}`} role="status">
            {missionDone
              ? `🏆 أنجزت المهمة! جاوبت ${correctCount}/${missionQs.length} صح وكسبت ${xpEarned} XP — كمّل للدرس اللي بعده من أزرار الدروس فوق.`
              : `أجبت ${correctCount}/${missionQs.length} صح — المهمة بتكمل بس لما الكل يبقى صح. راجع التفسيرات وجرّب من أزرار الدروس فوق.`}
          </p>
        )}
      </div>
    </div>
  );
}

/* ---------- 2) Live Simulation ----------
   A live PROCESS simulation of the student's actual current lesson
   (LiveSimulation.tsx) — deliberately different from the 3D lab:
   elements flow through the lesson's stages while the student
   changes the inputs and watches queues, time and quality respond.
   It used to embed the Lab3D model here, which made it look like
   the lab (Mai, 2026-12-14); that embedding is gone. Reached
   lessons can be reviewed from its picker; lessons not reached yet
   stay locked there, and while the next lesson is still locked
   (homework / gate / session time) it stays on the finished
   lesson and says so. */

function LiveSim({ data, lang, units }: { data: Bootstrap; lang: Lang; units: Unit[] }) {
  const accessible = accessibleLesson(data, units);
  if (!accessible) {
    return <EmptyNote>{lang === "en" ? "No lessons in your grade yet." : "لا توجد دروس بعد في صفك."}</EmptyNote>;
  }
  return (
    <LiveSimulation
      data={data}
      unit={accessible.unit}
      lessonIdx={accessible.lessonIdx}
      lang={lang}
    />
  );
}

/* ---------- 3) Audio review podcast ---------- */

/* «بودكاست المراجعة الصوتية» (Mai, 2026-12-12): an episode
   for every LESSON; the student hears his current lesson's
   episode, changing automatically with it, under the strict
   mastery sequence, with
   مستر ICT explaining and عمر asking, and the episode itself ends
   with its two quick questions and answers. */
function VoiceDraw({ data, lang }: { data: Bootstrap; lang: Lang; units: Unit[] }) {
  return <PodcastPanel data={data} lang={lang} />;
}

/* ---------- 4) Fake-Friend Challenge ---------- */

function FakeFriend({ data, lang, units }: { data: Bootstrap; lang: Lang; units: Unit[] }) {
  const qc = useQueryClient();
  const { unit, lessonIdx, pick: pickLesson } = useCurrentLesson(data, units);
  const pool = useMemo(
    () => data.questions.filter((x) => x.unitId === unit?.id && x.lessonIdx === lessonIdx + 1 && x.type === "mcq" && x.approved === 1 && x.options.length >= 2),
    [data.questions, unit?.id, lessonIdx],
  );
  const [qIdx, setQIdx] = useState(0);
  const [wrongPicks, setWrongPicks] = useState<Set<number>>(new Set());
  const [solved, setSolved] = useState(false);
  const [result, setResult] = useState<{ correctIndex: number; explanation: string } | null>(null);
  const answer = useMutation({
    mutationFn: async (v: { questionId: number; chosenIndex: number }) => await api.answerPractice({ context: "friend", ...v }),
    onSuccess: (r, v) => {
      if (r.correct) { setSolved(true); setResult(r); qc.invalidateQueries({ queryKey: ["bootstrap"] }); }
      else setWrongPicks((prev) => new Set(prev).add(v.chosenIndex));
    },
  });
  useEffect(() => { setQIdx(0); setWrongPicks(new Set()); setSolved(false); setResult(null); }, [unit?.id, lessonIdx]);

  if (!unit) return <EmptyNote>لا توجد وحدات بعد في صفك.</EmptyNote>;
  if (pool.length === 0) return (
    <div>
      <LessonPicker data={data} units={units} unit={unit} lessonIdx={lessonIdx} lang={lang} onPick={pickLesson} label="friend" />
      <EmptyNote>{lang === "en" ? "Your fake friend has no questions in this lesson yet." : "صاحبك الوهمي لسه معندوش أسئلة في الدرس ده."}</EmptyNote>
    </div>
  );
  const q = pool[qIdx % pool.length]!;
  const friendPick = useQuery({
    queryKey: ["fake-friend-pick", q.id],
    queryFn: () => api.fakeFriendPick({ questionId: q.id }),
  });
  const friendWrong = friendPick.data?.wrongIndex ?? -1;
  const next = () => { setQIdx((i) => i + 1); setWrongPicks(new Set()); setSolved(false); setResult(null); };
  const pick = (i: number) => {
    if (solved || answer.isPending || wrongPicks.has(i)) return;
    answer.mutate({ questionId: q.id, chosenIndex: i });
  };

  return (
    <div>
      <LessonPicker data={data} units={units} unit={unit} lessonIdx={lessonIdx} lang={lang} onPick={pickLesson} label="friend" />
      <div className="glass rounded-[var(--radius)] p-5" style={{ border: "1.5px solid rgba(244,114,182,0.5)" }}>
        <div className="flex items-start gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-2xl" style={{ background: "rgba(244,114,182,0.18)", border: "1.5px solid #f472b6" }} aria-hidden>🤪</span>
          <div className="min-w-0">
            <p className="text-sm font-extrabold">{lang === "en" ? "Your fake friend «Kimo» says:" : "صاحبك الوهمي «كيمو» بيقول:"}</p>
            <p className="mt-1 text-sm leading-relaxed">
              {lang === "en"
                ? <>I already solved it! The answer is definitely <b>«{q.options[friendWrong]}»</b> — it is SO obvious 😎 The question was: «{q.prompt}» — am I right or am I right?</>
                : <>أنا حليتها خلاص! الإجابة أكيد <b>«{q.options[friendWrong]}»</b> — دي باينة جدًا يعني 😎 السؤال كان: «{q.prompt}» — أنا صح ولا أنا صح؟</>}
            </p>
            <p className="mt-1 text-xs font-bold text-[#f472b6]">{lang === "en" ? "He is WRONG. You are the teacher now: pick the truly correct answer and prove it to him." : "هو غلطان. انت المدرس دلوقتي: اختار الإجابة الصحيحة فعلًا واثبتله."}</p>
          </div>
        </div>
        <div className="mt-4 space-y-1.5">
          {q.options.map((op, i) => {
            const isWrongPick = wrongPicks.has(i);
            return (
              <button key={i} disabled={solved || isWrongPick} onClick={() => pick(i)}
                className={`block w-full rounded-lg border px-3 py-2 text-start text-sm ${solved && i === result?.correctIndex ? "border-[var(--green)] bg-[var(--accent-soft)] font-bold" : isWrongPick ? "border-[var(--red)] bg-[var(--red-soft)] opacity-70" : i === friendWrong && !solved ? "border-[#f472b6] bg-[rgba(244,114,182,0.10)]" : "border-[var(--border)] bg-[var(--surface)]"}`}>
                {op}{i === friendWrong && !solved ? (lang === "en" ? " ← Kimo's pick" : " ← اختيار كيمو") : ""}
              </button>
            );
          })}
        </div>
        {wrongPicks.size > 0 && !solved && (
          <p className="mt-3 text-sm leading-relaxed" role="status">
            🤪 {lang === "en" ? "Kimo: «See? Still think mine is right…» — focus on the book: " : "كيمو: «شفت؟ لسه شايف إن إجابتي هي الصح…» — ركّز في الكتاب: "}
            <b>{lang === "en" ? "Hint: return to the lesson's core idea in the book and rule out Kimo's pick." : "تلميح: ارجع لفكرة الدرس الأساسية في الكتاب واستبعد اختيار كيمو."}</b>
          </p>
        )}
        {solved && (
          <div className="mt-3 rounded-xl bg-[var(--accent-soft)] p-3" role="status">
            <p className="text-sm font-extrabold text-[var(--green)]">🎉 {lang === "en" ? "You corrected your friend! +5 XP" : "صحّحت لصاحبك! +5 XP"}</p>
            <p className="mt-1 text-sm leading-relaxed">😅 {lang === "en" ? "Kimo: «Oh! NOW I get it — " : "كيمو: «آه! دلوقتي فهمت — "}{result?.explanation ?? ""}{lang === "en" ? "»" : "»"}</p>
            <button onClick={next} className="btn-gold mt-3 rounded-full px-5 py-2 text-sm">{lang === "en" ? "🔁 A new question from Kimo" : "🔁 سؤال جديد من كيمو"}</button>
          </div>
        )}
        {!solved && pool.length > 1 && (
          <button onClick={next} className="mt-3 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs font-bold">
            {lang === "en" ? "Skip — another question" : "تخطي — سؤال تاني"}
          </button>
        )}
      </div>
    </div>
  );
}

