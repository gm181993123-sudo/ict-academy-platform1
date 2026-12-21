import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Lang } from "./shared";

/* In-platform motivational notifications (Mai, 2026-12-16):
   a warm, by-name encouragement inside the platform only — never
   Telegram — at real achievement moments: entering the class /
   session, returning after an absence, a correct answer after a
   wrong one, completing a part (جزئية), and completing the whole
   lesson. Deliberately NOT frequent: one toast at a time, a
   shared 60-second cooldown for the in-lesson moments (the big
   lesson-complete moment may always speak), auto-dismiss in
   6 seconds, and a close button. Nothing here blocks, locks or
   changes any lesson flow — it only cheers. */
export type MotivationMoment =
  | "session"
  | "comeback"
  | "correctAfterWrong"
  | "partComplete"
  | "lessonComplete";

const MESSAGES: Record<MotivationMoment, { ar: string[]; en: string[] }> = {
  session: {
    ar: [
      "أهلًا بيك يا {name} 🌟 حصة جديدة وفرصة جديدة — يلا نكمّل من مكان ما وقفنا، إنت قدها!",
      "نوّرت الحصة يا {name} 💪 كل درس بتخلصه بيقرّبك خطوة من هدفك، ركّز وهنمشيها مع بعض.",
      "جاهز يا {name}؟ 🚀 النهاردة هنفهم حاجة جديدة ونثبّتها بسؤال فهم، خطوة خطوة من غير استعجال.",
    ],
    en: [
      "Welcome, {name} 🌟 A new class, a new chance — let's pick up right where we left off. You've got this!",
      "Great to see you in class, {name} 💪 Every lesson you finish moves you closer to your goal.",
      "Ready, {name}? 🚀 Today we learn something new and lock it in, step by step.",
    ],
  },
  comeback: {
    ar: [
      "وحشتنا يا {name} 🌟 رجوعك هو أهم خطوة — مفيش لوم ولا تأنيب، نكمّل من مكان ما وقفنا على طول.",
      "أهلًا بعودتك يا {name} 💪 الغياب مش نهاية الطريق، المهم إنك رجعت. يلا نرجع للإيقاع واحدة واحدة.",
    ],
    en: [
      "We missed you, {name} 🌟 Coming back is the biggest step — no blame, we just continue from where we stopped.",
      "Welcome back, {name} 💪 A break is not the end of the road; what matters is you're here. Let's ease back in.",
    ],
  },
  correctAfterWrong: {
    ar: [
      "أيوه كده يا {name}! 🎯 غلطت وبعدين صححتها بنفسك — ده بالظبط شكل التعلّم الحقيقي.",
      "برافو يا {name} 🌟 ما استسلمتش بعد الغلطة وجبتها صح، كده المعلومة ثبتت بجد.",
    ],
    en: [
      "That's it, {name}! 🎯 You missed it, then fixed it yourself — that's real learning.",
      "Well done, {name} 🌟 You didn't give up after the mistake and got it right — now it truly sticks.",
    ],
  },
  partComplete: {
    ar: [
      "خلّصت جزئية يا {name} ✅ خطوة صغيرة ورا خطوة والدرس بيقرب يخلص، كمّل بنفس الهدوء.",
      "أحسنت يا {name} 🌟 جزئية كمان اتقفلت بفهم، اللي بعدها أسهل مما تتخيل.",
    ],
    en: [
      "One part done, {name} ✅ Step by step the lesson is coming together — keep this calm pace.",
      "Nice work, {name} 🌟 Another part closed with real understanding; the next is easier than you think.",
    ],
  },
  lessonComplete: {
    ar: [
      "🎉 خلّصت درس الحصة كلها يا {name}! ده إنجاز يستاهل الاحتفال — الواجب هو خطوتك الجاية وبعده راحة مستحقة.",
      "🎉 برافو يا {name}، درس كامل بجزئياته وأسئلته خلص! فخورين بيك، سلّم الواجب وكمّل بنفس القوة الحصة الجاية.",
    ],
    en: [
      "🎉 You finished the whole lesson, {name}! That's worth celebrating — homework next, then a well-earned rest.",
      "🎉 Well done, {name} — a full lesson with all its parts and questions, done! We're proud of you.",
    ],
  },
};

const ICONS: Record<MotivationMoment, string> = {
  session: "🌟",
  comeback: "🤗",
  correctAfterWrong: "🎯",
  partComplete: "✅",
  lessonComplete: "🎉",
};

type Toast = { id: number; moment: MotivationMoment; text: string };
const MotivationCtx = createContext<{ notify: (m: MotivationMoment) => void }>({ notify: () => undefined });
export function useMotivation() {
  return useContext(MotivationCtx);
}

const COOLDOWN_MS = 60_000;
const SHOW_MS = 6_000;

export function MotivationProvider({ name, lang, children }: { name: string; lang: Lang; children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const lastShownAt = useRef(0);
  const counts = useRef<Partial<Record<MotivationMoment, number>>>({});
  const timer = useRef<number | null>(null);
  const firstName = (name || "").trim().split(/\s+/)[0] || name;

  const dismiss = useCallback(() => {
    setToast(null);
    if (timer.current) window.clearTimeout(timer.current);
  }, []);

  const notify = useCallback((moment: MotivationMoment) => {
    const now = Date.now();
    // Not annoying: in-lesson cheers share a 60s cooldown; the
    // session/comeback greeting and the lesson-complete moment
    // are rare enough to always speak.
    const always = moment === "session" || moment === "comeback" || moment === "lessonComplete";
    if (!always && now - lastShownAt.current < COOLDOWN_MS) return;
    lastShownAt.current = now;
    const list = MESSAGES[moment][lang === "en" ? "en" : "ar"];
    const n = counts.current[moment] ?? 0;
    counts.current[moment] = n + 1;
    const text = (list[n % list.length] ?? list[0] ?? "").replace("{name}", firstName);
    setToast({ id: now, moment, text });
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), SHOW_MS);
  }, [firstName, lang]);

  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);

  return (
    <MotivationCtx.Provider value={{ notify }}>
      {children}
      {toast && (
        <div
          key={toast.id}
          role="status"
          aria-live="polite"
          aria-label={lang === "en" ? "Encouragement" : "تشجيع"}
          className="fixed inset-x-3 bottom-safe-offset-4 z-50 mx-auto flex max-w-md items-start gap-2.5 rounded-2xl border-2 border-[var(--gold)] bg-[var(--surface)] px-4 py-3 shadow-2xl sm:inset-x-auto sm:end-4 sm:mx-0"
          style={{ animation: "motivation-in 0.35s ease-out" }}
        >
          <span className="text-2xl leading-none" aria-hidden>{ICONS[toast.moment]}</span>
          <p className="min-w-0 flex-1 text-sm font-extrabold leading-relaxed text-[var(--text)]">{toast.text}</p>
          <button
            type="button"
            onClick={dismiss}
            aria-label={lang === "en" ? "Close encouragement" : "إغلاق التشجيع"}
            className="shrink-0 rounded-full border border-[var(--border)] px-2 py-0.5 text-xs font-black text-[var(--dim)]"
          >
            ✕
          </button>
          <style>{`@keyframes motivation-in { from { opacity: 0; transform: translateY(14px); } to { opacity: 1; transform: translateY(0); } } @media (prefers-reduced-motion: reduce) { @keyframes motivation-in { from { opacity: 1; transform: none; } to { opacity: 1; transform: none; } } }`}</style>
        </div>
      )}
    </MotivationCtx.Provider>
  );
}
