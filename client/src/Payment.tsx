import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { fileToBase64 } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { Chip, SectionTitle, copyText, type Lang } from "./shared";

const FIELDS = actionFields<typeof Actions>();

/* ===== STUDENT SUBSCRIPTION (Mai, 2026-12-16) =====
   50 EGP/month after a 1-week free trial, IN-PLATFORM ONLY: no
   Apps Script, no Google Sheet, no Telegram. Until Mai links the
   wallet number, the student sees the steps ready but disabled and
   NO number anywhere; once linked, he transfers, uploads the
   screenshot here, and Mai/the supervising teacher confirms it in
   the platform — confirmation extends the subscription one month.
   An expired subscription blocks NEW lessons only; progress,
   review, homework and the error notebook stay open. Reminders
   live here, in the platform. */

function fmtFullDate(ts: number, lang: Lang): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleDateString(lang === "en" ? "en-GB" : "ar-EG", {
    day: "numeric", month: "long", year: "numeric",
  });
}

export function StudentPaymentCard({ lang }: { lang: Lang }) {
  const en = lang === "en";
  const qc = useQueryClient();
  const sub = useQuery({
    queryKey: ["subscription"],
    queryFn: () => api.getSubscription({}),
    refetchInterval: 120000,
    refetchOnWindowFocus: true,
  });
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [copied, setCopied] = useState(false);

  const submit = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error(en ? "Choose the transfer screenshot first." : "اختار سكرين شوت التحويل الأول.");
      const { dataBase64, mimeType } = await fileToBase64(file);
      if (mimeType !== "image/jpeg" && mimeType !== "image/png" && mimeType !== "image/webp") {
        throw new Error(en ? "The screenshot must be a JPG, PNG or WebP image." : "السكرين شوت لازم تكون صورة JPG أو PNG أو WebP.");
      }
      return api.submitPaymentScreenshot({ dataBase64, mimeType, senderPhone, note });
    },
    onSuccess: () => {
      setMsg(en
        ? "✅ Screenshot received — your payment is awaiting confirmation inside the platform. Once confirmed, your subscription extends by one month automatically."
        : "✅ وصلت السكرين شوت — دفعتك مستنية التأكيد جوه المنصة، وأول ما تتأكد اشتراكك هيتمد شهر تلقائيًا.");
      setFile(null);
      setPreview("");
      setNote("");
      qc.invalidateQueries({ queryKey: ["subscription"] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : (en ? "Could not upload — try again." : "معرفناش نرفع الصورة — حاول تاني.")),
  });

  const d = sub.data;
  const last = d?.payments[0];
  const urgent = d && (d.state === "expired" || d.daysLeft <= 3);
  const statusChip = !d ? null
    : d.state === "active"
      ? <Chip tone="green">✅ {en ? `Subscribed until ${fmtFullDate(d.activeUntil, lang)}` : `اشتراكك شغال لحد ${fmtFullDate(d.activeUntil, lang)}`}</Chip>
      : d.state === "trial"
        ? <Chip tone={d.daysLeft <= 3 ? "amber" : "green"}>🎁 {en ? `Free trial — ${d.daysLeft} day(s) left (until ${fmtFullDate(d.activeUntil, lang)})` : `الأسبوع التجريبي المجاني — فاضل ${d.daysLeft} يوم (لحد ${fmtFullDate(d.activeUntil, lang)})`}</Chip>
        : <Chip tone="red">🔒 {en ? "Trial/subscription ended — new lessons are locked until you renew" : "الأسبوع التجريبي/الاشتراك خلص — الدرس الجديد مقفول لحد التجديد"}</Chip>;

  const canUpload = Boolean(d?.walletConfigured) && !d?.pendingPayment && !submit.isPending;
  const disabledReason = !d ? ""
    : !d.walletConfigured
      ? (en ? "Upload opens as soon as the transfer number is linked." : "رفع السكرين شوت هيتفتح أول ما رقم التحويل يتربط.")
      : d.pendingPayment
        ? (en ? "You already have a payment awaiting confirmation." : "عندك دفعة مستنية التأكيد — استنى نتيجتها الأول.")
        : !file
          ? (en ? "Choose the transfer screenshot to enable sending." : "اختار سكرين شوت التحويل عشان زرار الإرسال يشتغل.")
          : "";

  return (
    <section aria-label={en ? "Subscription and payment" : "الاشتراك والدفع"}
      className={`glass mb-4 rounded-[var(--radius)] p-4 sm:p-5 ${urgent ? "border border-[var(--amber)]" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-display text-base font-black">💳 {en ? "Subscription & payment" : "الاشتراك والدفع"}</h2>
        <Chip tone="amber">{en ? "50 EGP / month · first week free" : "٥٠ جنيه في الشهر · أول أسبوع مجانًا"}</Chip>
        {statusChip}
      </div>

      {d?.state === "expired" && (
        <p role="status" className="mt-3 rounded-xl border border-[var(--red)] bg-[var(--red-soft)] px-3 py-2.5 text-sm font-extrabold leading-relaxed">
          {en
            ? "⏰ Your free week/subscription has ended, so NEW lessons are locked until you renew (50 EGP/month). Everything you finished and your progress are saved exactly as they are — review, homework and the error notebook stay open."
            : "⏰ الأسبوع التجريبي/اشتراكك خلص، فالدرس الجديد مقفول لحد ما تجدد (٥٠ جنيه في الشهر). كل اللي خلّصته وتقدمك محفوظ زي ما هو بالظبط — والمراجعة والواجب ودفتر الأخطاء مفتوحين عادي."}
        </p>
      )}
      {d && d.state !== "expired" && d.daysLeft <= 3 && (
        <p role="status" className="mt-3 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-sm font-extrabold leading-relaxed">
          {en
            ? `⏰ Reminder: ${d.state === "trial" ? "your free trial" : "your subscription"} ends in ${d.daysLeft} day(s) (${fmtFullDate(d.activeUntil, lang)}). Renew below so new lessons never lock.`
            : `⏰ تذكير: ${d.state === "trial" ? "أسبوعك التجريبي" : "اشتراكك"} هيخلص بعد ${d.daysLeft} يوم (${fmtFullDate(d.activeUntil, lang)}). جدد من هنا عشان الدرس الجديد ما يتقفلش.`}
        </p>
      )}
      {d?.pendingPayment && (
        <p role="status" className="mt-3 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-sm font-extrabold leading-relaxed">
          {en
            ? "🕐 Your transfer screenshot is awaiting confirmation inside the platform — once confirmed, your subscription extends by one month automatically."
            : "🕐 سكرين شوت التحويل بتاعتك مستنية التأكيد جوه المنصة — وأول ما تتأكد اشتراكك هيتمد شهر تلقائيًا."}
        </p>
      )}
      {last?.status === "rejected" && !d?.pendingPayment && (
        <p role="status" className="mt-3 rounded-xl border border-[var(--red)] bg-[var(--red-soft)] px-3 py-2.5 text-sm font-extrabold leading-relaxed">
          {en
            ? `❌ Your last payment was not confirmed${last.reviewNote ? `: ${last.reviewNote}` : ""}. You can upload a new screenshot below.`
            : `❌ آخر دفعة ليك ما اتأكدتش${last.reviewNote ? `: ${last.reviewNote}` : ""}. تقدر ترفع سكرين شوت جديدة من تحت.`}
        </p>
      )}

      <ol className="mt-3 grid gap-2 text-sm font-bold leading-relaxed sm:grid-cols-2">
        <li className="rounded-xl border border-[var(--border)] bg-white/5 px-3 py-2.5">
          1️⃣ {en
            ? `Transfer 50 EGP${d?.walletLabel ? ` (${d.walletLabel === "فودافون كاش" ? "Vodafone Cash" : d.walletLabel})` : ""} to this number:`
            : `حوّل ٥٠ جنيه${d?.walletLabel ? ` ${d.walletLabel}` : ""} على الرقم ده:`}
          {d?.walletConfigured ? (
            <span className="mt-1.5 flex flex-wrap items-center gap-2">
              <span className="font-mono-num text-lg font-black tracking-wider text-[var(--gold)]" dir="ltr">{d.walletNumber}</span>
              {d.walletLabel && <Chip>{d.walletLabel}</Chip>}
              <button type="button"
                onClick={async () => { if (await copyText(d.walletNumber)) { setCopied(true); window.setTimeout(() => setCopied(false), 2500); } }}
                className="rounded-full border border-[var(--border)] px-3 py-1 text-xs font-extrabold">
                {copied ? (en ? "✓ Copied" : "✓ اتنسخ") : (en ? "📋 Copy number" : "📋 نسخ الرقم")}
              </button>
            </span>
          ) : (
            <span className="mt-1 block text-[var(--dim)]">
              {en
                ? "🔒 The transfer number will appear here as soon as it is linked — the steps are ready but closed for now, and no number is shown until then."
                : "🔒 رقم التحويل هيظهر هنا أول ما يتربط — الخطوات جاهزة بس مقفولة دلوقتي، ومفيش أي رقم هيظهر قبل ما يتربط فعلًا."}
            </span>
          )}
        </li>
        <li className="rounded-xl border border-[var(--border)] bg-white/5 px-3 py-2.5">
          2️⃣ {en ? "Take a screenshot of the successful transfer." : "خد سكرين شوت لرسالة نجاح التحويل."}
        </li>
        <li className="rounded-xl border border-[var(--border)] bg-white/5 px-3 py-2.5">
          3️⃣ {en ? "Upload the screenshot here in the platform." : "ارفع السكرين شوت هنا جوه المنصة."}
        </li>
        <li className="rounded-xl border border-[var(--border)] bg-white/5 px-3 py-2.5">
          4️⃣ {en ? "Once confirmed in the platform, your subscription extends by one month." : "أول ما التأكيد يتم جوه المنصة، اشتراكك بيتمد شهر كامل."}
        </li>
      </ol>

      <p role="note" className="mt-3 rounded-xl border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-extrabold leading-relaxed">
        {en
          ? "🛡️ Never share your wallet PIN or any confirmation/OTP code with anyone — the platform will NEVER ask for them. We only ask for the transfer screenshot."
          : "🛡️ متشاركش الرقم السري للمحفظة أو أي كود تأكيد مع أي حد — المنصة مش هتطلبهم أبدًا. إحنا بنطلب سكرين شوت التحويل بس."}
      </p>

      <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
        <label className="block text-xs font-extrabold text-[var(--dim)]">
          {en ? "Phone number you transferred from (optional)" : "رقم الموبايل اللي حوّلت منه (اختياري)"}
          <input value={senderPhone} onChange={(e) => setSenderPhone(e.target.value)}
            disabled={!canUpload} inputMode="tel" dir="ltr" {...FIELDS.submitPaymentScreenshot.senderPhone}
            placeholder="01xxxxxxxxx"
            className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--text)] disabled:opacity-50" />
        </label>
        <label className="block text-xs font-extrabold text-[var(--dim)]">
          {en ? "Note (optional)" : "ملحوظة (اختياري)"}
          <input value={note} onChange={(e) => setNote(e.target.value)}
            disabled={!canUpload} {...FIELDS.submitPaymentScreenshot.note}
            placeholder={en ? "Anything we should know?" : "أي حاجة عايز توضحها؟"}
            className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--text)] disabled:opacity-50" />
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2.5">
        <label className={`rounded-full border-2 border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-black ${canUpload ? "cursor-pointer" : "cursor-not-allowed opacity-50"}`}>
          📸 {file ? file.name : (en ? "Choose transfer screenshot" : "اختار سكرين شوت التحويل")}
          <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={!canUpload}
            aria-label={en ? "Choose transfer screenshot" : "اختار سكرين شوت التحويل"}
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              setFile(f);
              setPreview(f ? URL.createObjectURL(f) : "");
              setMsg("");
            }} />
        </label>
        <button type="button" disabled={!canUpload || !file}
          onClick={() => submit.mutate()}
          className="btn-gold rounded-full px-5 py-2.5 text-sm font-black disabled:opacity-50">
          {submit.isPending ? (en ? "Uploading…" : "بيترفع…") : (en ? "Send screenshot for confirmation" : "ابعت السكرين شوت للتأكيد")}
        </button>
        {disabledReason && <span className="text-xs font-bold text-[var(--dim)]">{disabledReason}</span>}
      </div>
      {preview && (
        <img src={preview} alt={en ? "Your transfer screenshot preview" : "معاينة سكرين شوت التحويل بتاعتك"}
          className="mt-3 max-h-64 w-auto rounded-xl border border-[var(--border)] object-contain" />
      )}
      {msg && <p role="status" className="mt-2.5 text-sm font-extrabold leading-relaxed">{msg}</p>}
      {sub.isError && (
        <p role="status" className="mt-2.5 text-sm font-bold text-[var(--red)]">
          {en ? "Could not load your subscription state — " : "معرفناش نجيب حالة اشتراكك — "}
          <button type="button" onClick={() => sub.refetch()} className="underline">{en ? "try again" : "حاول تاني"}</button>
        </p>
      )}

      {d && d.payments.length > 0 && (
        <div className="mt-4 border-t border-[var(--border)] pt-3">
          <p className="text-xs font-black text-[var(--dim)]">{en ? "Your payments" : "دفعاتك"}</p>
          <ul className="mt-1.5 grid gap-1.5">
            {d.payments.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-2 text-xs font-bold">
                <Chip tone={p.status === "confirmed" ? "green" : p.status === "rejected" ? "red" : "amber"}>
                  {p.status === "confirmed" ? (en ? "✅ Confirmed" : "✅ اتأكدت")
                    : p.status === "rejected" ? (en ? "❌ Not confirmed" : "❌ ما اتأكدتش")
                      : (en ? "🕐 Awaiting confirmation" : "🕐 مستنية التأكيد")}
                </Chip>
                <span>{p.amountEgp} {en ? "EGP" : "جنيه"} · {fmtFullDate(p.createdAt, lang)}</span>
                {p.status === "confirmed" && p.periodEnd > 0 && (
                  <span className="text-[var(--dim)]">{en ? `covers until ${fmtFullDate(p.periodEnd, lang)}` : `مغطية لحد ${fmtFullDate(p.periodEnd, lang)}`}</span>
                )}
                {p.reviewNote && <span className="text-[var(--dim)]">— {p.reviewNote}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function TeacherPaymentPanel({ teacher }: { teacher: { name: string; code: string } | null }) {
  const qc = useQueryClient();
  const auth = teacher ? { name: teacher.name, code: teacher.code } : null;
  const queue = useQuery({
    queryKey: ["paymentReviewQueue"],
    queryFn: () => api.getPaymentReviewQueue({ auth: auth! }),
    enabled: Boolean(auth),
    refetchInterval: 60000,
    refetchOnWindowFocus: true,
  });
  const [walletNumber, setWalletNumber] = useState<string | null>(null);
  const [walletLabel, setWalletLabel] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const [msg, setMsg] = useState("");

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["paymentReviewQueue"] });
    qc.invalidateQueries({ queryKey: ["subscription"] });
  };
  const saveWallet = useMutation({
    mutationFn: () => api.setPaymentWallet({
      auth: auth!,
      walletNumber: walletNumber ?? queue.data?.walletNumber ?? "",
      walletLabel: walletLabel ?? queue.data?.walletLabel ?? "",
    }),
    onSuccess: (r) => {
      setMsg(r.walletConfigured
        ? `✅ رقم التحويل اتربط (${r.walletNumber}) — خطوات الدفع اتفتحت للطلاب على طول.`
        : "🔒 رقم التحويل اتشال — خطوات الدفع مقفولة عند الطلاب ومفيش رقم ظاهر.");
      setWalletNumber(null);
      setWalletLabel(null);
      invalidate();
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : "معرفناش نحفظ الرقم — حاول تاني."),
  });
  const review = useMutation({
    mutationFn: (v: { paymentId: number; decision: "confirm" | "reject" }) =>
      api.reviewPayment({ auth: auth!, paymentId: v.paymentId, decision: v.decision, note: notes[v.paymentId] ?? "" }),
    onSuccess: (r) => {
      setMsg(r.status === "confirmed"
        ? `✅ الدفعة اتأكدت واشتراك الطالب اتمد شهر — شغال لحد ${fmtFullDate(r.activeUntil, "ar")}.`
        : "الدفعة اترفضت — اشتراك الطالب زي ما هو، ويقدر يرفع سكرين شوت جديدة.");
      invalidate();
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : "معرفناش ننفذ التأكيد — حاول تاني."),
  });

  const d = queue.data;
  const stateLabel = (s: string) => s === "active" ? "✅ مشترك" : s === "trial" ? "🎁 أسبوع تجريبي" : "🔒 منتهي — الدرس الجديد مقفول";

  return (
    <section aria-label="اشتراكات الطلاب وتأكيد الدفع">
      <SectionTitle sub="٥٠ جنيه في الشهر بعد أسبوع تجريبي مجاني — الطالب بيحوّل ويرفع سكرين شوت التحويل هنا، والتأكيد بيتمد اشتراكه شهر. كله جوه المنصة بس.">
        💳 اشتراكات الطلاب وتأكيد الدفع
      </SectionTitle>
      {!auth && <p className="text-sm font-bold text-[var(--dim)]">سجّل دخولك كمعلم مشرف عشان تأكد الدفعات.</p>}
      {auth && queue.isPending && <p className="text-sm font-bold text-[var(--dim)]">بنجيب الدفعات…</p>}
      {auth && queue.isError && (
        <p role="status" className="text-sm font-bold text-[var(--red)]">
          معرفناش نجيب دفعات الطلاب — <button type="button" onClick={() => queue.refetch()} className="underline">حاول تاني</button>
        </p>
      )}
      {d && (
        <div className="grid gap-4">
          <div className="glass rounded-[var(--radius)] p-4">
            <p className="font-black">
              {d.walletConfigured
                ? <>📱 رقم التحويل مربوط: <span className="font-mono-num text-[var(--gold)]" dir="ltr">{d.walletNumber}</span>{d.walletLabel ? ` (${d.walletLabel})` : ""} — الطلاب شايفينه وخطوات الدفع مفتوحة.</>
                : "🔒 رقم التحويل لسه ما اتربطش — الطلاب شايفين خطوات الدفع مقفولة ومن غير أي رقم. حط الرقم هنا أول ما يجهز وهتتفتح على طول."}
            </p>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
              <label className="block text-xs font-extrabold text-[var(--dim)]">
                رقم المحفظة اللي الطلاب هيحوّلوا عليه
                <input value={walletNumber ?? d.walletNumber}
                  onChange={(e) => setWalletNumber(e.target.value)}
                  inputMode="tel" dir="ltr" {...FIELDS.setPaymentWallet.walletNumber} placeholder="01xxxxxxxxx"
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--text)]" />
              </label>
              <label className="block text-xs font-extrabold text-[var(--dim)]">
                اسم المحفظة (اختياري)
                <input value={walletLabel ?? d.walletLabel}
                  onChange={(e) => setWalletLabel(e.target.value)}
                  {...FIELDS.setPaymentWallet.walletLabel} placeholder="فودافون كاش / إنستاباي…"
                  className="mt-1 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--text)]" />
              </label>
              <button type="button" disabled={saveWallet.isPending}
                onClick={() => saveWallet.mutate()}
                className="btn-gold rounded-full px-5 py-2.5 text-sm font-black disabled:opacity-50">
                {saveWallet.isPending ? "بيتحفظ…" : "حفظ رقم التحويل"}
              </button>
            </div>
            <p className="mt-2 text-xs font-bold text-[var(--dim)]">
              سيب الرقم فاضي واحفظ عشان تقفل خطوات الدفع تاني. الرقم بيتحفظ جوه المنصة بس.
            </p>
          </div>

          <div className="glass rounded-[var(--radius)] p-4">
            <p className="font-black">🕐 دفعات مستنية التأكيد ({d.pending.length})</p>
            {d.pending.length === 0 && (
              <p className="mt-2 text-sm font-bold text-[var(--dim)]">مفيش دفعات مستنية دلوقتي — أول ما طالب يرفع سكرين شوت تحويل هتظهر هنا على طول.</p>
            )}
            <div className="mt-3 grid gap-3">
              {d.pending.map((p) => (
                <article key={p.id} className="rounded-2xl border border-[var(--border)] bg-white/5 p-3.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-black">{p.studentName}</p>
                    <Chip>كود {p.studentCode}</Chip>
                    <Chip>{p.grade === 1 ? "أولى ثانوي" : "تانية ثانوي"} · {p.track === "languages" ? "لغات" : "عربي"}</Chip>
                    <Chip tone="amber">{p.amountEgp} جنيه</Chip>
                    <Chip tone={p.subState === "expired" ? "red" : "green"}>{stateLabel(p.subState)}{p.activeUntil ? ` لحد ${fmtFullDate(p.activeUntil, "ar")}` : ""}</Chip>
                  </div>
                  <p className="mt-1.5 text-xs font-bold text-[var(--dim)]">
                    اترفعت {fmtFullDate(p.createdAt, "ar")}
                    {p.senderPhone && <> · حوّل من <span className="font-mono-num" dir="ltr">{p.senderPhone}</span></>}
                    {p.note && <> · ملحوظته: {p.note}</>}
                  </p>
                  {p.screenshotUrl && (
                    <a href={p.screenshotUrl} target="_blank" rel="noreferrer" className="mt-2.5 block w-fit">
                      <img src={p.screenshotUrl} alt={`سكرين شوت تحويل ${p.studentName}`}
                        className="max-h-80 w-auto rounded-xl border border-[var(--border)] object-contain" />
                      <span className="mt-1 block text-xs font-extrabold text-[var(--gold)]">اضغط على الصورة عشان تكبرها</span>
                    </a>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <input value={notes[p.id] ?? ""}
                      onChange={(e) => setNotes((old) => ({ ...old, [p.id]: e.target.value }))}
                      {...FIELDS.reviewPayment.note} placeholder="ملحوظة للطالب (اختياري — خصوصًا لو هترفض)"
                      aria-label={`ملحوظة على دفعة ${p.studentName}`}
                      className="min-w-52 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold text-[var(--text)]" />
                    <button type="button" disabled={review.isPending}
                      onClick={() => review.mutate({ paymentId: p.id, decision: "confirm" })}
                      className="btn-gold rounded-full px-5 py-2.5 text-sm font-black disabled:opacity-50">
                      ✅ تأكيد الدفع ومد شهر
                    </button>
                    <button type="button" disabled={review.isPending}
                      onClick={() => review.mutate({ paymentId: p.id, decision: "reject" })}
                      className="rounded-full border border-[var(--red)] bg-[var(--red-soft)] px-5 py-2.5 text-sm font-black text-[var(--red)] disabled:opacity-50">
                      ❌ رفض
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </div>

          <div className="glass rounded-[var(--radius)] p-4">
            <p className="font-black">👥 حالة اشتراك كل طالب</p>
            {d.students.length === 0 && <p className="mt-2 text-sm font-bold text-[var(--dim)]">لسه مفيش طلاب مسجلين.</p>}
            <ul className="mt-2 grid gap-1.5">
              {d.students.map((s) => (
                <li key={s.studentCode} className="flex flex-wrap items-center gap-2 text-sm font-bold">
                  <span className="font-black">{s.studentName}</span>
                  <Chip>كود {s.studentCode}</Chip>
                  <Chip>{s.grade === 1 ? "أولى" : "تانية"} · {s.track === "languages" ? "لغات" : "عربي"}</Chip>
                  <Chip tone={s.state === "expired" ? "red" : s.state === "trial" ? "amber" : "green"}>
                    {stateLabel(s.state)}{s.activeUntil ? ` لحد ${fmtFullDate(s.activeUntil, "ar")}` : ""}{s.daysLeft > 0 ? ` (فاضل ${s.daysLeft} يوم)` : ""}
                  </Chip>
                  {s.pendingPayment && <Chip tone="amber">🕐 دفعة مستنية التأكيد</Chip>}
                </li>
              ))}
            </ul>
            {d.recent.length > 0 && (
              <>
                <p className="mt-4 font-black">🧾 آخر دفعات اتراجعت</p>
                <ul className="mt-2 grid gap-1.5">
                  {d.recent.map((p) => (
                    <li key={p.id} className="flex flex-wrap items-center gap-2 text-xs font-bold">
                      <Chip tone={p.status === "confirmed" ? "green" : "red"}>
                        {p.status === "confirmed" ? "✅ اتأكدت" : "❌ اترفضت"}
                      </Chip>
                      <span className="font-black">{p.studentName}</span>
                      <span>{p.amountEgp} جنيه · اترفعت {fmtFullDate(p.createdAt, "ar")}</span>
                      {p.status === "confirmed" && p.periodEnd > 0 && (
                        <span className="text-[var(--dim)]">مغطية لحد {fmtFullDate(p.periodEnd, "ar")}</span>
                      )}
                      {p.reviewNote && <span className="text-[var(--dim)]">— {p.reviewNote}</span>}
                      {p.screenshotUrl && (
                        <a href={p.screenshotUrl} target="_blank" rel="noreferrer" className="font-extrabold text-[var(--gold)] underline">
                          السكرين شوت
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
          {msg && <p role="status" className="text-sm font-extrabold leading-relaxed">{msg}</p>}
        </div>
      )}
    </section>
  );
}
