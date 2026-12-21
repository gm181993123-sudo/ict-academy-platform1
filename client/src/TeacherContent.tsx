import { useMemo, useState, type ChangeEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import { fileToBase64 } from "@hatch/space-sdk/client";
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { Chip, EmptyNote, SectionTitle, fmtDate, revealById, type Bootstrap } from "./shared";

const FIELDS = actionFields<typeof Actions>();

/* «محتوى المعلم» — a completely separate, standalone interface
   (Mai, 2026-12-12): NOT a section of the supervising-teacher
   dashboard. Its ONLY job: the teacher adds his own explanation
   content and uploads it to the platform — title + linked lesson +
   text/link/file. Per Mai's correction (2026-12-12) this upload
   interface is NEVER shown inside a registered student's dashboard;
   the teacher also picks each item's track — عربي or لغات (Mai,
   2026-12-12) — and it shows ONLY to that track's students; and per
   her final correction the uploaded content is open ONLY to
   our platform's registered students, who enter it from the start
   screen with their own name + code together (the same credentials
   as their normal login — no extra linking, and NOT open to anyone
   who merely opens the platform). It stays a separate read-only view
   (StudentTeacherContentView below), never a section of the student
   dashboard. No supervision, no linking fields here. */

/* Read-only view of the teacher's uploaded content for OUR registered
   students only (Mai, 2026-12-12): reached from the start screen's
   «محتوى المعلم» card by entering the student's own name + code
   together — the same credentials as his normal login, no extra
   linking. It is deliberately NOT open to anyone who opens the
   platform, and NOT a section inside the student's dashboard. The
   teacher picks each item's track (عربي/لغات, Mai 2026-12-12) and
   this view asks the server for the student's OWN registered track
   only, so he sees his track's content and nothing else. */
const trackLabel = (t: string) => (t === "languages" ? "🌐 لغات" : t === "both" ? "📖🌐 عربي ولغات" : "📖 عربي");

export function StudentTeacherContentView({ track }: { track: "arabic" | "languages" }) {
  const list = useQuery({ queryKey: ["teacherContents", track], queryFn: () => api.listTeacherContents({ track }) });
  const [expanded, setExpanded] = useState<number | null>(null);
  const contents = list.data?.contents ?? [];
  return (
    <section aria-label="محتوى المعلم">
      <SectionTitle sub={`محتوى شرح المعلم الخاص بمسارك (${track === "languages" ? "لغات" : "عربي"}) — مفتوح لطلاب منصتنا المسجلين بس، وانت دخلته باسمك وكودك`}>
        📚 محتوى المعلم
      </SectionTitle>
      {list.isPending ? (
        <p className="text-sm font-bold text-[var(--dim)]" role="status">بنجهّز محتوى المعلم…</p>
      ) : list.error ? (
        <div>
          <p className="text-sm font-bold text-[var(--red)]" role="alert">تعذّر تحميل محتوى المعلم دلوقتي.</p>
          <button onClick={() => list.refetch()} className="mt-2 rounded-full border border-[var(--gold)] px-4 py-1.5 text-xs font-extrabold text-[var(--gold)]">
            حاول تاني
          </button>
        </div>
      ) : contents.length === 0 ? (
        <p className="glass rounded-[var(--radius)] px-4 py-3.5 text-sm font-bold leading-relaxed text-[var(--dim)]">
          لسه المعلم ما رفعش محتوى شرح لمسارك ({track === "languages" ? "لغات" : "عربي"}) — أول ما يرفع محتوى لمسارك هيظهر هنا على طول.
        </p>
      ) : (
        <div className="space-y-3">
          {contents.map((c) => {
            const long = c.body.length > 280;
            const open = expanded === c.id;
            return (
              <article key={c.id} id={`teacher-content-${c.id}`} className="glass scroll-mt-24 rounded-[var(--radius)] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display font-extrabold">{c.title}</h3>
                  <Chip>{c.grade === 1 ? "أولى ثانوي" : "تانية ثانوي"}</Chip>
                  <Chip>{trackLabel(c.track)}</Chip>
                  <Chip tone="green">{c.unitTitle} · {c.lessonTitle}</Chip>
                  <span className="text-xs text-[var(--dim)]">{fmtDate(c.createdAt)}</span>
                </div>
                {c.body && (
                  <>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">
                      {long && !open ? `${c.body.slice(0, 280)}…` : c.body}
                    </p>
                    {long && (
                      <button
                        onClick={() => { setExpanded(open ? null : c.id); if (!open) revealById(`teacher-content-${c.id}`, "start", 120); }}
                        aria-expanded={open}
                        aria-label={`${open ? "اقفل" : "اقرأ الشرح كامل"}: ${c.title}`}
                        className="mt-1.5 text-xs font-extrabold text-[var(--gold)] underline-offset-4 hover:underline"
                      >
                        {open ? "اقفل الشرح" : "اقرأ الشرح كامل"}
                      </button>
                    )}
                  </>
                )}
                {(c.linkUrl || c.fileUrl) && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {c.linkUrl && (
                      <a href={c.linkUrl} target="_blank" rel="noreferrer" className="rounded-full border border-[var(--gold)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--gold)]">
                        🔗 فتح الرابط
                      </a>
                    )}
                    {c.fileUrl && (
                      <a href={c.fileUrl} target="_blank" rel="noreferrer" download={c.fileName || undefined} className="rounded-full border border-[var(--gold)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--gold)]">
                        📎 {c.fileName || "الملف المرفق"}
                      </a>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
export function TeacherContentView({ data }: { data: Bootstrap }) {
  const qc = useQueryClient();
  const list = useQuery({ queryKey: ["teacherContents"], queryFn: () => api.listTeacherContents({}) });
  const inv = () => qc.invalidateQueries({ queryKey: ["teacherContents"] });
  const [grade, setGrade] = useState<1 | 2>(1);
  // Track choice (Mai, 2026-12-12): the teacher picks عربي or لغات
  // for each content item, and it shows only to that track's students.
  const [track, setTrack] = useState<"arabic" | "languages">("arabic");
  const units = useMemo(() => data.units.filter((u) => u.grade === grade), [data.units, grade]);
  const [unitId, setUnitId] = useState(0);
  const unit = units.find((u) => u.id === unitId) ?? units[0];
  const [lessonIdx, setLessonIdx] = useState(1);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const add = useMutation({
    mutationFn: async () => {
      let fileName = "";
      let fileMime = "";
      let fileBase64 = "";
      if (file) {
        const enc = await fileToBase64(file);
        fileName = file.name;
        fileMime = enc.mimeType || file.type;
        fileBase64 = enc.dataBase64;
      }
      return await api.addTeacherContent({
        title: title.trim(),
        track,
        unitId: unit?.id ?? 0,
        lessonIdx,
        body: body.trim(),
        linkUrl: linkUrl.trim(),
        fileName,
        fileMime,
        fileBase64,
      });
    },
    onSuccess: () => {
      setMsg(`✓ اترفع محتوى شرحك «${title.trim()}» واتحفظ مرتبط بدرس «${unit?.lessons[lessonIdx - 1]?.title ?? ""}» — وهيظهر لطلاب مسار ${track === "languages" ? "لغات" : "عربي"} بس`);
      setTitle("");
      setBody("");
      setLinkUrl("");
      setFile(null);
      setErr("");
      inv();
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر رفع المحتوى"),
  });

  const del = useMutation({
    mutationFn: async (id: number) => await api.deleteTeacherContent({ id }),
    onSuccess: () => { setMsg("✓ اتحذف المحتوى من واجهة محتوى المعلم"); inv(); },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر الحذف"),
  });

  const submit = () => {
    if (title.trim().length < 2) { setErr("اكتب عنوان محتوى الشرح أولًا"); return; }
    if (!unit) { setErr("اختر الوحدة والدرس المرتبط"); return; }
    if (!body.trim() && !linkUrl.trim() && !file) { setErr("زوّد محتوى الشرح: نص أو رابط أو ملف — واحد على الأقل"); return; }
    if (linkUrl.trim() && !/^https?:\/\//i.test(linkUrl.trim())) { setErr("الرابط لازم يبدأ بـ https:// أو http://"); return; }
    if (file && file.size > 9_000_000) { setErr("الملف كبير — الحد الأقصى ٩ ميجا"); return; }
    setErr("");
    setMsg("");
    add.mutate();
  };

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    setFile(e.target.files?.[0] ?? null);
  };

  const contents = list.data?.contents ?? [];

  return (
    <div className="space-y-8">
      <section aria-label="واجهة محتوى المعلم">
        <SectionTitle sub="واجهة مستقلة مخصصة بس لإضافة محتوى شرحك الخاص ورفعه على المنصة وربطه بدرسه ومساره (عربي أو لغات) — والمحتوى المرفوع بيظهر لطلاب المسار اللي حددته بس من طلاب منصتنا المسجلين — بيدخلوه من شاشة البداية باسمهم وكودهم معاً، ولا يظهر داخل واجهة الطالب المسجل ولا لأي حد يفتح المنصة">
          📚 محتوى المعلم — شرحك الخاص
        </SectionTitle>
        <div className="glass neon-glass rounded-[var(--radius)] p-4 sm:p-5">
          <h3 className="font-display mb-3 font-extrabold">➕ إضافة محتوى شرح جديد</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label htmlFor="tc-grade" className="mb-1 block text-xs font-bold text-[var(--dim)]">الصف</label>
              <select id="tc-grade" value={grade} onChange={(e) => { setGrade(Number(e.target.value) === 2 ? 2 : 1); setUnitId(0); setLessonIdx(1); }}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold">
                <option value={1}>أولى ثانوي</option>
                <option value={2}>تانية ثانوي (بكالوريا)</option>
              </select>
            </div>
            <div>
              <label htmlFor="tc-track" className="mb-1 block text-xs font-bold text-[var(--dim)]">المسار — المحتوى يظهر لطلابه بس</label>
              <select id="tc-track" value={track} onChange={(e) => setTrack(e.target.value === "languages" ? "languages" : "arabic")}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold">
                <option value="arabic">📖 عربي</option>
                <option value="languages">🌐 لغات</option>
              </select>
            </div>
            <div>
              <label htmlFor="tc-unit" className="mb-1 block text-xs font-bold text-[var(--dim)]">الوحدة المرتبطة</label>
              <select id="tc-unit" value={unit?.id ?? 0} onChange={(e) => { setUnitId(Number(e.target.value)); setLessonIdx(1); }}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold">
                {units.map((u) => <option key={u.id} value={u.id}>{u.title}</option>)}
              </select>
            </div>
            <div>
              <label htmlFor="tc-lesson" className="mb-1 block text-xs font-bold text-[var(--dim)]">الدرس المرتبط</label>
              <select id="tc-lesson" value={lessonIdx} onChange={(e) => setLessonIdx(Number(e.target.value))}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-bold">
                {(unit?.lessons ?? []).map((l, i) => <option key={i} value={i + 1}>{l.title}</option>)}
              </select>
            </div>
          </div>
          <label htmlFor="tc-title" className="mb-1 mt-4 block text-xs font-bold text-[var(--dim)]">عنوان محتوى الشرح</label>
          <input id="tc-title" {...FIELDS.addTeacherContent.title} value={title} onChange={(e) => setTitle(e.target.value)}
            placeholder="مثال: شرح إضافي مني على أهم نقطة في الدرس"
            className="w-full rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2.5 text-sm" />
          <label htmlFor="tc-body" className="mb-1 mt-4 block text-xs font-bold text-[var(--dim)]">نص الشرح (اختياري لو فيه رابط أو ملف)</label>
          <textarea id="tc-body" {...FIELDS.addTeacherContent.body} value={body} onChange={(e) => setBody(e.target.value)} rows={6}
            placeholder="اكتب شرحك الخاص هنا كما تحب توصّله لطلابك…"
            className="w-full rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2.5 text-sm leading-relaxed" />
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="tc-link" className="mb-1 block text-xs font-bold text-[var(--dim)]">رابط (اختياري)</label>
              <input id="tc-link" {...FIELDS.addTeacherContent.linkUrl} dir="ltr" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)}
                placeholder="https://…"
                className="w-full rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2.5 text-start text-sm" />
            </div>
            <div>
              <label htmlFor="tc-file" className="mb-1 block text-xs font-bold text-[var(--dim)]">ملف مرفق (اختياري — PDF أو صورة أو مستند، لحد ٩ ميجا)</label>
              <input id="tc-file" type="file" onChange={onFile} aria-label="اختر ملف محتوى الشرح"
                className="w-full rounded-lg border border-[var(--border)] bg-black/25 px-3 py-2 text-sm" />
              {file && <p className="mt-1 text-xs font-bold text-[var(--dim)]">الملف المختار: {file.name}</p>}
            </div>
          </div>
          {err && <p className="mt-3 rounded-xl bg-[var(--red-soft)] px-3 py-2 text-sm font-bold text-[var(--red)]" role="alert">{err}</p>}
          {msg && <p className="mt-3 rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-sm font-bold" role="status">{msg}</p>}
          <button onClick={submit} disabled={add.isPending} className="btn-gold mt-4 rounded-full px-6 py-3 text-sm disabled:opacity-50">
            {add.isPending ? "جارٍ الرفع…" : "⬆️ ارفع محتوى الشرح على المنصة"}
          </button>
        </div>
      </section>

      <section aria-label="محتوى الشرح المرفوع">
        <SectionTitle sub="كل محتوى شرح رفعته من هنا ومرتبط بدرسه ومساره — وكل محتوى بيشوفه طلاب مساره بس من طلاب منصتنا المسجلين لما يدخلوا محتوى المعلم باسمهم وكودهم">
          🗂️ محتوى شرحك المرفوع ({contents.length})
        </SectionTitle>
        {contents.length === 0 ? (
          <EmptyNote>لسه ما رفعتش أي محتوى شرح — أول محتوى تضيفه من فوق هيظهر هنا مرتبط بدرسه.</EmptyNote>
        ) : (
          <div className="space-y-3">
            {contents.map((c) => (
              <article key={c.id} className="glass rounded-[var(--radius)] p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display font-extrabold">{c.title}</h3>
                  <Chip>{c.grade === 1 ? "أولى ثانوي" : "تانية ثانوي"}</Chip>
                  <Chip>{trackLabel(c.track)}</Chip>
                  <Chip tone="green">{c.unitTitle} · {c.lessonTitle}</Chip>
                  <span className="text-xs text-[var(--dim)]">{fmtDate(c.createdAt)}</span>
                  <button onClick={() => del.mutate(c.id)} disabled={del.isPending}
                    aria-label={`حذف محتوى الشرح ${c.title}`}
                    className="ms-auto rounded-full border border-[var(--red)] px-3 py-1.5 text-xs font-bold text-[var(--red)] disabled:opacity-50">
                    🗑️ حذف
                  </button>
                </div>
                {c.body && <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed">{c.body}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  {c.linkUrl && (
                    <a href={c.linkUrl} target="_blank" rel="noreferrer" className="rounded-full border border-[var(--gold)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--gold)]">
                      🔗 فتح الرابط
                    </a>
                  )}
                  {c.fileUrl && (
                    <a href={c.fileUrl} target="_blank" rel="noreferrer" download={c.fileName || undefined} className="rounded-full border border-[var(--gold)] px-3.5 py-1.5 text-xs font-extrabold text-[var(--gold)]">
                      📎 {c.fileName || "الملف المرفق"}
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
