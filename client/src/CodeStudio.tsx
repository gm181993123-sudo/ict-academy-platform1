import { useMemo, useRef, useState, type TextareaHTMLAttributes, type UIEvent } from "react";

/* Shared code-studio window used by every code editor on the platform
   (the work-board editor, the per-question practical editor and the
   project-studio editor): one elegant dark window with real syntax
   highlighting, clear HTML / CSS / JavaScript file tabs, line numbers,
   a comfortable mono font, a prominent gold Run button and a clear
   live-result pane beside it. Editing behaviour is unchanged — the
   student still types in a plain textarea (transparent text over a
   highlighted mirror layer with synced scrolling) and the preview is
   the same live srcDoc iframe as before; Run simply remounts it. */

export type CodeTriple = { html: string; css: string; js: string };
type CodeLang = keyof CodeTriple;

const TABS: { key: CodeLang; file: string; label: string; dot: string }[] = [
  { key: "html", file: "index.html", label: "HTML — البنية", dot: "#ff7a59" },
  { key: "css", file: "style.css", label: "CSS — التنسيق", dot: "#34d399" },
  { key: "js", file: "script.js", label: "JavaScript — التفاعل", dot: "#f0c929" },
];

/* ---------- tiny syntax highlighters (escaped HTML with .tk-* spans) ---------- */

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const span = (cls: string, raw: string) => `<span class="${cls}">${esc(raw)}</span>`;

function highlightTag(tag: string): string {
  const m = /^(<\/?)([a-zA-Z][\w-]*)?/.exec(tag);
  if (!m) return span("tk-pn", tag);
  let out = span("tk-pn", m[1] ?? "<");
  if (m[2]) out += span("tk-tag", m[2]);
  let rest = tag.slice(m[0].length);
  const endM = /(\/?>)$/.exec(rest);
  const end = endM ? (endM[1] ?? "") : "";
  if (endM) rest = rest.slice(0, rest.length - end.length);
  out += rest.replace(
    /("[^"]*"|'[^']*')|([a-zA-Z-]+)(?=\s*=)|(=)|(\s+)|([^\s=]+)/g,
    (whole: string, str?: string, attr?: string, eq?: string, ws?: string) => {
      if (str) return span("tk-str", str);
      if (attr) return span("tk-attr", attr);
      if (eq) return span("tk-pn", eq);
      if (ws) return esc(ws);
      return esc(whole);
    },
  );
  out += span("tk-pn", end);
  return out;
}

function highlightHtml(code: string): string {
  const re = /(<!--[\s\S]*?-->)|(<!doctype[^>]*>)|(<\/?[a-zA-Z](?:[^>"']|"[^"]*"|'[^']*')*>)/gi;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    if (m[1]) out += span("tk-com", m[1]);
    else if (m[2]) out += span("tk-pn", m[2]);
    else if (m[3]) out += highlightTag(m[3]);
    last = m.index + m[0].length;
  }
  out += esc(code.slice(last));
  return out;
}

function cssValue(raw: string): string {
  return raw
    .split(/(\b\d+(?:\.\d+)?(?:px|em|rem|%|vh|vw|ms|s)?\b|#[0-9a-fA-F]{3,8}\b)/g)
    .map((p, i) => (i % 2 === 1 ? span("tk-num", p) : esc(p)))
    .join("");
}

function highlightCss(code: string): string {
  const re = /(\/\*[\s\S]*?\*\/)|([{};:])|("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')|([^/{};:"']+)/g;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  let inBlock = false;
  let inValue = false;
  let buffer: string | null = null;
  let bufferKind: "sel" | "prop" | "val" = "sel";
  const flush = () => {
    if (buffer === null) return;
    out += bufferKind === "val" ? cssValue(buffer) : span(bufferKind === "prop" ? "tk-prop" : "tk-sel", buffer);
    buffer = null;
  };
  while ((m = re.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    last = m.index + m[0].length;
    if (m[1]) { flush(); out += span("tk-com", m[1]); continue; }
    if (m[3]) { flush(); out += span("tk-str", m[3]); continue; }
    if (m[4] !== undefined) {
      if (!inBlock) { buffer = (buffer ?? "") + m[4]; bufferKind = "sel"; }
      else if (!inValue) { buffer = (buffer ?? "") + m[4]; bufferKind = "prop"; }
      else out += cssValue(m[4]);
      continue;
    }
    const p = m[2] ?? "";
    if (p === "{") { flush(); inBlock = true; inValue = false; out += span("tk-pn", p); }
    else if (p === "}") { flush(); inBlock = false; inValue = false; out += span("tk-pn", p); }
    else if (p === ":") {
      if (inBlock && !inValue) { flush(); inValue = true; out += span("tk-pn", p); }
      else if (buffer !== null) { buffer += p; }
      else out += span("tk-pn", p);
    } else if (p === ";") {
      if (buffer !== null && inValue) bufferKind = "val";
      flush(); inValue = false; out += span("tk-pn", p);
    }
  }
  out += esc(code.slice(last));
  flush();
  return out;
}

function highlightJs(code: string): string {
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|\b(const|let|var|function|return|if|else|for|while|do|new|typeof|instanceof|of|in|break|continue|switch|case|default|try|catch|finally|throw|class|extends|true|false|null|undefined|this)\b|(\b\d+(?:\.\d+)?\b)|\b(document|window|console|Math|JSON|parseInt|parseFloat|Number|String|Boolean|Array|Object|setTimeout|setInterval|alert)\b|([A-Za-z_$][\w$]*)(?=\s*\()/g;
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code)) !== null) {
    out += esc(code.slice(last, m.index));
    if (m[1]) out += span("tk-com", m[1]);
    else if (m[2]) out += span("tk-str", m[2]);
    else if (m[3]) out += span("tk-kw", m[3]);
    else if (m[4]) out += span("tk-num", m[4]);
    else if (m[5]) out += span("tk-bi", m[5]);
    else if (m[6]) out += span("tk-fn", m[6]);
    else out += esc(m[0]);
    last = m.index + m[0].length;
  }
  out += esc(code.slice(last));
  return out;
}

function highlight(code: string, lang: CodeLang): string {
  return lang === "html" ? highlightHtml(code) : lang === "css" ? highlightCss(code) : highlightJs(code);
}

/* ---------- one language pane: line numbers + highlighted mirror + textarea ---------- */

function CodePane({ id, lang, value, onChange, fieldProps, heightClass }: {
  id: string;
  lang: CodeLang;
  value: string;
  onChange: (v: string) => void;
  fieldProps?: TextareaHTMLAttributes<HTMLTextAreaElement>;
  heightClass: string;
}) {
  const preRef = useRef<HTMLPreElement>(null);
  const gutRef = useRef<HTMLDivElement>(null);
  const highlighted = useMemo(() => highlight(value, lang), [value, lang]);
  const lineCount = value.split("\n").length;
  const tab = TABS.find((t) => t.key === lang);
  const sync = (e: UIEvent<HTMLTextAreaElement>) => {
    const t = e.currentTarget;
    if (preRef.current) {
      preRef.current.scrollTop = t.scrollTop;
      preRef.current.scrollLeft = t.scrollLeft;
    }
    if (gutRef.current) gutRef.current.scrollTop = t.scrollTop;
  };
  return (
    <div className={`code-body flex ${heightClass}`} dir="ltr">
      <div ref={gutRef} aria-hidden className="w-11 shrink-0 select-none overflow-hidden border-e border-white/[0.07] bg-white/[0.03] py-3 pe-2.5 text-end text-[#48637c]">
        {Array.from({ length: lineCount }, (_, i) => (
          <div key={i}>{i + 1}</div>
        ))}
      </div>
      <div className="relative min-w-0 flex-1">
        <pre ref={preRef} aria-hidden className="code-layer absolute inset-0 overflow-hidden text-[#e3dcc4]">
          <code dangerouslySetInnerHTML={{ __html: `${highlighted} ` }} />
        </pre>
        <textarea
          {...fieldProps}
          id={id}
          dir="ltr"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onScroll={sync}
          aria-label={tab?.label}
          spellCheck={false}
          autoCapitalize="off"
          autoCorrect="off"
          wrap="off"
          className="code-layer code-input absolute inset-0 h-full w-full resize-none overflow-auto bg-transparent text-transparent outline-none"
        />
      </div>
    </div>
  );
}

/* ---------- the full studio: window + tabs + run + live result ---------- */

export function CodeStudio({ ids, value, onChange, fieldProps, previewTitle, resultLabel, paneHeightClass = "h-60 sm:h-64" }: {
  ids: { html: string; css: string; js: string };
  value: CodeTriple;
  onChange: (v: CodeTriple) => void;
  fieldProps?: Partial<Record<CodeLang, TextareaHTMLAttributes<HTMLTextAreaElement>>>;
  previewTitle: string;
  resultLabel: string;
  paneHeightClass?: string;
}) {
  const [tab, setTab] = useState<CodeLang>("html");
  const [runKey, setRunKey] = useState(0);
  const srcDoc = useMemo(
    () => `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8"><style>${value.css}</style></head><body>${value.html}<script>${value.js}<\/script></body></html>`,
    [value],
  );
  const active = TABS.find((t) => t.key === tab) ?? { key: "html" as CodeLang, file: "index.html", label: "HTML — البنية", dot: "#ff7a59" };
  const lines = value[tab].split("\n").length;
  return (
    <div className="grid items-stretch gap-3 lg:grid-cols-2">
      {/* Editor window */}
      <div className="overflow-hidden rounded-2xl border border-[#24405e] bg-[#0c1c38] shadow-[0_20px_44px_-18px_rgba(0,0,0,0.7)] focus-within:border-[rgba(245,158,11,0.55)]">
        {/* window chrome */}
        <div dir="ltr" className="flex items-center gap-2 border-b border-white/[0.07] bg-white/[0.04] px-3.5 py-2.5">
          <span className="flex gap-1.5" aria-hidden>
            <span className="h-3 w-3 rounded-full bg-[#ff5f57]/80" />
            <span className="h-3 w-3 rounded-full bg-[#febc2e]/80" />
            <span className="h-3 w-3 rounded-full bg-[#28c840]/80" />
          </span>
          <span className="font-mono-num ms-2 flex items-center gap-1.5 text-xs font-bold text-[#aec6dc]" dir="ltr">
            <span aria-hidden className="text-[var(--gold)]">&lt;/&gt;</span> {active.file}
          </span>
          <span className="ms-auto rounded-full border border-[rgba(245,158,11,0.4)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--gold)]">محرر الأكواد</span>
        </div>
        {/* file tabs */}
        <div dir="ltr" role="tablist" aria-label="ملفات الكود" className="flex items-end gap-1 border-b border-white/[0.07] bg-black/25 px-2 pt-2">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`font-mono-num flex items-center gap-1.5 rounded-t-lg px-3 py-2 text-xs font-bold transition-colors ${tab === t.key ? "bg-[#0f2238] text-white shadow-[inset_0_-2px_0_var(--gold)]" : "text-[#9db4c9] hover:text-white"}`}
            >
              <span aria-hidden className="h-2 w-2 rounded-full" style={{ background: t.dot }} />
              {t.key === "js" ? "JavaScript" : t.key.toUpperCase()}
              <span className="hidden text-[10px] font-bold text-[#7d94ac] sm:inline">{t.key === "html" ? "البنية" : t.key === "css" ? "التنسيق" : "التفاعل"}</span>
            </button>
          ))}
        </div>
        {/* active pane */}
        <div style={{ background: "linear-gradient(180deg,#0f2238 0%,#081426 100%)" }}>
          <CodePane
            id={ids[tab]}
            lang={tab}
            value={value[tab]}
            onChange={(v) => onChange({ ...value, [tab]: v })}
            fieldProps={fieldProps?.[tab]}
            heightClass={paneHeightClass}
          />
        </div>
        {/* status bar */}
        <div dir="ltr" className="font-mono-num flex items-center gap-2 border-t border-white/[0.07] bg-white/[0.03] px-3.5 py-1.5 text-[10.5px] font-bold text-[#7d94ac]">
          <span>{active.file}</span>
          <span aria-hidden>•</span>
          <span>{lines} {lines === 1 ? "line" : "lines"}</span>
          <span className="ms-auto flex items-center gap-1 text-[#7ee787]"><span aria-hidden className="h-1.5 w-1.5 rounded-full bg-[#7ee787]" /> جاهز</span>
        </div>
      </div>

      {/* Live result pane */}
      <div className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-[0_20px_44px_-22px_rgba(0,0,0,0.55)]">
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] bg-[var(--surface2)] px-3.5 py-2.5">
          <p className="text-xs font-extrabold text-[var(--dim)]">{resultLabel}</p>
          <button
            type="button"
            onClick={() => setRunKey((k) => k + 1)}
            aria-label="تشغيل الكود"
            className="btn-gold ms-auto rounded-full px-5 py-2 text-sm font-extrabold"
          >
            ▶ تشغيل
          </button>
        </div>
        <iframe
          key={runKey}
          title={previewTitle}
          srcDoc={srcDoc}
          sandbox="allow-scripts"
          className="min-h-[240px] w-full flex-1 bg-white lg:min-h-0"
        />
      </div>
    </div>
  );
}
