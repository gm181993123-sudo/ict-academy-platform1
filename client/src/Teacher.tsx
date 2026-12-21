import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { Chip, EmptyNote, SectionTitle, TEACHER_BOT_LINK, copyText, fmtDate, revealById, type Bootstrap } from "./shared";
import { Tilt } from "./fx";
import { TeacherPaymentPanel } from "./Payment";

const FIELDS = actionFields<typeof Actions>();

/* First-registration welcome card — shown only in the session that
   began the moment the ONE supervising teacher registered: he was
   entered into this dashboard AUTOMATICALLY, and his permanent 4-digit
   code tops the page here (it was also emailed to his Gmail in the same
   moment via send_code_email), with a copy button and the Telegram
   link button right beside it. The button opens the TEACHER link
   (?start=teacher, no code in the URL): it enters teacher linking
   directly — the teacher presses Start, the bot asks for his code,
   he sends the 4-digit code as a normal message, and the bot
   replies «تم الربط». */
function TeacherWelcomeCard({ code, emailSent }: { code: string; emailSent?: boolean }) {
  const [off, setOff] = useState(false);
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  // Same automatic link check as the panel below (shared cache): the
  // moment the link lands, the link buttons here disappear and
  // «✅ تم الربط» shows by itself — no verify press (Mai, 2026-12-13).
  const linkStatus = useQuery({
    queryKey: ["teacherTelegramStatus"],
    queryFn: () => api.getTeacherTelegramStatus({}),
    refetchInterval: (q) => (q.state.data?.linked ? false : 5000),
    refetchOnWindowFocus: true,
  });
  if (off) return null;
  const copyCode = async () => {
    if (await copyText(code)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };
  const botLink = TEACHER_BOT_LINK;
  const copyTeacherLink = async () => {
    if (await copyText(botLink)) {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    }
  };
  return (
    <div role="status" className="code-celebrate relative rounded-[var(--radius)] px-4 py-4 sm:px-5">
      <span aria-hidden className="celebrate-dot" style={{ insetInlineStart: "10%", top: "4px" }}>✦</span>
      <span aria-hidden className="celebrate-dot" style={{ insetInlineEnd: "12%", top: "2px", animationDelay: "0.7s" }}>✦</span>
      <div className="flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 text-base font-black leading-relaxed sm:text-lg">
          🎉 أهلاً بيك يا أستاذنا! اتسجّلت كمعلم مشرف ودخلت لوحتك تلقائيًا. كود المعلم الدائم بتاعك هو:{" "}
          <span className="font-mono-num text-xl tracking-[0.2em] text-[var(--gold)]" dir="ltr">{code}</span>
          {emailSent ? " (واتبعت كمان على بريدك الإلكتروني Gmail في نفس اللحظة)" : ""}
        </p>
        <button onClick={copyCode} className="btn-gold shrink-0 rounded-full px-4 py-2.5 text-sm">
          {copied ? "✓ تم نسخ الكود" : "📋 نسخ الكود"}
        </button>
        <button onClick={() => setOff(true)} aria-label="إغلاق بطاقة ترحيب المعلم"
          className="shrink-0 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-bold text-[var(--dim)]">✕</button>
      </div>
      {linkStatus.data?.linked ? (
        <p className="mt-3 rounded-xl border border-[var(--green)] bg-[var(--accent-soft)] px-3 py-2.5 text-sm font-extrabold" role="status">
          ✅ تم الربط — تليجرامك اتربط بنجاح، ومربع الربط اختفى ومش هيظهر تاني لما تفتح واجهتك.
        </p>
      ) : (
      <>
      {linkStatus.data?.verifyState === "verifying" && (
        <p className="mt-3 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-sm font-bold leading-relaxed" role="status">
          🔎 {linkStatus.data.message}
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <a href={botLink} target="_blank" rel="noreferrer" className="rounded-full bg-[#229ed9] px-4 py-2.5 text-sm font-extrabold text-white transition hover:brightness-110">
          🔗 ربط تليجرام المعلم لاستقبال رسائل أولياء الأمور
        </a>
        <button onClick={copyTeacherLink} className="rounded-full border border-[rgba(34,158,217,0.65)] bg-[rgba(34,158,217,0.12)] px-4 py-2.5 text-sm font-extrabold text-[#7dd3fc] transition hover:bg-[rgba(34,158,217,0.22)]">
          {linkCopied ? "✓ تم نسخ رابط ربط المعلم" : "📋 نسخ رابط ربط المعلم"}
        </button>
        <span className="font-mono-num break-all text-xs font-bold text-[var(--dim)]" dir="ltr">{botLink}</span>
        <p className="text-xs font-bold leading-relaxed text-[var(--dim)]">
          احفظ الكود كويس: دخولك من دلوقتي باسمك وكودك بس — وتسجيل معلم جديد اتقفل نهائيًا. وللربط: افتح البوت من الزر (رابط المعلم المميز — مفيش كود في الرابط)، اضغط Start، البوت هيسألك عن الكود، ابعت كودك الرباعي كرسالة عادية، والبوت هيأكد الربط. ومش محتاج تدوس أي زرار تحقق من الربط — المنصة بتتحقق لوحدها، وأول ما الربط يتم هتظهر رسالة «✅ تم الربط» في لوحتك من نفسها ومربع الربط هيختفي ومش هيظهر تاني لما تفتح واجهتك.
        </p>
      </div>
      </>
      )}
    </div>
  );
}

/* SUPERVISION ONLY (Mai, 2026-12-08): this dashboard is a monitoring
   window, not a workbench. The supervising teacher approves nothing,
   creates no homework, grades nothing, approves no videos and makes no
   challenges — the Agent (the AI teacher) does all of that itself. The
   teacher only watches: who is on the platform, how much they mastered,
   whether the Agent's teaching is actually helping, each student's
   errors and development, early warnings (absence / not following the
   Agent), and he replies to parents. */
export function TeacherView({ data, welcomeCode, welcomeEmailSent }: {
  data: Bootstrap;
  // Present only in the session that began with the teacher's first
  // registration + automatic entry: tops the dashboard with the welcome
  // card carrying the permanent 4-digit teacher code.
  welcomeCode?: string; welcomeEmailSent?: boolean;
}) {
  const students = data.students;
  type Stu = Bootstrap["students"][number];
  // «لا يتابع الوكيل»: the student is active on the platform (exams /
  // XP / mastered units, or entered within the last week) but has not
  // interacted with the Agent for 7+ days — or never asked it at all.
  const notFollowing = (s: Stu) =>
    !s.isCurrent &&
    ((s.lastChatDays === -1 && (s.xp > 0 || s.mastered > 0 || s.lastScore > 0)) ||
      (s.lastChatDays >= 7 && s.inactiveDays < 7));
  const atRisk = students.filter((s) => !s.isCurrent && (s.inactiveDays >= 3 || s.dropPct >= 20 || s.failedAttempts >= 3 || (s.lastScore > 0 && s.lastScore < 50) || notFollowing(s)));
  const avg = students.length ? Math.round(students.reduce((a, s) => a + s.lastScore, 0) / students.length) : 0;
  const masteredTotal = students.reduce((a, s) => a + s.mastered, 0);
  const stats = data.agentStats;

  return (
    <div className="space-y-8">
      {welcomeCode && <TeacherWelcomeCard code={welcomeCode} emailSent={welcomeEmailSent} />}
      <section aria-label="مؤشرات لوحة المدرس">
        <SectionTitle sub="لوحة إشراف ومتابعة فقط: المعلم الذكي (الوكيل) هو المدرّس الفعلي — يعتمد الأسئلة، ويعمل الواجبات ويصححها، ويدير التحديات. إنت بتشرف على الطلاب وشغل الوكيل وبترد على أولياء الأمور">
          📊 لوحة إشراف المعلم المشرف
        </SectionTitle>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
          {[
            ["إجمالي الطلاب", students.length, "👥"],
            ["متوسط آخر نتيجة", `${avg}٪`, "📈"],
            ["طلاب في خطر", atRisk.length, "🚨"],
            ["وحدات متقنة عند الكل", masteredTotal, "🏆"],
            ["شروحات قدّمها الوكيل", stats.explanations, "🤖"],
          ].map(([label, val, icon]) => (
            <Tilt key={label as string}>
              <div className="glass neon-glass h-full rounded-[var(--radius)] p-3 text-center">
                <span className="icon-3d h-9 w-9 text-lg" aria-hidden>{icon}</span>
                <p className="font-mono-num font-display mt-1 text-2xl font-black">{val}</p>
                <p className="text-[11px] font-semibold text-[var(--dim)]">{label}</p>
              </div>
            </Tilt>
          ))}
        </div>
      </section>

      {/* Subscription payments (Mai, 2026-12-16): wallet-number
          linking + screenshot confirmation, in-platform only. */}
      <TeacherPaymentPanel teacher={data.teacher} />

      {/* Early warning — absence, decline, AND not following the Agent */}
      <section aria-label="نظام الإنذار المبكر">
        <SectionTitle sub="قواعد محرك القرار: غياب 3 أيام متتالية عن المنصة، أو عدم متابعة المعلم الذكي (الوكيل) رغم النشاط، أو هبوط المتوسط 20٪ فأكثر، أو 3 محاولات فاشلة، أو آخر نتيجة دون 50٪">🚨 الإنذار المبكر — الغياب وعدم متابعة الوكيل</SectionTitle>
        {atRisk.length === 0 ? <EmptyNote>لا توجد إنذارات حاليًا — كل الطلاب نشطون وبيتابعوا الوكيل ومستواهم مستقر.</EmptyNote> : (
          <div className="space-y-2">
            {atRisk.map((s) => (
              <div key={s.id} className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--red)] bg-[var(--red-soft)] px-4 py-3">
                <span className="font-bold">{s.name}</span>
                <Chip>{s.grade === 1 ? "أولى ثانوي" : "تانية ثانوي"}</Chip>
                {s.inactiveDays >= 3 && <Chip tone="red">⏰ مش بيدخل المنصة منذ {s.inactiveDays} أيام</Chip>}
                {notFollowing(s) && <Chip tone="amber">🤖 لا يتابع الوكيل — {s.lastChatDays === -1 ? "لم يسأل الوكيل أبدًا رغم نشاطه على المنصة" : `آخر تفاعل مع الوكيل منذ ${s.lastChatDays} أيام`}</Chip>}
                {s.dropPct >= 20 && <Chip tone="red">📉 هبوط المتوسط {s.dropPct}٪</Chip>}
                {s.failedAttempts >= 3 && <Chip tone="red">🔁 {s.failedAttempts} محاولات فاشلة في 30 يومًا</Chip>}
                {s.lastScore > 0 && s.lastScore < 50 && <Chip tone="red">آخر نتيجة {s.lastScore}٪</Chip>}
                <span className="ms-auto text-xs text-[var(--dim)]">يُنصح بتواصل فوري مع الطالب وولي أمره عبر تيليجرام</span>
              </div>
            ))}
          </div>
        )}
      </section>

      <NotificationFailures data={data} />
      <AgentPanel data={data} />
      <TeacherTelegramPanel data={data} />
      <BankPanel data={data} />
      <StudentErrors data={data} />
      <Roster data={data} />
    </div>
  );
}

/* The Agent supervision panel: the AI teacher runs the platform alone —
   it explains, approves questions, creates and grades homework, and
   runs the challenges. This panel is READ-ONLY for
   the human supervisor: what the agent did, and the evidence of whether
   its teaching is actually helping the students. (Mai, 2026-12-12:
   YouTube channel linking is done by the platform itself internally —
   there is deliberately NO YouTube section, field, count or list
   anywhere in this teacher interface; the supervisor never sees it and
   never deals with it.) */
/* No silent failure (Mai, 2026-12-16 — «امنع بتاتا الغلط دا
   يحصل»): any reminder/memo/health failure the platform recorded
   is surfaced HERE at the top of the supervising teacher's
   interface, not buried in the event log — with the exact Arabic
   outcome line and its time. Renders nothing when all is well. */
function NotificationFailures({ data }: { data: Bootstrap }) {
  const failures = data.recentEvents
    .filter((e) => e.payload.includes("⚠️") || e.payload.includes("فشل نهائي"))
    .slice(0, 5);
  if (failures.length === 0) return null;
  return (
    <section aria-label="تنبيهات فشل الإرسال" className="rounded-[var(--radius)] border border-[var(--red)] bg-[var(--red-soft)] p-4">
      <h3 className="font-display mb-2 font-extrabold">🚨 تنبيهات إرسال تحتاج متابعة</h3>
      <div className="space-y-1.5">
        {failures.map((e, i) => (
          <p key={i} className="rounded-lg bg-black/25 px-2.5 py-1.5 text-xs leading-relaxed">
            {e.payload}
            <span className="text-[var(--dim)]"> · {new Date(e.createdAt).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
          </p>
        ))}
      </div>
    </section>
  );
}

function AgentPanel({ data }: { data: Bootstrap }) {
  const stats = data.agentStats;
  const covTotal = data.coverage.length;
  const covDone = data.coverage.filter((c) => c.complete).length;
  const byGrade = [1, 2].map((g) => {
    const ss = data.students.filter((s) => s.grade === g);
    const avg = ss.length ? Math.round(ss.reduce((a, s) => a + s.lastScore, 0) / ss.length) : 0;
    const masteredTotal = ss.reduce((a, s) => a + s.mastered, 0);
    const risk = ss.filter((s) => !s.isCurrent && (s.inactiveDays >= 3 || (s.lastScore > 0 && s.lastScore < 50))).length;
    return { g, count: ss.length, avg, masteredTotal, risk };
  });
  return (
    <section aria-label="إشراف المعلم على المعلم الذكي الوكيل">
      <SectionTitle sub="الوكيل هو المدرّس الفعلي: بيشرح، وبيعتمد الأسئلة، وبيعمل الواجبات ويصححها، وبيدير التحديات — هنا بتشوف شغله وأثره على الطلاب، من غير أي اعتماد أو تصحيح منك">
        🤖 المعلم الذكي (الوكيل) — شغله وأثره على الطلاب
      </SectionTitle>
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="glass rounded-[var(--radius)] p-4">
          <h3 className="font-display mb-2 font-extrabold">🛠️ ماذا فعل الوكيل؟ (أرقام حية من المنصة)</h3>
          <div className="flex flex-wrap gap-1.5">
            <Chip tone="green">أسئلة معتمدة في البنك: {stats.questionsApproved}</Chip>
            <Chip>دروس مكتملة البنك: {covDone} من {covTotal}</Chip>
            {stats.questionsPending > 0 && <Chip tone="amber">أسئلة بانتظار اعتماد الوكيل: {stats.questionsPending}</Chip>}
            <Chip tone={stats.suspicious > 0 ? "red" : "green"}>أسئلة مشبوهة سحبها الوكيل من الامتحانات: {stats.suspicious}</Chip>
            <Chip>واجبات أنشأها الوكيل: {stats.homeworkCreated}</Chip>
            <Chip>واجبات صححها الوكيل: {stats.homeworkGraded}</Chip>
            <Chip>تحديات المنصة: {data.challenges.length} (يديرها الوكيل ويربطها بالدروس المُتقنة فقط)</Chip>
          </div>
        </div>
        <div className="glass rounded-[var(--radius)] p-4">
          <h3 className="font-display mb-2 font-extrabold">📈 هل شرح الوكيل مفيد للطلاب فعلًا؟</h3>
          {byGrade.map((r) => (
            <div key={r.g} className="mb-2 rounded-xl bg-black/25 px-3 py-2.5 text-sm leading-relaxed">
              <b>{r.g === 1 ? "أولى ثانوي" : "تانية ثانوي بكالوريا"}:</b> {r.count} طالبًا · متوسط آخر نتيجة {r.avg}٪ · إجمالي وحدات متقنة {r.masteredTotal} · طلاب داخل الإنذار المبكر: {r.risk}
            </div>
          ))}
          <div className="flex flex-wrap gap-1.5">
            <Chip>شروحات قدّمها الوكيل: {stats.explanations}</Chip>
            <Chip>أسئلة سألها الطلاب للوكيل: {stats.studentQuestions}</Chip>
          </div>
          <h4 className="mb-1 mt-4 text-sm font-extrabold">🗂️ سجل أحداث النظام (UUID — ذاكرة المنصة)</h4>
          <div className="max-h-44 space-y-1 overflow-y-auto pe-1">
            {data.recentEvents.length === 0 && <p className="text-xs text-[var(--dim)]">لا أحداث مسجلة بعد — تسجيل الطلاب والامتحانات والبوابات وشغل الوكيل سيظهر هنا فور حدوثه.</p>}
            {data.recentEvents.slice(0, 10).map((e, i) => (
              <p key={i} className="rounded-lg bg-black/25 px-2.5 py-1.5 text-xs">
                <span className="font-mono-num" dir="ltr">{e.studentCode || "—"}</span> · {e.payload}
                <span className="text-[var(--dim)]"> · {new Date(e.createdAt).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {e.synced ? "✓ مُزامَن" : "⏳ في قائمة الانتظار"}</span>
              </p>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* Per-student error book for the supervisor: every recorded mistake of
   every student — the question, what he chose, the correct answer, and
   where it stands in the spaced-review schedule. Read-only. */
function StudentErrors({ data }: { data: Bootstrap }) {
  const byStudent = new Map<number, { name: string; code: string; grade: number; items: Bootstrap["studentErrors"] }>();
  for (const e of data.studentErrors) {
    const g = byStudent.get(e.studentId) ?? { name: e.studentName, code: e.studentCode, grade: e.grade, items: [] as Bootstrap["studentErrors"] };
    g.items.push(e);
    byStudent.set(e.studentId, g);
  }
  const groups = [...byStudent.entries()]
    .map(([id, g]) => ({ id, ...g, open: g.items.filter((i) => !i.resolved).length }))
    .sort((a, b) => b.open - a.open)
    .slice(0, 12);
  return (
    <section aria-label="أخطاء الطلاب">
      <SectionTitle sub="كل خطأ سجّله دفتر أخطاء المنصة لكل طالب: السؤال، إجابته، الإجابة الصحيحة، ومرحلة المراجعة المتباعدة — الوكيل بيرجع الأخطاء دي للطالب في مراجعات مجدولة لحد ما يتقنها">
        📕 أخطاء الطلاب — مين بيغلط في إيه؟
      </SectionTitle>
      {groups.length === 0 ? <EmptyNote>لا توجد أخطاء مسجلة بعد — أخطاء الطلاب في الامتحانات والتدريبات ستظهر هنا فور حدوثها.</EmptyNote> : (
        <div className="space-y-3">
          {groups.map((g) => (
            <article key={g.id} className="glass rounded-[var(--radius)] p-4">
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <span className="font-display font-extrabold">{g.name}</span>
                <Chip>{g.grade === 1 ? "أولى ثانوي" : "تانية ثانوي"}</Chip>
                <Chip><span className="font-mono-num" dir="ltr">{g.code}</span></Chip>
                <Chip tone={g.open > 0 ? "red" : "green"}>أخطاء مفتوحة للمراجعة: {g.open}</Chip>
                <Chip tone="green">أخطاء اتقنت واتقفلت: {g.items.filter((i) => i.resolved).length}</Chip>
              </div>
              <div className="space-y-1.5">
                {g.items.slice(0, 6).map((e, i) => (
                  <div key={i} className="rounded-xl border border-[var(--border)] bg-black/25 px-3 py-2 text-sm leading-relaxed">
                    <p className="font-semibold">{e.prompt}</p>
                    <p className="mt-0.5 text-xs text-[var(--dim)]">
                      {e.unitTitle && <>الوحدة: {e.unitTitle} · </>}
                      إجابة الطالب: <span className="font-bold text-[var(--red)]">{e.chosenText || "—"}</span>
                      {" "}· الصحيحة: <span className="font-bold text-[var(--green)]">{e.correctText || "—"}</span>
                      {" "}· مرحلة المراجعة {e.stage + 1}
                      {e.resolved ? " · ✅ اتقنها واتقفلت" : ` · المراجعة الجاية: ${fmtDate(e.nextReview)}`}
                    </p>
                  </div>
                ))}
                {g.items.length > 6 && <p className="text-xs text-[var(--dim)]">…و{g.items.length - 6} خطأ آخر مسجل لهذا الطالب.</p>}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

/* Teacher Telegram link + the parent inbox: the supervising teacher links
   his own Telegram once through the TEACHER link (?start=teacher —
   no code in the URL): it enters teacher linking directly, he presses
   Start, the bot asks for his code, he sends the 4-digit code, and
   the bot replies «تم الربط» (the script saves his chat_id). This panel's
   link status reflects ONLY the real bridge state
   (getTeacherTelegramStatus → check_teacher_telegram). NO manual
   verify step anywhere (Mai, 2026-12-13: «في اي ربط الربط يتم من
   غير ما اعمل تحقق من الربط وتيجي رساله تم الربط من نفسها»):
   the platform re-checks the bridge BY ITSELF every 5 seconds (and
   the moment he returns to this tab), and the moment the link lands
   a «✅ تم الربط» message appears here on its own — there is no
   «تحقق من الربط» / «أكّد الربط الآن» button to press. Parent
   messages reach him on Telegram,
   and he replies to any parent directly from here — the reply is
   forwarded to that parent's Telegram through the bridge
   (reply_to_parent). Once the bridge has definitively confirmed the
   link, this card collapses to a slim «مربوط» status line (Mai: the
   box next to the parent inbox stays hidden while the link works)
   and the full steps card returns only on a definitive «not linked»
   answer. */
function TeacherTelegramPanel({ data }: { data: Bootstrap }) {
  const teacher = data.teacher;
  const botLink = TEACHER_BOT_LINK;
  const [copied, setCopied] = useState(false);
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [replyMsg, setReplyMsg] = useState<Record<string, string>>({});
  // «في رد مكتوب في مكان غلط» (Mai, 2026-12-12): which message's
  // reply-correction picker is open, keyed like the reply drafts.
  const [moveOpenKey, setMoveOpenKey] = useState("");
  // The inbox updates ITSELF always (Mai, 2026-12-12) — every 15
  // seconds and on return to the tab; no manual refresh, ever.
  const inbox = useQuery({
    queryKey: ["parentInbox"], queryFn: () => api.getParentInbox({ auth: { name: teacher?.name ?? "", code: teacher?.code ?? "" } }),
    refetchInterval: 15000, refetchOnWindowFocus: true,
  });
  const linkStatus = useQuery({
    queryKey: ["teacherTelegramStatus"],
    queryFn: () => api.getTeacherTelegramStatus({}),
    // Automatic link-status updates via check_teacher_telegram: while
    // the teacher is not linked yet, the platform re-checks BY ITSELF
    // every 5 seconds (and immediately when he returns to this tab
    // from Telegram) so the moment he sends his code to the bot the
    // «✅ تم الربط» message appears here on its own — he never presses
    // any verify button (Mai, 2026-12-13). Polling stops once linked.
    refetchInterval: (q) => (q.state.data?.linked ? false : 5000),
    refetchOnWindowFocus: true,
  });
  // Sticky confirmed-link rule: only a definitive bridge
  // answer (bridgeOk:true) updates the confirmed link state, so a
  // transient bridge non-answer never resurrects the link card.
  // Persisted bridge confirmation (teachers.telegram_linked): if he
  // linked in an earlier session, the link box is ALREADY gone on
  // this opening — no checking flash, no verify press (Mai,
  // 2026-12-13). The background bridge check still runs once; only
  // a definitive «not linked» brings the box back by itself.
  const [confirmedLinked, setConfirmedLinked] = useState(teacher?.telegramLinked ?? false);
  const [everDefinitive, setEverDefinitive] = useState(teacher?.telegramLinked ?? false);
  // «تيجي رساله تم الربط من نفسها» (Mai, 2026-12-13): when the link
  // lands DURING this session (the bridge first said definitively
  // «not linked», then says «linked»), a clear «✅ تم الربط» message
  // appears by itself — no verify press, ever. If he was already
  // linked before opening the dashboard, only the slim status line
  // shows (the link box stays hidden while the link works).
  // Starts true when he entered this session unlinked (no persisted
  // bridge confirmation), so the «✅ تم الربط» message appears by
  // itself the moment the link lands in this session — even if the
  // very first poll already finds it linked. Already linked on
  // entry → no banner and no link box at all.
  const sawUnlinkedRef = useRef(!(teacher?.telegramLinked ?? false));
  const [justLinked, setJustLinked] = useState(false);
  // While linked, the full link card is replaced by one slim status
  // line; the teacher can still reopen the card on demand with the
  // «إعادة الربط» button (e.g. to re-link from a new device).
  const [showLinkCard, setShowLinkCard] = useState(false);
  useEffect(() => {
    if (!linkStatus.data?.bridgeOk) return;
    if (!linkStatus.data.linked) sawUnlinkedRef.current = true;
    if (linkStatus.data.linked && sawUnlinkedRef.current) {
      sawUnlinkedRef.current = false;
      setJustLinked(true);
      setShowLinkCard(false);
    }
    setConfirmedLinked(linkStatus.data.linked);
    setEverDefinitive(true);
  }, [linkStatus.data]);
  // Every message has ITS OWN reply (Mai, 2026-12-12: «كل رسالة
  // ليها ردها») — the draft, the send and the result are all keyed
  // by the message itself, and the server stores the reply on that
  // exact message.
  const reply = useMutation({
    mutationFn: async (v: { key: string; studentCode: string; replyText: string; messageId: number; messageText: string; messageCreatedAt: number }) =>
      await api.replyToParent({ studentCode: v.studentCode, replyText: v.replyText, auth: { name: teacher?.name ?? "", code: teacher?.code ?? "" }, messageId: v.messageId, messageText: v.messageText, messageCreatedAt: v.messageCreatedAt }),
    onSuccess: (r, v) => {
      setReplyMsg((m) => ({ ...m, [v.key]: r.sent ? "✓ أُرسل ردّك على الرسالة دي لولي الأمر على تيليجرام، واتسجّل تحتها في المحادثة" : "حُفظ ردّك تحت الرسالة دي في المحادثة — إرساله على تيليجرام عبر الجسر لم يُؤكَّد (تأكد أن ولي الأمر بدأ البوت وأن الجسر منشور)" }));
      setReplies((s) => ({ ...s, [v.key]: "" }));
      inbox.refetch();
    },
    onError: (e, v) => setReplyMsg((m) => ({ ...m, [v.key]: e instanceof Error ? e.message : "تعذّر إرسال الرد" })),
  });
  // Correcting a reply shown under the wrong message (Mai,
  // 2026-12-12: «في رد مكتوب في مكان غلط»): the teacher picks the
  // message the reply really answers and it moves there in both
  // inboxes — a correction only, nothing is re-sent to the parent.
  const moveReply = useMutation({
    mutationFn: async (v: { key: string; studentCode: string; replyText: string; fromMessageId: number; fromMessageText: string; toMessageId: number; toMessageText: string; toMessageCreatedAt: number }) =>
      await api.moveParentReply({ studentCode: v.studentCode, replyText: v.replyText, auth: { name: teacher?.name ?? "", code: teacher?.code ?? "" }, fromMessageId: v.fromMessageId, fromMessageText: v.fromMessageText, toMessageId: v.toMessageId, toMessageText: v.toMessageText, toMessageCreatedAt: v.toMessageCreatedAt }),
    onSuccess: (_r, v) => {
      setMoveOpenKey("");
      setReplyMsg((m) => ({ ...m, [v.key]: "✓ اتنقل الرد لرسالته الصح — هيبان تحتها هنا وعند ولي الأمر، والرسالة اللي كان تحتها بالغلط رجعت «منتظر ردّك»" }));
      inbox.refetch();
    },
    onError: (e, v) => setReplyMsg((m) => ({ ...m, [v.key]: e instanceof Error ? e.message : "تعذّر نقل الرد" })),
  });
  const copyLink = async () => {
    if (await copyText(botLink)) {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };
  const messages = inbox.data?.messages ?? [];
  // Organized conversations: one thread per student (chronological
  // inside), threads ordered by latest activity, unreplied count on
  // each thread header.
  const threads = (() => {
    const byCode = new Map<string, { studentCode: string; studentName: string; msgs: typeof messages; unreplied: number; lastAt: number }>();
    for (const m of messages) {
      const t = byCode.get(m.studentCode) ?? { studentCode: m.studentCode, studentName: m.studentName, msgs: [] as typeof messages, unreplied: 0, lastAt: 0 };
      t.msgs.push(m);
      if (!m.replied) t.unreplied += 1;
      t.lastAt = Math.max(t.lastAt, m.createdAt);
      if (!t.studentName && m.studentName) t.studentName = m.studentName;
      byCode.set(m.studentCode, t);
    }
    return [...byCode.values()].sort((a, b) => b.lastAt - a.lastAt);
  })();
  // «لما يتم الربط يختفي مربع الربط بعد كدا لما اي حد يفتح واجهته
  // تاني» (Mai, 2026-12-13): once linked, the link box is GONE on
  // every later opening — it shows only while unlinked, while the
  // first check is still running, in the session where the link
  // just landed (the automatic «✅ تم الربط» message), or if he
  // reopened it himself from that message. If the bridge ever
  // definitively says «not linked» again, it returns by itself.
  const linkBoxVisible = !teacher || !confirmedLinked || showLinkCard || justLinked || !everDefinitive;
  return (
    <section aria-label="ربط تليجرام المعلم وصندوق رسائل أولياء الأمور">
      <SectionTitle sub="اربط تليجرامك مرة واحدة عشان توصلك رسائل أولياء الأمور، وردّ على أي ولي أمر من هنا — الرد بيوصله على تيليجرامه مباشرة">
        ✉️ تليجرام المعلم وصندوق رسائل أولياء الأمور
      </SectionTitle>
      <div className={`grid gap-3 ${linkBoxVisible ? "lg:grid-cols-2" : ""}`}>
        {linkBoxVisible && (
        <div id="teacher-link-card" className="glass neon-glass scroll-mt-24 rounded-[var(--radius)] p-4">
          <h3 className="font-display mb-2 font-extrabold">🔗 ربط تليجرام المعلم</h3>
          {teacher && !everDefinitive && !showLinkCard ? (
            /* No definitive bridge answer yet: show only a slim
               checking line — never flash the full link card open
               while the check is still running (the bridge can take
               a few seconds, and Mai must not see the card at all
               when the link turns out to be fine). */
            <p className="flex flex-wrap items-center gap-2" role="status">
              <span className="text-sm font-bold text-[var(--dim)]">⏳ جارٍ فحص حالة ربط تليجرامك…</span>
              <button onClick={() => { setShowLinkCard(true); revealById("teacher-link-card", "start", 140); }} className="ms-auto rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-bold">
                فتح بطاقة الربط
              </button>
            </p>
          ) : teacher && confirmedLinked && !showLinkCard ? (
            /* Linked: the full link card (teacher code, bot link,
               steps, buttons) collapses to ONE slim status line —
               Mai's rule: this card sits next to the parent inbox and
               must stay hidden while the teacher's Telegram is linked.
               It comes back on its own only if the bridge definitively
               reports «not linked», or when the teacher presses
               «إعادة الربط» himself. */
            <>
              {justLinked && (
                /* The link just landed in this session: the «تم الربط»
                   message came BY ITSELF (Mai, 2026-12-13) — he
                   pressed no verify button. Dismissible; after that
                   only the slim status line remains. */
                <p className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--green)] bg-[var(--accent-soft)] px-3 py-2.5 text-sm font-extrabold" role="status">
                  ✅ تم الربط — تليجرامك اتربط بنجاح! رسائل أولياء الأمور وتنبيهات المنصة هتوصلك على البوت من دلوقتي.
                  <button onClick={() => setJustLinked(false)} aria-label="إغلاق رسالة تم الربط" className="ms-auto rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-bold">✕</button>
                </p>
              )}
              <p className="flex flex-wrap items-center gap-2" role="status">
                <Chip tone="green">تليجرامك مربوط ✓</Chip>
                <span className="text-xs font-semibold text-[var(--dim)]">رسائل أولياء الأمور بتوصلك على البوت</span>
                <span className="ms-auto flex flex-wrap gap-1.5">
                  <button onClick={() => { setShowLinkCard(true); revealById("teacher-link-card", "start", 140); }} className="rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-bold">
                    🔗 إعادة الربط
                  </button>
                </span>
              </p>
            </>
          ) : teacher ? (
            <>
              {confirmedLinked && showLinkCard && (
                <p className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--green)] bg-[var(--accent-soft)] px-3 py-2 text-xs font-bold">
                  تليجرامك مربوط ✓ — إنت فاتح بطاقة الربط يدويًا من «إعادة الربط».
                  <button onClick={() => setShowLinkCard(false)} className="ms-auto rounded-full border border-[var(--border)] px-3 py-1 text-xs font-bold">إخفاء البطاقة</button>
                </p>
              )}
              <p className="text-sm leading-relaxed text-[var(--dim)]">
                كودك كمعلم مشرف: <b className="font-mono-num text-base tracking-[0.2em] text-[var(--gold)]" dir="ltr">{teacher.code}</b>
                {" "}— اضغط الزر تحت وافتح البوت (رابط المعلم المميز — مفيش أي كود في الرابط)، اضغط Start، البوت هيسألك عن الكود، ابعت كودك الرباعي كرسالة عادية، والبوت هيأكد الربط. ومش محتاج تعمل أي تحقق من الربط بنفسك: المنصة بتتحقق لوحدها كل 5 ثواني، وأول ما الربط يتم هتيجي رسالة «✅ تم الربط» هنا من نفسها، وبعدها توصلك رسائل أولياء الأمور وتنبيهات المنصة على تليجرامك.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2" role="status">
                {linkStatus.data?.linked ? (
                  <Chip tone="green">✅ تم الربط — تيليجرامك مربوط ورسائل أولياء الأمور هتوصلك على البوت</Chip>
                ) : linkStatus.isPending ? (
                  <Chip>⏳ جارٍ فحص حالة الربط تلقائيًا…</Chip>
                ) : (
                  <Chip tone="amber">⏳ منتظرين الربط — كمّل خطوات البوت تحت، ورسالة «تم الربط» هتظهر هنا لوحدها من غير ما تدوس أي حاجة</Chip>
                )}
              </div>
              {linkStatus.data?.verifyState === "verifying" && (
                <p className="mt-2 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-sm font-bold leading-relaxed" role="status">
                  🔎 {linkStatus.data.message}
                </p>
              )}
              {linkStatus.data && !linkStatus.data.bridgeOk && (
                <p className="mt-2 rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-xs font-bold leading-relaxed text-[var(--amber)]">
                  ملحوظة: الجسر ما ردّش على فحص الربط دلوقتي — وحالة «مربوط» هنا بتتعرض بس لما الجسر نفسه يأكدها، فمش هنقدر نعرض حالة مؤكدة لحد ما الجسر يرد. اعمل خطوات البوت تحت، وهنكمّل فحص تلقائي كل 5 ثواني من نفسنا — أول ما الجسر يرد ويأكد الربط، رسالة «✅ تم الربط» هتظهر هنا لوحدها.
                </p>
              )}
              <p className="mt-2 rounded-xl border border-[rgba(34,158,217,0.4)] bg-[rgba(34,158,217,0.08)] px-3 py-2 text-xs font-bold leading-relaxed">
                💡 خطوات الربط بالظبط: ١) افتح البوت من الزر تحت — رابط المعلم المميز الخاص بيك، مفيش أي كود في الرابط. ٢) اضغط Start. ٣) البوت هيسألك عن الكود — ابعت كودك الـ4 أرقام كرسالة عادية. ٤) البوت هيبعت لك رسالة تحقق الأول، وبعد ما توصل فعلًا هيبعت «تم الربط». ٥) ارجع هنا: رسالة «✅ تم الربط» هتظهر في لوحتك من نفسها بعد ما المنصة تتأكد إن رسالة التحقق وصلت تيليجرامك وحالتك هتتقلب لـ«مربوط» تلقائيًا — المنصة بتتحقق من الربط لوحدها كل 5 ثواني، ومفيش أي زرار تحقق تدوسه.
              </p>
              <p className="font-mono-num mt-2 break-all rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 text-center text-[13px] font-bold text-cyan-200" dir="ltr">{botLink}</p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <a href={botLink} target="_blank" rel="noreferrer" className="rounded-full bg-[#229ed9] px-4 py-3 text-center text-sm font-extrabold text-white transition hover:brightness-110">
                  🔗 ربط تليجرام المعلم لاستقبال رسائل أولياء الأمور
                </a>
                <button onClick={copyLink} className="rounded-full border border-[rgba(34,158,217,0.65)] bg-[rgba(34,158,217,0.12)] px-4 py-3 text-sm font-extrabold text-[#7dd3fc] transition hover:bg-[rgba(34,158,217,0.22)]">
                  {copied ? "✓ تم نسخ رابط ربط المعلم" : "📋 نسخ رابط ربط المعلم"}
                </button>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-[var(--dim)]">
                لو هتفتح من جهاز تاني: انسخ رابط ربط المعلم اللي فوق بزر «نسخ رابط ربط المعلم» وابعه لنفسك هناك وافتحه — هو رابط المعلم المميز (?start=teacher) مش رابط البوت الأصلي — واضغط Start وابعت كودك لما البوت يطلبه، ورسالة «✅ تم الربط» هتظهر هنا لوحدها.
              </p>
            </>
          ) : (
            <p className="text-sm leading-relaxed text-[var(--dim)]">لسه مفيش معلم مشرف مسجّل — أول تسجيل معلم من شاشة الدخول بيولّد الكود وبيظهر هنا زر الربط.</p>
          )}
        </div>
        )}
        <div className="glass neon-glass rounded-[var(--radius)] p-4">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <h3 className="font-display font-extrabold">📥 صندوق رسائل أولياء الأمور</h3>
            <span className="ms-auto rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--dim)]" role="status">
              {inbox.isFetching ? "🔄 جارٍ التحديث…" : "🔄 بيتحدث تلقائيًا"}
            </span>
          </div>
          {inbox.data && !inbox.data.bridgeOk && (
            <p className="mb-2 rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-xs font-bold leading-relaxed text-[var(--amber)]">
              ملحوظة: رسائل أولياء الأمور المكتوبة من لوحاتهم هنا بتظهر دايمًا. أما الرسائل اللي ولي الأمر يبعتها من بوت تيليجرام نفسه فالمنصة مسؤولة عن ربطها داخليًا عشان تظهر هنا كمان — من غير أي تدخل منك.
            </p>
          )}
          {inbox.isPending ? (
            <p className="text-sm text-[var(--dim)]">جارٍ تحميل الرسائل…</p>
          ) : messages.length === 0 ? (
            <EmptyNote>لا توجد رسائل من أولياء الأمور بعد — أي ولي أمر يكتب من لوحته («مراسلة المعلم») أو من البوت هتظهر رسالته هنا فورًا.</EmptyNote>
          ) : (
            <div className="max-h-[32rem] space-y-3 overflow-y-auto pe-1">
              {threads.map((t) => (
                <article key={t.studentCode} className="rounded-xl border border-[var(--border)] bg-black/25 p-3" aria-label={`محادثة ولي أمر الطالب ${t.studentName || t.studentCode}`}>
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="text-sm font-extrabold">👨‍👩‍👦 ولي أمر {t.studentName || "طالب"}</span>
                    <Chip>كود الطالب: <span className="font-mono-num" dir="ltr">{t.studentCode}</span></Chip>
                    {t.unreplied > 0
                      ? <Chip tone="amber">⏳ {t.unreplied} رسالة منتظرة ردّك</Chip>
                      : <Chip tone="green">✓ كله مترد عليه</Chip>}
                  </div>
                  <div className="space-y-2.5">
                    {t.msgs.map((m) => {
                      const key = `${m.source}-${m.id}-${m.studentCode}`;
                      return (
                        <div key={key} className="rounded-lg border border-[var(--border)] bg-[var(--surface)] p-2.5">
                          <div className="mb-1 flex flex-wrap items-center gap-2 text-xs">
                            <Chip tone={m.source === "telegram" ? "amber" : "soft"}>{m.source === "telegram" ? "✈️ من بوت تيليجرام" : "💻 من لوحة ولي الأمر"}</Chip>
                            {m.createdAt > 0 && <span className="text-[var(--dim)]">{new Date(m.createdAt).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}
                            {m.replied ? <Chip tone="green">تم الرد على الرسالة دي ✓</Chip> : <Chip tone="amber">⏳ منتظر ردّك</Chip>}
                          </div>
                          <p className="whitespace-pre-wrap text-sm leading-relaxed">{m.text}</p>
                          {m.replyText && (
                            <div className="mt-1.5 rounded-lg bg-[var(--accent-soft)] px-2.5 py-1.5 text-xs leading-relaxed">
                              <p>
                                <b className="text-[var(--gold)]">↩️ ردّك على الرسالة دي:</b> {m.replyText}
                              </p>
                              {t.msgs.length > 1 && (
                                <button type="button" aria-expanded={moveOpenKey === key}
                                  onClick={() => setMoveOpenKey(moveOpenKey === key ? "" : key)}
                                  className="mt-1 rounded-full border border-[var(--border)] bg-white/5 px-2.5 py-1 text-[11px] font-extrabold text-[var(--dim)]">
                                  {moveOpenKey === key ? "✕ إلغاء النقل" : "↪️ الرد ده مكانه غلط؟ انقله لرسالته الصح"}
                                </button>
                              )}
                              {moveOpenKey === key && (
                                <div className="mt-1.5 space-y-1.5" role="group" aria-label={`انقل الرد «${m.replyText}» إلى الرسالة الصح`}>
                                  <p className="font-bold">الرد «{m.replyText}» بيجاوب على أنهي رسالة؟ اضغطها وهيتنقل تحتها على طول:</p>
                                  {t.msgs.filter((x) => !(x.id === m.id && x.source === m.source)).map((x) => (
                                    <button key={`move-${x.source}-${x.id}`} type="button" disabled={moveReply.isPending}
                                      onClick={() => moveReply.mutate({ key, studentCode: m.studentCode, replyText: m.replyText, fromMessageId: m.id, fromMessageText: m.text, toMessageId: x.id, toMessageText: x.text, toMessageCreatedAt: x.createdAt })}
                                      className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-start text-xs font-bold disabled:opacity-50">
                                      {moveReply.isPending ? "بينقل…" : `↪️ انقل الرد تحت: «${x.text}»`}
                                      {x.createdAt > 0 && <span className="text-[var(--dim)]"> · {new Date(x.createdAt).toLocaleString("ar-EG", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>}
                                      {x.replied && x.replyText !== m.replyText && <span className="text-[var(--amber)]"> · عليها رد تاني أصلاً</span>}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                          <div className="mt-2 flex gap-2">
                            <label htmlFor={`reply-${key}`} className="sr-only">اكتب ردك على رسالة ولي أمر الطالب {t.studentName}: {m.text}</label>
                            <input id={`reply-${key}`} {...FIELDS.replyToParent.replyText} value={replies[key] ?? ""}
                              onChange={(e) => setReplies((s) => ({ ...s, [key]: e.target.value }))}
                              placeholder={m.replied ? "اكتب ردًا محدّثًا على الرسالة دي…" : "اكتب ردك على الرسالة دي…"}
                              className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm" />
                            <button onClick={() => {
                              const txt = (replies[key] ?? "").trim();
                              if (!txt) { setReplyMsg((mm) => ({ ...mm, [key]: "اكتب الرد أولًا" })); return; }
                              reply.mutate({ key, studentCode: m.studentCode, replyText: txt, messageId: m.id, messageText: m.text, messageCreatedAt: m.createdAt });
                            }} disabled={reply.isPending} className="btn-gold shrink-0 rounded-full px-4 py-2 text-sm disabled:opacity-50">
                              {reply.isPending ? "بيُرسل…" : "↩️ رد على الرسالة دي"}
                            </button>
                          </div>
                          {replyMsg[key] && <p className="mt-1.5 text-xs font-bold" role="status">{replyMsg[key]}</p>}
                        </div>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* Bank-completeness supervision (read-only). ALL platform linking —
   the cloud bridge, bot token, Gemini/Groq keys, YouTube channel —
   is the platform's own internal responsibility (Mai, 2026-12-12):
   there are deliberately NO linking fields or sections anywhere in
   this teacher interface; the ONLY link the teacher handles himself
   is his own Telegram (panel above). Saved linking values keep
   working exactly as they are, stored in the platform's separate
   settings, never shown here. What remains in this panel is pure
   supervision: whether the Agent's question bank is complete. */
function BankPanel({ data }: { data: Bootstrap }) {
  const covTotal = data.coverage.length;
  const covDone = data.coverage.filter((c) => c.complete).length;
  const suspiciousCount = data.questions.filter((q) => q.suspicious).length;
  return (
    <section aria-label="قاعدة اكتمال بنك الأسئلة">
      <SectionTitle sub="متابعة فقط: الوكيل بيكمّل البنك وبيعتمده بنفسه — كل ربط المنصة مسؤوليتها داخليًا، وإنت بتربط تليجرامك بس">
        📚 قاعدة اكتمال بنك الأسئلة
      </SectionTitle>
      <div className="glass neon-glass rounded-[var(--radius)] p-4">
        <p className="text-sm leading-relaxed text-[var(--dim)]">
          الحد الأدنى لكل درس: <b className="text-[var(--text)]">10 اختيار من متعدد</b> بتفسير المشتتات + <b className="text-[var(--text)]">3 صواب/خطأ</b> بالتعليل + <b className="text-[var(--text)]">3 أكمل</b> + <b className="text-[var(--text)]">مسألة/كود</b> — وكل سؤال بكود ثابت (وحدة-درس-نوع-رقم مثل <span className="font-mono-num" dir="ltr">06-02-MCQ-001</span>).
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Chip tone={covDone === covTotal && covTotal > 0 ? "green" : "amber"}>دروس مكتملة البنك: {covDone} من {covTotal}</Chip>
          <Chip tone={suspiciousCount > 0 ? "red" : "green"}>أسئلة مشبوهة سحبها الوكيل: {suspiciousCount}</Chip>
          <Chip>إجمالي البنك: {data.questions.length} سؤالًا</Chip>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">
          الوكيل بيكمّل البنك ده بنفسه تلقائيًا مع كل تحميل للمنصة: بيولّد الأسئلة الناقصة من محتوى الكتاب المخزّن لكل درس (نقاطه الأساسية ومرجعه) مع تفسير للمشتتات وبيعتمدها بنفسه — مفيش زر استكمال ولا اعتماد عندك؛ دورك متابعة التغطية من هنا ومن لوحة الوكيل فوق. الدرس الناقص يظل «شرح وتدريب فقط» ولا يفتح اختباره حتى يكتمل.
        </p>
      </div>
    </section>
  );
}

/* Read-only roster: who is on the platform and how each student is
   developing — mastery, agent following, open errors. The
   supervisor registers nobody and deletes nobody here; accounts are
   created only through the entry registration + parent approval flow. */
function Roster({ data }: { data: Bootstrap }) {
  return (
    <section aria-label="سجل الطلاب وتطورهم">
      <SectionTitle sub="مين داخل على المنصة، أتقن قد إيه، بيغلط في إيه، وبيتابع الوكيل ولا لا — عرض للمتابعة فقط">👥 الطلاب على المنصة وتطوّرهم</SectionTitle>
      <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="bg-[var(--surface2)] text-[var(--dim)]">
              <th className="px-3 py-2.5 text-start font-bold">الطالب</th>
              <th className="px-3 py-2.5 text-start font-bold">الكود</th>
              <th className="px-3 py-2.5 text-start font-bold">الصف</th>
              <th className="px-3 py-2.5 text-start font-bold">XP</th>
              <th className="px-3 py-2.5 text-start font-bold">متقنة / مراجعة / ضعيفة</th>
              <th className="px-3 py-2.5 text-start font-bold">آخر نتيجة</th>
              <th className="px-3 py-2.5 text-start font-bold">الدخول على المنصة</th>
              <th className="px-3 py-2.5 text-start font-bold">متابعة الوكيل</th>
              <th className="px-3 py-2.5 text-start font-bold">أخطاء مفتوحة</th>
            </tr>
          </thead>
          <tbody>
            {data.students.map((s) => (
              <tr key={s.id} className="border-t border-[var(--border)]">
                <td className="px-3 py-2.5 font-bold">{s.name} {s.isCurrent && <Chip tone="green">الحساب الحالي</Chip>}</td>
                <td className="font-mono-num px-3 py-2.5" dir="ltr">{s.code}</td>
                <td className="px-3 py-2.5">{s.grade === 1 ? "أولى" : "تانية"}</td>
                <td className="font-mono-num px-3 py-2.5">{s.xp}</td>
                <td className="font-mono-num px-3 py-2.5">{s.mastered} / {s.review} / {s.weak}</td>
                <td className="px-3 py-2.5"><span className={`font-bold ${s.lastScore >= 75 ? "text-[var(--green)]" : s.lastScore >= 50 ? "text-[var(--amber)]" : s.lastScore > 0 ? "text-[var(--red)]" : "text-[var(--dim)]"}`}>{s.lastScore ? `${s.lastScore}٪` : "—"}</span></td>
                <td className="px-3 py-2.5">{s.inactiveDays === 0 ? "نشط اليوم" : `منذ ${s.inactiveDays} أيام`}</td>
                <td className="px-3 py-2.5">{s.chatCount === 0 ? <span className="font-bold text-[var(--red)]">لم يتفاعل أبدًا</span> : <>{s.chatCount} تفاعلًا · آخرها {s.lastChatDays === 0 ? "اليوم" : `منذ ${s.lastChatDays} أيام`}</>}</td>
                <td className="font-mono-num px-3 py-2.5">{s.openMistakes > 0 ? <span className="font-bold text-[var(--red)]">{s.openMistakes}</span> : "0"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
