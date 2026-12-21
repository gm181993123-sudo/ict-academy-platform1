import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const units = sqliteTable("units", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  grade: integer("grade").notNull(),
  orderIdx: integer("order_idx").notNull(),
  term: integer("term").notNull().default(1),
  bookPage: integer("book_page"),
  titleEn: text("title_en").notNull().default(""),
  title: text("title").notNull(),
  subtitle: text("subtitle").notNull(),
  lessons: text("lessons").notNull(), // JSON: [{title, summary}]
  bookRef: text("book_ref").notNull(),
  keyPoints: text("key_points").notNull(), // JSON: string[]
  analogy: text("analogy").notNull(),
  example: text("example").notNull(),
  xpReward: integer("xp_reward").notNull().default(100),
});

export const students = sqliteTable("students", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  code: text("code").notNull(),
  grade: integer("grade").notNull(),
  track: text("track").notNull().default("arabic"), // arabic | languages
  email: text("email").notNull().default(""),
  studentPhone: text("student_phone").notNull().default(""), // the student's OWN phone — kept strictly separate from the parent's
  parentTelegram: text("parent_telegram").notNull().default(""),
  // The student's OWN Telegram link (bot deep link student_<code>): set
  // to 1 ONLY when the cloud bridge confirms (check_student_telegram)
  // that the student's chat id is saved in the Sheet. Once 1 it is
  // never cleared — the link card in the student dashboard is hidden
  // permanently, across sign-out/sign-in and devices.
  telegramLinked: integer("telegram_linked").notNull().default(0),
  parentConsent: integer("parent_consent").notNull().default(0),
  // Legacy column, unused since 2026-12-10: the foundation course
  // was removed entirely at Mai's order — the start order is the
  // placement exam only, then explanation opens. Kept in the table
  // (no destructive migration); nothing reads or writes it.
  foundationDone: integer("foundation_done").notNull().default(0),
  xp: integer("xp").notNull().default(0),
  streak: integer("streak").notNull().default(0),
  isCurrent: integer("is_current").notNull().default(0),
  lastActive: integer("last_active").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

export const progress = sqliteTable("progress", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(),
  status: text("status", {
    enum: ["learning", "mastered", "review", "weak"],
  })
    .notNull()
    .default("learning"),
  score: integer("score").notNull().default(0),
  updatedAt: integer("updated_at").notNull(),
});

export const questions = sqliteTable("questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  grade: integer("grade").notNull(),
  unitId: integer("unit_id").notNull(),
  type: text("type", { enum: ["mcq", "essay"] }).notNull().default("mcq"),
  qtype: text("qtype").notNull().default("mcq"), // mcq | tf | fill | match | essay | steps | code | scenario
  levelTag: text("level_tag").notNull().default("تذكر وفهم"), // تذكر وفهم | تطبيق | تحليل ومواقف
  videoTs: integer("video_ts"),
  prompt: text("prompt").notNull(),
  options: text("options").notNull().default("[]"),
  correctIndex: integer("correct_index").notNull().default(0),
  explanation: text("explanation").notNull().default(""),
  points: integer("points").notNull().default(10),
  approved: integer("approved").notNull().default(1), // 1 approved, 0 pending, 2 rejected
  code: text("code").notNull().default(""), // fixed code: UU-LL-TYPE-NNN e.g. 06-02-MCQ-001
  lessonIdx: integer("lesson_idx").notNull().default(1), // 1-based lesson inside the unit
  difficulty: integer("difficulty").notNull().default(2), // 1 easy · 2 medium · 3 hard (calibrated from real answers)
  seenCount: integer("seen_count").notNull().default(0),
  wrongCount: integer("wrong_count").notNull().default(0),
  suspicious: integer("suspicious").notNull().default(0), // auto-flagged when most students miss it
  createdAt: integer("created_at").notNull(),
});

export const videos = sqliteTable("videos", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  youtubeId: text("youtube_id").notNull(),
  grade: integer("grade").notNull(),
  // The track this video belongs to (Mai, 2026-12-15: the videos
  // button and the repeated-mistake video must be the student's OWN
  // grade AND track — «على نفس المسار والسنة»). Classified by the
  // channel sync from the video title/description language and any
  // explicit عربي/لغات marker; existing channel videos are Arabic.
  track: text("track").notNull().default("arabic"), // arabic | languages
  unitTitle: text("unit_title").notNull().default(""),
  // 1-based lesson inside the unit this video explains (0 = whole unit /
  // legacy). Set by the platform-internal channel sync from the video
  // title/content; the repeated-mistake mechanism prefers the exact
  // lesson's video over a unit-level one.
  lessonIdx: integer("lesson_idx").notNull().default(0),
  timestampSec: integer("timestamp_sec").notNull().default(0),
  // Real duration (seconds) read from the video page by the internal
  // channel sync — used to open the repeated-mistake link at the
  // minute of the missed part (?t=), never just the video start.
  durationSec: integer("duration_sec").notNull().default(0),
  durationLabel: text("duration_label").notNull().default(""),
  status: text("status").notNull().default("approved"), // approved | pending
  quizQ: text("quiz_q").notNull().default(""),
  quizOptions: text("quiz_options").notNull().default("[]"),
  quizCorrect: integer("quiz_correct").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

export const attempts = sqliteTable("attempts", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  grade: integer("grade").notNull(),
  level: text("level").notNull().default("يومي"),
  examKey: text("exam_key").notNull().default(""),
  score: integer("score").notNull(),
  total: integer("total").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const examSessions = sqliteTable("exam_sessions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  grade: integer("grade").notNull(),
  level: text("level").notNull(),
  examKey: text("exam_key").notNull(),
  unitId: integer("unit_id"),
  questionIds: text("question_ids").notNull().default("[]"),
  status: text("status").notNull().default("started"), // started | submitted
  createdAt: integer("created_at").notNull(),
});

export const events = sqliteTable("events", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  uuid: text("uuid").notNull(),
  studentCode: text("student_code").notNull().default(""),
  kind: text("kind").notNull(),
  payload: text("payload").notNull().default(""),
  synced: integer("synced").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

export const challenges = sqliteTable("challenges", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  grade: integer("grade").notNull(),
  term: integer("term").notNull().default(1),
  title: text("title").notNull(),
  titleEn: text("title_en").notNull().default(""),
  kind: text("kind").notNull().default("game"), // game | project | quiz
  gameKey: text("game_key").notNull().default(""),
  icon: text("icon").notNull().default("🏆"),
  description: text("description").notNull().default(""),
  xpReward: integer("xp_reward").notNull().default(50),
  sort: integer("sort").notNull().default(0),
});

// The in-chat comprehension cycle per lesson PART (جزئية): after every
// explanation the tutor asks ONE check question and waits. A wrong
// answer re-explains the same part in a completely different method
// with a fresh question; a second miss sends the student to the
// approved YouTube video at the exact ?t= minute of that part, then a
// final confirmation question. Only a correct answer passes the part
// and reveals the student's own «كمّل» button — the cycle repeats for
// every part of every lesson of the student's grade/track curriculum,
// in order, under the strict mastery lock.
export const partChecks = sqliteTable("part_checks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(),
  lessonIdx: integer("lesson_idx").notNull().default(1), // 1-based part inside the unit
  attempts: integer("attempts").notNull().default(0), // wrong answers so far in this part's cycle
  passed: integer("passed").notNull().default(0),
  stage: text("stage").notNull().default("ask"), // ask | reexplain | video | passed
  usedIds: text("used_ids").notNull().default("[]"), // question ids already asked in this cycle
  // The cycle's CURRENT confirmation question (Mai, 2026-12-10): a
  // brand-new question the AGENT itself generates for this part at
  // serve time (never a fixed bank pick, never repeated for this
  // student) — 0 = none served yet, the client falls back to the
  // legacy pool rule only when generation was unavailable.
  currentQId: integer("current_q_id").notNull().default(0),
  // Explanation-variety memory for THIS part (Mai, 2026-12-09 — the
  // rebuilt creative tutor): how many explanations of this part the
  // student has received, and the creative approaches already used
  // for it (JSON [{label, kind}]). «اشرح لي بطريقة تانية» and
  // «لم أفهم» read this so NO approach, example or analogy ever
  // repeats for the same part — the hundredth press is as new as
  // the first.
  explainCount: integer("explain_count").notNull().default(0),
  usedApproaches: text("used_approaches").notNull().default("[]"),
  updatedAt: integer("updated_at").notNull().default(0),
});

// The END-OF-EXPLANATION comprehension quiz (Mai, 2026-12-09): after
// every explanation of a part, ONE quiz question — deliberately
// DIFFERENT from the part-check cycle's confirmation question — is
// served as a real answerable card; the student must solve it to
// continue. A miss re-teaches the missed point in a fresh creative
// approach and serves a brand-new quiz question. One row per
// (student, unit, part): the currently served question, whether the
// latest explanation's quiz was passed, and every quiz question id
// already used for this part (never repeated).
export const endQuizzes = sqliteTable("end_quizzes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(),
  lessonIdx: integer("lesson_idx").notNull().default(1),
  // The جزئية inside the lesson this quiz belongs to (Mai,
  // 2026-12-12 — one lesson per session, the lesson itself divided
  // into several جزئيات, each with its own comprehension questions).
  subIdx: integer("sub_idx").notNull().default(1),
  questionId: integer("question_id").notNull().default(0),
  passed: integer("passed").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  // WRONG answers only, kept forever for this جزئية (Mai,
  // 2026-12-15): attempts counts the final correct answer too and
  // the old counting zeroed the end-quiz misses the moment the quiz
  // was passed, so end-quiz + cycle misses together could never
  // reach 3 and the YouTube video never came. wrongCount is never
  // reset by a correct answer; with the cycle's wrong attempts it
  // drives the 3-wrongs video link.
  wrongCount: integer("wrong_count").notNull().default(0),
  usedIds: text("used_ids").notNull().default("[]"),
  updatedAt: integer("updated_at").notNull().default(0),
});

// The جزئيات INSIDE one lesson (Mai, 2026-12-12): a session teaches
// ONE lesson, and that lesson is divided inside the explanation into
// several جزئيات. Each جزئية is explained, then its comprehension
// questions must be answered correctly before the next جزئية is
// explained — same buttons, same question-hiding, same «كمّل الشرح»
// as before, only the unit of division moved from the unit to the
// lesson. One row per (student, unit, lesson, جزئية): the cycle state
// of that جزئية (attempts, stage, the currently served unified
// comprehension question, every question already used in it, and the
// explanation-variety memory for this جزئية). The lesson itself
// passes (part_checks.passed) only when every جزئية has passed.
export const subpartChecks = sqliteTable("subpart_checks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(),
  lessonIdx: integer("lesson_idx").notNull().default(1),
  subIdx: integer("sub_idx").notNull().default(1), // 1-based جزئية inside the lesson
  attempts: integer("attempts").notNull().default(0),
  passed: integer("passed").notNull().default(0),
  stage: text("stage").notNull().default("ask"), // ask | reexplain | video | passed
  currentQId: integer("current_q_id").notNull().default(0),
  usedIds: text("used_ids").notNull().default("[]"),
  explainCount: integer("explain_count").notNull().default(0),
  usedApproaches: text("used_approaches").notNull().default("[]"),
  updatedAt: integer("updated_at").notNull().default(0),
});

// The weekly session plan binding (Mai, 2026-12-09; ONE LESSON per
// session since Mai, 2026-12-12): teaching sessions run Sun/Tue/Thu
// at 17:00 Africa/Cairo only, and ONE row per student per teaching
// day fixes WHICH single lesson (one part of one unit) that day's
// session covers — the frontier lesson of his grade chain at the
// day's first explanation. Explanations, part checks, image
// questions, the Mastery Gate and agent homework are all bound to
// this row: nothing new is taught from a lesson that is not in
// today's session plan, finishing the lesson early never pulls the
// next lesson forward, and the next new lesson opens only after
// this lesson's homework is submitted AND the next session day
// 17:00 comes. lessonIdx is the 1-based lesson inside the unit;
// legacy rows written before 2026-12-12 carry 0 (the whole unit was
// that day's session) and are read as that unit's frontier lesson.
export const sessionPlans = sqliteTable("session_plans", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  dayKey: text("day_key").notNull(), // YYYY-MM-DD in Africa/Cairo
  unitId: integer("unit_id").notNull(),
  lessonIdx: integer("lesson_idx").notNull().default(0),
  createdAt: integer("created_at").notNull().default(0),
});

// Session homework (Mai, 2026-12-10 — supersedes the 2026-12-09
// bank design): the Agent ALONE invents the homework questions for
// the lesson the student just finished — never from the question
// bank — and the task row is created ONLY when the student presses
// the homework button at the end of the completed session (all
// parts explained + every comprehension question answered
// correctly). Before that press NO homework row exists, so the
// homework box is completely empty; exactly ONE task per (student,
// lesson), never duplicated. The student answers here in the
// platform; the Agent grades alone — objective questions instantly
// against its own key, essays by the book's answer elements — the
// grade is recorded, and every wrong answer lands in the error
// notebook on the 1/3/7/14/30-day spaced review.
export const homeworkTasks = sqliteTable("homework_tasks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(),
  lessonIdx: integer("lesson_idx").notNull().default(1),
  questionIds: text("question_ids").notNull().default("[]"),
  // Agent-invented homework (Mai, 2026-12-10): the homework questions
  // the Agent itself creates for the finished lesson, stored as JSON
  // [{id, type, prompt, options, correctIndex, explanation}] INSIDE
  // the task row — never drawn from the question bank. The set is
  // UNIFIED: invented once per (lesson, track) and shared verbatim
  // by every student of that grade/track/lesson (the shared set
  // lives in settings under agentHw:<unitId>:<track>; each task row
  // carries a copy). A row with a non-empty gen_questions is an
  // agent homework; it is created ONLY when the student presses
  // the homework button at the end of the completed session,
  // exactly one per (student, lesson).
  genQuestions: text("gen_questions").notNull().default(""),
  dueAt: integer("due_at").notNull().default(0),
  status: text("status").notNull().default("assigned"), // assigned | submitted | graded
  answers: text("answers").notNull().default("[]"), // JSON [{questionId, chosenIndex, text}]
  results: text("results").notNull().default("[]"), // JSON [{questionId, correct, awarded, max, note}]
  score: integer("score").notNull().default(0),
  total: integer("total").notNull().default(0),
  createdAt: integer("created_at").notNull().default(0),
  gradedAt: integer("graded_at").notNull().default(0),
});

// The pre-new-part gate (Mai, 2026-12-09 — mastery lock ABOVE the
// session plan): before any NEW part opens, the student must pass a
// check on the PREVIOUS part (recall) plus a short cumulative
// question from older taught content. A wrong answer never opens
// the new part — even when the plan says its turn came: the Agent
// sends him back to re-study the missed part, re-explains it in a
// completely different method, and gives a brand-NEW question (never
// the one he missed); only a correct answer to the new question
// opens the new part, and the cycle repeats until then.
export const preChecks = sqliteTable("pre_checks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(), // the TARGET (new) part's unit
  lessonIdx: integer("lesson_idx").notNull().default(1), // the TARGET part
  recallPassed: integer("recall_passed").notNull().default(0),
  cumPassed: integer("cum_passed").notNull().default(0),
  passed: integer("passed").notNull().default(0),
  attempts: integer("attempts").notNull().default(0),
  stage: text("stage").notNull().default("ask"), // ask | reexplain | video
  recallQId: integer("recall_q_id").notNull().default(0),
  cumQId: integer("cum_q_id").notNull().default(0),
  usedIds: text("used_ids").notNull().default("[]"),
  updatedAt: integer("updated_at").notNull().default(0),
});

export const gateChecks = sqliteTable("gate_checks", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(),
  passed: integer("passed").notNull().default(0),
  assisted: integer("assisted").notNull().default(0), // 1 = answered with help («صحيحة بمساعدة»)
  createdAt: integer("created_at").notNull(),
});

export const mistakes = sqliteTable("mistakes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  questionId: integer("question_id").notNull(),
  chosenIndex: integer("chosen_index").notNull().default(-1),
  stage: integer("stage").notNull().default(0),
  nextReview: integer("next_review").notNull(),
  resolved: integer("resolved").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

export const essays = sqliteTable("essays", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  questionId: integer("question_id").notNull(),
  answer: text("answer").notNull(),
  provisionalScore: integer("provisional_score"),
  maxScore: integer("max_score").notNull().default(10),
  teacherScore: integer("teacher_score"),
  status: text("status", { enum: ["pending", "approved", "rejected"] })
    .notNull()
    .default("pending"),
  feedback: text("feedback").notNull().default(""),
  rubric: text("rubric").notNull().default(""), // JSON: [{element, max, awarded, quote}] — quote is verbatim from the student's answer
  appealStatus: integer("appeal_status").notNull().default(0), // 0 none · 1 re-check requested · 2 escalated to teacher
  createdAt: integer("created_at").notNull(),
});

// Cloud-integration settings (teacher-owned): Google Apps Script Web App
// URL (Gmail OTP + Sheets bridge) and the Telegram Bot token. Values live
// only on the server; the client sees configuration status + a masked token.
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull().default(""),
});

// One-time codes for the real verification flows (email via Apps Script
// MailApp, parent Telegram via Bot API). Codes are never returned to the
// client except in explicit Demo Mode.
export const otpCodes = sqliteTable("otp_codes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  channel: text("channel").notNull(), // email | telegram
  target: text("target").notNull(),
  code: text("code").notNull(),
  expiresAt: integer("expires_at").notNull(),
  used: integer("used").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

// Adaptive diagnosis state per micro-skill (a unit's key points): the rules
// engine asks at most 3 questions per skill, stops after 2 consecutive
// answers in the same direction, and leaves a skill «غير محسوم» otherwise.
export const diagnostics = sqliteTable("diagnostics", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(),
  skill: text("skill").notNull(),
  asked: integer("asked").notNull().default(0),
  correctStreak: integer("correct_streak").notNull().default(0),
  wrongStreak: integer("wrong_streak").notNull().default(0),
  verdict: text("verdict").notNull().default("undecided"), // mastered | needs-work | undecided
  usedIds: text("used_ids").notNull().default("[]"),
  startedAt: integer("started_at").notNull().default(0),
  updatedAt: integer("updated_at").notNull(),
});

// Supervising teachers: first-time registration (Gmail + one-time OTP on
// the entry screen) issues a unique TCH-2026-### code; later logins use
// name + code only, exactly like the student code system.
export const teachers = sqliteTable("teachers", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  code: text("code").notNull(),
  email: text("email").notNull().default(""),
  // Bridge-confirmed Telegram link, persisted the moment the bridge
  // first confirms it (Mai, 2026-12-13): on every later opening of
  // his interface the link box is already gone — no verify press, no
  // waiting for the bridge to answer again. Cleared automatically
  // only when the bridge definitively answers «not linked».
  telegramLinked: integer("telegram_linked").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

export const parentLinks = sqliteTable("parent_links", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentCode: text("student_code").notNull(),
  telegram: text("telegram").notNull(),
  code: text("code").notNull(),
  verified: integer("verified").notNull().default(0),
  createdAt: integer("created_at").notNull(),
});

// First-time student registration requests gated on parent permission: the
// student fills the form, a Telegram message asks the parent to approve or
// reject, and ONLY an approval creates the student record + STU code and
// the verified parent link. Rejection cancels the registration entirely.
export const registrationRequests = sqliteTable("registration_requests", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  grade: integer("grade").notNull(),
  track: text("track").notNull().default("arabic"), // arabic | languages
  email: text("email").notNull().default(""),
  parentTelegram: text("parent_telegram").notNull(),
  studentPhone: text("student_phone").notNull().default(""), // student's own phone, entered separately at registration
  status: text("status").notNull().default("pending"), // pending | approved | rejected
  studentCode: text("student_code").notNull().default(""),
  createdAt: integer("created_at").notNull(),
});

// The student's private notebook: one note per lesson, saved to his own
// account and shown back to him at review time.
export const studentNotes = sqliteTable("student_notes", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(),
  lessonIdx: integer("lesson_idx").notNull().default(1),
  note: text("note").notNull().default(""),
  updatedAt: integer("updated_at").notNull().default(0),
});

export const chatMessages = sqliteTable("chat_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  role: text("role").notNull(),
  method: text("method").notNull().default(""),
  content: text("content").notNull(),
  createdAt: integer("created_at").notNull(),
});

// Parent → teacher inbox: a parent writes to the supervising teacher from
// his follow-up dashboard (and, once the bridge script is redeployed, the
// same messages also arrive from the Telegram bot and are merged in by
// getParentInbox). The teacher replies from his dashboard; the reply is
// forwarded to the parent on Telegram through the bridge
// (action: reply_to_parent) and stored here on the message row.
// The student's project portfolio (معرض الأعمال): a real project for
// EACH opened lesson (Mai, 2026-12-11) — never one generic project for
// the whole unit — built in the in-platform editor and kept under the
// student's own account. lessonIdx is the 1-based lesson/part inside
// the unit and lessonTitle snapshots that lesson's book title at save
// time; rows saved by older builds keep lessonIdx 0 / an empty title
// and stay readable as legacy unit projects, never relabelled.
// projectKind splits the two project modes (Mai, 2026-12-11): ONLY
// the genuinely code-related units (Grade 1 Programming, Grade 2 Web
// Applications) save "code" projects built in the editor under the
// project brief (html/css/js); every other lesson saves an
// "activity" project — the student's practical-activity work as JSON
// in `activity`, with html/css/js left empty and no code imposed.
export const studentProjects = sqliteTable("student_projects", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  unitId: integer("unit_id").notNull(),
  lessonIdx: integer("lesson_idx").notNull().default(0),
  lessonTitle: text("lesson_title").notNull().default(""),
  title: text("title").notNull().default(""),
  projectKind: text("project_kind").notNull().default("code"), // code | activity
  activity: text("activity").notNull().default(""), // JSON activity work for non-code lessons
  html: text("html").notNull().default(""),
  css: text("css").notNull().default(""),
  js: text("js").notNull().default(""),
  createdAt: integer("created_at").notNull().default(0),
});

export const parentMessages = sqliteTable("parent_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentCode: text("student_code").notNull().default(""),
  studentName: text("student_name").notNull().default(""),
  text: text("text").notNull().default(""),
  replyText: text("reply_text").notNull().default(""),
  replied: integer("replied").notNull().default(0),
  createdAt: integer("created_at").notNull().default(0),
});

// «استمع للشرح» shared audio cache index (Mai, 2026-12-12 — option 3:
// the free voice now, with a cache and backup engines). One row per
// spoken explanation SEGMENT (exact text + language + dialect, hashed):
// the generated WAV itself lives in ctx.blobs under blobKey, and this
// row records which engine produced it (local Piper / gemini-3.1 /
// gemini-2.5 / groq), so the SAME segment is never generated twice —
// a second student listening to the same explanation replays the
// cached audio instantly and consumes no new engine request or quota.
// Backup-engine entries are refreshed after a week (the local free
// voice gets first try again); local entries never expire. The lesson
// VIDEO voice does not use this cache at all.
export const speechCache = sqliteTable("speech_cache", {
  cacheKey: text("cache_key").primaryKey(), // sha256 hex of version|lang|dialect|normalized text
  blobKey: text("blob_key").notNull(),
  engine: text("engine").notNull(), // local | gemini-3.1 | gemini-2.5 | groq
  lang: text("lang").notNull(), // ar | en
  dialect: text("dialect").notNull().default("eg"), // eg | msa
  byteSize: integer("byte_size").notNull().default(0),
  hits: integer("hits").notNull().default(0),
  createdAt: integer("created_at").notNull().default(0),
  lastUsedAt: integer("last_used_at").notNull().default(0),
});

// Teacher's own explanation content (Mai, 2026-12-12): uploaded ONLY
// from the separate standalone «محتوى المعلم» interface — never from
// the supervisor dashboard — and shown to students inside the linked
// lesson. Title + linked grade/unit/lesson + text and/or link and/or
// an uploaded file (bytes in ctx.blobs under fileBlobKey). The teacher
// also picks the track (Mai, 2026-12-12: «عاوزه في محتوي المعلم يبق
// بردو في اختيار انه يحدد لغات او عربي») — arabic | languages — and
// the content is shown ONLY to students of that track. Rows uploaded
// before the track choice existed carry 'both' (they were shown to
// everyone) and stay visible to both tracks; no new row can be 'both'.
export const teacherContents = sqliteTable("teacher_contents", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  title: text("title").notNull(),
  grade: integer("grade").notNull(),
  track: text("track").notNull().default("both"), // arabic | languages | both (legacy only)
  unitId: integer("unit_id").notNull(),
  lessonIdx: integer("lesson_idx").notNull().default(1),
  body: text("body").notNull().default(""),
  linkUrl: text("link_url").notNull().default(""),
  fileBlobKey: text("file_blob_key").notNull().default(""),
  fileName: text("file_name").notNull().default(""),
  fileMime: text("file_mime").notNull().default(""),
  createdAt: integer("created_at").notNull().default(0),
});

// Student subscription + manual payment review (Mai, 2026-12-16):
// 50 EGP/month after a 1-week free trial. Payment is IN-PLATFORM
// ONLY — no Apps Script, no Google Sheet, no Telegram: the student
// transfers to the wallet number Mai links later (stored in
// settings, empty/disabled until she provides it), uploads the
// transfer screenshot here, and Mai/the supervising teacher confirms
// or rejects it inside the platform. Confirmation extends the paid
// period by one month from max(now, current active-until) so trial
// or paid time already remaining is never lost. An expired
// subscription blocks NEW lessons only; progress, review, homework
// and the error notebook stay exactly as they are.
export const subscriptions = sqliteTable("subscriptions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  trialStartsAt: integer("trial_starts_at").notNull().default(0),
  trialEndsAt: integer("trial_ends_at").notNull().default(0),
  paidUntil: integer("paid_until").notNull().default(0),
  createdAt: integer("created_at").notNull().default(0),
  updatedAt: integer("updated_at").notNull().default(0),
});

export const paymentSubmissions = sqliteTable("payment_submissions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  studentId: integer("student_id").notNull(),
  amountEgp: integer("amount_egp").notNull().default(50),
  // Transfer screenshot bytes live in ctx.blobs under this key.
  screenshotBlobKey: text("screenshot_blob_key").notNull().default(""),
  screenshotMime: text("screenshot_mime").notNull().default(""),
  senderPhone: text("sender_phone").notNull().default(""),
  note: text("note").notNull().default(""),
  status: text("status").notNull().default("pending"), // pending | confirmed | rejected
  reviewedBy: text("reviewed_by").notNull().default(""),
  reviewNote: text("review_note").notNull().default(""),
  periodStart: integer("period_start").notNull().default(0),
  periodEnd: integer("period_end").notNull().default(0),
  createdAt: integer("created_at").notNull().default(0),
  reviewedAt: integer("reviewed_at").notNull().default(0),
});
