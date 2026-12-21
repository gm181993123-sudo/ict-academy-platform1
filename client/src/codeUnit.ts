import type { Lang, Unit } from "./shared";

/* The standalone code editor (Mai, 2026-12-11): «مشروع حقيقي» is
   abolished entirely, and the code editor returns as its own tool —
   shown ONLY when the current unit is genuinely code-related
   (Grade 1 Programming, Grade 2 Web Applications, whose front-end
   lesson teaches HTML/CSS/JS). Every other unit shows no editor at
   all. The server enforces the same classification on save. */
const CODE_UNITS = new Set(["1:12", "2:3"]);

export function isCodeUnit(unit: Unit): boolean {
  return CODE_UNITS.has(`${unit.grade}:${unit.orderIdx}`);
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** A working starter skeleton for the current opened code lesson. */
export function codeStarter(unit: Unit, lessonIdx: number, lang: Lang): { html: string; css: string; js: string } {
  const lesson = unit.lessons[lessonIdx] ?? unit.lessons[0];
  const en = lang === "en";
  const title = lesson?.title ?? unit.title;
  const summary = lesson?.summary ?? "";
  // The starter belongs to THIS lesson and changes with it
  // (Mai, 2026-12-12): its task is drawn from the lesson's own
  // title/summary, never a generic unit skeleton.
  const text = `${title} ${summary}`.toLowerCase();
  const task = /html|وسم|صفحة|web|موقع/.test(text)
    ? (en ? "Build this lesson's page structure: a heading, a paragraph and a button that reacts." : "ابنِ هيكل صفحة الدرس ده: عنوان وفقرة وزرار بيرد عليك.")
    : /css|تنسيق|ألوان|style/.test(text)
      ? (en ? "Style this lesson's page: change colors, spacing and the button shape." : "نسّق صفحة الدرس ده: غيّر الألوان والمسافات وشكل الزرار.")
      : /تكرار|حلقة|loop|مصفوفة|array/.test(text)
        ? (en ? "Use a loop from this lesson to print the steps one by one." : "استخدم تكرار الدرس ده عشان تطبع الخطوات واحدة واحدة.")
        : /شرط|قرار|condition|if/.test(text)
          ? (en ? "Use this lesson's condition to choose between two results." : "استخدم شرط الدرس ده عشان تختار بين نتيجتين.")
          : /متغير|variable|بيانات/.test(text)
            ? (en ? "Store this lesson's values in variables and show the result." : "خزّن قيم الدرس ده في متغيرات واعرض النتيجة.")
            : (en ? `Apply this lesson itself: ${summary}` : `طبّق درس النهاردة نفسه: ${summary}`);
  return {
    html: [
      `<!-- ${en ? "Code editor" : "محرر الأكواد"} — ${esc(title)} -->`,
      `<!-- ${esc(task)} -->`,
      `<main dir="${en ? "ltr" : "rtl"}" lang="${en ? "en" : "ar"}">`,
      `  <h1>${esc(title)}</h1>`,
      `  <p>${esc(summary)}</p>`,
      `  <p>${esc(task)}</p>`,
      `  <button id="run" type="button">${en ? "Run" : "تشغيل"}</button>`,
      `  <p id="out" aria-live="polite"></p>`,
      `</main>`,
    ].join("\n"),
    css: [
      `body { font-family: sans-serif; background: #0c1d40; color: #eef4fc; margin: 0; padding: 28px 18px; }`,
      `main { max-width: 640px; margin: auto; text-align: center; }`,
      `h1 { color: #f59e0b; }`,
      `button { background: #f59e0b; color: #231a02; border: 0; border-radius: 999px; padding: 10px 26px; font-weight: bold; cursor: pointer; }`,
      `#out { font-size: 20px; font-weight: bold; color: #2dd4bf; min-height: 28px; }`,
    ].join("\n"),
    js: [
      `// ${en ? "Lesson task" : "مهمة الدرس"}: ${task.replace(/\n/g, " ")}`,
      `document.getElementById("run").addEventListener("click", () => {`,
      `  document.getElementById("out").textContent = "${en ? "It works! Now change the code and try again." : "اشتغل! دلوقتي غيّر الكود وجرّب تاني."}";`,
      `});`,
    ].join("\n"),
  };
}
