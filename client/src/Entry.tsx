import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api } from "./api";
import { TEACHER_BOT_LINK, copyText, revealById } from "./shared";
import { BinaryRain, DigitBoxes, FloatingGlyphs, LiveCodeWindow, NetworkBg, RobotHero, Tilt } from "./fx";
import { PlatformLogo } from "./Logo";

const FIELDS = actionFields<typeof Actions>();

// Forgiving email cleanup, shared by the student and teacher flows.
// A correct Gmail was being rejected as «اكتب بريدًا صحيحًا» for reasons
// that have nothing to do with the address itself: phone keyboards and
// Arabic layouts sneak in Arabic-Indic digits, full-width ＠/．, stray
// spaces and invisible marks, and many users type just their Gmail NAME
// (no @gmail.com) or stop at «name@gmail». Normalize all of that into
// the full address instead of rejecting it; the field then shows the
// completed address so the user sees exactly where the code will go.
const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
export function normalizeEmail(raw: string): string {
  let e = raw
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/＠/g, "@")
    .replace(/．/g, ".")
    .replace(/[\s\u00A0\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, "")
    .toLowerCase();
  if (e && !e.includes("@")) e = `${e}@gmail.com`;
  else if (/@gmail$/.test(e)) e = `${e}.com`;
  else if (/@gmail\.$/.test(e)) e = `${e}com`;
  return e;
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const emailValid = (v: string) => EMAIL_RE.test(normalizeEmail(v));

// Verification-code cleanup, mirroring the server's STRICT rule: the
// code is exactly 6 digits. Digits typed on an Arabic/Persian keyboard,
// or pasted with spaces/dashes around them, are cleaned automatically
// (converted to Latin digits, non-digits dropped) and the field keeps at
// most the 6 digits — anything longer or shorter can never verify, and
// the server compares the 6 digits exactly.
export function normalizeOtpInput(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String(AR_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(FA_DIGITS.indexOf(d)))
    .replace(/\D/g, "")
    .slice(0, 6);
}

export type EntryResult = {
  role: "student" | "teacher" | "parent" | "teacherContent" | "studentContent";
  track: "arabic" | "languages";
  grade?: 1 | 2;
  viaCode?: boolean;
  // Set only on the instant a brand-new account is created: a parent
  // approval activating a student, or the ONE teacher's first
  // registration. The platform enters the dashboard automatically and
  // the dashboard tops itself with a welcome card showing the permanent
  // 4-digit code — the same code that was emailed in the same moment —
  // so the code is visible ON the platform, not only in the inbox.
  welcomeCode?: string;
  welcomeEmailSent?: boolean;
  // Credentials verified by the login action that let this session
  // in — REQUIRED (Mai, 2026-12-13: preview mode deleted entirely,
  // nobody enters without signing in). getBootstrap re-verifies them
  // server-side and refuses unverified requests outright.
  auth: { role: "student" | "teacher" | "parent"; name: string; code: string; telegram: string };
};

const TOPICS = [
  "ما هي المعلومات؟", "أمن المعلومات", "الأنظمة العددية", "الشبكات", "قواعد البيانات",
  "البرمجة HTML/CSS/JS", "الذكاء الاصطناعي التوليدي", "الأمن السيبراني", "تطبيقات الويب",
  "جمع البيانات وتنقيتها", "التعلم الآلي", "تحليل البيانات", "المحاكاة",
];

const STEP_LABELS = ["البريد الإلكتروني", "رمز التحقق", "بياناتك"];

// NOTE (Mai's instruction): the platform's GENERAL bot link must NEVER
// appear during first-time student registration — no bot name, no plain
// bot URL, no copy button for it. The ONLY link shown in registration is
// the parent-link deep link (?start=<student code>), and it appears only
// after the student ticks the «دا رقم ولي أمري» confirmation checkbox
// (see the pending-approval card below).

export function EntryScreen({ onEnter }: { onEnter: (r: EntryResult) => void }) {
  const qc = useQueryClient();
  // Instant entry (Mai, 2026-12-13 — «اي حد يسجل يدخل علي واجهته
  // علي طول متحملش»): the platform state starts loading IN
  // PARALLEL with the login check itself, keyed to the exact
  // credentials being verified, so the moment login succeeds the
  // interface is already there — no loading screen after sign-in
  // for student, teacher or parent. The server still verifies
  // the credentials before returning any personal row.
  const prefetchBootstrap = (auth: EntryResult["auth"]) => {
    if (!auth) return;
    void qc.prefetchQuery({
      queryKey: ["bootstrap", auth.role, auth.code, auth.name, auth.telegram],
      queryFn: () => api.getBootstrap({ auth }),
      staleTime: 30000,
    }).catch(() => { /* login itself reports any real error */ });
  };
  const [screen, setScreen] = useState<"roles" | "student" | "teacher" | "parent" | "content">("roles");
  // The owner-settings entry was removed from the entry screen
  // entirely (Mai, 2026-12-16 — «شيل موضوع صاحب القناه دا»): no
  // button, no panel, nothing reappears on reopen or login. The
  // Telegram bot token she already saved stays saved server-side
  // and direct sending keeps working exactly as before — this
  // removal touches the interface only, never the stored token.
  // Pick-card celebration (visual only): clicking a role / grade /
  // track card pops a green checkmark on it for a beat, then the
  // SAME navigation happens — the flow order is untouched.
  const [picked, setPicked] = useState("");
  const pickTimer = useRef<number | null>(null);
  useEffect(() => () => { if (pickTimer.current) window.clearTimeout(pickTimer.current); }, []);
  // Teacher section: quick login by name + TCH code, or first-time
  // registration (Gmail OTP once → name → issued teacher code).
  const [tTab, setTTab] = useState<"quick" | "new">("quick");
  const [tName, setTName] = useState("");
  const [tCode, setTCode] = useState("");
  const [tStep, setTStep] = useState(1);
  const [tEmail, setTEmail] = useState("");
  const [tOtpInput, setTOtpInput] = useState("");
  const [tOtpDemo, setTOtpDemo] = useState<{ demo: boolean; demoCode: string; sent: boolean } | null>(null);
  const [tFullName, setTFullName] = useState("");
  const [tIssued, setTIssued] = useState("");
  const [tIssuedEmail, setTIssuedEmail] = useState(false);
  const [tCopied, setTCopied] = useState(false);
  const [tLinkCopied, setTLinkCopied] = useState(false);
  // Auto-entry after a first-time teacher registration: the issued-code
  // card stays on screen a few seconds (the code is shown ON the
  // platform, not only in the Gmail message), then the teacher
  // dashboard opens by itself — no button press needed. Pressing
  // «تغيير الدور» or the manual enter button cancels the timer.
  const tAutoEnterRef = useRef<number | null>(null);
  const cancelTeacherAutoEnter = () => {
    if (tAutoEnterRef.current !== null) {
      window.clearTimeout(tAutoEnterRef.current);
      tAutoEnterRef.current = null;
    }
  };
  useEffect(() => () => cancelTeacherAutoEnter(), []);
  const [gradeChosen, setGradeChosen] = useState(false);
  const [trackChosen, setTrackChosen] = useState(false);
  // Parent-permission gate for first-time student registration (bridge
  // flow): entering the parent's number generates the unique 4-digit
  // code server-side and saves the student PENDING in the Sheet. The
  // code is NEVER sent to this screen before approval — the client
  // holds only the request id and the bot deep link (whose href carries
  // the code internally). The account (and the code's reveal) exist
  // only after the parent approves from the Telegram bot.
  const [approvalId, setApprovalId] = useState<number | null>(null);
  const [approvalStatus, setApprovalStatus] = useState<"idle" | "pending" | "approved" | "rejected">("idle");
  const [pendingBotLink, setPendingBotLink] = useState("");
  const [bridgeSent, setBridgeSent] = useState(false);
  const [checkMsg, setCheckMsg] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  const [pendingError, setPendingError] = useState("");
  const [tab, setTab] = useState<"quick" | "new">("quick");
  const [quickName, setQuickName] = useState("");
  const [quickCode, setQuickCode] = useState("");
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [otpDemo, setOtpDemo] = useState<{ demo: boolean; demoCode: string; sent: boolean } | null>(null);
  // Inline, in-place feedback for step 1's send-code button: rendered
  // directly under the button so a click ALWAYS shows a visible
  // reaction where the student is looking — the shared `err` line
  // sits at the very bottom of the card and was effectively invisible,
  // which is why the button felt dead.
  const [otpNotice, setOtpNotice] = useState("");
  const [name, setName] = useState("");
  const [grade, setGrade] = useState<1 | 2>(1);
  const [track, setTrack] = useState<"arabic" | "languages">("arabic");
  const [parentTg, setParentTg] = useState("");
  // The student's OWN phone — a field fully separate from the parent's
  // number; the two may never be the same number (checked before the
  // pending registration fires, and again on the server).
  const [studentPhone, setStudentPhone] = useState("");
  const [consent, setConsent] = useState(false);
  const [err, setErr] = useState("");
  // Parent section: student code + registered parent Telegram number.
  const [pCode, setPCode] = useState("");

  // Entry status: once the ONE supervising teacher exists, teacher
  // registration disappears from this screen forever (code login only).
  const entryStatus = useQuery({ queryKey: ["entryStatus"], queryFn: () => api.getEntryStatus({}) });
  const teacherExists = entryStatus.data?.teacherExists ?? false;

  // Full reset of the student registration flow: pressing «تغيير الدور»
  // mid-registration wipes grade/track/steps/data, so a student who picked
  // the wrong year and comes back is asked «سنة أولى ولا تانية؟» again
  // from zero — nothing is kept from the abandoned attempt.
  const resetStudentFlow = () => {
    setTab("quick");
    setGradeChosen(false);
    setTrackChosen(false);
    setGrade(1);
    setTrack("arabic");
    setStep(1);
    setEmail("");
    setOtpInput("");
    setOtpDemo(null);
    setOtpNotice("");
    setName("");
    setParentTg("");
    setStudentPhone("");
    setConsent(false);
    setApprovalId(null);
    setApprovalStatus("idle");
    setPendingBotLink("");
    setBridgeSent(false);
    setCheckMsg("");
    setLinkCopied(false);
    setPendingError("");
    pendingKeyRef.current.key = "";
    setPicked("");
    if (pickTimer.current) {
      window.clearTimeout(pickTimer.current);
      pickTimer.current = null;
    }
    setErr("");
  };
  const resetTeacherFlow = () => {
    cancelTeacherAutoEnter();
    setTTab("quick");
    setTStep(1);
    setTEmail("");
    setTOtpInput("");
    setTOtpDemo(null);
    setTFullName("");
    setTIssued("");
    setTIssuedEmail(false);
    setErr("");
  };
  const goRoles = (from: "student" | "teacher" | "parent" | "content") => {
    if (from === "student") resetStudentFlow();
    if (from === "teacher") resetTeacherFlow();
    setPicked("");
    setErr("");
    setScreen("roles");
  };

  // Pick navigates IMMEDIATELY on the tap (Mai, 2026-12-13 — the
  // role buttons «مبتفتحش»): the old 340ms checkmark delay plus its
  // re-entry guard could swallow the tap entirely on a busy phone
  // (timer throttled / second tap ignored), leaving the roles
  // screen stuck. The ✓ badge state is still recorded, but the
  // destination screen opens in the same click, every time.
  // Every entry press takes the screen straight to the form it
  // opened (Mai, 2026-12-16): role pick, back-to-roles, tab and
  // step changes all land on the entry card itself, below the
  // sticky header — never leaving the user staring at the hero.
  const entryFirstRender = useRef(true);
  useEffect(() => {
    if (entryFirstRender.current) { entryFirstRender.current = false; return; }
    revealById("entry-card", "start", 80);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, tab, tTab, step, tStep, gradeChosen, trackChosen]);
  const pick = (key: string, go: () => void) => {
    if (pickTimer.current) {
      window.clearTimeout(pickTimer.current);
      pickTimer.current = null;
    }
    setPicked(key);
    go();
  };

  // Phone comparison key: digits only (Arabic keyboard digits converted),
  // Egyptian +20 prefix and trunk 0 ignored — the same tolerance the
  // server applies. The student's own phone and the parent's phone must
  // be two DIFFERENT numbers; equality blocks the pending registration.
  const phoneKey = (v: string) => {
    let d = v.replace(/[٠-٩]/g, (c) => String(AR_DIGITS.indexOf(c))).replace(/[۰-۹]/g, (c) => String(FA_DIGITS.indexOf(c))).replace(/\D/g, "");
    if (d.startsWith("0020")) d = d.slice(4);
    if (d.startsWith("20") && d.length === 12) d = d.slice(2);
    return d.replace(/^0+/, "");
  };
  // Both numbers must be REAL Egyptian mobiles (01xxxxxxxxx): the bot
  // verifies each owner by the number he shares from his own phone —
  // parent first («تأكيد رقم ولي الأمر») and only then «أوافق», student
  // likewise («تأكيد رقم الطالب»). A @username can never match a shared
  // number, so it is not accepted here anymore.
  const egyptianMobile = (v: string) => /^1[0125]\d{8}$/.test(phoneKey(v));
  // Bridge registration: the moment the parent's number is validly
  // entered, the unique code is generated and the student is saved
  // PENDING in the Sheet; the parent card (bot deep link + check button)
  // appears immediately on the same screen.
  const parentPhoneValid = (v: string) => egyptianMobile(v);
  const registerPending = useMutation({
    mutationFn: async () => await api.registerPendingStudent({
      name: name.trim(), grade, track,
      email: emailValid(email) ? normalizeEmail(email) : "",
      parentTelegram: parentTg.trim(),
      studentPhone: studentPhone.trim(),
    }),
    onSuccess: (r) => {
      setApprovalId(r.requestId);
      setPendingBotLink(r.botLink);
      setBridgeSent(r.bridgeSent);
      setApprovalStatus("pending");
      setCheckMsg("");
      setPendingError("");
      setErr("");
    },
    onError: (e) => {
      setPendingError(e instanceof Error ? e.message : "تعذّر حفظ التسجيل المبدئي");
    },
  });
  const studentPhoneValid = egyptianMobile(studentPhone);
  const phonesDiffer = studentPhone.trim() !== "" && parentTg.trim() !== "" && phoneKey(studentPhone) !== phoneKey(parentTg);
  const phonesClash = studentPhone.trim() !== "" && parentTg.trim() !== "" && phoneKey(studentPhone).length >= 7 && phoneKey(studentPhone) === phoneKey(parentTg);
  // Auto-fire exactly once per (name + parent number) pair as soon as the
  // data page is complete — the spec's «بمجرد إدخال رقم ولي الأمر».
  const pendingKeyRef = useRef({ key: "" });
  useEffect(() => {
    if (tab !== "new" || step !== 3 || approvalStatus !== "idle") return;
    if (name.trim().length < 2 || !consent || !parentPhoneValid(parentTg)) return;
    if (!studentPhoneValid || !phonesDiffer) return;
    const key = `${name.trim()}|${parentTg.trim()}|${studentPhone.trim()}`;
    if (pendingKeyRef.current.key === key || registerPending.isPending) return;
    pendingKeyRef.current.key = key;
    registerPending.mutate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, step, approvalStatus, name, parentTg, studentPhone, consent]);
  // Editing the name or the parent's number after a pending registration
  // voids it — a fresh pending code is generated for the corrected data.
  const voidPending = () => {
    if (approvalStatus === "pending" || approvalStatus === "rejected") {
      setApprovalStatus("idle");
      setApprovalId(null);
      setPendingBotLink("");
      setCheckMsg("");
      setPendingError("");
      pendingKeyRef.current.key = "";
    }
  };
  // The activation moment: the parent approved, the account now exists
  // and its 4-digit code is revealed for the first time. The student is
  // entered IMMEDIATELY into his own dashboard — no re-typing the code
  // or the name — and the dashboard tops itself with the welcome card
  // carrying the permanent code and its copy button.
  const enterActivated = (code: string, emailSent: boolean) => {
    setApprovalStatus("approved");
    setCheckMsg("");
    setErr("");
    qc.invalidateQueries({ queryKey: ["bootstrap"] });
    prefetchBootstrap({ role: "student", name: name.trim(), code, telegram: "" }); onEnter({ role: "student", track, grade, viaCode: true, welcomeCode: code, welcomeEmailSent: emailSent, auth: { role: "student", name: name.trim(), code, telegram: "" } });
  };
  // Automatic approval check ONLY — no manual verify button anywhere
  // (Mai, 2026-12-13: «في اي ربط الربط يتم من غير ما اعمل تحقق من
  // الربط وتيجي رساله تم الربط من نفسها»): the platform asks the
  // bridge whether the parent approved, entirely by itself.
  const checkApprovalMut = useMutation({
    mutationFn: async () => await api.checkApproval({ requestId: approvalId ?? 0, name: name.trim(), parentTelegram: parentTg.trim() }),
    onSuccess: (r) => {
      if (r.status === "approved" && r.code) {
        enterActivated(r.code, r.emailSent);
      } else if (r.status === "rejected") {
        setApprovalStatus("rejected");
        setCheckMsg("");
      } else if (r.status === "verifying") {
        // Parent approved, but «تم الربط»/activation wait until a
        // test message is confirmed delivered to the parent's chat
        // (Mai, 2026-12-16). Polling continues by itself.
        setCheckMsg(r.message || "وصلتنا موافقة ولي الأمر، ولسه بنتحقق إن رسالة التأكيد وصلت تيليجرامه فعلًا قبل ما نعتمد الربط — هنعيد التحقق تلقائيًا كل 5 ثواني.");
      } else {
        setCheckMsg("");
      }
      setErr("");
    },
    onError: () => setCheckMsg("مش قادرين نوصل لجسر الربط دلوقتي — هنكمّل المحاولة تلقائيًا كل 5 ثواني من نفسنا، مش محتاج تدوس أي حاجة."),
  });
  // Automatic approval polling: while the parent card is pending, the
  // platform re-asks the bridge (check_approval) every 5 seconds
  // entirely on its own — the moment the parent taps «✅ أوافق على
  // التسجيل» in Telegram, the «✅ تم الربط» welcome appears in his
  // dashboard by itself (code revealed there + permanent code
  // emailed) without the student pressing anything, and this link
  // box never appears again on later openings.
  const autoCheckBusyRef = useRef(false);
  useEffect(() => {
    if (approvalStatus !== "pending" || !approvalId) return;
    let stopped = false;
    const tick = () => {
      if (stopped || autoCheckBusyRef.current) return;
      autoCheckBusyRef.current = true;
      checkApprovalMut.mutate(undefined, { onSettled: () => { autoCheckBusyRef.current = false; } });
    };
    const first = window.setTimeout(tick, 3000);
    const iv = window.setInterval(tick, 5000);
    return () => { stopped = true; window.clearTimeout(first); window.clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [approvalStatus, approvalId]);
  const copyBotLink = async () => {
    if (await copyText(pendingBotLink)) {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    } else {
      setErr("تعذّر نسخ رابط ربط ولي الأمر تلقائيًا — جرّب زر النسخ تاني");
    }
  };
  // Rejection path: cancel the pending registration and let the student
  // enter a different parent number (name/grade/track stay as chosen).
  const retryWithAnotherParent = () => {
    setApprovalStatus("idle");
    setApprovalId(null);
    setPendingBotLink("");
    setParentTg("");
    setConsent(false);
    setCheckMsg("");
    setPendingError("");
    pendingKeyRef.current.key = "";
    setErr("");
  };

  // Parent login: code + number ONLY — no OTP ever again (identity and
  // permission were verified once by the Telegram approval at registration).
  const parentLogin = useMutation({
    mutationFn: async () => { prefetchBootstrap({ role: "parent", name: "", code: pCode.trim(), telegram: parentTg.trim() }); return await api.loginParentDirect({ studentCode: pCode.trim(), telegram: parentTg.trim() }); },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
      onEnter({ role: "parent", track: r.track === "languages" ? "languages" : "arabic", auth: { role: "parent", name: "", code: pCode.trim(), telegram: parentTg.trim() } });
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر دخول ولي الأمر"),
  });
  const doParentLogin = () => {
    if (pCode.trim().length < 4) { setErr("اكتب كود الطالب كاملًا (4 أرقام)"); return; }
    if (parentTg.trim().length < 3) { setErr("اكتب رقم تليجرام ولي الأمر كما سجّلتوه وقت إنشاء حساب ابنك"); return; }
    setErr("");
    parentLogin.mutate();
  };

  const quickLogin = useMutation({
    mutationFn: async () => { prefetchBootstrap({ role: "student", name: quickName.trim(), code: quickCode.trim(), telegram: "" }); return await api.loginByCode({ name: quickName.trim(), code: quickCode.trim() }); },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
      // The code carries the student straight to his REGISTERED year: the
      // grade returned by loginByCode is passed up so the dashboard can
      // confirm it («دخلت على سنة أولى/تانية ثانوي») the moment he lands.
      onEnter({ role: "student", track: r.track === "languages" ? "languages" : "arabic", grade: r.grade === 2 ? 2 : 1, viaCode: true, auth: { role: "student", name: quickName.trim(), code: quickCode.trim(), telegram: "" } });
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر الدخول بالكود"),
  });

  const tLogin = useMutation({
    mutationFn: async () => { prefetchBootstrap({ role: "teacher", name: tName.trim(), code: tCode.trim(), telegram: "" }); return await api.loginTeacherByCode({ name: tName.trim(), code: tCode.trim() }); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["bootstrap"] }); onEnter({ role: "teacher", track: "arabic", auth: { role: "teacher", name: tName.trim(), code: tCode.trim(), telegram: "" } }); },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر دخول المعلم المشرف"),
  });
  // «محتوى المعلم» standalone interface login (Mai, 2026-12-12): the
  // same teacher name+code, but it opens ONLY the separate content
  // interface — never the supervisor dashboard, and never shown to
  // registered students.
  const cLogin = useMutation({
    mutationFn: async () => { prefetchBootstrap({ role: "teacher", name: tName.trim(), code: tCode.trim(), telegram: "" }); return await api.loginTeacherByCode({ name: tName.trim(), code: tCode.trim() }); },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["bootstrap"] }); onEnter({ role: "teacherContent", track: "arabic", auth: { role: "teacher", name: tName.trim(), code: tCode.trim(), telegram: "" } }); },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر دخول واجهة محتوى المعلم"),
  });
  const doContentLogin = () => {
    if (tName.trim().length < 2) { setErr("اكتب اسم المعلم كما سجّلته أول مرة"); return; }
    if (tCode.trim().length < 4) { setErr("اكتب كود المعلم كاملًا (4 أرقام)"); return; }
    setErr("");
    cLogin.mutate();
  };
  // «محتوى المعلم» for OUR registered students only (Mai, 2026-12-12):
  // the student enters with his own NAME + CODE together — exactly
  // the same credentials as his normal platform login, no extra
  // linking and no new registration. Anyone who merely opens the
  // platform cannot see the content, and it never appears inside the
  // student's own dashboard — this opens a separate read-only view.
  const [contentTab, setContentTab] = useState<"student" | "teacher">("student");
  const [scName, setScName] = useState("");
  const [scCode, setScCode] = useState("");
  const scLogin = useMutation({
    mutationFn: async () => await api.loginByCode({ name: scName.trim(), code: scCode.trim() }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
      onEnter({ role: "studentContent", track: r.track === "languages" ? "languages" : "arabic", grade: r.grade === 2 ? 2 : 1, viaCode: true, auth: { role: "student", name: scName.trim(), code: scCode.trim(), telegram: "" } });
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر دخول محتوى المعلم"),
  });
  const doStudentContentLogin = () => {
    if (scName.trim().length < 2) { setErr("اكتب اسم الطالب كما سجّلته أول مرة على المنصة"); return; }
    if (scCode.trim().length < 4) { setErr("اكتب كود الطالب كاملًا (4 أرقام)"); return; }
    setErr("");
    scLogin.mutate();
  };
  const doTeacherLogin = () => {
    if (tName.trim().length < 2) { setErr("اكتب اسم المعلم كما سجّلته أول مرة"); return; }
    if (tCode.trim().length < 4) { setErr("اكتب كود المعلم كاملًا (4 أرقام)"); return; }
    setErr("");
    tLogin.mutate();
  };
  const tSendOtpMut = useMutation({
    mutationFn: async () => await api.sendEmailOtp({ email: normalizeEmail(tEmail), role: "teacher", name: tFullName.trim() }),
    onSuccess: (r) => { setTOtpDemo(r); setErr(""); setTStep(2); },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر إرسال الرمز"),
  });
  const tVerifyOtpMut = useMutation({
    mutationFn: async () => await api.verifyEmailOtp({ email: normalizeEmail(tEmail), code: normalizeOtpInput(tOtpInput) }),
    onSuccess: () => { setErr(""); setTStep(3); },
    onError: (e) => setErr(e instanceof Error ? e.message : "رمز غير صحيح"),
  });
  const doVerifyTeacherOtp = () => {
    if (normalizeOtpInput(tOtpInput).length !== 6) { setErr("اكتب رمز التحقق كامل — 6 أرقام بالظبط زي ما وصلك على بريدك"); return; }
    setErr("");
    tVerifyOtpMut.mutate();
  };
  const tRegister = useMutation({
    mutationFn: async () => await api.registerTeacher({
      name: tFullName.trim(),
      email: emailValid(tEmail) ? normalizeEmail(tEmail) : "",
    }),
    onSuccess: (r) => {
      setTIssued(r.code);
      setTIssuedEmail(r.emailSent);
      qc.invalidateQueries({ queryKey: ["bootstrap"] });
      qc.invalidateQueries({ queryKey: ["entryStatus"] });
      // The code is shown right here on the platform (the issued card
      // below) AND was emailed to the teacher's Gmail in the same
      // moment — then the teacher dashboard opens AUTOMATICALLY after
      // a short pause so the code can be read/copied first. The
      // dashboard tops itself with a welcome card carrying the same
      // code, so it stays visible after the automatic entry too.
      cancelTeacherAutoEnter();
      tAutoEnterRef.current = window.setTimeout(() => {
        tAutoEnterRef.current = null;
        prefetchBootstrap({ role: "teacher", name: tFullName.trim(), code: r.code, telegram: "" }); onEnter({ role: "teacher", track: "arabic", welcomeCode: r.code, welcomeEmailSent: r.emailSent, auth: { role: "teacher", name: tFullName.trim(), code: r.code, telegram: "" } });
      }, 5000);
    },
    onError: (e) => setErr(e instanceof Error ? e.message : "تعذّر إنشاء حساب المعلم"),
  });
  const sendTeacherOtp = () => {
    const clean = normalizeEmail(tEmail);
    if (!EMAIL_RE.test(clean)) { setErr("البريد اللي كتبته لسه مش مكتمل — اكتبه بالشكل ده: yourname@gmail.com (أو اسم الجيميل بس وهنكمل @gmail.com تلقائيًا)"); return; }
    if (clean !== tEmail) setTEmail(clean);
    setErr("");
    tSendOtpMut.mutate();
  };
  const copyTeacherLink = async () => {
    if (await copyText(TEACHER_BOT_LINK)) {
      setTLinkCopied(true);
      window.setTimeout(() => setTLinkCopied(false), 2500);
    } else {
      setErr("تعذّر النسخ تلقائيًا — حدّد رابط ربط المعلم الظاهر وانسخه يدويًا");
    }
  };
  const copyTeacherCode = async () => {
    if (await copyText(tIssued)) {
      setTCopied(true);
      window.setTimeout(() => setTCopied(false), 2500);
    } else {
      setErr("تعذّر النسخ تلقائيًا — حدّد الكود وانسخه يدويًا");
    }
  };

  const doQuickLogin = () => {
    if (quickName.trim().length < 2) { setErr("اكتب اسم الطالب كما سجّلته أول مرة"); return; }
    if (quickCode.trim().length < 4) { setErr("اكتب كود الطالب كاملًا (4 أرقام زي ما وصلك بعد موافقة ولي أمرك)"); return; }
    setErr("");
    quickLogin.mutate();
  };

  const sendOtpMut = useMutation({
    mutationFn: async () => await api.sendEmailOtp({ email: normalizeEmail(email), role: "student", name: name.trim() }),
    onSuccess: (r) => { setOtpDemo(r); setErr(""); setOtpNotice(""); setStep(2); },
    onError: (e) => {
      const m = e instanceof Error ? e.message : "تعذّر إرسال الرمز";
      setErr(m);
      setOtpNotice(m);
      revealOtpNotice();
    },
  });
  const verifyOtpMut = useMutation({
    mutationFn: async () => await api.verifyEmailOtp({ email: normalizeEmail(email), code: normalizeOtpInput(otpInput) }),
    onSuccess: () => { setErr(""); setStep(3); },
    onError: (e) => setErr(e instanceof Error ? e.message : "رمز غير صحيح"),
  });
  const doVerifyOtp = () => {
    if (normalizeOtpInput(otpInput).length !== 6) { setErr("اكتب رمز التحقق كامل — 6 أرقام بالظبط زي ما وصلك على بريدك"); return; }
    setErr("");
    verifyOtpMut.mutate();
  };
  // Scroll the inline step-1 notice into the middle of the screen once
  // it has rendered, so the reaction to a button press is impossible to
  // miss even on a small phone.
  const revealOtpNotice = () => {
    window.setTimeout(() => {
      document.getElementById("en-otp-notice")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  };

  const sendOtp = () => {
    // Forgiving check: normalize first (Gmail name only, «name@gmail»,
    // Arabic-keyboard digits/marks) — a correct Gmail is never rejected
    // for a typing-form reason; the field is rewritten to the completed
    // address so the student sees exactly where the code will be sent.
    const clean = normalizeEmail(email);
    if (!EMAIL_RE.test(clean)) {
      const m = "البريد اللي كتبته لسه مش مكتمل — اكتبه بالشكل ده: yourname@gmail.com (أو اكتب اسم الجيميل بس وهنضيف @gmail.com تلقائيًا)";
      setErr(m);
      setOtpNotice(m);
      revealOtpNotice();
      document.getElementById("en-email")?.focus();
      return;
    }
    if (clean !== email) setEmail(clean);
    setErr("");
    setOtpNotice("");
    sendOtpMut.mutate();
  };

  // No opaque backdrop here (Mai, 2026-12-12): the platform-wide
  // animated background (body aurora/grid + BgShapes3D) glows behind
  // the entry text exactly like every other interface.
  return (
    <div dir="rtl" className="relative w-full max-w-full overflow-x-clip">
      {/* Luxury entry backdrop: a living geometric network — gold and
          sky nodes tied by thin lines over the platform palette's
          deep gradient (--bg-1 → --bg-3; charcoal/petrol/mauve blend) —
          plus two soft, quiet glows (gold top, accent bottom, both
          themed via --glow-1/--glow-2) that give depth without
          straining the eye.
          Pointer-events none so the form stays fully interactive. */}
      <NetworkBg className="pointer-events-none absolute inset-0 h-full w-full opacity-90" />
      <div aria-hidden className="pointer-events-none absolute inset-0"
        style={{ background: "radial-gradient(760px 430px at 82% 0%, var(--glow-1), transparent 60%), radial-gradient(900px 560px at 6% 100%, var(--glow-2), transparent 55%), radial-gradient(620px 380px at 50% 42%, var(--glow-3), transparent 65%)" }} />
      {/* Project-themed backdrop layers: faint binary-digit rain
          columns at the edges and floating code symbols drifting
          over the network — behind all content, never interactive. */}
      <BinaryRain />
      <FloatingGlyphs />

      <div className="relative z-10 mx-auto grid w-full max-w-6xl items-start gap-8 px-4 pb-16 pt-6 sm:px-8 lg:grid-cols-2 lg:gap-14 lg:pt-12">

        {/* Visual half — the reference video's hero layout: a dark
            code-editor card and floating feature pills around the
            hero centerpiece, a video-lesson card under it, the big
            headline (ICT in gold), the checkmark pills, and the
            topics ticker along the bottom. The centerpiece is the
            ROBOT from the old interface, back by Mai's request
            (2026-12-08) — a friendly hovering robot mascot in the
            platform's emerald/gold/sky palette. */}
        <section aria-label="عرض المنصة" className="stagger order-2 flex min-w-0 flex-col px-1 py-2 lg:py-4">
          <div className="flex items-start justify-between gap-3">
            {/* Live code window: types HTML / JavaScript / number
                systems / CSS by itself, in a light 3D tilt that
                follows the mouse. */}
            <Tilt max={6} className="w-[54%] shrink-0 sm:w-72">
              <LiveCodeWindow />
            </Tilt>
            {/* Floating feature pills (start side) */}
            <div className="flex min-w-0 flex-col items-end gap-2.5 pt-2" aria-hidden>
              <span className="pill-v inline-flex">💡 شرح مبسّط ومتدرّج من الكتاب المدرسي</span>
              <span className="pill-v inline-flex">✦ أسئلة وتدريبات تفاعلية بعد كل محاضرة</span>
            </div>
          </div>

          {/* Robot mascot with side pills — the old interface's robot,
              restored: it hovers gently over a soft sky glow, its arm
              extended pointing toward the registration panel beside
              it, with the two feature pills flanking it on wide
              screens. */}
          <div className="relative mt-1 flex items-center justify-center py-4">
            <span className="pill-v absolute start-0 hidden" aria-hidden>💻 معامل تطبيقية وتدريب عملي على الأكواد</span>
            <div aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-56 w-56 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ background: "radial-gradient(circle, rgba(52,211,153,0.16) 0%, rgba(245,158,11,0.06) 55%, transparent 72%)" }} />
            <div className="robot-guide relative">
              {/* Speech bubble over the robot (Mai's addition): a
                  short hint that appears with the pointing gesture
                  and fades/repeats with it (.robot-bubble, 7.2s =
                  three pointing cycles). It floats above the
                  robot's head only — pointer-events none, never over
                  the role cards or any button. */}
              <div aria-hidden className="robot-bubble rounded-2xl border border-[rgba(245,158,11,0.55)] bg-[var(--glass-lo)] px-3.5 py-1.5 text-[13px] font-black text-[var(--text)] shadow-[0_10px_24px_rgba(3,8,20,0.4)]">
                سجّل من هنا
                <span aria-hidden className="absolute -bottom-[5px] left-1/2 h-2.5 w-2.5 -translate-x-1/2 rotate-45 border-b border-r border-[rgba(245,158,11,0.55)] bg-[var(--glass-lo)]" />
              </div>
              <RobotHero className="h-48 w-48 sm:h-56 sm:w-56" />
            </div>
            <span className="pill-v absolute end-0 hidden" aria-hidden>🛡️ متابعة دقيقة للحضور والتقدّم والأخطاء</span>
          </div>

          {/* Headline + line + checkmark pills. The platform name is
              no longer repeated here (Mai, 2026-12-19): it is
              lettered inside the logo on the entry panel, so the
              headline carries only the tagline. */}
          <h1 className="hero-title font-display mt-9 text-center text-3xl font-black leading-snug sm:text-4xl">
            رفيقك في رحلة تعلّم <span className="text-[var(--gold)]">البرمجة</span> والذكاء الاصطناعي
          </h1>
          <p className="mx-auto mt-3 max-w-md text-center text-[15px] leading-relaxed text-[var(--dim)]">
            شرح مبسّط من كتابك المدرسي، تدريب تفاعلي، ومراجعة ذكية لأخطائك — كل ده في مكان واحد ومصمّم على مستواك.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <span className="check-pill">✓ شرح من الكتاب فقط</span>
            <span className="check-pill">✓ مراجعة تكتيكية للأخطاء</span>
            <span className="check-pill">✓ رسائل Telegram لولي الأمر والمعلم المشرف</span>
          </div>

          {/* Topics ticker along the bottom */}
          <div className="mt-10 w-full overflow-hidden border-t border-white/10 pt-4" dir="ltr" aria-hidden>
            <div className="ticker-track flex w-max gap-8 whitespace-nowrap px-2 text-[13px] font-bold text-[var(--dim)]">
              {[...TOPICS, ...TOPICS].map((t, i) => (
                <span key={i} className="flex items-center gap-8"><span>{t}</span><span className="text-[var(--gold)]">•</span></span>
              ))}
            </div>
          </div>
        </section>

        {/* Login half — ONE dark panel in the reference video's style:
            the whole entry flow (roles → grade → track → Gmail OTP →
            parent approval) lives inside this single panel. Flow order
            and all wiring are unchanged — visual treatment only. */}
        {/* No mouse-tilt on the login panel (Mai, 2026-12-13): the
            panel rotating under the pointer could move a role
            button between press and release and eat the click, so
            the panel now sits perfectly still and every tap lands. */}
        <div className="order-1 w-full min-w-0">
        <section id="entry-card" aria-label="تسجيل الدخول وإنشاء الحساب" className="panel-v w-full scroll-mt-24 rounded-[24px] p-5 sm:p-8">
          {/* Platform logo at the top of the entry panel (Mai,
              2026-12-19 — «اعمل للمنصة لوجو وتبقه عليها»): the
              royal cream/gold emblem, large and centered above
              «أهلاً بيك» and the role cards, replacing the old
              name plaque — «أكاديمية ICT» is lettered inside the
              logo, so the name appears once, in the logo itself. */}
          <div className="mb-6 flex flex-col items-center text-center">
            <PlatformLogo className="h-36 w-36 sm:h-44 sm:w-44" />
            <p className="mt-3 text-[13px] font-extrabold text-[var(--dim)]">منصة ICT للمرحلة الثانوية</p>
          </div>
          <div className="mb-6 border-t border-[var(--border)]" aria-hidden />
          {screen === "roles" ? (
            <div key="roles" className="slide-in stagger" role="group" aria-label="اختيار الدور">
              <h2 className="font-display text-2xl font-black">أهلاً بيك 👋</h2>
              <p className="mb-6 mt-2 text-[13px] leading-relaxed text-[var(--dim)]">اختار دورك في المنصة — وهنودّيك للمكان الصح على طول.</p>
              {/* Role cards: one consistent size and height for all
                  three (flex column + h-full pick-cards in a stretched
                  grid), roomier padding, and the pick-card hover lift. */}
              <div className="grid grid-cols-2 items-stretch gap-3 sm:grid-cols-4 sm:gap-4">
                <button type="button" onClick={() => pick("student", () => { setScreen("student"); setErr(""); })} className="pick-card flex flex-col items-center px-3 py-5 text-center" aria-label="الدخول كطالب">
                  {picked === "student" && <span className="pick-check" aria-hidden>✓</span>}
                  <span className="pick-ic" style={{ background: "linear-gradient(150deg,#4fc3f7,#3a3f9e)", color: "#fff" }} aria-hidden>🎓</span>
                  <span className="mt-3.5 block text-base font-black">طالب</span>
                  <span className="mt-auto block pt-3 text-[11px] font-extrabold text-[var(--gold)]">اضغط للاختيار</span>
                </button>
                <button type="button" onClick={() => pick("teacher", () => { setScreen("teacher"); setErr(""); })} className="pick-card flex flex-col items-center px-3 py-5 text-center" aria-label="الدخول كمعلم مشرف">
                  {picked === "teacher" && <span className="pick-check" aria-hidden>✓</span>}
                  <span className="pick-ic" style={{ background: "linear-gradient(150deg,#4fc3f7,#3a3f9e)", color: "#fff" }} aria-hidden>👨‍🏫</span>
                  <span className="mt-3.5 block text-base font-black">معلم مشرف</span>
                  <span className="mt-auto block pt-3 text-[11px] font-extrabold text-[var(--gold)]">اضغط للاختيار</span>
                </button>
                <button type="button" onClick={() => pick("content", () => { setScreen("content"); setErr(""); })} className="pick-card flex flex-col items-center px-3 py-5 text-center" aria-label="الدخول إلى واجهة محتوى المعلم">
                  {picked === "content" && <span className="pick-check" aria-hidden>✓</span>}
                  <span className="pick-ic" style={{ background: "linear-gradient(150deg,#4fc3f7,#3a3f9e)", color: "#fff" }} aria-hidden>📚</span>
                  <span className="mt-3.5 block text-base font-black">محتوى المعلم</span>
                  <span className="mt-auto block pt-3 text-[11px] font-extrabold text-[var(--gold)]">اضغط للاختيار</span>
                </button>
                <button type="button" onClick={() => pick("parent", () => { setScreen("parent"); setErr(""); })} className="pick-card flex flex-col items-center px-3 py-5 text-center" aria-label="الدخول كولي أمر">
                  {picked === "parent" && <span className="pick-check" aria-hidden>✓</span>}
                  <span className="pick-ic" style={{ background: "linear-gradient(150deg,#4fc3f7,#3a3f9e)", color: "#fff" }} aria-hidden>👨‍👩‍👦</span>
                  <span className="mt-3.5 block text-base font-black">ولي أمر</span>
                  <span className="mt-auto block pt-3 text-[11px] font-extrabold text-[var(--gold)]">اضغط للاختيار</span>
                </button>
              </div>
            </div>
          ) : screen === "teacher" ? (
            <div key="teacher" className="slide-in stagger">
              <button onClick={() => goRoles("teacher")} className="mb-5 text-sm font-bold text-[var(--dim)] underline-offset-4 transition hover:text-[var(--text)] hover:underline">
                → تغيير الدور
              </button>
              {teacherExists && (
                <p className="mb-8 rounded-2xl border border-[rgba(245,158,11,0.55)] bg-[rgba(245,158,11,0.08)] px-4 py-3.5 text-center text-sm font-extrabold leading-relaxed text-[var(--gold)]" role="status">
                  🔒 تم تسجيل المعلم المشرف بالفعل — الدخول بالكود فقط، وتسجيل معلم جديد مغلق نهائيًا.
                </p>
              )}
              {!teacherExists && (
              <div className="mb-8 grid grid-cols-1 gap-2 rounded-[20px] border border-[rgba(245,158,11,0.4)] bg-black/30 p-2 sm:grid-cols-2" role="tablist" aria-label="طريقة دخول المعلم المشرف">
                <button role="tab" aria-selected={tTab === "quick"} onClick={() => { setTTab("quick"); setErr(""); }}
                  className={`rounded-2xl px-4 py-3.5 text-sm font-extrabold transition ${tTab === "quick" ? "btn-gold" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
                  ⚡ دخول المعلم المشرف بالكود
                  <span className={`mt-0.5 block text-[11px] font-bold ${tTab === "quick" ? "text-[#4a3803]" : "text-[var(--dim)]"}`}>للمعلم المسجل — باسمك وكودك فقط</span>
                </button>
                <button role="tab" aria-selected={tTab === "new"} onClick={() => { setTTab("new"); setErr(""); }}
                  className={`rounded-2xl px-4 py-3.5 text-sm font-extrabold transition ${tTab === "new" ? "btn-gold" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
                  ✨ تسجيل معلم جديد
                  <span className={`mt-0.5 block text-[11px] font-bold ${tTab === "new" ? "text-[#4a3803]" : "text-[var(--dim)]"}`}>لأول مرة فقط — لتستلم كود المعلم</span>
                </button>
              </div>
              )}

              {tTab === "quick" && (
                <div role="tabpanel" aria-label="دخول المعلم المشرف بالكود" className="stagger">
                  <h2 className="font-display text-2xl font-black">أهلاً بعودتك أستاذنا 👨‍🏫</h2>
                  <p className="mb-8 mt-2 text-sm leading-relaxed text-[var(--dim)]">ادخل باسمك وكود المعلم بس — من غير إيميل ولا رمز جديد.</p>
                  <label htmlFor="en-tname" className="mb-2 block text-sm font-bold">اسم المعلم</label>
                  <input id="en-tname" {...FIELDS.loginTeacherByCode.name} value={tName} onChange={(e) => setTName(e.target.value)}
                    placeholder="الاسم كما سجّلته أول مرة"
                    className="mb-5 w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3.5 text-sm outline-none transition focus:border-[rgba(245,158,11,0.8)] focus:shadow-[0_0_0_3px_rgba(245,158,11,0.2),0_0_18px_rgba(245,158,11,0.3)]" />
                  <label htmlFor="en-tcode" className="mb-2 block text-sm font-bold">كود المعلم</label>
                  <DigitBoxes id="en-tcode" length={4} value={tCode} onChange={setTCode} ariaLabel="كود المعلم" className="mb-6" onEnter={doTeacherLogin} />
                  <button onClick={doTeacherLogin} disabled={tLogin.isPending} className="btn-gold w-full rounded-2xl px-5 py-4 text-lg disabled:opacity-60">
                    {tLogin.isPending ? "جارٍ التحقق من الكود…" : "👨‍🏫 دخول لوحة المعلم المشرف"}
                  </button>
                  {!teacherExists && (
                    <p className="mt-6 text-center text-sm text-[var(--dim)]">
                      أول مرة هنا؟{" "}
                      <button onClick={() => { setTTab("new"); setErr(""); }} className="font-bold text-[var(--gold)] underline-offset-4 hover:underline">سجّل كمعلم جديد واستلم كودك</button>
                    </p>
                  )}
                </div>
              )}

              {!teacherExists && tTab === "new" && tStep === 1 && (
                <div aria-label="تسجيل معلم جديد — البريد" className="stagger">
                  <h2 className="font-display text-2xl font-black">تسجيل معلم جديد 👨‍🏫</h2>
                  <p className="mb-8 mt-2 text-sm leading-relaxed text-[var(--dim)]">مرة واحدة بس: أكّد بريدك برمز تحقق يصلك عبر Gmail، وبعدها هنولّد لك كود معلم فريد من 4 أرقام ونبعته لبريدك كمان — تدخل بيه مباشرة كل مرة، وبعده بيُقفل تسجيل المعلمين نهائيًا.</p>
                  <label htmlFor="en-temail" className="mb-2 block text-sm font-bold">البريد الإلكتروني</label>
                  <input id="en-temail" {...FIELDS.sendEmailOtp.email} type="email" dir="ltr" value={tEmail} onChange={(e) => setTEmail(e.target.value)}
                    onBlur={() => { const c = normalizeEmail(tEmail); if (c !== tEmail) setTEmail(c); }}
                    placeholder="yourname@gmail.com"
                    className="mb-5 w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3.5 text-start text-sm outline-none transition focus:border-[rgba(245,158,11,0.8)] focus:shadow-[0_0_0_3px_rgba(245,158,11,0.2),0_0_18px_rgba(245,158,11,0.3)]" />
                  {tEmail.trim() !== "" && emailValid(tEmail) && normalizeEmail(tEmail) !== tEmail.trim() && (
                    <p className="-mt-3 mb-5 text-xs font-bold leading-relaxed text-[var(--green)]" role="status">
                      ✔ هنبعت رمز التحقق على البريد بالشكل الكامل: <b dir="ltr">{normalizeEmail(tEmail)}</b>
                    </p>
                  )}
                  <button onClick={sendTeacherOtp} disabled={tSendOtpMut.isPending} className="btn-gold w-full rounded-2xl px-5 py-3.5 text-base disabled:opacity-60">
                    {tSendOtpMut.isPending ? "جارٍ إرسال الرمز إلى بريدك…" : "إرسال رمز التحقق"}
                  </button>
                </div>
              )}

              {!teacherExists && tTab === "new" && tStep === 2 && (
                <div aria-label="تسجيل معلم جديد — رمز التحقق" className="stagger">
                  <h2 className="font-display mb-1 text-2xl font-black">رمز التحقق ✉️</h2>
                  {tOtpDemo?.sent && !tOtpDemo.demo ? (
                    <div className="mb-6">
                      <p className="text-sm leading-relaxed text-[var(--dim)]">طلبنا من Gmail إرسال رمز تحقق من 6 أرقام إلى البريد ده بالظبط:</p>
                      <p className="font-mono-num mt-2 rounded-xl border border-[rgba(16,185,129,0.45)] bg-[rgba(16,185,129,0.08)] px-3 py-2.5 text-center text-base font-black tracking-wide text-[var(--green)]" dir="ltr">{tEmail}</p>
                      <p className="mt-3 rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-bold leading-relaxed text-[var(--amber)]">
                        ⚠️ وصول الرمز هو الإثبات العملي إن البريد حقيقي وموجود — لو البريد مكتوب غلط أو مش موجود، مش هيوصل أي رمز ومش هتقدر تكمل. لو موصلش، راجع حروف البريد وغيّره من «تغيير البريد الإلكتروني» تحت واطلب رمز جديد.
                      </p>
                      <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">افتح بريدك واكتبه هنا — وصلاحيته 10 دقائق.</p>
                    </div>
                  ) : (
                    <div className="mb-6">
                      <p className="text-sm leading-relaxed text-[var(--dim)]">أُرسل رمز تحقق من 6 أرقام إلى بريدك <b className="text-[var(--text)]">{tEmail}</b> عبر Gmail.</p>
                      <p className="mt-3 rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-bold leading-relaxed text-[var(--amber)]">
                        🔒 رمز التحقق لا يظهر على هذه الشاشة أبدًا — في أي وضع — لحماية حسابك؛ مكانه الوحيد هو بريدك الإلكتروني. افتح بريدك واكتبه هنا، وصلاحيته 10 دقائق.
                      </p>
                    </div>
                  )}
                  <label htmlFor="en-totp" className="mb-2 block text-sm font-bold">اكتب الرمز هنا</label>
                  <DigitBoxes id="en-totp" length={6} value={tOtpInput} onChange={setTOtpInput} ariaLabel="رمز التحقق" autoFocus onEnter={doVerifyTeacherOtp} />
                  <button onClick={doVerifyTeacherOtp}
                    disabled={tVerifyOtpMut.isPending} className="btn-gold mt-4 w-full rounded-full px-6 py-3 text-sm disabled:opacity-60">
                    {tVerifyOtpMut.isPending ? "بيتحقق…" : "تأكيد الرمز ✓"}
                  </button>
                  <button onClick={() => setTStep(1)} className="mt-4 text-xs font-semibold text-[var(--dim)] underline">تغيير البريد الإلكتروني</button>
                </div>
              )}

              {!teacherExists && tTab === "new" && tStep === 3 && !tIssued && (
                <div aria-label="تسجيل معلم جديد — الاسم" className="stagger">
                  <h2 className="font-display mb-1 text-2xl font-black">اسمك يا أستاذنا ✍️</h2>
                  <p className="mb-6 text-sm leading-relaxed text-[var(--dim)]">اكتب اسمك الكامل — هيتسجّل مع كود المعلم، ودخولك بعد كده بالاسم والكود بس.</p>
                  <label htmlFor="en-tfull" className="mb-2 block text-sm font-bold">الاسم الكامل</label>
                  <input id="en-tfull" {...FIELDS.registerTeacher.name} value={tFullName} onChange={(e) => setTFullName(e.target.value)} placeholder="الاسم الثلاثي"
                    className="mb-6 w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3.5 text-sm outline-none transition focus:border-[rgba(245,158,11,0.8)] focus:shadow-[0_0_0_3px_rgba(245,158,11,0.2),0_0_18px_rgba(245,158,11,0.3)]" />
                  <button onClick={() => { if (tFullName.trim().length < 2) { setErr("اكتب اسمك الكامل"); return; } setErr(""); tRegister.mutate(); }}
                    disabled={tRegister.isPending} className="btn-gold w-full rounded-2xl px-5 py-3.5 text-base disabled:opacity-60">
                    {tRegister.isPending ? "بنولّد كود المعلم…" : "توليد كود المعلم 🎓"}
                  </button>
                </div>
              )}

              {!teacherExists && tTab === "new" && tStep === 3 && tIssued && (
                <div className="relative text-center" aria-label="تم إصدار كود المعلم">
                  <span aria-hidden className="celebrate-dot" style={{ insetInlineStart: "12%", top: "6px" }}>✦</span>
                  <span aria-hidden className="celebrate-dot" style={{ insetInlineEnd: "14%", top: "2px", animationDelay: "0.7s" }}>✦</span>
                  <p className="floaty text-5xl" aria-hidden>🎉</p>
                  <h2 className="font-display mb-1 mt-3 text-2xl font-black">أهلاً بيك يا {tFullName.split(" ")[0] || "أستاذنا"}!</h2>
                  <p className="text-sm leading-relaxed text-[var(--dim)]">ده <b className="text-[var(--gold)]">كود المعلم</b> بتاعك (4 أرقام) — ظاهر هنا على المنصة دلوقتي، واحفظه كويس: دخولك بعد كده بيه هو والاسم بس.{tIssuedEmail ? " وبعتناه كمان على بريدك الإلكتروني (Gmail) في نفس اللحظة عشان يفضل محفوظ عندك." : ""} ومن دلوقتي تسجيل معلم جديد اتقفل نهائيًا.</p>
                  <div className="code-celebrate mx-auto my-5 w-fit max-w-full rounded-[20px] px-6 py-4 sm:px-8">
                    <p className="font-mono-num text-3xl font-black tracking-widest text-[var(--gold)] sm:text-4xl" dir="ltr">{tIssued}</p>
                    <p className="mt-1 text-[11px] font-bold text-[var(--dim)]">كود المعلم الفريد · لوحة المعلم المشرف تفتح على الصفين معاً</p>
                  </div>
                  <button onClick={copyTeacherCode} className="mb-3 w-full rounded-full border border-[rgba(245,158,11,0.6)] bg-[rgba(245,158,11,0.12)] px-5 py-3 text-sm font-extrabold text-[var(--gold)] transition hover:bg-[rgba(245,158,11,0.2)]">
                    {tCopied ? "✓ تم نسخ الكود — احتفظ بيه في مكان آمن" : "📋 نسخ الكود"}
                  </button>
                  <a href={TEACHER_BOT_LINK} target="_blank" rel="noreferrer" className="mb-3 block w-full rounded-full bg-[#229ed9] px-5 py-3 text-center text-sm font-extrabold text-white transition hover:brightness-110">
                    🔗 ربط تليجرام المعلم لاستقبال رسائل أولياء الأمور
                  </a>
                  <button onClick={copyTeacherLink} className="mb-3 w-full rounded-full border border-[rgba(34,158,217,0.65)] bg-[rgba(34,158,217,0.12)] px-5 py-3 text-sm font-extrabold text-[#7dd3fc] transition hover:bg-[rgba(34,158,217,0.22)]">
                    {tLinkCopied ? "✓ تم نسخ رابط ربط المعلم" : "📋 نسخ رابط ربط المعلم"}
                  </button>
                  <p className="font-mono-num mb-3 break-all text-center text-xs font-bold text-[var(--dim)]" dir="ltr">{TEACHER_BOT_LINK}</p>
                  <p className="mb-3 text-xs leading-relaxed text-[var(--dim)]">الزر بيفتح البوت برابط المعلم المميز — من غير أي كود في الرابط: افتح البوت، اضغط Start، البوت هيسألك عن الكود، ابعت كودك الرباعي كرسالة عادية، والبوت هيأكد الربط. ومش محتاج تعمل أي تحقق من الربط بنفسك — المنصة بتتحقق لوحدها، وأول ما الربط يتم رسالة «✅ تم الربط» هتظهر في لوحتك من نفسها ومربع الربط هيختفي ومش هيظهر تاني لما تفتح واجهتك.</p>
                  <p className="mb-3 text-sm font-extrabold text-[var(--gold)]" role="status">⏳ جارٍ فتح لوحة المعلم المشرف تلقائيًا خلال ثوانٍ…</p>
                  <button onClick={() => { cancelTeacherAutoEnter(); prefetchBootstrap({ role: "teacher", name: tFullName.trim(), code: tIssued, telegram: "" }); onEnter({ role: "teacher", track: "arabic", welcomeCode: tIssued, welcomeEmailSent: tIssuedEmail, auth: { role: "teacher", name: tFullName.trim(), code: tIssued, telegram: "" } }); }} className="btn-gold w-full rounded-2xl px-5 py-3.5 text-base">دخول لوحة المعلم المشرف الآن ←</button>
                </div>
              )}
            </div>
          ) : screen === "content" ? (
            <div key="content" className="slide-in stagger">
              <button onClick={() => goRoles("content")} className="mb-5 text-sm font-bold text-[var(--dim)] underline-offset-4 transition hover:text-[var(--text)] hover:underline">
                → تغيير الدور
              </button>
              <h2 className="font-display text-2xl font-black">محتوى المعلم 📚</h2>
              <p className="mb-6 mt-2 text-sm leading-relaxed text-[var(--dim)]">محتوى شرح المعلم الخاص مفتوح لطلاب منصتنا المسجلين بس — الطالب يدخل باسمه وكوده معاً زي دخوله العادي، والمعلم يدخل من هنا عشان يرفع محتواه.</p>
              <div className="mb-8 grid grid-cols-1 gap-2 rounded-[20px] border border-white/10 bg-black/30 p-2 sm:grid-cols-2" role="tablist" aria-label="دخول محتوى المعلم">
                <button role="tab" aria-selected={contentTab === "student"} onClick={() => { setContentTab("student"); setErr(""); }}
                  className={`rounded-2xl px-4 py-3.5 text-sm font-extrabold transition ${contentTab === "student" ? "btn-gold" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
                  🎓 أنا طالب مسجل
                  <span className={`mt-0.5 block text-[11px] font-bold ${contentTab === "student" ? "text-[#4a3803]" : "text-[var(--dim)]"}`}>ادخل باسمك وكودك معاً وشوف محتوى المعلم</span>
                </button>
                <button role="tab" aria-selected={contentTab === "teacher"} onClick={() => { setContentTab("teacher"); setErr(""); }}
                  className={`rounded-2xl px-4 py-3.5 text-sm font-extrabold transition ${contentTab === "teacher" ? "btn-gold" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
                  👨‍🏫 أنا المعلم
                  <span className={`mt-0.5 block text-[11px] font-bold ${contentTab === "teacher" ? "text-[#4a3803]" : "text-[var(--dim)]"}`}>ارفع محتوى شرحك الخاص — باسمك وكود المعلم</span>
                </button>
              </div>
              {contentTab === "student" ? (
                <div role="tabpanel" aria-label="دخول الطالب المسجل إلى محتوى المعلم" className="stagger">
                  <label htmlFor="en-scname" className="mb-2 block text-sm font-bold">اسم الطالب</label>
                  <input id="en-scname" {...FIELDS.loginByCode.name} value={scName} onChange={(e) => setScName(e.target.value)}
                    placeholder="الاسم كما سجّلته أول مرة على المنصة"
                    className="mb-5 w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3.5 text-sm outline-none transition focus:border-[rgba(245,158,11,0.8)] focus:shadow-[0_0_0_3px_rgba(245,158,11,0.2),0_0_18px_rgba(245,158,11,0.3)]" />
                  <label htmlFor="en-sccode" className="mb-2 block text-sm font-bold">كود الطالب</label>
                  <DigitBoxes id="en-sccode" length={4} value={scCode} onChange={setScCode} ariaLabel="كود الطالب" className="mb-6" onEnter={doStudentContentLogin} />
                  <button onClick={doStudentContentLogin} disabled={scLogin.isPending} className="btn-gold w-full rounded-2xl px-5 py-4 text-lg disabled:opacity-60">
                    {scLogin.isPending ? "جارٍ التحقق من الاسم والكود…" : "📚 دخول محتوى المعلم"}
                  </button>
                  <p className="mt-5 text-center text-xs leading-relaxed text-[var(--dim)]">الدخول لطلاب منصتنا المسجلين بس — باسمك وكودك معاً، من غير أي ربط زيادة.</p>
                </div>
              ) : (
                <div role="tabpanel" aria-label="دخول المعلم لرفع محتواه" className="stagger">
                  <label htmlFor="en-cname" className="mb-2 block text-sm font-bold">اسم المعلم</label>
                  <input id="en-cname" {...FIELDS.loginTeacherByCode.name} value={tName} onChange={(e) => setTName(e.target.value)}
                    placeholder="الاسم كما سجّلته أول مرة"
                    className="mb-5 w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3.5 text-sm outline-none transition focus:border-[rgba(245,158,11,0.8)] focus:shadow-[0_0_0_3px_rgba(245,158,11,0.2),0_0_18px_rgba(245,158,11,0.3)]" />
                  <label htmlFor="en-ccode" className="mb-2 block text-sm font-bold">كود المعلم</label>
                  <DigitBoxes id="en-ccode" length={4} value={tCode} onChange={setTCode} ariaLabel="كود المعلم" className="mb-6" onEnter={doContentLogin} />
                  <button onClick={doContentLogin} disabled={cLogin.isPending} className="btn-gold w-full rounded-2xl px-5 py-4 text-lg disabled:opacity-60">
                    {cLogin.isPending ? "جارٍ التحقق من الكود…" : "📚 دخول واجهة محتوى المعلم"}
                  </button>
                </div>
              )}
            </div>
          ) : screen === "parent" ? (
            <div key="parent" className="slide-in stagger">
              <button onClick={() => goRoles("parent")} className="mb-5 text-sm font-bold text-[var(--dim)] underline-offset-4 transition hover:text-[var(--text)] hover:underline">
                → تغيير الدور
              </button>
              <h2 className="font-display text-2xl font-black">متابعة ابنك 👨‍👩‍👦</h2>
              <p className="mb-8 mt-2 text-sm leading-relaxed text-[var(--dim)]">ادخل بكود ابنك ورقم تليجرامك المسجّل وقت تسجيله — وادخل على طول، <b className="text-[var(--text)]">من غير أي رمز تحقق</b>: هويتك وإذنك اتأكدوا مرة واحدة على تيليجرام وقت إنشاء حساب ابنك. ولوحتك هتفتح على ابنك هو فقط.</p>
              <label htmlFor="en-parcode" className="mb-2 block text-sm font-bold">كود الطالب</label>
              <DigitBoxes id="en-parcode" length={4} value={pCode} onChange={setPCode} ariaLabel="كود الطالب" className="mb-5" onEnter={doParentLogin} />
              <label htmlFor="en-partg" className="mb-2 block text-sm font-bold">رقم تليجرام ولي الأمر المسجّل</label>
              <input id="en-partg" {...FIELDS.loginParentDirect.telegram} dir="ltr" value={parentTg} onChange={(e) => setParentTg(e.target.value)} placeholder="01xxxxxxxxx أو @username" autoComplete="off"
                onKeyDown={(e) => { if (e.key === "Enter") doParentLogin(); }}
                className="font-mono-num mb-6 w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3.5 text-start text-sm outline-none transition focus:border-[rgba(245,158,11,0.8)] focus:shadow-[0_0_0_3px_rgba(245,158,11,0.2),0_0_18px_rgba(245,158,11,0.3)]" />
              <button onClick={doParentLogin} disabled={parentLogin.isPending} className="btn-gold w-full rounded-2xl px-5 py-4 text-lg disabled:opacity-60">
                {parentLogin.isPending ? "جارٍ التحقق من البيانات…" : "👨‍👩‍👦 دخول لوحة ولي الأمر"}
              </button>
              <p className="mt-5 text-center text-xs leading-relaxed text-[var(--dim)]">الكود والرقم لازم يطابقوا بعض بالظبط زي ما اتسجّلوا وقت إنشاء حساب ابنك — أي اختلاف بيترفض برسالة واحدة عامة لحماية حساب ابنك.</p>
            </div>
          ) : (
          <>
          <button onClick={() => goRoles("student")} className="mb-5 text-sm font-bold text-[var(--dim)] underline-offset-4 transition hover:text-[var(--text)] hover:underline">
            → تغيير الدور
          </button>

          {/* Two entry modes: quick code login (default) / first-time registration */}
          <div className="mb-8 grid grid-cols-1 gap-2 rounded-[20px] border border-white/10 bg-black/30 p-2 sm:grid-cols-2" role="tablist" aria-label="طريقة الدخول">
            <button role="tab" aria-selected={tab === "quick"} onClick={() => { setTab("quick"); setErr(""); }}
              className={`rounded-2xl px-4 py-3.5 text-sm font-extrabold transition ${tab === "quick" ? "btn-gold" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
              ⚡ دخول سريع بالكود
              <span className={`mt-0.5 block text-[11px] font-bold ${tab === "quick" ? "text-[#4a3803]" : "text-[var(--dim)]"}`}>للمسجلين مسبقاً — بكودك فقط</span>
            </button>
            <button role="tab" aria-selected={tab === "new"} onClick={() => { setTab("new"); setErr(""); }}
              className={`rounded-2xl px-4 py-3.5 text-sm font-extrabold transition ${tab === "new" ? "btn-gold" : "text-[var(--dim)] hover:text-[var(--text)]"}`}>
              ✨ تسجيل طالب أول مرة
              <span className={`mt-0.5 block text-[11px] font-bold ${tab === "new" ? "text-[#4a3803]" : "text-[var(--dim)]"}`}>لأول مرة فقط — لو لسه معندكش كود</span>
            </button>
          </div>

          {tab === "quick" && (
            <div key="tab-quick" className="slide-in stagger" role="tabpanel" aria-label="دخول سريع بالكود">
              <h2 className="font-display text-2xl font-black">أهلاً بعودتك 👋</h2>
              {/* One short line only under the heading — no long prose. */}
              <p className="mb-8 mt-2 text-sm leading-relaxed text-[var(--dim)]">ادخل باسمك وكودك بس — من غير إيميل ولا رمز جديد.</p>

              <label htmlFor="en-qname" className="mb-2 block text-sm font-bold">اسم الطالب</label>
              <input id="en-qname" {...FIELDS.loginByCode.name} value={quickName} onChange={(e) => setQuickName(e.target.value)}
                placeholder="مثال: أحمد"
                className="mb-5 w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3.5 text-sm outline-none transition focus:border-[rgba(245,158,11,0.8)] focus:shadow-[0_0_0_3px_rgba(245,158,11,0.2)]" />

              <label htmlFor="en-qcode" className="mb-2 block text-sm font-bold">كود الطالب</label>
              <DigitBoxes id="en-qcode" length={4} value={quickCode} onChange={setQuickCode} ariaLabel="كود الطالب" className="mb-6" onEnter={doQuickLogin} />

              <button onClick={doQuickLogin} disabled={quickLogin.isPending} className="btn-gold w-full rounded-2xl px-5 py-4 text-lg disabled:opacity-60">
                {quickLogin.isPending ? "جارٍ التحقق من الكود…" : "🚀 دخول مباشر للمنصة"}
              </button>

              <p className="mt-6 text-center text-sm text-[var(--dim)]">
                لسه معندكش كود؟{" "}
                <button onClick={() => { setTab("new"); setErr(""); }} className="font-bold text-[var(--gold)] underline-offset-4 hover:underline">سجّل حسابك أول مرة من هنا</button>
              </p>
            </div>
          )}

          {tab === "new" && !gradeChosen && (
            <div key="tab-grade" className="slide-in stagger" role="group" aria-label="اختيار السنة الدراسية">
              <h2 className="font-display text-2xl font-black">سنة أولى ولا تانية؟ 🎓</h2>
              <p className="mb-7 mt-2 text-sm leading-relaxed text-[var(--dim)]">اختار سنتك الدراسية الأول — وبعدها على طول نكمل تسجيلك.</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => pick("g1", () => { setGrade(1); setGradeChosen(true); setErr(""); })} className="pick-card px-5 py-6 text-start">
                  {picked === "g1" && <span className="pick-check" aria-hidden>✓</span>}
                  <span className="pick-ic font-mono-num" style={{ background: "linear-gradient(150deg,#4fc3f7,#3a3f9e)", color: "#fff" }} aria-hidden>1</span>
                  <span className="mt-3 block text-lg font-black">الصف الأول الثانوي</span>
                  <span className="mt-1 block text-xs font-bold leading-relaxed text-[var(--dim)]">عام دراسي كامل · <span className="text-[var(--green)]">13 وحدة</span> — ICT والبرمجة والذكاء الاصطناعي</span>
                  <span className="mt-2.5 block text-[11px] font-extrabold text-[var(--gold)]">اضغط للاختيار</span>
                </button>
                <button type="button" onClick={() => pick("g2", () => { setGrade(2); setGradeChosen(true); setErr(""); })} className="pick-card px-5 py-6 text-start">
                  {picked === "g2" && <span className="pick-check" aria-hidden>✓</span>}
                  <span className="pick-ic font-mono-num" style={{ background: "linear-gradient(150deg,#4fc3f7,#3a3f9e)", color: "#fff" }} aria-hidden>2</span>
                  <span className="mt-3 block text-lg font-black">الصف الثاني الثانوي</span>
                  <span className="mt-1 block text-xs font-bold leading-relaxed text-[var(--dim)]">نظام البكالوريا · <span className="text-[var(--green)]">7 وحدات</span></span>
                  <span className="mt-2.5 block text-[11px] font-extrabold text-[var(--gold)]">اضغط للاختيار</span>
                </button>
              </div>
            </div>
          )}

          {tab === "new" && gradeChosen && !trackChosen && (
            <div key="tab-track" className="slide-in stagger" role="group" aria-label="اختيار الشعبة الدراسية">
              <h2 className="font-display text-2xl font-black">عربي ولا لغات؟ 🌍</h2>
              <p className="mb-7 mt-2 text-sm leading-relaxed text-[var(--dim)]">المنصة فيها بكالوريا عربي وبكالوريا لغات — اختار شعبتك، وهتتسجّل مع كودك وتتفتح لك على طول كل مرة.</p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => pick("arabic", () => { setTrack("arabic"); setTrackChosen(true); setErr(""); })} className="pick-card px-5 py-6 text-start">
                  {picked === "arabic" && <span className="pick-check" aria-hidden>✓</span>}
                  <span className="pick-ic" style={{ background: "linear-gradient(150deg,#4fc3f7,#3a3f9e)", color: "#fff" }} aria-hidden>📖</span>
                  <span className="mt-3 block text-lg font-black">بكالوريا عربي</span>
                  <span className="mt-1 block text-xs font-bold leading-relaxed text-[var(--dim)]">واجهة وشرح بالعربي — نفس كتاب المدرسة</span>
                  <span className="mt-2.5 block text-[11px] font-extrabold text-[var(--gold)]">اضغط للاختيار</span>
                </button>
                <button type="button" onClick={() => pick("languages", () => { setTrack("languages"); setTrackChosen(true); setErr(""); })} className="pick-card px-5 py-6 text-start">
                  {picked === "languages" && <span className="pick-check" aria-hidden>✓</span>}
                  <span className="pick-ic" style={{ background: "linear-gradient(150deg,#4fc3f7,#3a3f9e)", color: "#fff" }} aria-hidden>🌍</span>
                  <span className="mt-3 block text-lg font-black">بكالوريا لغات</span>
                  <span className="mt-1 block text-xs font-bold leading-relaxed text-[var(--dim)]">English interface (LTR) — English UI & titles</span>
                  <span className="mt-2.5 block text-[11px] font-extrabold text-[var(--gold)]">اضغط للاختيار</span>
                </button>
              </div>
              <button onClick={() => { setGradeChosen(false); setErr(""); }} className="mt-5 text-sm font-bold text-[var(--dim)] underline-offset-4 transition hover:text-[var(--text)] hover:underline">
                ↩ رجوع لاختيار السنة
              </button>
            </div>
          )}

          {tab === "new" && gradeChosen && trackChosen && (
          <div key="tab-new" className="slide-in">
          <button onClick={() => { setGradeChosen(false); setTrackChosen(false); setStep(1); setErr(""); }} className="mb-5 text-sm font-bold text-[var(--dim)] underline-offset-4 transition hover:text-[var(--text)] hover:underline">
            ↩ تغيير السنة أو الشعبة ({grade === 1 ? "أولى ثانوي" : "تانية ثانوي"} · {track === "arabic" ? "بكالوريا عربي" : "بكالوريا لغات"})
          </button>
          <div className="mb-9" role="list" aria-label="خطوات التسجيل">
            <div className="flex items-start">
              {STEP_LABELS.map((label, i) => {
                const s = i + 1;
                return (
                  <div key={label} className={`flex items-start ${s < 3 ? "flex-1" : ""}`} role="listitem">
                    <div className="flex flex-col items-center gap-1.5">
                      <span className={`font-mono-num flex h-9 w-9 items-center justify-center rounded-full text-sm font-black ${step >= s ? "btn-gold" : "border border-white/20 bg-black/25 text-[var(--dim)]"} ${step === s ? "step-pulse" : ""}`}>{step > s ? "✓" : s}</span>
                      <span className={`whitespace-nowrap text-xs font-bold ${step >= s ? "text-[var(--gold)]" : "text-[var(--dim)]"}`}>{label}</span>
                    </div>
                    {s < 3 && <span className={`mx-2 mt-4 h-0.5 min-w-4 flex-1 rounded ${step > s ? "bg-[var(--gold)]" : "bg-white/15"}`} aria-hidden />}
                  </div>
                );
              })}
            </div>
          </div>

          {step === 1 && (
            <div key="step-1" className="slide-in stagger">
              <h2 className="font-display text-2xl font-black">أنشئ حسابك لأول مرة ✨</h2>
              <p className="mb-8 mt-2 text-sm leading-relaxed text-[var(--dim)]">التسجيل ده مرة واحدة بس: أكّد بريدك برمز تحقق يصلك عبر Gmail، وعرّفنا بنفسك، وهنولّد لك كود طالب فريد تدخل بيه مباشرة في كل المرات الجاية — الرمز لا يظهر على هذه الشاشة أبدًا.</p>

              <label htmlFor="en-email" className="mb-2 block text-sm font-bold">البريد الإلكتروني</label>
              <input id="en-email" {...FIELDS.sendEmailOtp.email} type="email" dir="ltr" value={email} onChange={(e) => { setEmail(e.target.value); setOtpNotice(""); }}
                onBlur={() => { const c = normalizeEmail(email); if (c !== email) setEmail(c); }}
                placeholder="yourname@gmail.com"
                className="mb-5 w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3.5 text-start text-sm outline-none transition focus:border-[rgba(245,158,11,0.8)] focus:shadow-[0_0_0_3px_rgba(245,158,11,0.2)]" />
              {email.trim() !== "" && emailValid(email) && normalizeEmail(email) !== email.trim() && (
                <p className="-mt-3 mb-5 text-xs font-bold leading-relaxed text-[var(--green)]" role="status">
                  ✔ هنبعت رمز التحقق على البريد بالشكل الكامل: <b dir="ltr">{normalizeEmail(email)}</b>
                </p>
              )}

              <button onClick={sendOtp} disabled={sendOtpMut.isPending} className="btn-gold w-full rounded-2xl px-5 py-3.5 text-base disabled:opacity-60">
                {sendOtpMut.isPending ? "جارٍ إرسال الرمز إلى بريدك…" : "إرسال رمز التحقق"}
              </button>

              {/* Immediate in-place feedback for the step-1 send button:
                  a live "sending…" status while the bridge call runs,
                  and any failure directly under the button (the shared
                  error line at the card's bottom was out of sight, so
                  presses looked like nothing happened). */}
              {sendOtpMut.isPending && (
                <p id="en-otp-notice" className="mt-4 flex items-center justify-center gap-2 rounded-2xl border border-[rgba(245,158,11,0.45)] bg-[rgba(245,158,11,0.07)] px-4 py-3 text-center text-sm font-bold leading-relaxed" role="status">
                  <span className="animate-pulse" aria-hidden>⏳</span>
                  <span>جارٍ إرسال رمز التحقق إلى بريدك <b dir="ltr">{email.trim()}</b> عبر Gmail الآن… استنى ثواني، وهتتنقل لخطوة كتابة الرمز على طول أول ما الإرسال ينجح.</span>
                </p>
              )}
              {!sendOtpMut.isPending && otpNotice && (
                <p id="en-otp-notice" className="mt-4 rounded-2xl border border-[var(--red)] bg-[var(--red-soft)] px-4 py-3 text-center text-sm font-bold leading-relaxed" role="alert">{otpNotice}</p>
              )}
            </div>
          )}

          {step === 2 && (
            <div key="step-2" className="slide-in stagger">
              <h2 className="font-display mb-1 text-2xl font-black">رمز التحقق ✉️</h2>
              {otpDemo?.sent && !otpDemo.demo ? (
                <div className="mb-6">
                  <p className="text-sm leading-relaxed text-[var(--dim)]">طلبنا من Gmail إرسال رمز تحقق من 6 أرقام إلى البريد ده بالظبط:</p>
                  <p className="font-mono-num mt-2 rounded-xl border border-[rgba(16,185,129,0.45)] bg-[rgba(16,185,129,0.08)] px-3 py-2.5 text-center text-base font-black tracking-wide text-[var(--green)]" dir="ltr">{email}</p>
                  <p className="mt-3 rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-bold leading-relaxed text-[var(--amber)]">
                    ⚠️ وصول الرمز إلى بريدك هو الإثبات العملي إن البريد حقيقي وموجود — المنصة لا تقدر تتأكد من وجود أي بريد قبل الإرسال. لو البريد مكتوب غلط أو مش موجود أصلًا، مش هيوصل أي رمز ومش هتقدر تكمل التسجيل خالص. فلو عدّت دقيقة والرمز موصلش: راجع حروف البريد حرف حرف، ولو لقيت غلطة اضغط «تغيير البريد الإلكتروني» تحت، صحّحه، واطلب رمز جديد.
                  </p>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--dim)]">افتح بريدك واكتب الرمز هنا — الرمز لا يظهر على هذه الشاشة لحماية حسابك، وصلاحيته 10 دقائق.</p>
                </div>
              ) : (
                <div className="mb-6">
                  <p className="text-sm leading-relaxed text-[var(--dim)]">أُرسل رمز تحقق من 6 أرقام إلى بريدك <b className="text-[var(--text)]">{email}</b> عبر Gmail.</p>
                  <p className="mt-3 rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-bold leading-relaxed text-[var(--amber)]">
                    🔒 رمز التحقق لا يظهر على هذه الشاشة أبدًا — في أي وضع — لحماية حسابك؛ مكانه الوحيد هو بريدك الإلكتروني. افتح بريدك واكتبه هنا، وصلاحيته 10 دقائق.
                  </p>
                </div>
              )}
              <label htmlFor="en-otp" className="mb-2 block text-sm font-bold">اكتب الرمز هنا</label>
              <DigitBoxes id="en-otp" length={6} value={otpInput} onChange={setOtpInput} ariaLabel="رمز التحقق" autoFocus onEnter={doVerifyOtp} />
              <button onClick={doVerifyOtp}
                disabled={verifyOtpMut.isPending} className="btn-gold mt-4 w-full rounded-full px-6 py-3 text-sm disabled:opacity-60">
                {verifyOtpMut.isPending ? "بيتحقق…" : "تأكيد الرمز ✓"}
              </button>
              <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button onClick={sendOtp} disabled={sendOtpMut.isPending} className="rounded-full border border-white/20 bg-white/5 px-4 py-2.5 text-sm font-extrabold transition hover:bg-white/10 disabled:opacity-50">↻ إعادة إرسال الرمز</button>
                <button onClick={() => setStep(1)} className="rounded-full border border-[rgba(232,185,62,0.55)] bg-[var(--amber-soft)] px-4 py-2.5 text-sm font-extrabold text-[var(--amber)] transition hover:brightness-110">✉️ البريد غلط؟ غيّره من هنا</button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div key="step-3" className="slide-in stagger">
              <h2 className="font-display mb-1 text-2xl font-black">عرّفنا بنفسك 🎓</h2>
              <p className="mb-6 text-sm leading-relaxed text-[var(--dim)]">ملحوظة: ولي أمرك لازم يوافق على تليجرام عشان حسابك يتفعّل — من غير موافقته مش هيتفعّل.</p>
              <div className="space-y-4">
                <div>
                  <label htmlFor="en-name" className="mb-2 block text-sm font-bold">اسمك الكامل</label>
                  <input id="en-name" {...FIELDS.registerPendingStudent.name} value={name} onChange={(e) => { setName(e.target.value); voidPending(); }} placeholder="الاسم الثلاثي"
                    className="w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3 text-sm" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="mb-2 block text-sm font-bold" id="en-grade-lbl">الصف الدراسي</span>
                    <div className="rounded-xl border border-[rgba(245,158,11,0.45)] bg-[rgba(245,158,11,0.07)] px-3 py-2.5" role="img" aria-labelledby="en-grade-lbl"
                      aria-label={`الصف الدراسي المختار: ${grade === 1 ? "أولى ثانوي" : "تانية ثانوي (بكالوريا)"} — ثابت من اختيارك الأول`}>
                      <span className="block text-sm font-extrabold">{grade === 1 ? "🎓 أولى ثانوي" : "🎓 تانية ثانوي (بكالوريا)"}</span>
                      <span className="mt-0.5 block text-[11px] font-bold leading-relaxed text-[var(--dim)]">اختيارك من أول خطوة — ثابت هنا، وهو اللي هيتسجّل مع كودك.</span>
                    </div>
                  </div>
                  <div>
                    <span className="mb-2 block text-sm font-bold" id="en-track-lbl">الشعبة الدراسية</span>
                    <div className="rounded-xl border border-[rgba(245,158,11,0.45)] bg-[rgba(245,158,11,0.07)] px-3 py-2.5" role="img" aria-labelledby="en-track-lbl"
                      aria-label={`الشعبة المختارة: ${track === "arabic" ? "بكالوريا عربي" : "بكالوريا لغات"} — ثابتة من اختيارك الأول`}>
                      <span className="block text-sm font-extrabold">{track === "arabic" ? "🌍 بكالوريا عربي" : "🌍 بكالوريا لغات"}</span>
                      <span className="mt-0.5 block text-[11px] font-bold leading-relaxed text-[var(--dim)]">اختيارك من أول خطوة — ثابتة مع كودك ومش هتتغيّر.</span>
                    </div>
                  </div>
                </div>
                {track === "languages" && (
                  <p className="rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-xs leading-relaxed text-[var(--amber)]">
                    ملحوظة شفافية: الكتب المرفوعة للمنصة هي النسخ العربية فقط؛ لذلك يطابق مسار اللغات نفس بنية الكتاب العربي ودروسه، مع واجهة إنجليزية LTR وعناوين الوحدات بالإنجليزية كما في خطة المنهج — ولا تُخترع صفحات إنجليزية غير موجودة.
                  </p>
                )}
                <div>
                  <label htmlFor="en-sphone" className="mb-2 block text-sm font-bold">رقم هاتف الطالب (رقمك إنت)</label>
                  <input id="en-sphone" {...FIELDS.registerPendingStudent.studentPhone} dir="ltr" value={studentPhone} onChange={(e) => { setStudentPhone(e.target.value); voidPending(); }} placeholder="01xxxxxxxxx" autoComplete="tel"
                    className="font-mono-num w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3 text-start text-sm" />
                  <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">ده رقمك الشخصي (01xxxxxxxxx) — منفصل تمامًا عن رقم ولي أمرك. البوت هيتحقق منه لما تربط تيليجرامك من رابط ربط الطالب بزر «تأكيد رقم الطالب»، فلازم يكون رقم موبايلك الحقيقي المسجّل على تيليجرام.</p>
                </div>
                <div>
                  <label htmlFor="en-ptg" className="mb-2 block text-sm font-bold">رقم هاتف ولي الأمر (المسجّل على تيليجرام)</label>
                  <input id="en-ptg" {...FIELDS.registerPendingStudent.parentTelegram} dir="ltr" value={parentTg} onChange={(e) => { setParentTg(e.target.value); voidPending(); }} placeholder="01xxxxxxxxx"
                    className="font-mono-num w-full rounded-2xl border border-white/15 bg-black/25 px-4 py-3 text-start text-sm" />
                  <p className="mt-2 text-xs leading-relaxed text-[var(--dim)]">لازم يكون رقم موبايل ولي أمرك الحقيقي (01xxxxxxxxx) المسجّل على تيليجرام — مش @username. بعد ما تعلّم على «دا رقم ولي أمري» تحت، هيظهر رابط ربط ولي الأمر — ابعته لولي أمرك يفتحه من موبايله هو: البوت هيتحقق من رقمه الأول بزر «تأكيد رقم ولي الأمر»، وبعد التحقق بس هتظهر له «أوافق على التسجيل».</p>
                </div>
                {phonesClash && (
                  <p className="rounded-xl border border-[var(--red)] bg-[var(--red-soft)] px-3 py-2.5 text-sm font-bold leading-relaxed" role="alert">
                    ⚠️ رقمك ورقم ولي أمرك متطابقين — ده ممنوع: كل واحد لازم يكتب رقمه هو. اكتب رقمك الشخصي في خانة «رقم هاتف الطالب» ورقم ولي أمرك في خانته، وإلا التسجيل مش هيكمل.
                  </p>
                )}
                {/* NO general bot link here — deleted entirely per Mai's
                    instruction: the plain bot URL/name never appears
                    during registration. The ONLY link in this flow is the
                    parent-link deep link (?start=<student code>) inside
                    the pending-approval card below, and that card exists
                    only after the student ticks the confirmation checkbox
                    underneath (the pending registration itself requires
                    consent, so no link can appear before it). */}
                <label className="flex cursor-pointer items-start gap-2 text-sm leading-relaxed">
                  <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); if (!e.target.checked) voidPending(); }} className="mt-1 h-5 w-5 shrink-0 accent-[#f59e0b]" />
                  <span><b>دا رقم ولي أمري</b> — الرقم ده هو رقم تيليجرام ولي أمري فعلًا، وموافق إنه يوصله طلب إذن بإنشاء حسابي — ولو وافق، هيوصله كودي على تيليجرام كمان، ويدخل بعد كده بالكود والرقم بس من غير أي رمز تحقق.</span>
                </label>
              </div>

              {approvalStatus === "idle" && (
                <div className="mt-6 rounded-2xl border border-white/12 bg-black/25 p-4 text-center" role="status">
                  {registerPending.isPending ? (
                    <p className="text-sm font-bold leading-relaxed">⏳ جارٍ حفظ تسجيلك المبدئي بانتظار موافقة ولي الأمر…</p>
                  ) : pendingError ? (
                    <>
                      <p className="text-sm font-bold leading-relaxed text-[var(--red)]">{pendingError}</p>
                      <button onClick={() => { pendingKeyRef.current.key = ""; setPendingError(""); registerPending.mutate(); }} className="btn-gold mt-3 rounded-full px-5 py-2.5 text-sm">إعادة محاولة حفظ التسجيل</button>
                    </>
                  ) : (
                    <p className="text-sm leading-relaxed text-[var(--dim)]">كمّل بياناتك وعلّم على الإقرار — تسجيلك هيتحفظ فورًا.</p>
                  )}
                </div>
              )}

              {approvalStatus === "pending" && (
                <div className="mt-6 rounded-[20px] border border-[rgba(245,158,11,0.55)] bg-[rgba(245,158,11,0.06)] p-4 sm:p-5" role="group" aria-label="بطاقة تفعيل ولي الأمر عبر بوت تيليجرام">
                  <h3 className="font-display text-lg font-black">📩 بطاقة ولي الأمر — خطوة أخيرة للتفعيل</h3>
                  {/* The code is hidden COMPLETELY until the parent
                      approves: it is not printed here in any form — the
                      button below carries it internally inside the bot
                      deep link, and the parent receives it first. */}
                  <p className="mt-2 rounded-xl border border-[rgba(245,158,11,0.45)] bg-[rgba(245,158,11,0.1)] px-3 py-3 text-center text-sm font-extrabold leading-relaxed" role="status">
                    حسابك بانتظار موافقة ولي الأمر على تليجرام — بموافقته يتفعّل حسابك.
                  </p>
                  {/* Parent steps exactly as the bot runs them: verify
                      the number first, approve only after verification. */}
                  <ol className="mt-3 grid gap-2 text-sm leading-relaxed sm:grid-cols-2">
                    <li className="rounded-xl border border-white/10 bg-black/25 px-3 py-2.5"><b className="text-[var(--gold)]">١.</b> ابعت رابط ربط ولي الأمر لولي أمرك — يفتحه من موبايله هو ويضغط <b>Start</b>.</li>
                    <li className="rounded-xl border border-white/10 bg-black/25 px-3 py-2.5"><b className="text-[var(--gold)]">٢.</b> البوت هيطلب تأكيد رقمه: يضغط زر <b>«📱 تأكيد رقم ولي الأمر»</b> ويشارك رقمه — لازم يطابق الرقم المسجل هنا.</li>
                    <li className="rounded-xl border border-white/10 bg-black/25 px-3 py-2.5"><b className="text-[var(--gold)]">٣.</b> بعد ما البوت يتأكد من الرقم بس، هتظهر له <b>«✅ أوافق على التسجيل»</b> — يضغطها.</li>
                    <li className="rounded-xl border border-white/10 bg-black/25 px-3 py-2.5"><b className="text-[var(--gold)]">٤.</b> هتوصله رسالة <b>«تم الربط»</b> وكودك، ورسالة <b>«✅ تم الربط»</b> هتظهر عندك هنا لوحدها وحسابك هيتفعّل على طول — من غير ما تدوس أي زرار تحقق.</li>
                  </ol>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <a href={pendingBotLink} target="_blank" rel="noreferrer" className="rounded-full bg-[#229ed9] px-4 py-3.5 text-center text-base font-extrabold text-white transition hover:brightness-110">
                      📲 افتح رابط ربط ولي الأمر
                    </a>
                    <button onClick={copyBotLink} className="rounded-full border border-[rgba(245,158,11,0.6)] bg-[rgba(245,158,11,0.12)] px-4 py-3.5 text-base font-extrabold text-[var(--gold)] transition hover:bg-[rgba(245,158,11,0.2)]">
                      {linkCopied ? "✓ تم نسخ رابط ربط ولي الأمر" : "📋 نسخ رابط ربط ولي الأمر"}
                    </button>
                  </div>
                  {!bridgeSent && (
                    <p className="mt-2 rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-center text-xs font-bold leading-relaxed text-[var(--amber)]">تنبيه: حفظ تسجيلك المبدئي في جدول البيانات لم يُؤكَّد من الجسر بعد — لو ولي الأمر لم يجد بيانات الطالب في البوت، أخبر المعلم المشرف لمراجعة نشر جسر الربط.</p>
                  )}
                  {checkMsg && <p className="mt-3 text-center text-sm font-bold leading-relaxed text-[var(--amber)]" role="status">{checkMsg}</p>}
                  <p className="mt-4 rounded-xl border border-[rgba(245,158,11,0.45)] bg-[rgba(245,158,11,0.08)] px-3 py-3 text-center text-sm font-extrabold leading-relaxed" role="status">
                    ⏳ منتظرين موافقة ولي أمرك — بنتحقق من الربط <b>تلقائيًا كل 5 ثواني</b> من نفسنا، ومش محتاج تدوس أي زرار تحقق. أول ما يوافق، رسالة «✅ تم الربط» هتظهر لوحدها وحسابك هيتفعّل على طول، ومربع الربط ده هيختفي ومش هيظهر تاني لما تفتح واجهتك.
                  </p>
                </div>
              )}

              {approvalStatus === "rejected" && (
                <div className="mt-6 rounded-2xl border border-[var(--red)] bg-[var(--red-soft)] p-4 text-center" role="alert">
                  <p className="font-display text-base font-extrabold">❌ رفض ولي الأمر إنشاء الحساب</p>
                  <p className="mt-1 text-sm leading-relaxed">اتلغى التسجيل المبدئي بالكامل — متعملش أي حساب والكود المبدئي لم يعد صالحًا. لو الرفض حصل بالغلط، كلّم ولي أمرك وجرّب برقمه من جديد.</p>
                  <button onClick={retryWithAnotherParent} className="btn-gold mt-4 rounded-full px-5 py-2.5 text-sm">إدخال رقم ولي أمر آخر</button>
                </div>
              )}
            </div>
          )}

          {/* No «account created» screen here anymore: the moment the
              parent's approval lands, enterActivated() moves the
              student straight into his dashboard, whose top carries
              the welcome card with the permanent code. */}

          </div>
          )}
          </>
          )}

          {err && <p className="mt-4 text-center text-sm font-semibold text-[var(--red)]">{err}</p>}
        </section>
        </div>
      </div>
    </div>
  );
}

