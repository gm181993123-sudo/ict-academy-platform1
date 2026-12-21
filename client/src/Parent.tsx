import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { Chip, EmptyNote, SectionTitle, fmtDate, revealById, statusOf, type Bootstrap } from "./shared";
import { DigitBoxes, Tilt } from "./fx";

const FIELDS = actionFields<typeof Actions>();

export function ParentView({ data, onSwitchChild }: { data: Bootstrap; onSwitchChild?: (studentCode: string) => void }) {
  const qc = useQueryClient();
  const [code, setCode] = useState("");
  const [telegram, setTelegram] = useState("");
  const [sentInfo, setSentInfo] = useState<{ demoCode: string; demo: boolean; sent: boolean } | null>(null);
  const [studentName, setStudentName] = useState("");
  const [verifyInput, setVerifyInput] = useState("");
  const [err, setErr] = useState("");
  const inv = () => qc.invalidateQueries({ queryKey: ["bootstrap"] });

  const start = useMutation({
    mutationFn: async () => await api.startParentLink({ studentCode: code.trim(), telegram: telegram.trim() }),
    onSuccess: (r) => { setSentInfo(r); setStudentName(r.studentName); setErr(""); inv(); },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّرت بداية الربط"),
  });
  // «تيجي رساله تم الربط من نفسها… ولما يتم الربط يختفي مربع الربط
  // بعد كدا لما اي حد يفتح واجهته تاني» (Mai, 2026-12-13): the
  // moment linking completes, the «✅ تم الربط» message shows by
  // itself in the dashboard, and the verified link is persisted —
  // the link box never appears again on later openings.
  const [justLinked, setJustLinked] = useState(false);
  const verify = useMutation({
    mutationFn: async () => await api.verifyParentLink({ code: verifyInput.trim(), studentCode: code.trim(), telegram: telegram.trim() }),
    onSuccess: () => { setErr(""); setJustLinked(true); inv(); },
    onError: (e) => setErr(e instanceof Error ? e.message : "رمز غير صحيح"),
  });

  if (!data.parentLink.verified) {
    return (
      <div className="mx-auto max-w-xl">
        <SectionTitle sub="اربط حسابك بابنك في 3 خطوات: كود الطالب + رقم/معرّف تيليجرام + رمز التحقق الفوري">
          👨‍👩‍👦 ربط حساب ولي الأمر
        </SectionTitle>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-5">
          <form onSubmit={(e) => {
            e.preventDefault();
            if (code.trim().length < 3) { setErr("اكتب كود الطالب المكوّن من 4 أرقام"); return; }
            if (telegram.trim().length < 3) { setErr("اكتب رقم أو معرّف تيليجرام الخاص بك"); return; }
            start.mutate();
          }}>
            <label htmlFor="p-code" className="mb-1 block text-sm font-bold">كود الطالب</label>
            <input id="p-code" {...FIELDS.startParentLink.studentCode} dir="ltr" value={code} onChange={(e) => setCode(e.target.value)} placeholder="4 أرقام"
              className="font-mono-num mb-3 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-start text-sm" />
            <label htmlFor="p-tg" className="mb-1 block text-sm font-bold">رقم تيليجرام أو المعرّف (@username)</label>
            <input id="p-tg" {...FIELDS.startParentLink.telegram} dir="ltr" value={telegram} onChange={(e) => setTelegram(e.target.value)} placeholder="@parent_name أو 01xxxxxxxxx"
              className="font-mono-num mb-4 w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-start text-sm" />
            <button type="submit" disabled={start.isPending} className="w-full rounded-full bg-[#229ed9] px-5 py-3 text-sm font-extrabold text-white disabled:opacity-60">
              {start.isPending ? "جارٍ الإرسال عبر البوت…" : "✈️ إرسال رمز التأكيد على تيليجرام"}
            </button>
            <p className="mt-2 text-center text-xs leading-relaxed text-[var(--dim)]">يُرسل الرمز فعليًا عبر Telegram Bot API المجاني الخاص بالمنصة قبل تفعيل الحساب (يلزم أن تكون قد بدأت محادثة مع البوت أولًا). لا يظهر الرمز على الشاشة أبدًا — في أي وضع — ومكانه الوحيد هو رسائل تيليجرامك.</p>
          </form>

          {sentInfo && sentInfo.sent && !sentInfo.demo && (
            <div className="mt-5 rounded-2xl border border-[var(--green)] bg-black/30 p-4 text-center" role="status">
              <span className="ring-pulse mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#229ed9] text-3xl" aria-hidden>✈️</span>
              <p className="mt-2 font-display font-extrabold">وصل رمز التأكيد إلى تيليجرامك الآن ✅</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">أرسل بوت «أكاديمية ICT» رسالة تحقق فورية برمز OTP لربط حساب ولي أمر الطالب <b className="text-[var(--text)]">{studentName}</b> — افتح تيليجرام واكتب الرمز بالأسفل خلال 10 دقائق. الرمز لا يظهر هنا لحماية حسابك.</p>
            </div>
          )}

          {sentInfo && sentInfo.demo && !sentInfo.sent && (
            <div className="mt-5 rounded-2xl border border-[var(--amber)] bg-[var(--amber-soft)] p-4 text-center" role="status">
              <p className="font-display font-extrabold">🔒 رمز التأكيد لا يظهر على الشاشة أبدًا</p>
              <p className="mt-1 text-xs leading-relaxed text-[var(--dim)]">المنصة في وضع التجربة أو بوت تيليجرام غير مربوط بعد، فلم تُرسل رسالة فعلية. رمز التأكيد يُرسل إلى تيليجرام ولي الأمر فقط ولا يُعرض هنا في أي وضع — فعّل الربط الحقيقي من إعدادات المعلم ثم اطلب الرمز من جديد.</p>
            </div>
          )}

          {sentInfo && (
            <form className="mt-4" onSubmit={(e) => { e.preventDefault(); if (verifyInput.trim().length < 4) { setErr("أدخل رمز التحقق المكوّن من 6 أرقام"); return; } verify.mutate(); }}>
              <label htmlFor="p-verify" className="mb-1 block text-sm font-bold">رمز التحقق (6 أرقام)</label>
              <DigitBoxes id="p-verify" length={6} value={verifyInput} onChange={setVerifyInput} ariaLabel="رمز التحقق"
                onEnter={() => { if (verifyInput.trim().length < 4) { setErr("أدخل رمز التحقق المكوّن من 6 أرقام"); return; } verify.mutate(); }} />
              <button type="submit" disabled={verify.isPending} className="mt-3 w-full rounded-full bg-[var(--green)] px-5 py-2.5 text-sm font-extrabold text-white">تفعيل الربط ✓</button>
            </form>
          )}
          {err && <p className="mt-3 text-center text-sm font-semibold text-[var(--red)]">{err}</p>}
        </div>
      </div>
    );
  }

  return <ParentDashboard data={data} justLinked={justLinked} onSwitchChild={onSwitchChild} />;
}

function ParentDashboard({ data, justLinked, onSwitchChild }: { data: Bootstrap; justLinked?: boolean; onSwitchChild?: (studentCode: string) => void }) {
  const [linkedMsgOff, setLinkedMsgOff] = useState(false);
  const qc = useQueryClient();
  const [switchErr, setSwitchErr] = useState("");
  const [msgText, setMsgText] = useState("");
  const [msgNote, setMsgNote] = useState("");
  const sendMsg = useMutation({
    mutationFn: async () => await api.sendParentMessage({ text: msgText.trim() }),
    onSuccess: () => { setMsgText(""); setMsgNote("✓ وصلت رسالتك للمعلم المشرف — هيشوفها في صندوق رسائل أولياء الأمور وعلى تيليجرامه، وردّه هيظهر هنا في محادثتك وهيوصلك على تيليجرامك كمان."); qc.invalidateQueries({ queryKey: ["bootstrap"] }); qc.invalidateQueries({ queryKey: ["parentThread"] }); },
    onError: (e) => setMsgNote(e instanceof Error ? e.message : "تعذّر إرسال الرسالة"),
  });
  // The conversation updates ITSELF always (Mai, 2026-12-12) —
  // every 15 seconds and on return to the tab, no manual refresh.
  const thread = useQuery({
    queryKey: ["parentThread"], queryFn: () => api.getParentThread({}),
    refetchInterval: 15000, refetchOnWindowFocus: true,
  });
  const switchChild = useMutation({
    mutationFn: async (studentCode: string) => await api.switchParentChild({ studentCode }),
    onSuccess: (_r, studentCode) => { setSwitchErr(""); onSwitchChild?.(studentCode); qc.invalidateQueries({ queryKey: ["bootstrap"] }); qc.invalidateQueries({ queryKey: ["parentThread"] }); revealById("parent-top", "start", 160); },
    onError: (e) => setSwitchErr(e instanceof Error ? e.message : "تعذّر التبديل بين الأبناء"),
  });
  const s = data.student;
  const units = data.units.filter((u) => u.grade === s.grade);
  const mastered = units.filter((u) => statusOf(data.progress, u.id).status === "mastered").length;
  const weakUnits = units.filter((u) => ["weak", "review"].includes(statusOf(data.progress, u.id).status));

  const weekly = useMemo(() => {
    const out: { week: string; score: number; exams: number }[] = [];
    const now = Date.now();
    for (let w = 3; w >= 0; w--) {
      const start = now - (w + 1) * 7 * 86400000;
      const end = now - w * 7 * 86400000;
      const inWeek = data.attempts.filter((a) => a.createdAt >= start && a.createdAt < end && a.total > 0);
      out.push({
        week: w === 0 ? "هذا الأسبوع" : `قبل ${w} ${w === 1 ? "أسبوع" : "أسابيع"}`,
        score: inWeek.length ? Math.round(inWeek.reduce((a, x) => a + (x.score / x.total) * 100, 0) / inWeek.length) : 0,
        exams: inWeek.length,
      });
    }
    return out;
  }, [data.attempts]);

  const activeDays = useMemo(() => {
    const days = new Set<string>();
    const since = Date.now() - 30 * 86400000;
    for (const a of data.attempts) if (a.createdAt >= since) days.add(new Date(a.createdAt).toDateString());
    for (const p of data.progress) if (p.updatedAt >= since && p.score > 0) days.add(new Date(p.updatedAt).toDateString());
    return days.size;
  }, [data.attempts, data.progress]);
  const attendance = Math.min(100, Math.round((activeDays / 30) * 100));

  const monthlyFinal = data.attempts.filter((a) => a.level === "شهري" || a.level === "نهائي");
  const approvedEssays = data.essays.filter((e) => e.status === "approved" && e.studentName === s.name);

  const currentRow = data.students.find((x) => x.isCurrent);
  return (
    <div id="parent-top" className="scroll-mt-24 space-y-7">
      {justLinked && !linkedMsgOff && (
        <p className="flex flex-wrap items-center gap-2 rounded-[var(--radius)] border border-[var(--green)] bg-[var(--accent-soft)] px-4 py-3 text-sm font-extrabold leading-relaxed" role="status">
          ✅ تم الربط — حسابك اتربط بابنك بنجاح، ومربع الربط اختفى ومش هيظهر تاني لما تفتح واجهتك.
          <button onClick={() => setLinkedMsgOff(true)} aria-label="إغلاق رسالة تم الربط" className="ms-auto rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-bold">✕</button>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <SectionTitle sub={`تقارير أسبوعية وشهرية محدثة من نشاط الطالب الفعلي على المنصة — الربط مفعّل عبر تيليجرام ${data.parentLink.telegram} — هذه اللوحة تعرض بيانات ${s.name} فقط`}>
          👨‍👩‍👦 متابعة {s.name}
        </SectionTitle>
      </div>

      {data.parentChildren.length > 1 && (
        <div className="rounded-[var(--radius)] border border-[rgba(245,158,11,0.5)] bg-[rgba(245,158,11,0.08)] px-4 py-3" role="group" aria-label="اختيار الابن للمتابعة">
          <p className="mb-2 text-sm font-bold">👨‍👩‍👧‍👦 أبناؤك المرتبطون برقم تليجرامك — اختر مين تتابع دلوقتي (دول أبناؤك إنت بس):</p>
          <div className="flex flex-wrap gap-2">
            {data.parentChildren.map((c) => (
              <button key={c.code} onClick={() => switchChild.mutate(c.code)} disabled={switchChild.isPending || c.code === s.code}
                aria-pressed={c.code === s.code}
                className={`rounded-full px-4 py-2 text-sm font-extrabold ${c.code === s.code ? "btn-gold" : "border border-[var(--border)] bg-white/5 text-[var(--dim)]"} disabled:opacity-70`}>
                {c.name} · {c.grade === 1 ? "أولى ثانوي" : "تانية ثانوي"}
              </button>
            ))}
          </div>
          {switchErr && <p className="mt-2 text-sm font-semibold text-[var(--red)]">{switchErr}</p>}
        </div>
      )}

      {currentRow && currentRow.inactiveDays >= 3 && (
        <div className="rounded-[var(--radius)] border border-[var(--red)] bg-[var(--red-soft)] px-4 py-3" role="alert">
          <p className="font-bold">🔔 تنبيه غياب تلقائي من الوكيل: لم ينشط {s.name} على المنصة منذ {currentRow.inactiveDays} أيام.</p>
          <p className="mt-0.5 text-sm text-[var(--dim)]">أُرسل هذا التنبيه إلى تيليجرامك تلقائيًا عند تجاوز حدّ الإنذار المبكر (3 أيام) — شجّعه على حصة قصيرة اليوم؛ الامتحان اليومي المُرحّل بانتظاره.</p>
        </div>
      )}

      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {[
          ["نقاط الخبرة XP", s.xp, "⭐"],
          ["وحدات متقنة", `${mastered} من ${units.length}`, "🏅"],
          ["نسبة الانتظام (30 يومًا)", `${attendance}٪`, "🗓️"],
          ["أيام نشاط مسجلة", activeDays, "🔥"],
        ].map(([label, val, icon]) => (
          <Tilt key={label as string}>
            <div className="glass neon-glass h-full rounded-[var(--radius)] p-3.5 text-center">
              <span className="icon-3d h-9 w-9 text-lg" aria-hidden>{icon}</span>
              <p className="font-display mt-1 text-2xl font-black">{val}</p>
              <p className="text-[11px] font-semibold text-[var(--dim)]">{label}</p>
            </div>
          </Tilt>
        ))}
      </div>

      <section aria-label="مراسلة المعلم المشرف">
        <SectionTitle sub="اكتب للمعلم المشرف مباشرة — رسالتك توصله في صندوق رسائل أولياء الأمور بلوحته وعلى تيليجرامه المربوط، وردّه بيظهر تحت رسالتك هنا في المحادثة وبيوصلك على تيليجرامك كمان">✉️ مراسلة المعلم المشرف</SectionTitle>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4">
          <label htmlFor="parent-msg" className="mb-1 block text-sm font-bold">رسالتك للمعلم بخصوص {s.name}</label>
          <textarea id="parent-msg" {...FIELDS.sendParentMessage.text} rows={3} value={msgText} onChange={(e) => setMsgText(e.target.value)}
            placeholder="مثال: عايز أعرف مستوى ابني في وحدة الشبكات، وإيه اللي يركز عليه الأسبوع ده؟"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm" />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button onClick={() => { if (msgText.trim().length < 1) { setMsgNote("اكتب رسالتك الأول"); return; } setMsgNote(""); sendMsg.mutate(); }}
              disabled={sendMsg.isPending} className="btn-gold rounded-full px-5 py-2.5 text-sm disabled:opacity-50">
              {sendMsg.isPending ? "جارٍ الإرسال…" : "✈️ إرسال الرسالة للمعلم"}
            </button>
            {msgNote && <span className="text-sm font-bold" role="status">{msgNote}</span>}
          </div>
        </div>

        {/* The full conversation thread: every message this parent sent
            (from the platform or the Telegram bot) with the teacher's
            reply under it when one exists, and a waiting/replied badge. */}
        <div className="mt-4" aria-label="محادثتي مع المعلم">
          <p className="mb-2 flex flex-wrap items-center gap-2 text-sm font-extrabold">
            💬 محادثتي مع المعلم
            <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--dim)]" role="status">
              {thread.isFetching ? "🔄 جارٍ التحديث…" : "🔄 بتتحدث تلقائيًا"}
            </span>
          </p>
          {thread.isPending && <p className="text-sm text-[var(--dim)]">جارٍ تحميل المحادثة…</p>}
          {thread.data && thread.data.messages.length === 0 && (
            <EmptyNote>لسه ما بعتّش أي رسالة للمعلم — أول رسالة هتكتبها فوق هتظهر هنا مع رد المعلم عليها.</EmptyNote>
          )}
          {thread.data && thread.data.messages.length > 0 && (
            <ul className="space-y-3">
              {thread.data.messages.map((m) => (
                <li key={`${m.source}-${m.id}`} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[var(--dim)]">🧑‍🦱 أنت (ولي الأمر){m.createdAt > 0 ? ` · ${fmtDate(m.createdAt)}` : ""}</span>
                    <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${m.replied ? "bg-[rgba(16,185,129,0.16)] text-[var(--green)]" : "bg-[var(--amber-soft)] text-[var(--amber)]"}`} role="status">
                      {m.replied ? "✓ تم الرد" : "⏳ منتظر الرد"}
                    </span>
                    {m.source === "telegram" && <span className="rounded-full border border-[var(--border)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--dim)]">✈️ من تيليجرام</span>}
                  </div>
                  <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed">{m.text}</p>
                  {m.replyText && (
                    <div className="mt-2 rounded-lg bg-[var(--accent-soft)] px-3 py-2">
                      <p className="text-[11px] font-extrabold text-[var(--gold)]">👨‍🏫 رد المعلم المشرف على رسالتك دي</p>
                      <p className="mt-0.5 whitespace-pre-wrap text-sm leading-relaxed">{m.replyText}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {thread.data && !thread.data.bridgeOk && (
            <p className="mt-2 text-xs text-[var(--dim)]">رسائل البوت على تيليجرام هتظهر هنا كمان أول ما سكربت الجسر المحدّث يتنشر — رسائل المنصة ظاهرة دلوقتي بالكامل.</p>
          )}
        </div>
      </section>

      <section aria-label="التقرير الأسبوعي">
        <SectionTitle>📅 التقرير الأسبوعي — متوسط درجات الامتحانات</SectionTitle>
        <div className="rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-3" style={{ height: 260 }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekly} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
              <XAxis dataKey="week" tick={{ fontSize: 12 }} />
              <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} width={36} />
              <Tooltip formatter={(v: unknown) => [`${v}٪`, "متوسط الدرجة"]} />
              <Bar dataKey="score" fill="#14532d" radius={[6, 6, 0, 0]} name="متوسط الدرجة" />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <p className="mt-1.5 text-xs text-[var(--dim)]">الأسابيع دون امتحانات تظهر بصفر — شجّع ابنك على امتحان أسبوعي قصير لقياس التقدم باستمرار.</p>
      </section>

      <section aria-label="درجات الامتحانات الشهرية والنهائية">
        <SectionTitle>🏆 درجات الامتحانات الشهرية والنهائية</SectionTitle>
        {monthlyFinal.length === 0 ? (
          <EmptyNote>لا توجد امتحانات شهرية أو نهائية مسجلة بعد — ستظهر هنا فور إتمام الطالب أول امتحان شهري أو نهائي من محاكاة الامتحان.</EmptyNote>
        ) : (
          <div className="overflow-x-auto rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)]">
            <table className="w-full min-w-[420px] text-sm">
              <thead><tr className="bg-[var(--surface2)] text-[var(--dim)]">
                <th className="px-3 py-2.5 text-start font-bold">النوع</th>
                <th className="px-3 py-2.5 text-start font-bold">الصف</th>
                <th className="px-3 py-2.5 text-start font-bold">الدرجة</th>
                <th className="px-3 py-2.5 text-start font-bold">التاريخ</th>
              </tr></thead>
              <tbody>
                {monthlyFinal.map((a) => (
                  <tr key={a.id} className="border-t border-[var(--border)]">
                    <td className="px-3 py-2.5"><Chip tone={a.level === "نهائي" ? "red" : "amber"}>{a.level}</Chip></td>
                    <td className="px-3 py-2.5">{a.grade === 1 ? "أولى ثانوي" : "تانية ثانوي"}</td>
                    <td className="font-mono-num px-3 py-2.5 font-bold">{a.total ? Math.round((a.score / a.total) * 100) : 0}٪ ({a.score}/{a.total})</td>
                    <td className="px-3 py-2.5">{fmtDate(a.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label="وحدات تحتاج دعمًا">
          <SectionTitle>🎯 وحدات تحتاج دعمًا في البيت</SectionTitle>
          {weakUnits.length === 0 ? <EmptyNote>لا توجد وحدات ضعيفة أو متعثرة حاليًا في صف الطالب.</EmptyNote> : (
            <ul className="space-y-2">
              {weakUnits.map((u) => {
                const st = statusOf(data.progress, u.id);
                return (
                  <li key={u.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm">
                    <b>{u.title}</b> — {st.status === "weak" ? "تحتاج تركيزًا" : "قيد المراجعة"}{st.score > 0 ? ` (آخر قياس ${st.score}٪)` : ""}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        <section aria-label="ملاحظات المدرس والدرجات المقالية المعتمدة">
          <SectionTitle>✉️ ملاحظات المدرس ودرجات المقالات</SectionTitle>
          {approvedEssays.length === 0 ? <EmptyNote>لا توجد درجات مقالية معتمدة بعد — عندما يعتمد المدرس درجة مقال لابنك ستظهر هنا مع ملاحظته.</EmptyNote> : (
            <ul className="space-y-2">
              {approvedEssays.map((e) => (
                <li key={e.id} className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-sm">
                  الدرجة المعتمدة: <b className="font-mono-num">{e.teacherScore}/{e.maxScore}</b>
                  {e.feedback && <span className="block text-[var(--dim)]">ملاحظة المدرس: {e.feedback}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
