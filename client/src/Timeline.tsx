import { Chip, SectionTitle, statusOf, type Bootstrap, type Lang } from "./shared";

const WEEK_DAYS = [
  { d: "الأحد", kind: "teach" },
  { d: "الاثنين", kind: "self" },
  { d: "الثلاثاء", kind: "teach" },
  { d: "الأربعاء", kind: "self" },
  { d: "الخميس", kind: "teach" },
  { d: "الجمعة", kind: "challenge" },
  { d: "السبت", kind: "rest" },
] as const;

/* «خطة» — its own top-nav section (Mai, 2026-12-12): the session
   and exam plan only. Homework and challenges each have their own
   separate nav button and section; nothing of theirs is merged in
   here. */
export function TimelineView({ data, grade, lang, onOpenStudio }: {
  data: Bootstrap;
  grade: number;
  lang: Lang;
  onOpenStudio: (unitId: number, ws?: string) => void;
}) {
  const en = lang === "en";
  const units = data.units.filter((u) => u.grade === grade);
  const terms = [1, 2] as const;

  return (
    <div id="lesson-schedule" className="scroll-mt-24">
      <SectionTitle sub={en
        ? "📖 Sessions: Sun · Tue · Thu at 5 pm — one lesson per session · Telegram reminder 4:30 pm · 📝 Exams appear only at their time, in exam-night mode, with a reminder one hour before"
        : "📖 الحصص: أحد · ثلاثاء · خميس الساعة ٥ المغرب — كل حصة درس واحد بس · تذكير تيليجرام ٤:٣٠ المغرب · 📝 الامتحانات بتظهر في وقتها بس، بوضع ليلة الامتحان، وتذكيرها قبل معادها بساعة"}>
        {en ? "🗓️ Plan" : "🗓️ خطة"}
      </SectionTitle>

      {/* Week rhythm — the lesson schedule itself, framed in the
          attendance card's sky so it reads as one separated block
          when the student lands here from the «الحضور» stat card,
          topped by a LIGHT header band with the same short title as
          the sky stat card (Mai's clarity pass — the colored days
          below explain the week by themselves, no paragraphs).
          Each day kind carries its own color: teaching = gold,
          challenges = violet, self-study = sky, rest = dim. */}
      <div className="mb-6 rounded-[var(--radius)] p-3.5 sm:p-4"
        style={{ border: "1.5px solid rgba(56,189,248,0.6)", background: "linear-gradient(170deg, rgba(253,250,242,0.84), rgba(233,244,236,0.84))", boxShadow: "0 0 0 2px #38bdf899, 0 0 22px #38bdf873, 0 0 44px #38bdf840, 0 12px 26px rgba(3,8,20,0.35)" }}>
        <p className="font-display mb-3.5 flex items-center gap-3 rounded-2xl px-4 py-3.5 text-xl font-black" style={{ background: "linear-gradient(150deg, #ffffff, #e9f4ec)", border: "1.5px solid rgba(52,211,153,0.6)", color: "#16324f" }}>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-[22px]" style={{ background: "#ffffff", border: "2px solid #34d399" }} aria-hidden>📅</span>
          {en ? "Lesson Schedule" : "جدول الحصص"}
        </p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7" role="list" aria-label={en ? "Week rhythm" : "إيقاع الأسبوع"}>
          {WEEK_DAYS.map((w) => (
            <div key={w.d} role="listitem" className={`rounded-2xl border p-3 text-center ${w.kind === "teach" ? "border-[var(--gold)] bg-[var(--amber-soft)]" : w.kind === "challenge" ? "border-[rgba(167,139,250,0.55)] bg-[rgba(167,139,250,0.12)]" : w.kind === "self" ? "border-[rgba(52,211,153,0.45)] bg-[rgba(52,211,153,0.10)]" : "border-[rgba(23,42,72,0.18)] bg-[#f1ecdd] opacity-80"}`}>
              <p className="font-display font-extrabold" style={{ color: "#16324f" }}>{w.d}</p>
              <p className="mt-0.5 text-[11px] font-semibold" style={{ color: "#59738c" }}>
                {w.kind === "teach" ? "📖 حصة شرح أساسية · ٥ المغرب" : w.kind === "challenge" ? "🏆 تحدي الجمعة بين الطلبة · ٥ المغرب" : w.kind === "self" ? "✍️ تدريب ومذاكرة ذاتية" : "🌙 راحة واستعداد"}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 rounded-2xl border border-[rgba(52,211,153,0.45)] bg-white/70 px-3.5 py-2.5 text-center text-sm font-extrabold" style={{ color: "#16324f" }}>
          {en
            ? `⏰ Fixed session time: 5 pm on Sunday, Tuesday and Thursday — one lesson per session, with its homework right after it; the next lesson opens only after that homework is submitted and the next session time comes. A new session stays locked until 5 pm, even earlier that same day. Telegram reminder at 4:30 pm for linked students; exam reminder one hour before the exam. Next session: ${data.sessionPlan.nextDate}.`
            : `⏰ معاد الحصة ثابت: الساعة ٥ المغرب أيام الأحد والثلاثاء والخميس — كل حصة درس واحد بس، وبعده واجب الدرس، والدرس اللي بعده ميتفتحش غير بعد تسليم الواجب وفي معاد الحصة الجاية. والحصة الجديدة تفضل مقفولة لحد الساعة ٥ حتى لو حاولت تفتح قبلها في نفس اليوم. تذكير تيليجرام الساعة ٤:٣٠ المغرب لكل طالب مربوط، وتذكير الامتحان قبل معاده بساعة. الحصة الجاية: ${data.sessionPlan.nextDate}.`}
        </p>
      </div>

      {terms.map((term) => {
        const tUnits = units.filter((u) => u.term === term);
        if (tUnits.length === 0) return null;
        return (
          <section key={term} className="panel-v mb-6 rounded-[var(--radius)] p-3.5 sm:p-4" aria-label={en ? `Term ${term}` : `الترم ${term === 1 ? "الأول" : "الثاني"}`}>
            <h3 className="font-display mb-1 text-lg font-black">
              {grade === 1
                ? (term === 1 ? "الترم الأول (سبتمبر – يناير)" : "الترم الثاني (فبراير – مايو)")
                : (term === 1 ? "الترم الأول — Part One (سبتمبر – يناير)" : "الترم الثاني — Part Two (فبراير – مايو)")}
              <span className="ms-2 text-sm font-bold text-[var(--dim)]">{tUnits.length} {grade === 1 ? "وحدات" : "فصول"}</span>
            </h3>

            {/* Units strip — wrapping horizontal rows (width pass):
                the term's units tile side by side and wrap into
                clear rows instead of one long sideways scroll. */}
            <ol className="mb-3 flex flex-wrap gap-2" aria-label={en ? "Term units" : "وحدات الترم"}>
              {tUnits.map((u) => {
                const st = statusOf(data.progress, u.id);
                const dot = st.status === "mastered" ? "#10b981" : st.status === "review" ? "#f59e0b" : st.status === "weak" ? "#f87171" : "#5f748c";
                return (
                  <li key={u.id} className="w-[calc(50%-0.25rem)] min-w-40 sm:w-52">
                    <button onClick={() => onOpenStudio(u.id)} className="glass block h-full w-full rounded-2xl p-3 text-start">
                      <span className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-[var(--dim)]">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ background: dot }} aria-hidden />
                        {en ? `Unit ${u.orderIdx}` : `الوحدة ${u.orderIdx}`}{u.bookPage ? ` · ${en ? "p." : "ص"} ${u.bookPage}` : ""}
                      </span>
                      <span className="font-display block text-sm font-extrabold leading-snug">{en && u.titleEn ? u.titleEn : u.title}</span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {/* Term closing */}
            <div className="mt-3 flex flex-wrap gap-2">
              <Chip tone="amber">📚 خطة المراجعة النهائية للترم {term === 1 ? "الأول" : "الثاني"}: دفتر الأخطاء + بطاقات التلخيص + خريطة الإتقان</Chip>
              {[1, 2, 3].map((n) => (
                <Chip key={n}>📝 نموذج امتحان شامل {n} — من محطة «النهائي» في محاكاة الامتحان (محاولة واحدة)</Chip>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );
}

