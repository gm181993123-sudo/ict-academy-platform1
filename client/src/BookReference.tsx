import { useEffect, useState } from "react";
import { PdfViewer } from "@hatch/space-sdk/pdf";
import type { Lang, Unit } from "./shared";
import { api } from "./api";

/* «مرجع الكتاب» (Mai, 2026-12-13 — corrected, «مرجع الكتاب كله
   غلط… عاوزه كتاب المدرسه يبق فالمرجع وصفحات معينه بتتغير
   تلقاءيه علي الدرس الحالي» + «تحتفظ بزرار تنزيل الكتاب فقط» +
   «الكلام فيها ميبقاش مشقلب وتلغي اي حاجه تظهر في المرجع غير
   كدا»): the reference shows ONLY the actual school book Mai
   uploaded for the student's own grade + track + term, with its
   real pages, opened automatically on the current lesson's first
   page — and it changes automatically when the lesson changes
   (the viewer is keyed by book + unit + lesson, so a new lesson
   remounts it on that lesson's page). The ONLY control kept is
   the book download button, which really downloads the school
   book PDF file itself. No header, no explanatory paragraphs, no
   key points, no quiz, no memo — nothing else.
   The viewer is pinned dir="ltr" with no transform anywhere, so
   the book's words render exactly as printed, never mirrored
   («مشقلب»).
   Lesson pages are served as small cached page images rendered
   from that same book (2026-12-19 fix: the whole-book PDF viewer
   showed «تعذّر تحميل الكتاب» because it had to fetch the full
   5-20 MB book before any page could appear); the full PDF
   remains only behind the download button, with the PDF viewer
   kept as a fallback if page images ever fail.
   Lesson start pages below were read from each uploaded book's
   own contents/headings (PDF page numbers): Grade 1 books are
   printed-page = PDF-page; Grade 2 books carry one front page,
   so printed page 4 is PDF page 5. Grade 1 unit 13 (Generative
   AI) has no chapter in the uploaded book, so it opens on the
   contents — no page is invented. */

/* First PDF page of every lesson, per unit order, in curriculum
   lesson order — from each book's own contents/headings. */
const LESSON_PAGES: Record<string, Record<number, number[]>> = {
  "1:arabic:1": {
    1: [8, 12], 2: [18, 22, 26], 3: [32, 44], 4: [54], 5: [60, 62, 64],
    6: [68, 70], 7: [104], 8: [116, 120, 122], 9: [134], 10: [146],
    11: [166], 12: [182, 186], 13: [],
  },
  "1:languages:1": {
    1: [4, 8], 2: [12, 16, 20], 3: [24, 35], 4: [42], 5: [46, 48, 50],
    6: [53, 55], 7: [85], 8: [95, 99, 101], 9: [111], 10: [123],
    11: [142], 12: [155, 159], 13: [],
  },
  "2:arabic:1": {
    1: [5, 13, 19, 25], 2: [32, 39, 45], 3: [51, 57, 63], 4: [69, 75, 82, 88],
  },
  "2:arabic:2": {
    5: [5, 20], 6: [27, 35, 43], 7: [51, 60, 68],
  },
  "2:languages:1": {
    1: [5, 13, 20, 27], 2: [34, 42, 49], 3: [56, 63, 69], 4: [76, 82, 89, 96],
  },
  "2:languages:2": {
    5: [5, 22], 6: [30, 40, 49], 7: [58, 69, 78],
  },
};

export function BookReference({ unit, lessonIdx, lang, track, auth }: {
  unit: Unit;
  lessonIdx: number;
  lang: Lang;
  track: "arabic" | "languages";
  auth?: { name: string; code: string };
}) {
  const en = lang === "en";
  const bookKey = `${unit.grade}:${track}:${unit.term}`;
  const lesson = unit.lessons[lessonIdx] ?? unit.lessons[0];
  const lessonPage = LESSON_PAGES[bookKey]?.[unit.orderIdx]?.[lessonIdx];
  const initialPage = lessonPage ?? 2;
  /* Only THIS lesson's pages (Mai, 2026-12-13/19): from its first
     page until the page before the next lesson in the same book
     begins — never the whole book, never a locked lesson's pages
     beyond the current lesson the student opened. */
  const allStarts = Object.values(LESSON_PAGES[bookKey] ?? {}).flat().sort((a, b) => a - b);
  const nextStart = allStarts.find((p) => p > initialPage);
  const lastPage = nextStart ? nextStart - 1 : initialPage + 7;
  const [src, setSrc] = useState<string | null>(null);
  const [pages, setPages] = useState<{ page: number; url: string }[] | null>(null);
  const [pagesFailed, setPagesFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [downloading, setDownloading] = useState(false);
  const [downloadFailed, setDownloadFailed] = useState(false);

  /* Lesson page images first — small and cached, so the reference
     opens on the lesson's real pages immediately instead of
     waiting on the whole-book PDF. One automatic retry, then the
     PDF viewer fallback below; «جرّب تاني» is a real button. */
  useEffect(() => {
    let alive = true;
    setPages(null);
    setPagesFailed(false);
    const load = (triesLeft: number) => {
      api.getBookLessonPages({ grade: unit.grade, track, term: unit.term, fromPage: initialPage, toPage: lastPage, auth })
        .then((r) => {
          if (!alive) return;
          if (r.ok && r.pages.length) setPages(r.pages);
          else if (triesLeft > 0) window.setTimeout(() => { if (alive) load(triesLeft - 1); }, 1200);
          else setPagesFailed(true);
        })
        .catch(() => {
          if (!alive) return;
          if (triesLeft > 0) window.setTimeout(() => { if (alive) load(triesLeft - 1); }, 1200);
          else setPagesFailed(true);
        });
    };
    load(1);
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookKey, unit.grade, unit.term, track, initialPage, lastPage, attempt]);

  /* Full-book PDF URL, only for the download button. */
  useEffect(() => {
    let alive = true;
    setSrc(null);
    const load = (triesLeft: number) => {
      api.getBookPdf({ grade: unit.grade, track, term: unit.term, auth })
        .then((r) => {
          if (!alive) return;
          if (r.ok && r.url) setSrc(r.url);
          else if (triesLeft > 0) window.setTimeout(() => { if (alive) load(triesLeft - 1); }, 1500);
        })
        .catch(() => {
          if (alive && triesLeft > 0) window.setTimeout(() => { if (alive) load(triesLeft - 1); }, 1500);
        });
    };
    load(1);
    return () => { alive = false; };
  }, [bookKey, unit.grade, unit.term, track, attempt]);

  /* Real download of the school book itself (Mai, 2026-12-13 —
     «تتاكد ان الكتاب المدرسي ينزل منه فعلا»): hand the browser
     the book file's own same-origin URL with a download name, so
     it streams the 5–20 MB PDF straight to disk. The earlier
     fetch-the-bytes-into-memory path failed in verification
     («تنزيل الكتاب ما كملش» on every press): pulling the whole
     book through fetch + Blob copies is exactly what breaks on
     phones and gateways, while a download anchor is not. */
  const [downloadStarted, setDownloadStarted] = useState(false);
  const downloadBook = async () => {
    if (downloading) return;
    setDownloading(true);
    setDownloadFailed(false);
    setDownloadStarted(false);
    try {
      let url = src;
      if (!url) {
        const r = await api.getBookPdf({ grade: unit.grade, track, term: unit.term, auth });
        if (r.ok && r.url) { url = r.url; setSrc(r.url); }
      }
      if (!url) throw new Error("book unavailable");
      const a = document.createElement("a");
      a.href = url;
      a.download = en
        ? `ICT-School-Book-Grade${unit.grade}-${track === "languages" ? "Languages" : "Arabic"}-Term${unit.term}.pdf`
        : `كتاب-المدرسة-ICT-${unit.grade === 1 ? "أولى-ثانوي" : "تانية-ثانوي"}-${track === "languages" ? "لغات" : "عربي"}-الترم-${unit.term === 1 ? "الأول" : "الثاني"}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setDownloadStarted(true);
    } catch {
      setDownloadFailed(true);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div>
      <div className="mb-2 flex items-center">
        <button
          type="button"
          onClick={downloadBook}
          disabled={downloading}
          aria-label={en ? "Download the school book PDF" : "تنزيل كتاب المدرسة PDF"}
          className="ms-auto rounded-full border border-[var(--gold)] px-3 py-1.5 text-xs font-extrabold text-[var(--gold)] disabled:opacity-50"
        >
          ⬇ {downloading
            ? (en ? "Downloading…" : "جارٍ التنزيل…")
            : (en ? "Download the book PDF" : "تنزيل الكتاب PDF")}
        </button>
      </div>
      {downloadStarted && !downloadFailed && (
        <p className="mb-2 text-center text-xs font-bold text-[var(--gold)]" role="status">
          {en ? "⬇ Your book download has started — check your downloads." : "⬇ بدأ تنزيل كتابك — شوفه في التنزيلات."}
        </p>
      )}
      {downloadFailed && (
        <p className="mb-2 text-center text-xs font-bold text-[var(--amber)]" role="alert">
          {en ? "The book download failed this time — press the button again." : "تنزيل الكتاب ما كملش المرة دي — اضغط الزرار تاني."}
        </p>
      )}
      {/* dir="ltr" + no transform: the book page renders exactly
          as printed, words never mirrored («مشقلب»). */}
      <div dir="ltr" className="overflow-hidden rounded-2xl border border-[rgba(217,164,65,0.45)] bg-white">
        {pages ? (
          <div className="max-h-[520px] overflow-y-auto">
            {pages.map(({ page, url }) => (
              <figure key={page} className="border-b border-[#e8e2d0] last:border-b-0">
                <img
                  src={url}
                  alt={en ? `School book page ${page} — ${lesson?.title ?? unit.title}` : `صفحة الكتاب المدرسي ${page} — ${lesson?.title ?? unit.title}`}
                  className="block w-full"
                  loading={page === initialPage ? "eager" : "lazy"}
                />
                <figcaption className="bg-[#fbf8ec] py-1 text-center text-[11px] font-bold text-[#2c3e57]">
                  {en ? `Page ${page}` : `صفحة ${page}`}
                </figcaption>
              </figure>
            ))}
          </div>
        ) : pagesFailed && src ? (
          <PdfViewer
            key={`${bookKey}:${unit.orderIdx}:${lessonIdx}:${initialPage}:${attempt}`}
            src={src}
            initialPage={initialPage}
            ariaLabel={en ? `School book — ${lesson?.title ?? unit.title}` : `الكتاب المدرسي — ${lesson?.title ?? unit.title}`}
            labels={en ? undefined : {
              loading: "جارٍ تحميل الكتاب…",
              loadError: "تعذّر تحميل الكتاب — جرّب تاني.",
              pageError: "تعذّر عرض الصفحة دي.",
              previousPage: "الصفحة السابقة",
              nextPage: "الصفحة التالية",
              pageIndicator: (p, total) => `صفحة ${p} من ${total}`,
              navigationAriaLabel: "التنقل بين صفحات الكتاب",
              pageAriaLabel: (p, total) => `صفحة الكتاب ${p} من ${total}`,
            }}
            style={{ height: 520 }}
          />
        ) : pagesFailed ? (
          <div className="p-8 text-center" role="alert">
            <p className="text-sm font-bold text-[#2c3e57]">
              {en ? "The book could not be loaded this time." : "تعذّر تحميل الكتاب المرة دي."}
            </p>
            <button
              type="button"
              onClick={() => setAttempt((a) => a + 1)}
              className="mt-3 rounded-full border border-[var(--gold)] px-4 py-1.5 text-xs font-extrabold text-[#8a6d1f]"
            >
              {en ? "Try again" : "جرّب تاني"}
            </button>
          </div>
        ) : (
          <p className="p-8 text-center text-sm font-bold text-[#2c3e57]" role="status">
            {en ? "📖 Loading your book…" : "📖 جارٍ تحميل كتابك…"}
          </p>
        )}
      </div>
    </div>
  );
}
