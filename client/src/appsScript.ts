/* The complete, ready-to-paste Google Apps Script for the platform's free
   cloud bridge v12 — v12 fixes the lesson memo never reaching the student's Telegram (Mai, 2026-12-14): the deployed bridge answered unknown_action to send_personal_memo, and the memo build inside Apps Script needed DocumentApp/Drive authorization. Now the platform sends its own rendered PDF (pdfBase64) and the script only forwards it to Telegram with UrlFetch — no Docs/Drive scope can block delivery; save_lesson_summary likewise registers the sheet row even if Drive is unavailable. v11 fixes the Telegram linking flows Mai reported
   as never happening (2026-12-13): the teacher link (?start=teacher)
   was falling into the parent branch and answered «student code
   teacher not found», so the bot never asked for the teacher code;
   the parent was shown «أوافق» (and his chat_id saved) BEFORE any
   number verification; the student was linked with no number
   verification at all; and check_student_telegram read studentChat
   off the {sheet,row} wrapper, so it always answered linked=false.
   Now each role link runs its own written steps: teacher → the bot
   asks for the 4-digit code → «تم الربط»; parent → share-number
   verification against the registered parent phone → only then
   «أوافق على التسجيل»; student → share-number verification against
   the registered student phone → «تم التحقق من رقمك وربط حسابك
   بنجاح». Everything v10 did (lesson-summary registration) and v7
   did (STRICT anti-duplication, the
   teacher Telegram link fix: the bot links the supervising teacher also
   when he sends his 4-digit code as a plain chat message, because
   Telegram never delivers the /start payload to a bot the teacher had
   already opened) PLUS the three fixes Mai reported live on 2026-12-06:
   (1) register_teacher now ALSO writes the teacher's data (code, name,
   email, Telegram chat id, registration time) into a visible
   «المعلم_المشرف» sheet — v6 stored it ONLY in Script Properties, so
   no teacher data ever appeared in the Google Sheet; (2) a bare /start
   (no payload) now explicitly asks the supervising teacher to write
   his 4-digit teacher code here, and any bare 4-digit message from a
   chat that is not a known parent is answered by the link helper
   (linked + confirmation, or an explicit wrong-code reply) instead of
   the old silence; (3) the Gmail messages are back to the rich format:
   every email is sent with a fully styled HTML body (emerald and
   gold platform identity, the code in a large dashed gold box) with
   the plain-text body kept as fallback. A pending student re-save
   updates his existing row in place (never a second row), platform
   events are deduplicated by UUID, the one-teacher lock can never be
   registered twice, and the parent's approval code is sent exactly
   once. The teacher copies it into script.google.com, deploys it as a
   Web App, and the platform talks to it with these actions:
   send_email_otp, check_teacher_lock, check_student_telegram, register_teacher, send_code_email,
   register_pending_student, check_approval, send_student_code_email,
   send_parent_report, send_lecture_reminder, send_exam_reminder, reply_to_parent,
   notify_teacher_parent_message, get_parent_messages, log_activity, send_lesson_summary,
   create_homework, submit_homework, grade_homework, get_homework,
   get_homework_submissions (the Agent reads ungraded submissions and
   grades them itself — the supervising teacher never grades),
   submit_challenge_score, get_challenge_leaderboard,
   send_personal_memo (v9: the unified lesson
   memo PDF — full explanation + solved partial/cumulative questions,
   the same for every student of the grade/track/lesson),
   save_lesson_summary (v10: registers the completed lesson's unified
   memo in the «ملخصات_الدروس» sheet + Drive PDF link automatically —
   the sheet was read-only before, so it stayed empty; v8 additions: lesson-summary PDF,
   homework, challenges leaderboard + their sheets). The same script is also the
   Telegram bot's webhook: it answers /start <code> for parents,
   /start student_<code> for students and /start teacher_<code> for the
   one supervising teacher, asks the parent to approve or reject, sends
   him his child's code on approval, and logs parents' free-text
   messages to the teacher's inbox. Written without template literals
   so it can be embedded here verbatim. */
export const APPS_SCRIPT_CODE = `/**
 * ============================================================
 *  أكاديمية ICT — جسر Google Apps Script المجاني (Zero-Cost) v12
 *  (v12: مذكرة الطالب توصل تيليجرام فعلًا — المنصة تبعت PDF المذكرة جاهزًا (pdfBase64) والسكربت يمرّره لتيليجرام مباشرة من غير بناء مستند Google، فلا صلاحيات Docs/Drive توقف الإرسال؛ وتسجيل الملخص في «ملخصات_الدروس» يتم حتى لو Drive غير متاح. بعد لصق النسخة: Deploy ← Manage deployments ← تعديل النشر الحالي ← New version (نفس الرابط)، ثم شغّل setupTelegramWebhook مرة واحدة من المحرر.)
 *  (v11: إصلاح ربط تيليجرام لكل دور بخطواته المكتوبة — رابط المعلم
 *   ?start=teacher يدخل على ربط المعلم على طول: البوت يطلب كود
 *   المعلم الـ4 أرقام، وبإرساله يتم الربط وتأتي رسالة «تم الربط»
 *   (قبل كده كان الرابط يقع في فرع ولي الأمر ويرد «كود الطالب
 *   teacher غير موجود» فلا يُطلب الكود أبدًا). ولي الأمر: البوت
 *   يتحقق من رقمه أولًا بزر «تأكيد رقم ولي الأمر» (مشاركة الرقم
 *   ومطابقته للرقم المسجل عند التسجيل) وبعد التحقق فقط تظهر
 *   «أوافق على التسجيل» — قبل كده كانت الموافقة تظهر فورًا ويُحفظ
 *   Chat ID قبل أي تحقق، فأي حد معاه الرابط يقدر يوافق. الطالب:
 *   زر «تأكيد رقم الطالب» ومطابقة الرقم المسجل ثم رسالة «تم
 *   التحقق من رقمك وربط حسابك بنجاح». وكمان check_student_telegram
 *   كان بيقرأ studentChat من غلاف {sheet,row} فبيرجع linked=false
 *   دايمًا — اتصلح ليقرأ صف الطالب نفسه.)
 *  (v10: تسجيل ملخصات الدروس في الشيت تلقائيًا — save_lesson_summary
 *   يكتب/يحدّث صف الدرس في «ملخصات_الدروس» ويحفظ PDF المذكرة في
 *   Drive برابطه أول ما الحصة تخلص، من غير تدخل يدوي ومن غير شرط
 *   ربط تيليجرام الطالب؛ قبل كده الورقة كانت بتتقرأ بس ومحدش
 *   بيكتب فيها ففضلت فاضية رغم إن حصص خلصت للآخر.)
 *  (v9: المذكرة الموحّدة PDF — send_personal_memo: شرح كامل وأسئلة
 *   محلولة جزئية وتراكمية، نفسها لكل طلاب الصف والمسار في الدرس،
 *   وتوصل تيليجرام الطالب بعد إتمام الدرس — مش أسماء ونقاط بس.)
 *  (إصلاحات v7 الثلاثة التي طلبتها Mai بعد تجربة حية:
 *   ١) بيانات المعلم تُكتب الآن في ورقة «المعلم_المشرف» داخل الشيت
 *      نفسه (الكود والاسم والإيميل وChat ID ووقت التسجيل) بالإضافة
 *      إلى قفل Script Properties — في v6 كانت تُحفظ في الخصائص فقط
 *      فلا تظهر أي بيانات للمعلم في الشيت أبدًا.
 *   ٢) رسالة /start وحدها (دون حمولة) تطلب الآن من المعلم المشرف
 *      صراحةً أن يكتب كود المعلم الـ4 أرقام هنا، وأي رسالة من 4 أرقام
 *      فقط من محادثة ليست لولي أمر معروف يرد عليها مساعد الربط (ربط +
 *      تأكيد، أو رد صريح أن الكود غير مطابق) بدل الصمت القديم.
 *   ٣) رسائل Gmail رجعت بالتنسيق الغني: كل بريد يُرسل بجسم HTML
 *      ملوّن بهوية المنصة (زمردي وذهبي) والكود داخل صندوق ذهبي كبير،
 *      مع بقاء النص العادي نسخة احتياطية.)
 *  (إصلاح ربط تيليجرام المعلم من v6: الربط يتم أيضًا بإرسال كود المعلم
 *   كرسالة عادية للبوت — لأن تيليجرام لا يرسل حمولة /start لمن فتح
 *   البوت من قبل — مع رسالة تأكيد فورية، وحالة الربط تُقرأ من المنصة
 *   عبر check_teacher_telegram.)
 *  (نظام منع تكرار صارم: حفظ الطالب المبدئي يحدّث صفّه الموجود ولا
 *   يكرّره، أحداث المنصة تُقبل بمعرّف UUID دون تكرار، قفل المعلم
 *   الوحيد لا يُسجَّل مرتين، وكود الموافقة يُرسل لولي الأمر مرة
 *   واحدة فقط.)
 * ============================================================
 *  طريقة التفعيل (مرة واحدة فقط):
 *  1) افتح https://script.google.com وأنشئ مشروعًا جديدًا.
 *  2) امسح أي كود موجود والصق هذا الكود كاملًا ثم احفظ.
 *  3) من القائمة: Deploy ← New deployment ← النوع: Web app
 *     - Execute as: Me
 *     - Who has access: Anyone
 *  4) رابط الـ Web App هو جسر المنصة المحفوظ في:
 *     لوحة المدرس ← تبويب «الإعدادات والربط السحابي».
 *  5) لتفعيل بوت تيليجرام (الموافقات والتقارير والرسائل):
 *     أ) من إعدادات المشروع ← Script properties أضف خاصية:
 *        TELEGRAM_BOT_TOKEN = توكن البوت من @BotFather
 *     ب) شغّل الدالة setupTelegramWebhook مرة واحدة من المحرر
 *        ليربط البوت بهذا السكربت كـ Webhook — وأعد تشغيلها بعد أي
 *        نشر جديد. وعند تحديث الكود فضّل تعديل النشر الحالي
 *        (Deploy ← Manage deployments ← ✏️ ← New version) بدل إنشاء
 *        نشر جديد، حتى يبقى رابط الـ Web App نفسه ولا يظل الـ
 *        Webhook موجّهًا لنشر قديم لا يعرف كود المعلم الحالي.
 *  6) لإلغاء تسجيل المعلم المشرف من الشيت نفسه (حذف قفله وبياناته من
 *     الخصائص ومن ورقة «المعلم_المشرف» معًا وفتح تسجيل معلم جديد):
 *     شغّل الدالة resetTeacherLock مرة واحدة من المحرر.
 *
 *  ⚠️ تنبيه حاسم عند إنشاء مشروع/قاعدة بيانات جديدة (كما حدث في
 *  2026-12-06): الـ Webhook مسجَّل على مشروع واحد فقط — المشروع الذي
 *  شُغّلت فيه setupTelegramWebhook آخر مرة. فإذا أنشأت مشروعًا جديدًا
 *  برابط Web App جديد، فلن يصل البوتَ أيُّ تحديث ولن يحدث أي ربط حتى
 *  تفعل في المشروع الجديد نفسه، وبهذا الترتيب:
 *    أ) الصق هذا الكود كاملًا في المشروع الجديد وانشره (New version
 *       لنشره هو، ورابطه هو الرابط المحفوظ في إعدادات المنصة).
 *    ب) أضف خاصية TELEGRAM_BOT_TOKEN في Script properties الخاصة
 *       بالمشروع الجديد (الخصائص لا تنتقل بين المشاريع).
 *    ج) شغّل setupTelegramWebhook مرة واحدة من محرر المشروع الجديد —
 *       هي التي تنقل الـ Webhook من المشروع القديم إلى الجديد.
 *  بعدها: إرسال كود المعلم الـ4 أرقام كرسالة عادية للبوت يربط
 *  Chat ID المعلم فورًا ويرسل تأكيد «تم ربط تيليجرامك بنجاح ✅» مرة
 *  واحدة فقط — وحارس منع التكرار في أول doPost (تذكُّر update_id في
 *  CacheService) يجعل أي إعادة تسليم من تيليجرام تُتخطّى بصمت دون
 *  أي رد مكرر.
 *
 *  نظام الأكواد: كود الطالب وكود المعلم 4 أرقام إنجليزية فقط
 *  (مثل 4821) دون أي حروف أو شرطات — ولا يوجد تحقق من أي صيغة قديمة.
 *
 *  ماذا يفعل هذا الكود؟
 *  - send_email_otp: يرسل رمز التحقق (6 أرقام) لبريد الطالب/المعلم
 *    عبر Gmail — الرمز لا يظهر على شاشة المنصة أبدًا.
 *  - check_teacher_lock: يفحص قفل المعلم الوحيد { isLocked }.
 *  - register_teacher: يسجّل المعلم المشرف الوحيد ويقفل التسجيل،
 *    ويكتب بياناته (الكود والاسم والإيميل) في ورقة «المعلم_المشرف».
 *  - send_code_email: يرسل كود المعلم (أو الطالب) إلى بريده فورًا.
 *  - register_pending_student: يحفظ الطالب في ورقة «الطلاب» بحالة
 *    «بانتظار موافقة ولي الأمر» فور إدخال رقم ولي الأمر (مع رقم
 *    هاتف الطالب منفصلًا).
 *  - بوت تيليجرام — كل رابط يدخل على خطوات دوره هو بس:
 *    المعلم يفتح رابط ربط المعلم ?start=teacher ويضغط Start فتصله
 *    رسالة تطلب كود المعلم الـ4 أرقام؛ يكتبه كرسالة عادية فيتم
 *    الربط وتأتيه رسالة «تم الربط». ولي الأمر يفتح رابط ربط ولي
 *    الأمر ?start=<كود الطالب> ويضغط Start فتصله الخطوة الأولى
 *    «تأكيد رقم ولي الأمر»: يشارك رقمه من الزر فيطابقه البوت برقم
 *    ولي الأمر المسجل عند التسجيل، وبعد التحقق فقط تظهر الخطوة
 *    التانية «أوافق على التسجيل»/«أرفض»، وبالموافقة تصله رسالة
 *    فيها كود ابنه (مرة واحدة فقط). الطالب يفتح رابط ربط الطالب
 *    ?start=student_<الكود> ويضغط Start ثم زر «تأكيد رقم الطالب»
 *    فيطابق البوت رقمه برقم هاتف الطالب المسجل ويرد «تم التحقق
 *    من رقمك وربط حسابك بنجاح». ولو كان البوت مفتوحًا عند المعلم
 *    من قبل (فلا تصل حمولة /start) يكفي أن يرسل كود المعلم نفسه
 *    كرسالة عادية للبوت ليتم الربط فورًا مع رسالة «تم الربط».
 *    أي رسالة نصية
 *    يكتبها ولي الأمر للبوت تُحفظ في صندوق رسائل المعلم وتُمرَّر له.
 *  - check_approval: تطلبها المنصة بـ { studentCode } فقط، وترد
 *    بالحالة «موافق ومفعّل» عند الموافقة.
 *  - send_student_code_email: يرسل كود الطالب الدائم إلى بريده.
 *  - send_parent_report: يرسل تقرير التقدم لولي الأمر (نص جاهز
 *    reportText إن أُرسل، وإلا يُبنى من الحقول).
 *  - send_lecture_reminder: تنبيه محاضرة للطالب وولي أمره.
 *  - reply_to_parent: رد المعلم المباشر على ولي أمر طالب معيّن.
 *  - get_parent_messages: رسائل أولياء الأمور المحفوظة للمعلم.
 *  - log_activity: تسجيل كل نشاط (دخول/درس/امتحان/خطأ/إتقان) في
 *    التبويب المناسب من تبويبات الشيت الفعلية.
 *  - التبويبات الثلاثة عشر بأسمائها الفعلية في شيت Mai (بالشرطة
 *    السفلية: المعلم_المشرف، سجل_الدخول، تقدم_الدروس، ...)،
 *    وأحداث المنصة تُستقبل بمعرّف
 *    UUID دون تكرار، وكل العمليات محمية بقفل LockService.
 * ============================================================
 */

// تبويبات الشيت الفعلية الثلاثة عشر بأسمائها بالضبط كما في
// createMySheets عند Mai (شرطة سفلية، من غير مسافات) وترويساتها
// بترتيبها — تُنشأ تلقائيًا بس لو تبويب ناقص، والموجود ما بيتمسش.
// مفيش تبويب «المهارات الدقيقة» ولا «سجل الإشعارات» في شيتها:
// أحداث المهارات بتتسجل في «خريطة_الإتقان»، ورسائل أولياء الأمور
// في «رسائل_أولياء_الأمور»، والإشعارات/الجدولة في «لوحة_المؤشرات».
var SHEETS = [
  ['المعلم_المشرف',       ['الكود', 'الاسم', 'الإيميل', 'Chat ID', 'وقت التسجيل']],
  ['الطلاب',              ['الكود', 'الاسم', 'الصف', 'الشعبة', 'الإيميل', 'تيليجرام ولي الأمر', 'Chat ID', 'الحالة', 'XP', 'آخر نشاط', 'هاتف الطالب', 'Chat ID الطالب']],
  ['سجل_الدخول',          ['التاريخ والوقت', 'كود الطالب', 'الاسم', 'الصف والشعبة']],
  ['تقدم_الدروس',         ['التاريخ', 'كود الطالب', 'الاسم', 'الدرس', 'الحالة', 'طريقة الشرح الناجحة']],
  ['نتائج_الامتحانات',    ['التاريخ', 'كود الطالب', 'الاسم', 'نوع الامتحان', 'الدرجة', 'حالة التصحيح']],
  ['دفتر_الأخطاء',         ['التاريخ', 'كود الطالب', 'الاسم', 'كود السؤال', 'نوع الخطأ', 'حالة الإتقان']],
  ['خريطة_الإتقان',        ['التاريخ', 'كود الطالب', 'الاسم', 'الوحدة', 'نسبة الإتقان', 'التقييم']],
  ['رسائل_أولياء_الأمور', ['التاريخ', 'كود الطالب', 'اسم الطالب', 'رسالة ولي الأمر', 'حالة الرد', 'رد المعلم']],
  ['ملخصات_الدروس',       ['الترم', 'كود الدرس', 'الصف', 'المسار', 'عنوان الدرس', 'اسم الملف', 'رابط PDF']],
  ['الواجبات',            ['التاريخ', 'كود الواجب', 'الصف', 'المسار', 'الدرس', 'العنوان', 'الوصف', 'تاريخ التسليم']],
  ['تسليم_الواجبات',      ['التاريخ', 'كود الواجب', 'كود الطالب', 'اسم الطالب', 'الإجابة', 'الدرجة', 'ملاحظة المعلم', 'الحالة']],
  ['التحديات',            ['التاريخ', 'كود الطالب', 'اسم الطالب', 'النوع', 'النقاط', 'سلسلة الأيام']],
  ['لوحة_المؤشرات',       ['التاريخ', 'كود الطالب', 'الاسم', 'المؤشر', 'التفاصيل']]
];

// أعمدة ورقة الطلاب (أرقام الأعمدة تبدأ من 1)
var COL = { code: 1, name: 2, grade: 3, track: 4, email: 5, parent: 6, chatId: 7, status: 8, xp: 9, last: 10, studentPhone: 11, studentChat: 12 };

// خريطة نوع نشاط log_activity إلى الورقة المناسبة
var ACTIVITY_SHEET = {
  'login': 'سجل_الدخول',
  'lesson': 'تقدم_الدروس',
  'exam': 'نتائج_الامتحانات',
  'mistake': 'دفتر_الأخطاء',
  'mastery': 'خريطة_الإتقان',
  'challenge': 'التحديات',
  'homework': 'تسليم_الواجبات',
  'parent_message': 'رسائل_أولياء_الأمور'
};

// خريطة نوع حدث المنصة (event) إلى الورقة المناسبة
var KIND_TO_SHEET = {
  'login': 'سجل_الدخول',
  'exam': 'نتائج_الامتحانات',
  'essay': 'نتائج_الامتحانات',
  'gate': 'تقدم_الدروس',
  'lesson': 'تقدم_الدروس',
  'check': 'تقدم_الدروس',
  'code': 'تقدم_الدروس',
  'mistake': 'دفتر_الأخطاء',
  'skill': 'خريطة_الإتقان',
  'homework': 'الواجبات',
  'hwgrade': 'تسليم_الواجبات',
  'challenge': 'التحديات',
  'content': 'لوحة_المؤشرات',
  'agent': 'لوحة_المؤشرات',
  'schedule': 'لوحة_المؤشرات',
  'notification': 'لوحة_المؤشرات',
  'drafts': 'لوحة_المؤشرات',
  'settings': 'لوحة_المؤشرات',
  'account': 'لوحة_المؤشرات'
};

// وقت القاهرة دايمًا (Mai, 2026-12-16): المنصة تبعت cairoTime
// جاهز بتوقيت Africa/Cairo، ولو مجاش بنحسبه هنا بنفس المنطقة —
// ممنوع وقت مشروع الاسكريبت يطلع غلط في أي سجل.
function cairoNow_(provided) {
  if (provided) return String(provided);
  return Utilities.formatDate(new Date(), 'Africa/Cairo', 'yyyy-MM-dd HH:mm:ss');
}

// إصلاح كل خلايا التاريخ والوقت اللي لسه مكتوبة غلط (Mai,
// 2026-12-16 — «في تاريخ ووقت لسا مش مكتوبين صح مش كلهم عدد
// قليل منهم»): المعالج القديم fix_sheet_times كان بيحوّل خلايا
// Date بس وفي تبويبات معينة، ففضلت خلايا في «الطلاب» (تاريخ
// التسجيل) و«المعلم_المشرف» (تاريخ التفعيل) وخلايا نصية بصيغ
// غلط (ISO بـ Z يعني UTC، أو من غير ثواني، أو أرقام عربية، أو
// epoch). القاعدة الصارمة: مفيش وقت بيُخترع أبدًا — اللي لحظته
// الحقيقية قابلة للاسترجاع بيتحوّل لصيغة القاهرة الموحدة
// yyyy-MM-dd HH:mm:ss، واللي مش قابل (تاريخ من غير وقت، أو
// يوم/شهر ملتبسين الاتنين ≤ ١٢، أو نص مش تاريخ أصلًا) بيفضل
// زي ما هو وبيتبلّغ عنه بالتبويب والصف والقيمة عشان يتشاف.
function cairoOffsetMs_(ms) {
  var z = Utilities.formatDate(new Date(ms), 'Africa/Cairo', 'Z'); // +0200 / +0300
  var sign = z.charAt(0) === '-' ? -1 : 1;
  var hh = Number(z.substring(1, 3)) || 0;
  var mm = Number(z.substring(3, 5)) || 0;
  return sign * (hh * 60 + mm) * 60000;
}
function cairoTextOfMs_(ms) {
  return Utilities.formatDate(new Date(ms), 'Africa/Cairo', 'yyyy-MM-dd HH:mm:ss');
}
function pad2_(n) { return (n < 10 ? '0' : '') + n; }
function validYmdHms_(y, mo, d, h, mi, s) {
  if (y < 2020 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || s > 59) return false;
  var dt = new Date(Date.UTC(y, mo - 1, d, h, mi, s));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}
function ymdHmsText_(y, mo, d, h, mi, s) {
  return y + '-' + pad2_(mo) + '-' + pad2_(d) + ' ' + pad2_(h) + ':' + pad2_(mi) + ':' + pad2_(s);
}
// قراءة خلية وقت من الشيت كلحظة حقيقية (epoch ms): خلية Date
// لحظتها دقيقة، والنص الموحد yyyy-MM-dd HH:mm:ss وقت قاهرة
// محلي — بنحسب إزاحة القاهرة في اللحظة دي نفسها (صيفي/شتوي)
// بدل Date.parse اللي بيقرأه بتوقيت مشروع الاسكريبت فيغلط.
function parseSheetTime_(v) {
  if (v instanceof Date) return isNaN(v.getTime()) ? 0 : v.getTime();
  if (typeof v === 'number') {
    if (v >= 1600000000000 && v <= 2000000000000) return v;
    if (v >= 1600000000 && v <= 2000000000) return v * 1000;
    return 0;
  }
  var s = String(v === undefined || v === null ? '' : v).trim();
  var m = s.match(/^(\\d{4})-(\\d{2})-(\\d{2})[ T](\\d{2}):(\\d{2})(?::(\\d{2}))?$/);
  if (m) {
    var guess = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6] || 0));
    var epoch = guess - cairoOffsetMs_(guess);
    var off2 = cairoOffsetMs_(epoch);
    if (off2 !== cairoOffsetMs_(guess)) epoch = guess - off2;
    return epoch;
  }
  var p = Date.parse(s);
  return isNaN(p) ? 0 : p;
}
// تصنيف خلية واحدة: ok (سليمة) / fix (تتحوّل بقيمة value) /
// empty / unfixable (بتفضل زي ما هي، reason بيقول ليه).
function normalizeSheetTime_(v, allowDateOnly) {
  if (v === undefined || v === null || v === '') return { status: 'empty' };
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return { status: 'unfixable', reason: 'خلية تاريخ تالفة' };
    return { status: 'fix', value: cairoTextOfMs_(v.getTime()), reason: 'خلية Date اتكتبت نصًا بتوقيت القاهرة' };
  }
  if (typeof v === 'number') {
    if (v >= 1600000000000 && v <= 2000000000000) return { status: 'fix', value: cairoTextOfMs_(v), reason: 'رقم epoch بالملي ثانية' };
    if (v >= 1600000000 && v <= 2000000000) return { status: 'fix', value: cairoTextOfMs_(v * 1000), reason: 'رقم epoch بالثواني' };
    if (v >= 30000 && v <= 70000) {
      // رقم تسلسلي بتاع Sheets: بيمثل وقت الحائط المعروض نفسه،
      // فبنفك مكوّناته زي ما هي من غير إزاحة منطقة زمنية.
      var days = Math.floor(v);
      var frac = v - days;
      var base = new Date(Date.UTC(1899, 11, 30) + days * 86400000);
      var secs = Math.round(frac * 86400);
      if (secs === 0 && !allowDateOnly) return { status: 'unfixable', reason: 'تاريخ من غير وقت — الوقت مش معروف ومش هيُخترع' };
      var y = base.getUTCFullYear(), mo = base.getUTCMonth() + 1, d = base.getUTCDate();
      if (allowDateOnly && secs === 0) return { status: 'fix', value: y + '-' + pad2_(mo) + '-' + pad2_(d), reason: 'رقم تسلسلي اتكتب تاريخًا' };
      return { status: 'fix', value: ymdHmsText_(y, mo, d, Math.floor(secs / 3600), Math.floor(secs % 3600 / 60), secs % 60), reason: 'رقم تسلسلي بتاع Sheets' };
    }
    return { status: 'unfixable', reason: 'رقم مش تاريخ معروف' };
  }
  var s = String(v).trim()
    .replace(/[٠-٩]/g, function (c) { return String('٠١٢٣٤٥٦٧٨٩'.indexOf(c)); })
    .replace(/[۰-۹]/g, function (c) { return String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)); });
  if (!s) return { status: 'empty' };
  var m = s.match(/^(\\d{4})-(\\d{2})-(\\d{2}) (\\d{2}):(\\d{2}):(\\d{2})$/);
  if (m) {
    return validYmdHms_(+m[1], +m[2], +m[3], +m[4], +m[5], +m[6])
      ? { status: 'ok' }
      : { status: 'unfixable', reason: 'تاريخ مستحيل (يوم أو شهر أو ساعة بره النطاق)' };
  }
  m = s.match(/^(\\d{4})-(\\d{2})-(\\d{2})[T ](\\d{2}):(\\d{2})(?::(\\d{2})(?:\\.\\d+)?)?\\s*(Z|[+-]\\d{2}:?\\d{2})?$/i);
  if (m) {
    var yy = +m[1], mm2 = +m[2], dd = +m[3], hh = +m[4], mi = +m[5], sec = +(m[6] || 0);
    if (!validYmdHms_(yy, mm2, dd, hh, mi, sec)) return { status: 'unfixable', reason: 'تاريخ مستحيل (يوم أو شهر أو ساعة بره النطاق)' };
    if (m[7]) {
      var isoMs = Date.parse(s.replace(' ', 'T'));
      if (isNaN(isoMs)) return { status: 'unfixable', reason: 'صيغة ISO مش مقروءة' };
      return { status: 'fix', value: cairoTextOfMs_(isoMs), reason: 'وقت ISO بمنطقة زمنية اتحوّل للقاهرة' };
    }
    return { status: 'fix', value: ymdHmsText_(yy, mm2, dd, hh, mi, sec), reason: m[6] ? 'توحيد الصيغة' : 'ثواني ناقصة اتكملت :00' };
  }
  m = s.match(/^(\\d{4})\\/(\\d{1,2})\\/(\\d{1,2})(?:[ ](\\d{1,2}):(\\d{2})(?::(\\d{2}))?)?$/);
  if (m) {
    if (m[4] === undefined) {
      if (allowDateOnly && validYmdHms_(+m[1], +m[2], +m[3], 0, 0, 0)) return { status: 'fix', value: m[1] + '-' + pad2_(+m[2]) + '-' + pad2_(+m[3]), reason: 'توحيد صيغة التاريخ' };
      return { status: 'unfixable', reason: 'تاريخ من غير وقت — الوقت مش معروف ومش هيُخترع' };
    }
    if (!validYmdHms_(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0))) return { status: 'unfixable', reason: 'تاريخ مستحيل (يوم أو شهر أو ساعة بره النطاق)' };
    return { status: 'fix', value: ymdHmsText_(+m[1], +m[2], +m[3], +m[4], +m[5], +(m[6] || 0)), reason: 'توحيد الصيغة' };
  }
  m = s.match(/^(\\d{1,2})[\\/\\-](\\d{1,2})[\\/\\-](\\d{4})(?:[ ](\\d{1,2}):(\\d{2})(?::(\\d{2}))?\\s*(AM|PM|ص|م)?)?$/i);
  if (m) {
    var a = +m[1], b = +m[2], yr = +m[3];
    var day, mon;
    if (a > 12 && b <= 12) { day = a; mon = b; }
    else if (b > 12 && a <= 12) { mon = a; day = b; }
    else return { status: 'unfixable', reason: 'يوم وشهر ملتبسين (الاتنين ≤ ١٢) — مش هنخمّن' };
    if (m[4] === undefined) {
      if (allowDateOnly && validYmdHms_(yr, mon, day, 0, 0, 0)) return { status: 'fix', value: yr + '-' + pad2_(mon) + '-' + pad2_(day), reason: 'توحيد صيغة التاريخ' };
      return { status: 'unfixable', reason: 'تاريخ من غير وقت — الوقت مش معروف ومش هيُخترع' };
    }
    var hr = +m[4];
    var ampm = (m[7] || '').toUpperCase();
    if (ampm === 'PM' || ampm === 'م') { if (hr < 12) hr += 12; }
    if (ampm === 'AM' || ampm === 'ص') { if (hr === 12) hr = 0; }
    if (!validYmdHms_(yr, mon, day, hr, +m[5], +(m[6] || 0))) return { status: 'unfixable', reason: 'تاريخ مستحيل (يوم أو شهر أو ساعة بره النطاق)' };
    return { status: 'fix', value: ymdHmsText_(yr, mon, day, hr, +m[5], +(m[6] || 0)), reason: 'صيغة يوم/شهر/سنة اتوحدت' };
  }
  if (/^\\d{13}$/.test(s)) return { status: 'fix', value: cairoTextOfMs_(Number(s)), reason: 'رقم epoch بالملي ثانية' };
  if (/^\\d{10}$/.test(s)) return { status: 'fix', value: cairoTextOfMs_(Number(s) * 1000), reason: 'رقم epoch بالثواني' };
  m = s.match(/^(\\d{4})-(\\d{2})-(\\d{2})$/);
  if (m) {
    if (!validYmdHms_(+m[1], +m[2], +m[3], 0, 0, 0)) return { status: 'unfixable', reason: 'تاريخ مستحيل (يوم أو شهر بره النطاق)' };
    if (allowDateOnly) return { status: 'ok' };
    return { status: 'unfixable', reason: 'تاريخ من غير وقت — الوقت مش معروف ومش هيُخترع' };
  }
  return { status: 'unfixable', reason: 'نص مش تاريخ معروف' };
}
// مسح كل تبويبات الشيت: أعمدة التاريخ المعروفة صراحةً + أي عمود
// ترويسته فيها «تاريخ» أو «وقت» في أي تبويب تاني + عمود الوقت
// القديم (٣) في صفوف event اللي أولها UUID. dryRun بيعدّ بس.
function fixSheetTimesScan_(ss, dryRun) {
  var known = {
    'سجل_الدخول': [1], 'تقدم_الدروس': [1], 'نتائج_الامتحانات': [1],
    'دفتر_الأخطاء': [1], 'خريطة_الإتقان': [1], 'رسائل_أولياء_الأمور': [1],
    'لوحة_المؤشرات': [1], 'الواجبات': [1, 8], 'تسليم_الواجبات': [1],
    'التحديات': [1], 'ملخصات_الدروس': [1], 'الطلاب': [13],
    'المعلم_المشرف': [5], 'Temp_Roles': [4]
  };
  var legacyCol3 = { 'سجل_الدخول': 1, 'تقدم_الدروس': 1, 'نتائج_الامتحانات': 1, 'دفتر_الأخطاء': 1, 'خريطة_الإتقان': 1, 'رسائل_أولياء_الأمور': 1, 'لوحة_المؤشرات': 1 };
  var uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var perTab = {};
  var totals = { fixed: 0, ok: 0, empty: 0, unfixable: 0 };
  var sheets = ss.getSheets();
  for (var si = 0; si < sheets.length; si++) {
    var sh = sheets[si];
    var tab = sh.getName();
    var lastRow = sh.getLastRow();
    var lastCol = sh.getLastColumn();
    if (lastRow < 2 || lastCol < 1) continue;
    var vals = sh.getRange(1, 1, lastRow, lastCol).getValues();
    var cols = {};
    var kc = known[tab] || [];
    for (var k = 0; k < kc.length; k++) if (kc[k] <= lastCol) cols[kc[k]] = true;
    for (var hc = 1; hc <= lastCol; hc++) {
      var header = String(vals[0][hc - 1] || '');
      if (header.indexOf('تاريخ') >= 0 || header.indexOf('وقت') >= 0) cols[hc] = true;
    }
    var colList = Object.keys(cols).map(Number);
    if (!colList.length && !legacyCol3[tab]) continue;
    var rep = { fixed: 0, ok: 0, empty: 0, unfixable: 0, samples: [] };
    var fixedSamples = 0;
    for (var r = 2; r <= lastRow; r++) {
      var rowVals = vals[r - 1];
      // صف event قديم أوله UUID: العمود الأول مرجع مش تاريخ،
      // والوقت الحقيقي في العمود التالت — فالأول ما يتفحصش.
      var legacyUuidRow = legacyCol3[tab] && uuidRe.test(String(rowVals[0] || '').trim());
      var checkCols = legacyUuidRow ? colList.filter(function (c) { return c !== 1; }) : colList.slice();
      if (legacyUuidRow && checkCols.indexOf(3) < 0) checkCols.push(3);
      for (var ci = 0; ci < checkCols.length; ci++) {
        var col = checkCols[ci];
        var cell = rowVals[col - 1];
        // عناوين مؤشرات اللوحة الأصلية في العمود الأول نصوص من
        // غير أرقام — مش خلايا تاريخ أصلًا فما تتعدش غير قابلة.
        if (tab === 'لوحة_المؤشرات' && col === 1 && typeof cell === 'string' && !/[0-9٠-٩۰-۹]/.test(cell)) continue;
        var allowDateOnly = tab === 'الواجبات' && col === 8;
        var res = normalizeSheetTime_(cell, allowDateOnly);
        if (res.status === 'fix') {
          rep.fixed++; totals.fixed++;
          // فرض صيغة النص قبل الكتابة: من غيرها Sheets بيحوّل
          // النص الشبيه بالتاريخ لخلية Date تاني بنفس تنسيقها
          // القديم، فالإصلاح ما يثبتش ولا يظهر موحدًا.
          if (!dryRun) { var timeCell = sh.getRange(r, col); timeCell.setNumberFormat('@'); timeCell.setValue(res.value); }
          if (fixedSamples < 5) { fixedSamples++; rep.samples.push({ row: r, col: col, from: String(cell instanceof Date ? cairoTextOfMs_(cell.getTime()) + ' (خلية Date)' : cell).slice(0, 40), to: res.value, reason: res.reason }); }
        } else if (res.status === 'ok') { rep.ok++; totals.ok++; }
        else if (res.status === 'empty') { rep.empty++; totals.empty++; }
        else {
          rep.unfixable++; totals.unfixable++;
          if (rep.samples.length < 60) rep.samples.push({ row: r, col: col, from: String(cell).slice(0, 40), to: '', reason: res.reason });
        }
      }
    }
    if (rep.fixed || rep.unfixable || rep.ok) perTab[tab] = rep;
  }
  return { dryRun: !!dryRun, fixed: totals.fixed, ok: totals.ok, empty: totals.empty, unfixable: totals.unfixable, perTab: perTab };
}

function spreadsheet_() {
  // v12: لو المشروع مربوط بالشيت نفسه (Bound) نستخدم نفس الشيت
  // الحالي ببياناته وروابطه — ممنوع إنشاء Workbook جديد يفصل
  // المنصة عن بيانات الطلاب والربط الموجودة.
  try {
    var active = SpreadsheetApp.getActiveSpreadsheet();
    if (active) return active;
  } catch (eActive) { /* مشروع مستقل — نكمل بالمعرّف المحفوظ */ }
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('WORKBOOK_ID');
  if (id) {
    try { return SpreadsheetApp.openById(id); } catch (e) { /* أُنشئ من جديد */ }
  }
  var ss = SpreadsheetApp.create('أكاديمية ICT — بيانات المنصة');
  props.setProperty('WORKBOOK_ID', ss.getId());
  return ss;
}

// إنشاء أي تبويب ناقص من التبويبات الفعلية مع ترويساته بترتيبها — الموجود ما بيتمسش
function ensureSheets_() {
  var ss = spreadsheet_();
  for (var i = 0; i < SHEETS.length; i++) {
    var name = SHEETS[i][0];
    var headers = SHEETS[i][1];
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
      sheet.setFrozenRows(1);
    }
  }
  var def = ss.getSheetByName('Sheet1');
  if (def && ss.getSheets().length > 1) ss.deleteSheet(def);
  return ss;
}

function json_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function gradeLabel_(g) {
  return String(g) === '2' ? 'الثاني الثانوي (بكالوريا)' : 'الأول الثانوي';
}
function trackLabel_(t) {
  return t === 'languages' ? 'بكالوريا لغات' : 'بكالوريا عربي';
}

// البحث عن صف طالب في ورقة «الطلاب» بكوده — يعيد {sheet, row} أو null
function findStudent_(code) {
  if (!code) return null;
  var sheet = ensureSheets_().getSheetByName('الطلاب');
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var codes = sheet.getRange(2, COL.code, last - 1, 1).getValues();
  for (var i = 0; i < codes.length; i++) {
    if (String(codes[i][0]) === String(code)) return { sheet: sheet, row: i + 2 };
  }
  return null;
}

// البحث عن طالب برقم Chat ID ولي أمره (لرسائل البوت النصية)
function findStudentByParentChat_(chatId) {
  var sheet = ensureSheets_().getSheetByName('الطلاب');
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var chats = sheet.getRange(2, COL.chatId, last - 1, 1).getValues();
  for (var i = 0; i < chats.length; i++) {
    if (String(chats[i][0]) === String(chatId)) {
      var code = sheet.getRange(i + 2, COL.code).getValue();
      return findStudent_(code);
    }
  }
  return null;
}

function studentRow_(found) {
  var v = found.sheet.getRange(found.row, 1, 1, 12).getValues()[0];
  return {
    code: v[COL.code - 1], name: v[COL.name - 1], grade: v[COL.grade - 1],
    track: v[COL.track - 1], email: v[COL.email - 1], parent: v[COL.parent - 1],
    chatId: v[COL.chatId - 1], status: v[COL.status - 1] || 'بانتظار موافقة ولي الأمر',
    studentPhone: v[COL.studentPhone - 1] || '', studentChat: v[COL.studentChat - 1] || ''
  };
}

/* ---------------- المعلم المشرف الوحيد (القفل) ---------------- */

// صف المعلم في ورقة «المعلم_المشرف» — يعيد {sheet, row} أو null
function teacherSheetRow_() {
  var sheet = ensureSheets_().getSheetByName('المعلم_المشرف');
  if (!sheet || sheet.getLastRow() < 2) return null;
  return { sheet: sheet, row: 2 };
}

// كتابة/تحديث بيانات المعلم في ورقة «المعلم_المشرف» داخل الشيت نفسه —
// إصلاح v7 الأساسي: في v6 كانت بيانات المعلم تُحفظ في Script Properties
// فقط، فلا يظهر أي أثر لها في أي ورقة وتبدو كأنها لم تُحفظ أصلًا.
function saveTeacherToSheet_(t) {
  var found = teacherSheetRow_();
  var sheet = found ? found.sheet : ensureSheets_().getSheetByName('المعلم_المشرف');
  var row = found ? found.row : 2;
  sheet.getRange(row, 1, 1, 5).setValues([[
    String(t.code || ''), t.name || '', t.email || '', String(t.chatId || ''),
    t.when || new Date()
  ]]);
}

function teacher_() {
  var p = PropertiesService.getScriptProperties();
  var code = p.getProperty('TEACHER_CODE') || '';
  if (!code) {
    // احتياطي v7: لو فُقدت الخصائص لأي سبب، تُقرأ بيانات المعلم من
    // ورقة «المعلم_المشرف» في الشيت وتُستعاد الخصائص منها.
    try {
      var f = teacherSheetRow_();
      if (f) {
        var v = f.sheet.getRange(f.row, 1, 1, 5).getValues()[0];
        if (v[0]) {
          code = String(v[0]);
          p.setProperty('TEACHER_CODE', code);
          p.setProperty('TEACHER_NAME', String(v[1] || ''));
          p.setProperty('TEACHER_EMAIL', String(v[2] || ''));
          if (v[3]) p.setProperty('TEACHER_CHAT_ID', String(v[3]));
        }
      }
    } catch (e) { /* الشيت غير جاهز بعد — لا معلم مسجلًا */ }
  }
  if (!code) return null;
  return {
    code: code,
    name: p.getProperty('TEACHER_NAME') || '',
    email: p.getProperty('TEACHER_EMAIL') || '',
    chatId: p.getProperty('TEACHER_CHAT_ID') || ''
  };
}

/* ---------------- بوت تيليجرام (Webhook) ---------------- */

function botToken_() {
  return PropertiesService.getScriptProperties().getProperty('TELEGRAM_BOT_TOKEN') || '';
}

function tgCall_(method, payload) {
  var token = botToken_();
  if (!token) return null;
  var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/' + method, {
    method: 'post',
    contentType: 'application/json',
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });
  try { return JSON.parse(res.getContentText()); } catch (e) { return null; }
}

function tgSend_(chatId, text, replyMarkup) {
  var payload = { chat_id: chatId, text: text };
  if (replyMarkup) payload.reply_markup = replyMarkup;
  return tgCall_('sendMessage', payload);
}

// تحقق وصول الربط فعليًا (Mai, 2026-12-16 — «لازم تتاكد ان الربط
// تمام قبل ماتدي موافقه تم الربط»): قبل حفظ أي شات جديد أو إرسال
// «تم الربط» لأي دور، البوت يبعت رسالة تحقق للشات ده نفسه ولازم
// تيليجرام يأكد وصولها (ok === true). لو ما وصلتش (حظر/شات مقفول)
// الربط ما بيتحفظش و«تم الربط» ما بتتبعتش، والحالة بتفضل منتظرة
// عشان صاحبها يعيد المحاولة. الربط القائم أصلًا ما بيتمسش.
function tgDelivered_(res) { return !!(res && res.ok === true); }
function verifyLinkChat_(chatId, roleLabel) {
  var res = tgSend_(chatId, '🔎 رسالة تحقق من ربط أكاديمية ICT — بنتأكد إن تيليجرامك (' + roleLabel + ') بيستقبل رسائل المنصة فعلًا قبل ما نعتمد الربط. لو وصلتك الرسالة دي يبقى الربط شغال ✅');
  return tgDelivered_(res);
}

// حفظ رسالة ولي أمر في «رسائل_أولياء_الأمور» لتصل لصندوق المعلم، وتمريرها
// لتيليجرام المعلم إن كان مربوطًا. الرسالة الممرَّرة تحمل «مرجع رد»
// (كود الطالب + وقت الرسالة) حتى لو رد المعلم عليها من تيليجرام نفسه
// (بالضغط المطوّل واختيار «رد») يرتبط ردّه برسالتها هي بالذات في
// صندوقي المنصة — لا يروح لرسالة تانية أبدًا.
function logParentMessage_(student, text) {
  var ss = ensureSheets_();
  var sheet = ss.getSheetByName('رسائل_أولياء_الأمور');
  var nowMs = Date.now();
  sheet.appendRow([Utilities.getUuid(), student.code, new Date(nowMs), 'رسالة ولي أمر', text]);
  var t = teacher_();
  if (t && t.chatId) {
    tgSend_(t.chatId, '✉️ رسالة جديدة من ولي أمر الطالب ' + student.name + ' (الكود ' + student.code + '):\\n' + text + '\\n\\nللرد من تيليجرام: اضغط مطولاً على الرسالة دي واختر «رد» واكتب ردك — هيوصل ولي الأمر ويتسجل تحت رسالته في صندوق المنصة. أو رد من لوحة المعلم ← صندوق رسائل أولياء الأمور.\\n[مرجع الرد: ' + student.code + '|' + nowMs + ']');
  }
}

// رد المعلم المشرف من تيليجرام نفسه: يرد على الرسالة الممرَّرة إليه
// (reply-to) فيُقرأ منها مرجع الرد (كود الطالب + وقت الرسالة) ونص
// رسالة ولي الأمر الأصلية، فيصل الرد لولي الأمر على تيليجرام ويُحفظ
// في الشيت مربوطًا برسالتها بعلامة [رد على: النص|الوقت] ليظهر تحتها
// في صندوق المعلم ومحادثة ولي الأمر. أي رسالة من المعلم دون تحديد
// رسالة ولي أمر بعينها لا تُحفظ ولا تُرسل لأي ولي أمر بالتخمين —
// البوت يرشده لطريقة الرد الصحيحة فقط.
function handleTeacherTelegramReply_(message, text) {
  var chatId = message.chat.id;
  var quoted = message.reply_to_message && message.reply_to_message.text
    ? String(message.reply_to_message.text) : '';
  var ref = quoted.match(/\\[مرجع الرد: ([^|\\]]+)\\|(\\d+)\\]/);
  var headEnd = quoted.indexOf(':\\n');
  var tailStart = quoted.indexOf('\\n\\nللرد من تيليجرام:');
  if (!ref || headEnd < 0 || tailStart <= headEnd) {
    tgSend_(chatId, 'للرد على ولي أمر من تيليجرام: اضغط مطولاً على رسالة ولي الأمر اللي وصلتك هنا واختر «رد» واكتب ردك — كده الرد يوصل ولي الأمر ويتسجل تحت رسالته الصح في صندوق المنصة. أو رد من لوحة المعلم ← صندوق رسائل أولياء الأمور.');
    return;
  }
  var code = ref[1];
  var origTime = Number(ref[2]);
  var origText = quoted.substring(headEnd + 2, tailStart);
  var found = findStudent_(code);
  if (!found) {
    tgSend_(chatId, 'عذرًا — الطالب صاحب الرسالة دي (الكود ' + code + ') مش موجود في الشيت، فالرد ما اتبعتش ولا اتسجل.');
    return;
  }
  var stu = studentRow_(found);
  if (!stu.chatId) {
    tgSend_(chatId, 'ولي أمر الطالب ' + stu.name + ' لسه ما ربطش تيليجرامه بالبوت، فالرد ما وصلوش — رد عليه من صندوق المنصة وهيظهر عنده في محادثته.');
    return;
  }
  tgSend_(stu.chatId, '✉️ رد المعلم المشرف على رسالتك: «' + origText + '»:\\n' + text);
  var ss = ensureSheets_();
  ss.getSheetByName('رسائل_أولياء_الأمور').appendRow([Utilities.getUuid(), stu.code, new Date(), 'رد المعلم',
    text + '\\n[رد على: ' + origText + '|' + origTime + ']']);
  tgSend_(chatId, '✓ وصل ردك لولي أمر الطالب ' + stu.name + ' على تيليجرام، واتسجل تحت رسالته «' + origText + '» في صندوق المنصة.');
}

/* ---------------- ربط كل دور بخطواته المكتوبة (v11) ----------------
   الغلط اللي كان حاصل: رابط المعلم ?start=teacher كان بيقع في فرع
   ولي الأمر (البوت بيدوّر على طالب كوده «teacher») فلا رسالة تطلب
   الكود ولا ربط ولا «تم الربط». وولي الأمر كانت «أوافق» بتظهر له
   فورًا ويُحفظ Chat ID قبل أي تحقق من رقمه، فأي حد معاه الرابط
   يقدر يوافق. والطالب كان بيتربط من غير تأكيد رقمه. دلوقتي:
   - المعلم: ?start=teacher ← البوت يطلب الكود ← يكتبه ← «تم الربط».
   - ولي الأمر: ?start=<كود الطالب> ← زر «تأكيد رقم ولي الأمر»
     (مشاركة الرقم) ومطابقته للرقم المسجل ← بعد التحقق بس «أوافق».
   - الطالب: ?start=student_<الكود> ← زر «تأكيد رقم الطالب»
     ومطابقته للرقم المسجل ← «تم التحقق من رقمك وربط حسابك بنجاح».
   حالة الانتظار (مين مستني إيه) بتتحفظ في CacheService لكل شات
   لمدة 30 دقيقة، والتحقق من رقم ولي الأمر بيتحفظ لوحده عشان زر
   «أوافق» ما يشتغلش أبدًا من غير تحقق رقم قبله. */

// توحيد صيغة الرقم للمطابقة: أرقام عربية/فارسية تتحول لإنجليزية،
// و+20 / 0020 / الصفر الأول بيتراعوا — الرقم نفسه لازم يطابق بالظبط.
function normalizePhone_(v) {
  var s = String(v || '');
  var ar = '٠١٢٣٤٥٦٧٨٩';
  var fa = '۰۱۲۳۴۵۶۷۸۹';
  var out = '';
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    var ai = ar.indexOf(ch);
    var fi = fa.indexOf(ch);
    if (ai >= 0) out += String(ai);
    else if (fi >= 0) out += String(fi);
    else out += ch;
  }
  var d = out.replace(/\\D/g, '');
  if (d.indexOf('0020') === 0) d = d.substring(4);
  else if (d.indexOf('20') === 0 && d.length === 12) d = d.substring(2);
  if (d.length === 10 && d.charAt(0) === '1') d = '0' + d;
  return d;
}
function phonesMatch_(registered, shared) {
  var a = normalizePhone_(registered);
  var b = normalizePhone_(shared);
  return a.length >= 10 && b.length >= 10 && a === b;
}
function isApprovedStatus_(s) { return s === 'approved' || s === 'موافق ومفعّل'; }
function isRejectedStatus_(s) { return s === 'rejected' || s === 'مرفوض'; }

// حالة انتظار الربط لكل شات: {kind:'teacher'} أو
// {kind:'parent', code, purpose} أو {kind:'student', code}
function setPendingLink_(chatId, state) {
  try { CacheService.getScriptCache().put('tg_wait_' + chatId, JSON.stringify(state), 1800); } catch (e) { /* الكاش مش متاح */ }
}
function getPendingLink_(chatId) {
  try {
    var raw = CacheService.getScriptCache().get('tg_wait_' + chatId);
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}
function clearPendingLink_(chatId) {
  try { CacheService.getScriptCache().remove('tg_wait_' + chatId); } catch (e) { /* تجاهل */ }
}
// علامة «رقم ولي الأمر اتحقق منه» — زر الموافقة/الرفض ما بيشتغلش من غيرها
function setParentVerified_(chatId, code) {
  try { CacheService.getScriptCache().put('tg_parent_ok_' + chatId + '_' + code, '1', 1800); } catch (e) { /* تجاهل */ }
}
function isParentVerified_(chatId, code) {
  try { return CacheService.getScriptCache().get('tg_parent_ok_' + chatId + '_' + code) === '1'; } catch (e) { return false; }
}
function clearParentVerified_(chatId, code) {
  try { CacheService.getScriptCache().remove('tg_parent_ok_' + chatId + '_' + code); } catch (e) { /* تجاهل */ }
}
function contactKeyboard_(label) {
  return { keyboard: [[{ text: label, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true };
}
function removeKeyboard_() { return { remove_keyboard: true }; }

// الخطوة الأولى لربط المعلم: البوت يطلب الكود صراحةً وينتظره
function promptTeacherCode_(chatId) {
  var tch = teacher_();
  if (!tch) {
    clearPendingLink_(chatId);
    tgSend_(chatId, 'لسه مفيش معلم مشرف مسجّل على المنصة — سجّل المعلم أولًا من شاشة دخول المنصة، وبعدين افتح رابط ربط المعلم تاني وهيطلب منك الكود هنا.');
    return;
  }
  if (String(tch.chatId) === String(chatId)) {
    clearPendingLink_(chatId);
    tgSend_(chatId, 'أهلًا بك أستاذنا ' + tch.name + ' 👨‍🏫\\nتيليجرامك مربوط بالفعل بحساب المعلم المشرف ✅ — ستصلك هنا رسائل أولياء الأمور وتنبيهات المنصة.');
    return;
  }
  setPendingLink_(chatId, { kind: 'teacher' });
  tgSend_(chatId, '👨‍🏫 ربط المعلم المشرف\\n\\nاكتب كود المعلم الـ4 أرقام هنا كرسالة عادية، وهيتم الربط فورًا وتوصلك رسالة «تم الربط».');
}

// الخطوة الأولى لولي الأمر: تأكيد الرقم بمشاركته من الزر —
// «أوافق» ما بتظهرش أبدًا قبل ما الرقم يطابق الرقم المسجل.
function askParentNumber_(chatId, st, purpose) {
  setPendingLink_(chatId, { kind: 'parent', code: String(st.code), purpose: purpose });
  var intro = purpose === 'link_approved'
    ? 'حساب ابنك مفعّل بالفعل ✅ — فاضل ربط تيليجرامك عشان توصلك تقاريره ورسائل المعلم هنا.'
    : 'طلب تفعيل حساب طالب جديد:';
  var after = purpose === 'link_approved'
    ? 'بعد ما البوت يتأكد من الرقم هيتم ربط تيليجرامك بحساب ابنك وتوصلك رسالة التأكيد.'
    : 'بعد ما البوت يتأكد من الرقم بس، هتظهر لك الخطوة التانية «أوافق على التسجيل».';
  tgSend_(chatId,
    'أكاديمية ICT 🎓\\n' + intro + '\\n' +
    '• الطالب: ' + st.name + '\\n' +
    '• الصف: ' + gradeLabel_(st.grade) + '\\n' +
    '• الشعبة: ' + trackLabel_(st.track) + '\\n\\n' +
    'الخطوة الأولى: تأكيد رقمك\\n' +
    'اضغط زر «📱 تأكيد رقم ولي الأمر» تحت وشارك رقمك — لازم يكون نفس رقم ولي الأمر المسجل وقت تسجيل الطالب، وإلا الربط مش هيكمل. ' + after,
    contactKeyboard_('📱 تأكيد رقم ولي الأمر'));
}

// خطوة ربط الطالب: تأكيد رقمه بمشاركته من الزر ومطابقته للمسجل
function askStudentNumber_(chatId, st) {
  setPendingLink_(chatId, { kind: 'student', code: String(st.code) });
  tgSend_(chatId,
    'أهلًا بك ' + st.name + ' 🎓\\nربط تيليجرام الطالب\\n\\n' +
    'اضغط زر «📱 تأكيد رقم الطالب» تحت وشارك رقمك — لازم يكون نفس رقم هاتف الطالب المسجل وقت التسجيل، وإلا الربط مش هيكمل. ' +
    'بعد التحقق هيتم الربط وتوصلك رسالة «تم التحقق من رقمك وربط حسابك بنجاح»، وبعدها يوصلك تنبيه قبل كل محاضرة وتقارير تقدمك.',
    contactKeyboard_('📱 تأكيد رقم الطالب'));
}

// البحث عن طلاب برقم هاتف (ولي أمر أو طالب) — احتياطي لو حالة
// الانتظار انتهت من الكاش قبل ما صاحب الرقم يشاركه.
function findStudentsByPhone_(phone, field) {
  var sheet = ensureSheets_().getSheetByName('الطلاب');
  var last = sheet.getLastRow();
  var out = [];
  if (last < 2) return out;
  for (var r = 2; r <= last; r++) {
    var st = studentRow_({ sheet: sheet, row: r });
    var reg = field === 'parent' ? st.parent : st.studentPhone;
    if (phonesMatch_(reg, phone)) out.push({ sheet: sheet, row: r });
  }
  return out;
}

// معالجة مشاركة الرقم (زر تأكيد الرقم): الرقم لازم يكون رقم صاحب
// الحساب نفسه (مش جهة اتصال مبعوتة) ولازم يطابق الرقم المسجل.
function handleContact_(message) {
  var chatId = message.chat.id;
  var contact = message.contact || {};
  var fromId = message.from && message.from.id;
  if (!contact.phone_number || String(contact.user_id || '') !== String(fromId || '')) {
    tgSend_(chatId, 'لازم تشارك رقمك إنت من زر «تأكيد الرقم» اللي ظهر تحت — مش جهة اتصال مبعوتة. افتح رابط الربط الخاص بيك من المنصة واضغط Start وكمل الخطوات من الزر.');
    return;
  }
  var phone = String(contact.phone_number);
  var pending = getPendingLink_(chatId);
  if (!pending) {
    // حالة الانتظار انتهت: نستنتج صاحب الرقم من الرقم نفسه لو وحيد
    var pMatches = findStudentsByPhone_(phone, 'parent').filter(function (f) {
      var s = studentRow_(f);
      return !isRejectedStatus_(s.status) && !(s.chatId && String(s.chatId) !== String(chatId));
    });
    var sMatches = findStudentsByPhone_(phone, 'student').filter(function (f) {
      var s = studentRow_(f);
      return !(s.studentChat && String(s.studentChat) !== String(chatId));
    });
    if (pMatches.length === 1 && sMatches.length === 0) {
      var ps = studentRow_(pMatches[0]);
      pending = { kind: 'parent', code: String(ps.code), purpose: isApprovedStatus_(ps.status) ? 'link_approved' : 'approve' };
    } else if (sMatches.length === 1 && pMatches.length === 0) {
      pending = { kind: 'student', code: String(studentRow_(sMatches[0]).code) };
    } else {
      tgSend_(chatId, 'افتح رابط الربط الخاص بيك من المنصة الأول (رابط ربط ولي الأمر أو رابط ربط الطالب) واضغط Start، وبعدين شارك رقمك من زر «تأكيد الرقم» اللي هيظهر لك.');
      return;
    }
  }
  if (pending.kind === 'teacher') {
    tgSend_(chatId, '👨‍🏫 ربط المعلم المشرف بيتم بالكود مش بالرقم — اكتب كود المعلم الـ4 أرقام هنا كرسالة عادية وهيتم الربط فورًا وتوصلك رسالة «تم الربط».');
    return;
  }
  var found = findStudent_(pending.code);
  if (!found) {
    clearPendingLink_(chatId);
    tgSend_(chatId, 'عذرًا — الطالب صاحب رابط الربط ده مش موجود عندنا. تأكد أن التسجيل اكتمل في المنصة الأول، وبعدين افتح رابط الربط من جديد.');
    return;
  }
  var st = studentRow_(found);
  if (pending.kind === 'parent') {
    if (st.chatId && String(st.chatId) !== String(chatId)) {
      clearPendingLink_(chatId);
      tgSend_(chatId, 'حساب ولي الأمر مربوط بالفعل برقم تليجرام آخر — الربط مرفوض.', removeKeyboard_());
      return;
    }
    if (!phonesMatch_(st.parent, phone)) {
      setPendingLink_(chatId, pending);
      tgSend_(chatId,
        'الرقم اللي شاركته مش مطابق لرقم ولي الأمر المسجل وقت تسجيل الطالب ' + st.name + ' — فالموافقة والربط مش هيكملوا.\\n' +
        'لازم تفتح رابط ربط ولي الأمر من موبايل ولي الأمر نفسه وتشارك رقمه هو من زر «📱 تأكيد رقم ولي الأمر» تحت.',
        contactKeyboard_('📱 تأكيد رقم ولي الأمر'));
      return;
    }
    // الرقم اتحقق منه: دي البوابة الحقيقية، مش الرابط ولا الكود
    if (isApprovedStatus_(st.status)) {
      // رسالة تحقق توصل فعلًا قبل حفظ الشات وقبل «تم الربط»
      if (String(st.chatId) !== String(chatId) && !verifyLinkChat_(chatId, 'ولي الأمر')) {
        setPendingLink_(chatId, pending);
        tgSend_(chatId, 'لسه ما قدرناش نتأكد إن رسالة التحقق وصلت تيليجرامك — الربط ما اتحفظش و«تم الربط» لسه ما اتبعتتش. فك حظر البوت لو حاظره، وبعدين شارك رقمك تاني من زر «📱 تأكيد رقم ولي الأمر» تحت.', contactKeyboard_('📱 تأكيد رقم ولي الأمر'));
        return;
      }
      clearPendingLink_(chatId);
      found.sheet.getRange(found.row, COL.chatId).setValue(chatId);
      tgSend_(chatId, 'تم التحقق من رقمك وتم الربط ✅\\nتم ربط تيليجرامك بحساب ابنك ' + st.name + ' بنجاح — ستصلك تقارير تقدمه هنا تلقائيًا، وتقدر تكتب لي أي رسالة للمعلم المشرف وهتوصله فورًا.', removeKeyboard_());
      return;
    }
    clearPendingLink_(chatId);
    if (isRejectedStatus_(st.status)) {
      tgSend_(chatId, 'تسجيل الطالب ' + st.name + ' اتلغى بالرفض قبل كده — لو عاوز تسجّله من جديد، ابدأ التسجيل من المنصة وافتح رابط ربط ولي الأمر الجديد.', removeKeyboard_());
      return;
    }
    setParentVerified_(chatId, String(st.code));
    var approveBtnRes = tgSend_(chatId,
      'تم التحقق من رقمك ✅\\n\\nالخطوة التانية: الموافقة\\n' +
      'هل أنت ولي أمر الطالب ' + st.name + '؟ وهل توافق على إنشاء حساب له على منصة أكاديمية ICT؟\\n' +
      'بموافقتك يتفعّل حسابه ويوصلك كود الطالب الدائم هنا، وتتفعّل لك متابعة تقدمه ومراسلة المعلم من هنا مباشرة.',
      { inline_keyboard: [[
        { text: '✅ أوافق على التسجيل', callback_data: 'approve:' + st.code },
        { text: '❌ أرفض', callback_data: 'reject:' + st.code }
      ]] });
    if (!tgDelivered_(approveBtnRes)) {
      tgSend_(chatId,
        'تم التحقق من رقمك ✅ — اضغط «✅ أوافق على التسجيل» عشان يتفعّل حساب الطالب ' + st.name + ' ويوصلك كوده الدائم هنا.',
        { inline_keyboard: [[
          { text: '✅ أوافق على التسجيل', callback_data: 'approve:' + st.code },
          { text: '❌ أرفض', callback_data: 'reject:' + st.code }
        ]] });
    }
    return;
  }
  // ربط الطالب
  if (st.studentChat && String(st.studentChat) !== String(chatId)) {
    clearPendingLink_(chatId);
    tgSend_(chatId, 'حساب الطالب مربوط بالفعل برقم تليجرام آخر — الربط مرفوض.', removeKeyboard_());
    return;
  }
  if (!phonesMatch_(st.studentPhone, phone)) {
    setPendingLink_(chatId, pending);
    tgSend_(chatId,
      'الرقم اللي شاركته مش مطابق لرقم هاتف الطالب المسجل وقت التسجيل — فالربط مش هيكمل.\\n' +
      'لازم تفتح رابط ربط الطالب من موبايلك إنت وتشارك رقمك المسجل من زر «📱 تأكيد رقم الطالب» تحت.',
      contactKeyboard_('📱 تأكيد رقم الطالب'));
    return;
  }
  // رسالة تحقق توصل فعلًا قبل حفظ الشات وقبل «تم الربط»
  if (String(st.studentChat) !== String(chatId) && !verifyLinkChat_(chatId, 'الطالب')) {
    setPendingLink_(chatId, pending);
    tgSend_(chatId, 'لسه ما قدرناش نتأكد إن رسالة التحقق وصلت تيليجرامك — الربط ما اتحفظش و«تم الربط» لسه ما اتبعتتش. فك حظر البوت لو حاظره، وبعدين شارك رقمك تاني من زر «📱 تأكيد رقم الطالب» تحت.', contactKeyboard_('📱 تأكيد رقم الطالب'));
    return;
  }
  found.sheet.getRange(found.row, COL.studentChat).setValue(chatId);
  clearPendingLink_(chatId);
  tgSend_(chatId, 'أهلًا بك ' + st.name + ' 🎓\\nتم التحقق من رقمك وتم الربط ✅ — سيصلك تنبيه قبل كل محاضرة بـ30 دقيقة، وتقارير تقدمك بعد كل امتحان.', removeKeyboard_());
}

// ربط تيليجرام المعلم المشرف: يحفظ Chat ID ويرسل رسالة «تم الربط».
// يُستدعى بعد ما البوت يطلب الكود من رابط ?start=teacher ويكتبه
// المعلم، ومن إرسال الكود كرسالة عادية على السواء — لأن تيليجرام
// لا يرسل حمولة /start إن كان البوت مفتوحًا عند المعلم من قبل.
function linkTeacher_(chatId, rawCode) {
  var tch = teacher_();
  var code = normalizePhone_(rawCode);
  if (!tch) {
    tgSend_(chatId, 'لسه مفيش معلم مشرف مسجّل على المنصة — سجّل المعلم أولًا من شاشة دخول المنصة، وبعدين اربط تيليجرامك بكود المعلم.');
    return false;
  }
  if (!code || String(tch.code) !== code) {
    tgSend_(chatId, 'عذرًا — الكود اللي بعتّه مش مطابق لكود المعلم المسجّل عندنا. هتلاقي كودك الصحيح في أعلى لوحة تحكم المعلم على المنصة — اكتبه هنا تاني زي ما هو (4 أرقام) وهيتم الربط فورًا وتوصلك رسالة «تم الربط».');
    return false;
  }
  var already = String(tch.chatId) === String(chatId);
  // رسالة تحقق توصل فعلًا قبل حفظ الشات وقبل «تم الربط» — والربط
  // القائم على نفس الشات ما بيتمسش ولا يتعاد اختباره.
  if (!already && !verifyLinkChat_(chatId, 'المعلم المشرف')) {
    setPendingLink_(chatId, { kind: 'teacher' });
    tgSend_(chatId, 'لسه ما قدرناش نتأكد إن رسالة التحقق وصلت تيليجرامك — الربط ما اتحفظش و«تم الربط» لسه ما اتبعتتش. فك حظر البوت لو حاظره، وبعدين اكتب كودك الـ4 أرقام هنا تاني.');
    return false;
  }
  clearPendingLink_(chatId);
  PropertiesService.getScriptProperties().setProperty('TEACHER_CHAT_ID', String(chatId));
  // v7: يُحدَّث Chat ID أيضًا في ورقة «المعلم_المشرف» حتى تبقى بيانات
  // المعلم كاملة ومرئية داخل الشيت نفسه (دون مساس بوقت التسجيل).
  try {
    var tRow = teacherSheetRow_();
    if (tRow) tRow.sheet.getRange(tRow.row, 4).setValue(String(chatId));
  } catch (e) { /* الربط تم في الخصائص على أي حال */ }
  tgSend_(chatId, already
    ? 'تيليجرامك مربوط بالفعل بحساب المعلم المشرف ✅ — ستصلك هنا رسائل أولياء الأمور وتنبيهات المنصة.'
    : 'أهلًا بك أستاذنا ' + tch.name + ' 👨‍🏫\\nتم الربط ✅\\nتم ربط تيليجرامك بنجاح بحساب المعلم المشرف — ستصلك هنا رسائل أولياء الأمور وتنبيهات المنصة، وردودك عليهم تتم من لوحة المعلم (صندوق رسائل أولياء الأمور).');
  return true;
}

// معالجة تحديثات البوت: كل رابط يدخل على خطوات دوره هو بس —
// المعلم ?start=teacher فيُطلب منه الكود ثم «تم الربط»؛ ولي الأمر
// ?start=<كود الطالب> فيتحقق البوت من رقمه أولًا وبعدها بس «أوافق»؛
// الطالب ?start=student_<الكود> فيتحقق البوت من رقمه ثم يربطه.
// + مشاركة الرقم (contact) + أزرار الموافقة/الرفض + رسائل ولي الأمر.
function handleTelegramUpdate_(update) {
  if (update.message) {
    var chatId = update.message.chat.id;
    // مشاركة الرقم من زر «تأكيد الرقم» (ولي أمر أو طالب)
    if (update.message.contact) {
      handleContact_(update.message);
      return;
    }
    if (!update.message.text) return;
    var text = String(update.message.text);
    if (text.indexOf('/start') === 0) {
      var parts = text.split(' ');
      var param = parts.length > 1 ? parts[1].trim() : '';
      if (!param) {
        // /start وحدها (البوت الأصلي): المعلم يدخل ربط المعلم من
        // الزر، وولي الأمر والطالب يفتح كل واحد رابط الربط الخاص بيه.
        var tBare = teacher_();
        if (tBare && String(tBare.chatId) === String(chatId)) {
          tgSend_(chatId, 'أهلًا بك أستاذنا ' + tBare.name + ' 👨‍🏫\\nتيليجرامك مربوط بالفعل بحساب المعلم المشرف ✅ — ستصلك هنا رسائل أولياء الأمور وتنبيهات المنصة.');
          return;
        }
        tgSend_(chatId,
          'أهلًا بك في بوت «أكاديمية ICT» 🎓\\n\\n' +
          '👨‍🏫 لو إنت المعلم المشرف: اضغط زر «ربط المعلم المشرف» تحت، والبوت هيطلب منك كود المعلم الـ4 أرقام — اكتبه وهيتم الربط وتوصلك رسالة «تم الربط».\\n\\n' +
          '👨‍👩‍👦 ولو إنت ولي أمر: افتح رابط ربط ولي الأمر اللي وصلك من المنصة واضغط Start، وكمل خطواته: تأكيد رقمك الأول وبعدين «أوافق».\\n' +
          '🎓 ولو إنت طالب: افتح رابط ربط الطالب الخاص بيك من المنصة واضغط Start، وكمل خطوة تأكيد رقم الطالب.',
          { inline_keyboard: [[{ text: '👨‍🏫 ربط المعلم المشرف', callback_data: 'teacher_link' }]] });
        return;
      }
      // (أ) ربط المعلم المشرف: رابط المعلم ?start=teacher يدخل على
      // ربط المعلم على طول — البوت يطلب الكود، والمعلم يكتبه،
      // فيتم الربط وتأتيه رسالة «تم الربط». (قبل v11 كانت كلمة
      // teacher بتقع في فرع ولي الأمر كأنها كود طالب فلا يحصل شيء.)
      if (param === 'teacher') {
        promptTeacherCode_(chatId);
        return;
      }
      // صيغة قديمة احتياطية: teacher_<كود المعلم>
      if (param.indexOf('teacher_') === 0) {
        linkTeacher_(chatId, param.substring(8));
        return;
      }
      // (ب) ربط الطالب: ?start=student_<كود الطالب> — تأكيد الرقم الأول
      if (param.indexOf('student_') === 0) {
        var sCode = param.substring(8);
        var fS = findStudent_(sCode);
        if (!fS) {
          tgSend_(chatId, 'عذرًا — كود الطالب «' + sCode + '» غير موجود عندنا. تأكد أنك أكملت التسجيل في المنصة أولًا، وبعدين افتح رابط ربط الطالب من لوحتك.');
          return;
        }
        var stS = studentRow_(fS);
        if (stS.studentChat && String(stS.studentChat) === String(chatId)) {
          tgSend_(chatId, 'أهلًا بك ' + stS.name + ' 🎓\\nتم التحقق من رقمك وربط حسابك بنجاح ✅ — تيليجرامك مربوط بالفعل، وسيصلك تنبيه قبل كل محاضرة وتقارير تقدمك.');
          return;
        }
        if (stS.studentChat && String(stS.studentChat) !== String(chatId)) {
          tgSend_(chatId, 'حساب الطالب مربوط بالفعل برقم تليجرام آخر — الربط مرفوض.');
          return;
        }
        askStudentNumber_(chatId, stS);
        return;
      }
      // (ج) ربط ولي الأمر: ?start=<كود الطالب الـ4 أرقام> — تأكيد
      // الرقم الأول، وبعد التحقق بس تظهر «أوافق». Chat ID لا يُحفظ
      // قبل التحقق، والرابط لوحده مش بوابة: الرقم المطابق هو البوابة.
      if (!/^[0-9]{4}$/.test(param)) {
        tgSend_(chatId, 'افتح رابط الربط الخاص بيك من المنصة واضغط Start: المعلم من رابط ربط المعلم، وولي الأمر من رابط ربط ولي الأمر، والطالب من رابط ربط الطالب — وكل رابط هيدخّلك على خطواته هو بس.');
        return;
      }
      var found = findStudent_(param);
      if (!found) {
        tgSend_(chatId, 'عذرًا — كود الطالب «' + param + '» غير موجود عندنا. تأكد أن ابنك أكمل خطوة إدخال رقمك في المنصة أولًا، وبعدين افتح رابط ربط ولي الأمر من جديد.');
        return;
      }
      var st = studentRow_(found);
      if (st.chatId && String(st.chatId) !== String(chatId)) {
        tgSend_(chatId, 'حساب ولي الأمر مربوط بالفعل برقم تليجرام آخر — الربط مرفوض.');
        return;
      }
      if (isRejectedStatus_(st.status)) {
        tgSend_(chatId, 'تسجيل الطالب ' + st.name + ' اتلغى بالرفض قبل كده — لو عاوز تسجّله من جديد، ابدأ التسجيل من المنصة وافتح رابط ربط ولي الأمر الجديد.');
        return;
      }
      if (isApprovedStatus_(st.status) && st.chatId && String(st.chatId) === String(chatId)) {
        // الكود أُرسل لولي الأمر مرة واحدة فقط لحظة الموافقة — لا يُعاد
        // إرساله هنا؛ هو محفوظ أيضًا في بريد الطالب الإلكتروني.
        tgSend_(chatId, 'حساب ابنك ' + st.name + ' مفعّل بالفعل وتيليجرامك مربوط ✅\\nكود الدخول الدائم وصلك في رسالة التفعيل وقت موافقتك، وهو محفوظ أيضًا في بريد ابنك الإلكتروني.\\nوستصلك تقارير تقدمه هنا تلقائيًا — وتقدر تكتب لي أي رسالة للمعلم المشرف وهتوصله فورًا.');
        return;
      }
      askParentNumber_(chatId, st, isApprovedStatus_(st.status) ? 'link_approved' : 'approve');
      return;
    }
    var trimmed = text.trim();
    var pending = getPendingLink_(chatId);
    // (د) المعلم كتب الكود بعد ما البوت طلبه منه
    if (pending && pending.kind === 'teacher') {
      var teacherDigits = normalizePhone_(trimmed);
      if (/^[0-9]{4}$/.test(teacherDigits) && /^[0-9٠-٩۰-۹]{4}$/.test(trimmed)) {
        if (!linkTeacher_(chatId, teacherDigits)) setPendingLink_(chatId, { kind: 'teacher' });
      } else {
        setPendingLink_(chatId, { kind: 'teacher' });
        tgSend_(chatId, '👨‍🏫 اكتب كود المعلم الـ4 أرقام بس هنا كرسالة عادية، وهيتم الربط فورًا وتوصلك رسالة «تم الربط».');
      }
      return;
    }
    // (هـ) ولي أمر أو طالب مستني تأكيد الرقم وكتب نص بدل الزر:
    // نرجّعه لزر التأكيد — إلا لو هو ولي أمر معروف أصلًا أو المعلم
    // المربوط، فدول رسايلهم الحرة بتكمل عادي تحت.
    if (pending && (pending.kind === 'parent' || pending.kind === 'student')) {
      var tchKnown = teacher_();
      var isKnownTeacher = !!(tchKnown && String(tchKnown.chatId) === String(chatId));
      if (!isKnownTeacher && !findStudentByParentChat_(chatId)) {
        var fP = findStudent_(pending.code);
        if (fP) {
          var stP2 = studentRow_(fP);
          if (pending.kind === 'parent') askParentNumber_(chatId, stP2, pending.purpose || 'approve');
          else askStudentNumber_(chatId, stP2);
        } else {
          clearPendingLink_(chatId);
          tgSend_(chatId, 'افتح رابط الربط الخاص بيك من المنصة واضغط Start وكمل خطواته من زر «تأكيد الرقم».');
        }
        return;
      }
    }
    // (و) احتياطي: المعلم يبعت كوده كرسالة عادية من غير رابط
    // (تيليجرام لا يرسل حمولة /start لو البوت مفتوح عنده من قبل)
    if (trimmed.indexOf('teacher_') === 0) { linkTeacher_(chatId, trimmed.substring(8)); return; }
    var digitsOnly = normalizePhone_(trimmed);
    if (/^[0-9]{4}$/.test(digitsOnly) && /^[0-9٠-٩۰-۹]{4}$/.test(trimmed)) {
      var tchTry = teacher_();
      if (tchTry && digitsOnly === String(tchTry.code)) { linkTeacher_(chatId, digitsOnly); return; }
      if (findStudent_(digitsOnly)) {
        tgSend_(chatId, 'ده كود طالب — الربط مش بيتم بكتابة الكود هنا.\\n👨‍👩‍👦 ولي الأمر: افتح رابط ربط ولي الأمر من المنصة واضغط Start، وكمل: تأكيد رقمك الأول وبعدين «أوافق».\\n🎓 الطالب: افتح رابط ربط الطالب من لوحتك واضغط Start، وكمل خطوة تأكيد رقم الطالب.');
        return;
      }
      if (!findStudentByParentChat_(chatId)) {
        tgSend_(chatId, 'الكود ده مش مطابق لكود المعلم المسجّل عندنا.\\n👨‍🏫 لو إنت المعلم المشرف: افتح رابط ربط المعلم من المنصة واضغط Start، والبوت هيطلب منك الكود — اكتبه وهيتم الربط وتوصلك رسالة «تم الربط».\\nولو إنت ولي أمر أو طالب: افتح رابط الربط الخاص بيك من المنصة وكمل خطواته.');
        return;
      }
    }
    // (ز) رسالة نصية حرة: إن كانت من المعلم المشرف فهي ردّه على
    // ولي أمر من تيليجرام (يرد على الرسالة الممرَّرة إليه) فيصل ولي
    // الأمر ويتسجل تحت رسالته في الصندوقين؛ وإن كانت من ولي أمر
    // معروف تُحفظ للمعلم وتُمرَّر له.
    var tchNow = teacher_();
    if (tchNow && String(tchNow.chatId) === String(chatId)) {
      handleTeacherTelegramReply_(update.message, text);
      return;
    }
    var byParent = findStudentByParentChat_(chatId);
    if (byParent) {
      var stP = studentRow_(byParent);
      logParentMessage_(stP, text);
      tgSend_(chatId, 'وصلت رسالتك للمعلم المشرف ✉️ — هيشوفها في صندوق رسائل أولياء الأمور وردّه هيوصلك هنا.');
      return;
    }
    tgSend_(chatId, 'افتح رابط الربط الخاص بيك من المنصة واضغط Start: المعلم من رابط ربط المعلم (البوت هيطلب الكود)، وولي الأمر من رابط ربط ولي الأمر (تأكيد الرقم وبعدين «أوافق»)، والطالب من رابط ربط الطالب (تأكيد رقم الطالب).');
    return;
  }
  // (ح) ضغط زر: ربط المعلم، أو موافقة/رفض ولي الأمر بعد تحقق الرقم
  if (update.callback_query) {
    var cq = update.callback_query;
    var data = String(cq.data || '');
    var cChat = cq.message.chat.id;
    if (data === 'teacher_link') {
      tgCall_('answerCallbackQuery', { callback_query_id: cq.id, text: 'ربط المعلم المشرف 👨‍🏫' });
      promptTeacherCode_(cChat);
      return;
    }
    var sep = data.indexOf(':');
    if (sep > 0) {
      var action = data.substring(0, sep);
      var cCode = data.substring(sep + 1);
      var f2 = findStudent_(cCode);
      if (!f2) {
        tgCall_('answerCallbackQuery', { callback_query_id: cq.id, text: 'الطالب غير موجود عندنا' });
        return;
      }
      var s2 = studentRow_(f2);
      if (action === 'approve' || action === 'reject') {
        if (isApprovedStatus_(s2.status)) {
          // موافقة مكررة: الحساب مفعّل والكود أُرسل مرة واحدة من قبل —
          // لا يُرسل الكود مرة ثانية أبدًا.
          tgCall_('answerCallbackQuery', { callback_query_id: cq.id, text: 'حساب الطالب مفعّل بالفعل ✅' });
          return;
        }
        if (isRejectedStatus_(s2.status)) {
          tgCall_('answerCallbackQuery', { callback_query_id: cq.id, text: 'التسجيل ده اتلغى بالرفض قبل كده' });
          return;
        }
        if (s2.chatId && String(s2.chatId) !== String(cChat)) {
          tgCall_('answerCallbackQuery', { callback_query_id: cq.id, text: 'حساب ولي الأمر مربوط برقم تليجرام آخر — الربط مرفوض' });
          return;
        }
        // «أوافق» ما بتشتغلش أبدًا قبل التحقق من رقم ولي الأمر:
        // زر قديم من رسالة قبل التحقق (أو بعد انتهاء مهلته) يرجّع
        // ولي الأمر لخطوة تأكيد الرقم الأول.
        if (!isParentVerified_(cChat, String(s2.code))) {
          tgCall_('answerCallbackQuery', { callback_query_id: cq.id, text: 'لازم تأكيد رقمك الأول قبل الموافقة' });
          askParentNumber_(cChat, s2, 'approve');
          return;
        }
        if (action === 'approve' && String(s2.chatId) !== String(cChat) && !verifyLinkChat_(cChat, 'ولي الأمر')) {
          tgCall_('answerCallbackQuery', { callback_query_id: cq.id, text: 'لسه بنتحقق إن رسالة التأكيد وصلت تيليجرامك — فك حظر البوت واضغط «أوافق» تاني' });
          tgSend_(cChat, 'لسه ما قدرناش نتأكد إن رسالة التحقق وصلت تيليجرامك — الموافقة ما اتسجلتش و«تم الربط» لسه ما اتبعتتش. فك حظر البوت لو حاظره، وبعدين اضغط «✅ أوافق على التسجيل» تاني.',
            { inline_keyboard: [[
              { text: '✅ أوافق على التسجيل', callback_data: 'approve:' + s2.code },
              { text: '❌ أرفض', callback_data: 'reject:' + s2.code }
            ]] });
          return;
        }
        clearParentVerified_(cChat, String(s2.code));
        clearPendingLink_(cChat);
        if (action === 'approve') {
          f2.sheet.getRange(f2.row, COL.status).setValue('موافق ومفعّل');
          f2.sheet.getRange(f2.row, COL.chatId).setValue(cChat);
          tgCall_('answerCallbackQuery', { callback_query_id: cq.id, text: 'تمت الموافقة وتفعيل الحساب ✅' });
          // كود الابن (4 أرقام) يصل ولي الأمر تلقائيًا على تيليجرام لحظة
          // الموافقة — مرة واحدة فقط، في هذا الانتقال من الانتظار إلى
          // «موافق ومفعّل» تحديدًا.
          tgSend_(cChat,
            'تمت موافقتك وتم الربط ✅\\nتم إنشاء حساب الطالب ' + s2.name + ' بنجاح.\\n' +
            'كود الطالب الدائم هو: ' + s2.code + '\\n' +
            'سيستخدمه الطالب للدخول بالاسم والكود فقط، وتدخل أنت للمتابعة من المنصة بنفس الكود ورقمك — وستصلك تقارير تقدمه هنا تلقائيًا، وتقدر تراسل المعلم من هنا في أي وقت.',
            removeKeyboard_());
        } else {
          f2.sheet.getRange(f2.row, COL.status).setValue('مرفوض');
          if (s2.chatId && String(s2.chatId) === String(cChat)) {
            f2.sheet.getRange(f2.row, COL.chatId).setValue('');
          }
          tgCall_('answerCallbackQuery', { callback_query_id: cq.id, text: 'تم تسجيل الرفض وإلغاء التسجيل' });
          tgSend_(cChat, 'تم إلغاء تسجيل الطالب ' + s2.name + ' بناءً على رفضك — لن يُنشأ أي حساب.', removeKeyboard_());
        }
      }
    }
  }
}

/* ---------------- رسائل Gmail بالتنسيق الغني (إصلاح v7) ----------------
   Mai لاحظت أن رسائل Gmail بقت أبسط مما كانت عليه — فكل بريد يُرسل من
   v7 بجسم HTML ملوّن بهوية المنصة (ترويسة زمردية، اسم ذهبي، الكود داخل
   صندوق ذهبي منقّط كبير وواضح) مع بقاء الجسم النصي العادي نسخة
   احتياطية لمن لا يعرض HTML. */
function emailHtml_(heading, codeValue, lines) {
  var rows = '';
  for (var i = 0; i < lines.length; i++) {
    rows += '<p style="margin:0 0 10px;font-size:15px;line-height:1.9;color:#20364e">' + lines[i] + '</p>';
  }
  var codeBox = '';
  if (codeValue) {
    codeBox = '<div style="margin:20px 0 8px;text-align:center"><span style="display:inline-block;background:#fdf6dd;border:2px dashed #d4af37;border-radius:14px;padding:14px 36px;font-size:32px;font-weight:bold;letter-spacing:8px;color:#7a5b00">' + codeValue + '</span></div>';
  }
  return '<div dir="rtl" style="font-family:Tahoma,Arial,sans-serif;background:#e6edf7;padding:26px 12px">' +
    '<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #d3def5;box-shadow:0 10px 30px rgba(10,23,48,0.12)">' +
    '<div style="background:#0d2a3d;padding:24px 20px;text-align:center">' +
    '<div style="font-size:36px;line-height:1">🎓</div>' +
    '<div style="color:#f3d67b;font-size:22px;font-weight:bold;margin-top:8px">أكاديمية ICT</div>' +
    '<div style="color:#aec6dc;font-size:12px;margin-top:5px">منصة ICT للصفين الأول والثاني الثانوي (نظام البكالوريا)</div>' +
    '</div>' +
    '<div style="padding:26px 24px">' +
    '<h2 style="margin:0 0 14px;font-size:18px;color:#0d2a3d">' + heading + '</h2>' +
    rows + codeBox +
    '<p style="margin:18px 0 0;font-size:12px;line-height:1.8;color:#7f97ac">هذه رسالة آلية من منصة «أكاديمية ICT» — احتفظ بها للرجوع إلى كودك في أي وقت، ولا تشارك كودك مع أي شخص.</p>' +
    '</div></div></div>';
}

/* ---------------- نقطة الدخول ---------------- */

// فحص سريع من المتصفح + إنشاء الأوراق عند أول زيارة
function doGet(e) {
  ensureSheets_();
  return json_({ ok: true, app: 'أكاديمية ICT', sheets: SHEETS.length, bridge: 'v11' });
}

function doPost(e) {
  // إصلاح «الجسر يرد من أول مرة» (2026-12-16): القفل كان بيتحجز
  // لكل طلب بما فيه التنبيهات والفحوصات اللي مبتكتبش في الشيت،
  // فالتنبيه كان بيستنى ورا دورة البولينج لحد ما waitLock يقع
  // بخطأ وميوصلش. دلوقتي: الفحوصات والتنبيهات (قراءة + إرسال
  // تيليجرام بس) بتشتغل من غير قفل خالص فترد فورًا، والكتابات
  // بس هي اللي بتاخد القفل — وبتنتظره 55 ثانية بدل 20 عشان
  // متقعش بخطأ وهي مستنية دورها.
  var data = JSON.parse(e.postData.contents);
  var act0 = data.action || data.type || '';
  var noLock = { 'check_teacher_lock': 1, 'check_teacher_telegram': 1, 'check_student_telegram': 1, 'check_approval': 1, 'send_lecture_reminder': 1, 'send_exam_reminder': 1, 'send_study_reminder': 1, 'get_parent_messages': 1, 'get_homework': 1, 'get_homework_submissions': 1, 'get_challenge_leaderboard': 1, 'check_bot_identity': 1, 'verify_link_chat': 1 };
  var lock = null;
  if (!noLock[act0]) {
    lock = LockService.getScriptLock();
    lock.waitLock(55000);
  }
  try {

    // (0أ) منع تكرار رد البوت (v14): تليجرام قد يُعيد تسليم نفس
    // التحديث (نفس update_id) إذا تأخر رد الـ Webhook أو انقطع،
    // فيرد البوت على الرسالة نفسها أكثر من مرة. نتذكّر كل update_id
    // في CacheService قبل أي معالجة، وأي تحديث مكرر يُتخطّى فورًا
    // بإرجاع {ok:true, duplicate:true} دون إرسال أي رسالة.
    if (data.update_id !== undefined && data.update_id !== null) {
      var updCache = CacheService.getScriptCache();
      var updKey = 'upd_' + data.update_id;
      if (updCache.get(updKey)) {
        return json_({ ok: true, duplicate: true });
      }
      updCache.put(updKey, '1', 21600);
    }

    // (0) تحديثات بوت تيليجرام (Webhook) تأتي في نفس نقطة الدخول
    if (data.update_id !== undefined || data.message || data.callback_query) {
      handleTelegramUpdate_(data);
      return json_({ ok: true });
    }

    var action = data.action || data.type || '';

    // (1) إرسال رمز التحقق OTP عبر Gmail — لا يظهر على الشاشة أبدًا
    // الرمز الذي يُرسل هو رمز المنصة نفسه حرفيًا (6 أرقام، كما جاء في
    // الطلب) — لا يُولَّد أي رمز آخر هنا أبدًا. وتُرجع الاستجابة طول
    // الرمز فعليًا (codeLength) لتتحقق المنصة أنه 6 أرقام.
    if (action === 'send_email_otp' || action === 'otp') {
      var otpCode = String(data.code || data.otp || '').replace(/\\D/g, '');
      MailApp.sendEmail({
        to: data.email,
        subject: 'رمز التحقق — منصة أكاديمية ICT',
        body: 'أهلًا بك في منصة «أكاديمية ICT» لمادة ICT.\\n\\n' +
              'رمز التحقق الخاص بك هو: ' + otpCode + '\\n\\n' +
              'أدخله في المنصة خلال 10 دقائق لإتمام تسجيل الدخول.\\n' +
              'إن لم تطلب هذا الرمز، تجاهل هذه الرسالة.',
        htmlBody: emailHtml_('رمز التحقق الخاص بك 🔐', otpCode, [
          'أهلًا بك في منصة «أكاديمية ICT» لمادة ICT.',
          'أدخل رمز التحقق التالي في المنصة خلال <b>10 دقائق</b> لإتمام تسجيل الدخول:',
          'إن لم تطلب هذا الرمز، تجاهل هذه الرسالة تمامًا.'
        ])
      });
      return json_({ status: 'sent', codeLength: otpCode.length });
    }

    // (2) فحص قفل المعلم الوحيد — يفتح شاشة تسجيل المعلم أو يغلقها
    if (action === 'check_teacher_lock') {
      var t0 = teacher_();
      return json_({ isLocked: !!t0, teacherName: t0 ? t0.name : '', ok: true });
    }

    // (2أ-2) هوية بوت الاسكريبت — المنصة بتسأل قبل حفظ التوكن اللي
    // اتحط بنفسه من المنصة عشان تتأكد إنه هو نفسه اللي في
    // الاسكريبت (Mai, 2026-12-16). الرد فيه اسم البوت ورقمه وبصمة
    // SHA-256 مشفّرة للتوكن مع رقم عشوائي من المنصة — التوكن نفسه
    // عمره ما بيطلع من الاسكريبت أبدًا.
    if (action === 'check_bot_identity') {
      var bt = botToken_();
      if (!bt) return json_({ ok: false, status: 'no_token_in_script' });
      var me = tgCall_('getMe', {});
      var r = (me && me.ok && me.result) ? me.result : {};
      var nonce = String(data.nonce || '');
      var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bt + ':' + nonce, Utilities.Charset.UTF_8);
      var fp = digest.map(function (b) { var v = (b + 256) % 256; return ('0' + v.toString(16)).slice(-2); }).join('');
      return json_({ ok: true, botId: r.id ? String(r.id) : '', botUsername: r.username || '', tokenFingerprint: fp });
    }

    // (2ب) حالة ربط تيليجرام المعلم — تعرضها لوحة المعلم في المنصة
    if (action === 'check_teacher_telegram') {
      var tL = teacher_();
      return json_({ linked: !!(tL && tL.chatId), teacherChat: tL ? String(tL.chatId || '') : '', ok: true });
    }

    // (2ج) حالة ربط تيليجرام الطالب نفسه — المنصة تسأل بـ studentCode
    // والرد يعتمد فقط على Student_Chat_ID المحفوظ في ورقة «الطلاب»:
    // لو موجود يبقى الطالب ربط تيليجرامه فعلًا من البوت، وبطاقة الربط
    // في لوحته تختفي نهائيًا؛ ولو فاضي يبقى لسه ما ربطش والبطاقة تفضل.
    if (action === 'check_student_telegram') {
      // إصلاح v11: findStudent_ بيرجع {sheet,row} — لازم نقرأ الصف
      // نفسه بـ studentRow_، وإلا studentChat دايمًا undefined
      // والمنصة عمرها ما تعرف إن الطالب ربط فعلًا.
      var fL = findStudent_(data.studentCode || data.code || '');
      var rowL = fL ? studentRow_(fL) : null;
      return json_({ linked: !!(rowL && rowL.studentChat), studentChat: rowL ? String(rowL.studentChat || '') : '', parentChat: rowL ? String(rowL.chatId || '') : '', ok: true });
    }

    // (2د) تحقق وصول الربط (Mai, 2026-12-16): المنصة بتطلب رسالة
    // تحقق لشات دور معين قبل ما تعتمد أي ربط جديد أو تعرض «تم
    // الربط» — الاسكريبت يبعتها من توكنه هو ويرد delivered بس لو
    // تيليجرام أكد الوصول فعلًا. الشات بييجي من المنصة أو يتحل من
    // الشيت/الخصائص حسب الدور وكود الطالب.
    if (action === 'verify_link_chat') {
      var vRole = String(data.role || '');
      var vChat = String(data.chatId || '');
      if (!vChat && vRole === 'teacher') {
        var tV = teacher_();
        vChat = tV ? String(tV.chatId || '') : '';
      }
      if (!vChat && (vRole === 'student' || vRole === 'parent')) {
        var fV = findStudent_(data.studentCode || data.code || '');
        var rowV = fV ? studentRow_(fV) : null;
        vChat = rowV ? String((vRole === 'student' ? rowV.studentChat : rowV.chatId) || '') : '';
      }
      if (!vChat) return json_({ ok: true, delivered: false, status: 'no_chat' });
      var vLabel = vRole === 'teacher' ? 'المعلم المشرف' : vRole === 'parent' ? 'ولي الأمر' : 'الطالب';
      var vText = String(data.text || ('🔎 رسالة تحقق من ربط أكاديمية ICT — بنتأكد إن تيليجرامك (' + vLabel + ') بيستقبل رسائل المنصة فعلًا قبل ما نعتمد الربط. لو وصلتك الرسالة دي يبقى الربط شغال ✅'));
      var vRes = tgSend_(vChat, vText);
      var vOk = tgDelivered_(vRes);
      return json_({ ok: true, delivered: vOk, status: vOk ? 'delivered' : 'failed', messageId: vOk && vRes.result ? String(vRes.result.message_id || '') : '' });
    }

    // (3) تسجيل المعلم المشرف الوحيد (كود 4 أرقام) وقفل التسجيل بعده —
    // v7: تُكتب بياناته أيضًا في ورقة «المعلم_المشرف» داخل الشيت نفسه
    // (كانت في v6 تُحفظ في الخصائص فقط فلا تظهر في الشيت أبدًا)
    if (action === 'register_teacher') {
      var tExist = teacher_();
      if (tExist) return json_({ status: 'locked', teacherName: tExist.name, ok: false });
      var props = PropertiesService.getScriptProperties();
      props.setProperty('TEACHER_CODE', String(data.teacherCode || ''));
      props.setProperty('TEACHER_NAME', String(data.name || ''));
      props.setProperty('TEACHER_EMAIL', String(data.email || ''));
      saveTeacherToSheet_({ code: String(data.teacherCode || ''), name: String(data.name || ''), email: String(data.email || ''), chatId: '', when: new Date() });
      return json_({ status: 'registered', teacherCode: String(data.teacherCode || ''), sheetWritten: true, ok: true });
    }

    // (4) إرسال الكود إلى البريد فورًا (للمعلم عند تسجيله، أو للطالب)
    if (action === 'send_code_email') {
      var isTeacher = data.role === 'teacher';
      var theCode = isTeacher ? (data.teacherCode || data.code || '') : (data.studentCode || data.code || '');
      MailApp.sendEmail({
        to: data.email,
        subject: (isTeacher ? 'كود المعلم الدائم' : 'كود الطالب الدائم') + ' — منصة أكاديمية ICT',
        body: 'أهلًا ' + (data.name || '') + ' 🎓\\n\\n' +
              (isTeacher
                ? 'تم تسجيلك كمعلم مشرف وحيد على منصة «أكاديمية ICT».\\nكود المعلم الدائم الخاص بك (4 أرقام) هو: ' + theCode + '\\n\\nاحفظ هذه الرسالة: دخولك في كل مرة يكون باسمك وكودك فقط من تبويب «دخول المدرس بالكود» — وتسجيل معلم جديد أصبح مقفلًا نهائيًا من الآن.'
                : 'تم تفعيل حسابك على منصة «أكاديمية ICT».\\nكود الطالب الدائم الخاص بك (4 أرقام) هو: ' + theCode + '\\n\\nاحفظ هذه الرسالة: دخولك في كل مرة يكون باسمك وكودك فقط.'),
        htmlBody: emailHtml_(isTeacher ? 'كود المعلم الدائم 👨‍🏫' : 'كود الطالب الدائم 🎓', String(theCode), isTeacher ? [
          'أهلًا ' + (data.name || '') + ' — تم تسجيلك <b>معلمًا مشرفًا وحيدًا</b> على منصة «أكاديمية ICT».',
          'كود المعلم الدائم الخاص بك (4 أرقام) هو:',
          'احفظ هذه الرسالة: دخولك في كل مرة يكون باسمك وكودك فقط من تبويب «دخول المدرس بالكود» — وتسجيل معلم جديد أصبح مقفلًا نهائيًا من الآن. ولربط تيليجرامك: افتح بوت المنصة واكتب له هذا الكود نفسه كرسالة عادية، أو استخدم زر الربط من أعلى لوحة تحكم المعلم.'
        ] : [
          'أهلًا ' + (data.name || '') + ' — تم تفعيل حسابك على منصة «أكاديمية ICT».',
          'كود الطالب الدائم الخاص بك (4 أرقام) هو:',
          'احفظ هذه الرسالة: دخولك في كل مرة يكون باسمك وكودك فقط، دون إيميل أو رمز تحقق جديد.'
        ])
      });
      return json_({ status: 'sent', ok: true });
    }

    // (5) حفظ الطالب مبدئيًا بحالة «بانتظار موافقة ولي الأمر» فور إدخال رقمه
    // الحقول كما ترسلها المنصة: studentCode + parentPhone + studentPhone
    if (action === 'register_pending_student') {
      var ss = ensureSheets_();
      var sheet = ss.getSheetByName('الطلاب');
      var regCode = data.studentCode || data.code;
      var existing = findStudent_(regCode);
      // إعادة الحفظ تحدّث الصف في مكانه من غير ما تمسح أي ربط قائم:
      // Chat ID ولي الأمر والطالب وحالة «موافق ومفعّل» بيتحفظوا زي ما هما.
      var oldRow = existing ? studentRow_(existing) : null;
      var keepStatus = oldRow && isApprovedStatus_(oldRow.status) ? 'موافق ومفعّل' : 'بانتظار موافقة ولي الأمر';
      var rowValues = [regCode, data.name || '', data.grade || '', data.track || '',
        data.email || '', data.parentPhone || data.parentTelegram || '',
        oldRow ? String(oldRow.chatId || '') : '', keepStatus, 0, new Date(),
        data.studentPhone || '', oldRow ? String(oldRow.studentChat || '') : ''];
      if (existing) {
        sheet.getRange(existing.row, 1, 1, rowValues.length).setValues([rowValues]);
      } else {
        sheet.appendRow(rowValues);
      }
      return json_({ status: 'pending_saved', code: regCode, ok: true });
    }

    // (6) التحقق من موافقة ولي الأمر (تضغطه المنصة عند زر الطالب)
    // ترسل المنصة { action, studentCode } فقط، والموافقة تُرد بالحالة
    // الدقيقة «موافق ومفعّل» كما تتوقعها المنصة حرفيًا.
    if (action === 'check_approval') {
      var f = findStudent_(data.studentCode || data.code);
      if (!f) return json_({ status: 'not_found', ok: true });
      var s = studentRow_(f);
      if (isApprovedStatus_(s.status)) return json_({ status: 'موافق ومفعّل', parentChat: String(s.chatId || ''), studentChat: String(s.studentChat || ''), ok: true });
      if (isRejectedStatus_(s.status)) return json_({ status: 'rejected', ok: true });
      return json_({ status: 'بانتظار موافقة ولي الأمر', ok: true });
    }

    // (7) إرسال كود الطالب الدائم إلى بريده لحظة تأكيد الموافقة
    if (action === 'send_student_code_email') {
      MailApp.sendEmail({
        to: data.email,
        subject: 'كود الطالب الدائم — منصة أكاديمية ICT',
        body: 'مبروك ' + (data.name || '') + ' 🎓\\n\\n' +
              'تمت موافقة ولي أمرك وتفعيل حسابك على منصة «أكاديمية ICT».\\n' +
              'كود الطالب الدائم الخاص بك هو: ' + (data.studentCode || data.code) + '\\n\\n' +
              'احفظ هذه الرسالة: دخولك في كل مرة يكون باسمك وكودك فقط، من تبويب «دخول سريع بالكود»، دون إيميل أو رمز تحقق جديد.',
        htmlBody: emailHtml_('كود الطالب الدائم 🎓', String(data.studentCode || data.code || ''), [
          'مبروك ' + (data.name || '') + ' — تمت موافقة ولي أمرك وتفعيل حسابك على منصة «أكاديمية ICT».',
          'كود الطالب الدائم الخاص بك هو:',
          'احفظ هذه الرسالة: دخولك في كل مرة يكون باسمك وكودك فقط، من تبويب «دخول سريع بالكود»، دون إيميل أو رمز تحقق جديد.'
        ])
      });
      return json_({ status: 'email_sent', ok: true });
    }

    // (8) تقرير تقدم الطالب إلى ولي الأمر على تيليجرام
    if (action === 'send_parent_report') {
      var f3 = findStudent_(data.studentCode || data.code);
      if (!f3) return json_({ status: 'not_found', ok: true });
      var s3 = studentRow_(f3);
      if (!s3.chatId) return json_({ status: 'no_parent_chat', ok: true });
      var reportText = data.reportText || '';
      if (!reportText) {
        var pct = data.total ? Math.round((data.score / data.total) * 100) : 0;
        reportText =
          '📊 تقرير تقدم — أكاديمية ICT\\n' +
          'الطالب: ' + s3.name + ' (' + s3.code + ')\\n' +
          'أنهى امتحان: ' + (data.level || '') + ' — النتيجة: ' + data.score + '/' + data.total + ' (' + pct + '٪)\\n' +
          'تقدمه العام في المنهج: ' + (data.progressPct || 0) + '٪\\n' +
          'نسبة انتظامه (آخر 30 يومًا): ' + (data.attendancePct || 0) + '٪';
      }
      tgSend_(s3.chatId, reportText);
      return json_({ status: 'done', ok: true });
    }

    // (9) تنبيه محاضرة (قبلها بـ30 دقيقة) للطالب وولي أمره
    // منع تكرار صارم بمفتاح التذكير (reminderKey) الذي ترسله
    // المنصة: إعادة المحاولة عند «لا رد» لا تُرسل الرسالة مرتين
    // أبدًا، والنتيجة تُرجع منفصلة للطالب وولي الأمر كما أكّدها
    // تيليجرام فعلًا (ok في رد sendMessage) لا مجرد وجود Chat ID.
    if (action === 'send_lecture_reminder') {
      var remCache = CacheService.getScriptCache();
      var remKey = data.reminderKey ? 'rem_' + data.reminderKey : '';
      var f4 = findStudent_(data.studentCode || data.code);
      if (!f4) return json_({ status: 'not_found', ok: true });
      var s4 = studentRow_(f4);
      var remText = '⏰ تنبيه محاضرة — أكاديمية ICT\\n' +
        'الطالب: ' + s4.name + '\\n' +
        'المحاضرة: ' + (data.lectureTitle || '') + '\\n' +
        (data.timingText || 'تبدأ بعد 30 دقيقة — جهّز نفسك!');
      // منع التكرار لكل مستلم على حدة: إعادة المحاولة بعد وصول
      // جزئي تُرسل فقط لمن لم يصله، ولا تكرر على من وصله.
      var stuDone = remKey && remCache.get(remKey + ':student');
      var parDone = remKey && remCache.get(remKey + ':parent');
      var stuRes = (s4.studentChat && !stuDone) ? tgSend_(s4.studentChat, remText) : null;
      var parRes = (s4.chatId && !parDone) ? tgSend_(s4.chatId, remText) : null;
      var stuSent = !!stuDone || !!(stuRes && stuRes.ok === true);
      var parSent = !!parDone || !!(parRes && parRes.ok === true);
      if (remKey && stuSent) remCache.put(remKey + ':student', '1', 21600);
      if (remKey && parSent) remCache.put(remKey + ':parent', '1', 21600);
      return json_({ status: (stuSent || parSent) ? 'reminders_sent' : 'no_chat_yet', ok: true, studentSent: stuSent, parentSent: parSent, studentLinked: !!s4.studentChat, parentLinked: !!s4.chatId });
    }

    // (9ب) تنبيه امتحان (قبله بساعة) للطالب وولي أمره — نفس منع
    // التكرار بالمفتاح ونفس النتيجة المنفصلة لكل مستلم.
    if (action === 'send_exam_reminder') {
      var exCache = CacheService.getScriptCache();
      var exKey = data.reminderKey ? 'rem_' + data.reminderKey : '';
      var f4b = findStudent_(data.studentCode || data.code);
      if (!f4b) return json_({ status: 'not_found', ok: true });
      var s4b = studentRow_(f4b);
      var exText = '⏰ تنبيه امتحان — أكاديمية ICT\\n' +
        'الطالب: ' + s4b.name + '\\n' +
        'الامتحان: ' + (data.examTitle || 'امتحانك القادم') + '\\n' +
        'يبدأ بعد ساعة واحدة — راجع أخطاءك ونقط ضعفك، وجهّز نفسك بهدوء. بالتوفيق!';
      var stuDoneB = exKey && exCache.get(exKey + ':student');
      var parDoneB = exKey && exCache.get(exKey + ':parent');
      var stuResB = (s4b.studentChat && !stuDoneB) ? tgSend_(s4b.studentChat, exText) : null;
      var parResB = (s4b.chatId && !parDoneB) ? tgSend_(s4b.chatId, exText) : null;
      var stuSentB = !!stuDoneB || !!(stuResB && stuResB.ok === true);
      var parSentB = !!parDoneB || !!(parResB && parResB.ok === true);
      if (exKey && stuSentB) exCache.put(exKey + ':student', '1', 21600);
      if (exKey && parSentB) exCache.put(exKey + ':parent', '1', 21600);
      return json_({ status: (stuSentB || parSentB) ? 'reminders_sent' : 'no_chat_yet', ok: true, studentSent: stuSentB, parentSent: parSentB, studentLinked: !!s4b.studentChat, parentLinked: !!s4b.chatId });
    }

    // (9ج) تذكير دراسة نصي — المسار الاحتياطي للتذكيرات: المنصة
    // تلجأ له فقط لو معالج التذكير الأساسي لم يرد أصلًا، فيصل نفس
    // النص للطالب وولي أمره، بمنع تكرار لكل مستلم بنفس مفتاح
    // التذكير فلا يتكرر على من وصله من المسار الأساسي.
    if (action === 'send_study_reminder') {
      var fS = findStudent_(data.studentCode || data.code);
      if (!fS) return json_({ status: 'not_found', ok: true });
      var sS = studentRow_(fS);
      var studyCache = CacheService.getScriptCache();
      var studyKey = data.reminderKey ? 'rem_' + data.reminderKey : '';
      var stuDoneS = studyKey && studyCache.get(studyKey + ':student');
      var parDoneS = studyKey && studyCache.get(studyKey + ':parent');
      var stuResS = (sS.studentChat && !stuDoneS) ? tgSend_(sS.studentChat, data.text || '') : null;
      var parResS = (sS.chatId && !parDoneS) ? tgSend_(sS.chatId, data.text || '') : null;
      var stuSentS = !!stuDoneS || !!(stuResS && stuResS.ok === true);
      var parSentS = !!parDoneS || !!(parResS && parResS.ok === true);
      if (studyKey && stuSentS) studyCache.put(studyKey + ':student', '1', 21600);
      if (studyKey && parSentS) studyCache.put(studyKey + ':parent', '1', 21600);
      return json_({ status: (stuSentS || parSentS) ? 'sent' : 'no_chat_yet', ok: true, studentSent: stuSentS, parentSent: parSentS, studentLinked: !!sS.studentChat, parentLinked: !!sS.chatId });
    }

    // (10) رد المعلم على رسالة ولي أمر بعينها (كل رسالة ليها ردها):
    // الرد يوصل ولي الأمر على تيليجرام مقتبسًا رسالته الأصلية،
    // ويُحفظ في الشيت مربوطًا بها بعلامة [رد على: النص|الوقت]
    // ليرجع مقترنًا بها هي بالذات في get_parent_messages — حتى لو
    // ولي الأمر بعت نفس النص أكتر من مرة، الرد يروح لرسالته هو.
    if (action === 'reply_to_parent') {
      var f5 = findStudent_(data.studentCode || data.code);
      if (!f5) return json_({ status: 'not_found', ok: true });
      var s5 = studentRow_(f5);
      if (!s5.chatId) return json_({ status: 'no_parent_chat', ok: true });
      var orig5 = String(data.originalText || '');
      var origTime5 = Number(data.originalCreatedAt || 0);
      tgSend_(s5.chatId, '✉️ رد المعلم المشرف' + (orig5 ? ' على رسالتك: «' + orig5 + '»' : ' على رسالتك') + ':\\n' + (data.replyText || ''));
      var ssR = ensureSheets_();
      ssR.getSheetByName('رسائل_أولياء_الأمور').appendRow([Utilities.getUuid(), s5.code, new Date(), 'رد المعلم',
        String(data.replyText || '') + (orig5 ? '\\n[رد على: ' + orig5 + (origTime5 > 0 ? '|' + origTime5 : '') + ']' : '')]);
      return json_({ status: 'replied', ok: true });
    }

    // (10ب) إشعار المعلم على تيليجرامه برسالة ولي أمر كتبها من
    // المنصة — الرسالة نفسها محفوظة في صندوق المنصة، فلا تُكتب
    // هنا في الشيت مرة ثانية (كانت تتكرر في الصندوقين). الرسالة
    // الممرَّرة تحمل «مرجع رد» بوقت الرسالة في المنصة حتى لو رد
    // المعلم عليها من تيليجرام يرتبط ردّه بها هي في الصندوقين.
    if (action === 'notify_teacher_parent_message') {
      var fN = findStudent_(data.studentCode || data.code);
      if (!fN) return json_({ status: 'not_found', ok: true });
      var sN = studentRow_(fN);
      var tN = teacher_();
      if (!tN || !tN.chatId) return json_({ status: 'no_teacher_chat', ok: true });
      var refTimeN = Number(data.createdAt || 0) > 0 ? Number(data.createdAt) : Date.now();
      tgSend_(tN.chatId, '✉️ رسالة جديدة من ولي أمر الطالب ' + sN.name + ' (الكود ' + sN.code + '):\\n' + String(data.text || '') + '\\n\\nللرد من تيليجرام: اضغط مطولاً على الرسالة دي واختر «رد» واكتب ردك — هيوصل ولي الأمر ويتسجل تحت رسالته في صندوق المنصة. أو رد من لوحة المعلم ← صندوق رسائل أولياء الأمور.\\n[مرجع الرد: ' + sN.code + '|' + refTimeN + ']');
      return json_({ status: 'sent', ok: true });
    }

    // (11) صندوق رسائل أولياء الأمور: كل رسالة ومعها ردّها الخاص
    // بها (كل رسالة ليها ردها) — الرد يُقترن برسالتها بعلامة
    // [رد على: النص|الوقت] فلا يروح لرسالة تانية بنفس النص،
    // والرد القديم دون علامة لا يُقترن بأي رسالة بالتخمين:
    // الرسالة اللي مفيش رد فعلي مربوط بيها تفضل «منتظر الرد».
    if (action === 'get_parent_messages') {
      var ssM = ensureSheets_();
      var shM = ssM.getSheetByName('رسائل_أولياء_الأمور');
      var lastM = shM.getLastRow();
      var msgs = [];
      if (lastM > 1) {
        var rowsM = shM.getRange(2, 1, lastM - 1, 5).getValues();
        for (var mi = 0; mi < rowsM.length; mi++) {
          var kindM = String(rowsM[mi][3]);
          var codeM = String(rowsM[mi][1]);
          var bodyM = String(rowsM[mi][4]);
          if (kindM === 'رسالة ولي أمر') {
            var fM = findStudent_(codeM);
            msgs.push({
              studentCode: codeM,
              studentName: fM ? studentRow_(fM).name : '',
              text: bodyM,
              replyText: '',
              status: 'منتظر الرد',
              time: parseSheetTime_(rowsM[mi][2])
            });
          } else if (kindM === 'رد المعلم') {
            var marker = bodyM.lastIndexOf('\\n[رد على: ');
            var replyBody = marker >= 0 ? bodyM.substring(0, marker) : '';
            var origBody = marker >= 0 ? bodyM.substring(marker + 10, bodyM.length - 1) : '';
            // العلامة الجديدة فيها وقت الرسالة الأصلية بعد |
            var origTimeM = 0;
            var barM = origBody.lastIndexOf('|');
            if (barM >= 0 && /^\\d+$/.test(origBody.substring(barM + 1))) {
              origTimeM = Number(origBody.substring(barM + 1));
              origBody = origBody.substring(0, barM);
            }
            var targetM = null;
            if (origBody && replyBody.replace(/\\s+/g, '')) {
              for (var mj = 0; mj < msgs.length; mj++) {
                if (msgs[mj].studentCode !== codeM || msgs[mj].replyText) continue;
                if (msgs[mj].text !== origBody) continue;
                // وقت الشيت قد يفقد أجزاء الثانية — المقارنة بالثانية
                if (origTimeM > 0 && Math.floor(msgs[mj].time / 1000) !== Math.floor(origTimeM / 1000)) continue;
                targetM = msgs[mj]; break;
              }
            }
            if (targetM) { targetM.replyText = replyBody; targetM.status = 'تم الرد'; }
            else if (origBody && replyBody.replace(/\\s+/g, '')) {
              // رد على رسالة أصلها في المنصة (مش في الشيت) — مثل رد
              // المعلم من تيليجرام على رسالة كتبها ولي الأمر من
              // لوحته: يرجع للمنصة بعلامة unpairedReply فتربطه هي
              // برسالتها المحفوظة عندها، ولا يضيع ولا يروح لغيرها.
              var fU = findStudent_(codeM);
              msgs.push({
                studentCode: codeM,
                studentName: fU ? studentRow_(fU).name : '',
                text: origBody,
                replyText: replyBody,
                status: 'تم الرد',
                time: origTimeM,
                unpairedReply: true
              });
            }
          }
        }
        if (msgs.length > 100) msgs = msgs.slice(msgs.length - 100);
      }
      return json_({ status: 'ok', ok: true, messages: msgs });
    }

    // (12) تسجيل نشاط المنصة (دخول/درس/امتحان/خطأ/إتقان/رسالة ولي أمر)
    if (action === 'log_activity') {
      var ssA = ensureSheets_();
      var typeA = String(data.type || 'login');
      var sheetNameA = ACTIVITY_SHEET[typeA] || 'سجل_الدخول';
      var shA = ssA.getSheetByName(sheetNameA);
      var tA = cairoNow_(data.cairoTime);
      if (typeA === 'login') {
        var grA = String(data.grade) === '2' ? 'الثاني الثانوي (بكالوريا)' : 'الأول الثانوي';
        var trA = data.track === 'languages' ? 'لغات' : 'عربي';
        shA.appendRow([tA, data.studentCode || '', data.name || '', grA + ' - ' + trA]);
      } else if (typeA === 'lesson') {
        shA.appendRow([tA, data.studentCode || '', data.name || '', data.lessonTitle || data.detail || '', data.status || '', data.methodUsed || '']);
      } else if (typeA === 'exam') {
        shA.appendRow([tA, data.studentCode || '', data.name || '', data.examType || data.detail || '', data.score || '', data.reviewStatus || '']);
      } else if (typeA === 'mistake') {
        shA.appendRow([tA, data.studentCode || '', data.name || '', data.questionId || data.detail || '', data.errorType || '', 'قيد المراجعة']);
      } else if (typeA === 'mastery') {
        shA.appendRow([tA, data.studentCode || '', data.name || '', data.unitName || data.detail || '', data.percentage || '', data.level || '']);
      } else if (typeA === 'parent_message') {
        shA.appendRow([tA, data.studentCode || '', data.name || '', String(data.detail || ''), 'بانتظار الرد', '']);
      }
      return json_({ status: 'logged', ok: true });
    }

    // (13) استقبال حدث من المنصة بمعرّف UUID (بدون تكرار)
    if (action === 'event') {
      var ss2 = ensureSheets_();
      var sheetName = KIND_TO_SHEET[data.kind] || 'سجل_الدخول';
      var sheet2 = ss2.getSheetByName(sheetName);
      var last = sheet2.getLastRow();
      if (last > 1) {
        var uuids = sheet2.getRange(2, 1, last - 1, 1).getValues();
        for (var r = 0; r < uuids.length; r++) {
          if (uuids[r][0] === data.uuid) {
            return json_({ ok: true, duplicate: true });
          }
        }
      }
      sheet2.appendRow([data.uuid, data.studentCode || '', cairoNow_(data.cairoTime), data.payload || '']);
      return json_({ ok: true, stored: true, sheet: sheetName });
    }

    // (14) مزامنة دفعة أحداث دفعة واحدة + استكمال وتصحيح آمن
    // (Mai, 2026-12-16 — «التاريخ والوقت مكتوبين غلط» و«كل حاجه
    // تسجل»): البحث عن UUID الحدث في كل التبويبات مش تبويبه بس،
    // فالحدث الموجود أصلًا (حتى لو في تبويب غلط من تسجيل قديم)
    // ما يتكررش أبدًا، ووقت صفه يتصحح لوقت القاهرة الأصلي اللي
    // المنصة بعتاه من لحظة الحدث نفسها (cairoTime) — والحدث
    // الناقص بس هو اللي يتضاف في تبويبه الصحيح. مفيش وقت بيخترع:
    // التصحيح دايمًا من لحظة الحدث المحفوظة في المنصة.
    if (action === 'batch') {
      var ss3 = ensureSheets_();
      var stored = 0;
      var added = 0;
      var corrected = 0;
      var uuidIndex = {};
      var allSheets3 = ss3.getSheets();
      for (var si3 = 0; si3 < allSheets3.length; si3++) {
        var shIdx = allSheets3[si3];
        var lastIdx = shIdx.getLastRow();
        if (lastIdx < 2) continue;
        var valsIdx = shIdx.getRange(2, 1, lastIdx - 1, 3).getValues();
        for (var ri3 = 0; ri3 < valsIdx.length; ri3++) {
          var uuidIdx = String(valsIdx[ri3][0] || '');
          if (uuidIdx && !uuidIndex[uuidIdx]) {
            uuidIndex[uuidIdx] = { sheet: shIdx, row: ri3 + 2, time: valsIdx[ri3][2] };
          }
        }
      }
      for (var i = 0; i < data.events.length; i++) {
        var ev = data.events[i];
        // ممنوع أي ذكر لتصفير الحسابات في الشيت نهائيًا.
        if (/تصفير|من الصفر|Zero State|fresh start/i.test(String(ev.payload || ''))) { stored++; continue; }
        var evUuid = String(ev.uuid || '');
        var hit3 = evUuid ? uuidIndex[evUuid] : null;
        if (hit3) {
          var wantTime = cairoNow_(ev.cairoTime);
          var haveTime = hit3.time instanceof Date
            ? Utilities.formatDate(hit3.time, 'Africa/Cairo', 'yyyy-MM-dd HH:mm:ss')
            : String(hit3.time || '');
          if (haveTime !== wantTime) {
            hit3.sheet.getRange(hit3.row, 3).setValue(wantTime);
            hit3.time = wantTime;
            corrected++;
          }
          stored++;
          continue;
        }
        var name2 = KIND_TO_SHEET[ev.kind] || 'سجل_الدخول';
        var sh3 = ss3.getSheetByName(name2);
        sh3.appendRow([ev.uuid, ev.studentCode || '', cairoNow_(ev.cairoTime), ev.payload || '']);
        if (evUuid) uuidIndex[evUuid] = { sheet: sh3, row: sh3.getLastRow(), time: cairoNow_(ev.cairoTime) };
        added++;
        stored++;
      }
      return json_({ ok: true, stored: stored, added: added, corrected: corrected });
    }

    // (14ب) تصحيح أوقات الصفوف القديمة (Mai, 2026-12-16): الصفوف
    // اللي اتكتبت قبل كده بخلية تاريخ (Date) كانت بتتعرض بتوقيت
    // الشيت/المشروع فالتاريخ والوقت يبانوا غلط. الخلية نفسها
    // شايلة لحظة الحدث الحقيقية، فبنعيد كتابتها نصًا بتوقيت
    // القاهرة من نفس اللحظة — من غير اختراع أي وقت، ومن غير لمس
    // أي خلية نصية (وقتها الأصلي مش قابل للاسترجاع بأمان فبتفضل
    // زي ما هي). التبويبات دي بس، وعمود الوقت (الثالث) بس.
    if (action === 'fix_sheet_times') {
      var ssF = ensureSheets_();
      var timeTabs = [['سجل_الدخول', 3], ['تقدم_الدروس', 3], ['نتائج_الامتحانات', 3], ['دفتر_الأخطاء', 3], ['خريطة_الإتقان', 3], ['رسائل_أولياء_الأمور', 3], ['لوحة_المؤشرات', 3], ['الواجبات', 1], ['تسليم_الواجبات', 1], ['التحديات', 1]];
      var fixedF = 0;
      for (var ti = 0; ti < timeTabs.length; ti++) {
        var shF = ssF.getSheetByName(timeTabs[ti][0]);
        var timeColF = timeTabs[ti][1];
        if (!shF) continue;
        var lastF = shF.getLastRow();
        if (lastF < 2) continue;
        var timesF = shF.getRange(2, timeColF, lastF - 1, 1).getValues();
        for (var fi = 0; fi < timesF.length; fi++) {
          var cellF = timesF[fi][0];
          if (cellF instanceof Date) {
            shF.getRange(fi + 2, timeColF).setValue(Utilities.formatDate(cellF, 'Africa/Cairo', 'yyyy-MM-dd HH:mm:ss'));
            fixedF++;
          }
        }
      }
      return json_({ ok: true, fixed: fixedF });
    }

    // (14ج) إصلاح شامل لكل خلايا التاريخ والوقت الغلط في كل
    // التبويبات (Mai, 2026-12-16): dryRun بيعدّ ويبلّغ بس، ومن
    // غيره بيحوّل القابل للاسترجاع لصيغة القاهرة الموحدة ويرجع
    // تقرير لكل تبويب + اللي مش قابل للإصلاح بمكانه وقيمته.
    if (action === 'fix_sheet_times_v2') {
      var repT = fixSheetTimesScan_(ensureSheets_(), data.dryRun === true);
      repT.ok = true;
      return json_(repT);
    }

// إصلاح سجلات الشيت (Mai, 2026-12-16): سجلات منظمة بأعمدة
// الترويسات الحقيقية لكل تبويب + حذف الصفوف القديمة اللي اتكتبت
// UUID تحت ترويسة التاريخ + منع تكرار بمفتاح مرجع في عمود مخفي.
function sheetCellText_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, 'Africa/Cairo', 'yyyy-MM-dd HH:mm:ss');
  return String(v === undefined || v === null ? '' : v).trim();
}
function sheetCounts_(ss, headersMap) {
  var counts = {};
  for (var tab in headersMap) {
    var sh = ss.getSheetByName(tab);
    counts[tab] = sh ? Math.max(0, sh.getLastRow() - 1) : 0;
  }
  return counts;
}
if (action === 'sheet_counts') {
  var ss = ensureSheets_();
  var tabsC = data.tabs || [];
  var headersC = {};
  for (var tc = 0; tc < tabsC.length; tc++) headersC[tabsC[tc]] = [];
  return json_({ ok: true, counts: sheetCounts_(ss, headersC) });
}
if (action === 'record_batch_v2') {
  var ss = ensureSheets_();
  var headersMap = data.headers || {};
  var records = data.records || [];
  var repairUuids = {};
  var ru = data.repairUuids || [];
  for (var ui = 0; ui < ru.length; ui++) repairUuids[String(ru[ui])] = true;
  var deletedMisplaced = 0;
  if (ru.length) {
    var allSh = ss.getSheets();
    for (var si2 = 0; si2 < allSh.length; si2++) {
      var shD = allSh[si2];
      var lastD = shD.getLastRow();
      if (lastD < 2) continue;
      var colA = shD.getRange(2, 1, lastD - 1, 1).getValues();
      for (var ri2 = colA.length - 1; ri2 >= 0; ri2--) {
        if (repairUuids[sheetCellText_(colA[ri2][0])]) { shD.deleteRow(ri2 + 2); deletedMisplaced++; }
      }
    }
  }
  var dedupeTabs = { 'دفتر_الأخطاء': true, 'خريطة_الإتقان': true, 'تسليم_الواجبات': true, 'تقدم_الدروس': true };
  var deduped = 0;
  for (var dtab in dedupeTabs) {
    var shX = ss.getSheetByName(dtab);
    var hdrsX = headersMap[dtab] || [];
    if (!shX || !hdrsX.length || shX.getLastRow() < 3) continue;
    var valsX = shX.getRange(2, 1, shX.getLastRow() - 1, hdrsX.length).getValues();
    var seenX = {};
    for (var xi = valsX.length - 1; xi >= 0; xi--) {
      var sigX = valsX[xi].map(sheetCellText_).join('\u0001');
      if (seenX[sigX]) { shX.deleteRow(xi + 2); deduped++; } else { seenX[sigX] = true; }
    }
  }
  var added = 0, adopted = 0, skipped = 0;
  var indexByTab = {};
  function tabIndex_(tab) {
    if (indexByTab[tab]) return indexByTab[tab];
    var hdrs = headersMap[tab] || [];
    var sh = ss.getSheetByName(tab) || ss.insertSheet(tab);
    if (sh.getLastRow() === 0 && hdrs.length) sh.appendRow(hdrs.concat(['مرجع']));
    var refCol = hdrs.length + 1;
    try { sh.hideColumns(refCol); } catch (eHide) {}
    var keys = {}, sigs = {};
    var last = sh.getLastRow();
    if (last > 1) {
      var vals = sh.getRange(2, 1, last - 1, refCol).getValues();
      for (var i = 0; i < vals.length; i++) {
        var k = sheetCellText_(vals[i][refCol - 1]);
        if (k) keys[k] = i + 2;
        var sig = vals[i].slice(0, hdrs.length).map(sheetCellText_).join('\u0001');
        if (!sigs[sig]) sigs[sig] = i + 2;
      }
    }
    indexByTab[tab] = { sh: sh, hdrs: hdrs, refCol: refCol, keys: keys, sigs: sigs };
    return indexByTab[tab];
  }
  for (var r = 0; r < records.length; r++) {
    var rec = records[r];
    if (/تصفير|من الصفر|Zero State|fresh start/i.test((rec.cells || []).join(' '))) { skipped++; continue; }
    var ix = tabIndex_(rec.tab);
    if (ix.keys[rec.key]) { skipped++; continue; }
    var cells = (rec.cells || []).slice(0, ix.hdrs.length);
    while (cells.length < ix.hdrs.length) cells.push('');
    var sigR = cells.map(sheetCellText_).join('\u0001');
    if (ix.sigs[sigR]) {
      ix.sh.getRange(ix.sigs[sigR], ix.refCol).setValue(rec.key);
      ix.keys[rec.key] = ix.sigs[sigR];
      adopted++;
      continue;
    }
    ix.sh.appendRow(cells.concat([rec.key]));
    var newRow = ix.sh.getLastRow();
    ix.keys[rec.key] = newRow;
    ix.sigs[sigR] = newRow;
    added++;
  }
  return json_({
    ok: true, added: added, adopted: adopted, skipped: skipped,
    deletedMisplaced: deletedMisplaced, deduped: deduped,
    counts: sheetCounts_(ss, headersMap)
  });
}

    // (15) ملخص الدرس PDF على تيليجرام الطالب — بعد إتمام الدرس فقط
    if (action === 'send_lesson_summary') {
      var sumRes = sendLessonSummary_(data.studentCode, data.lessonCode);
      return json_({ status: sumRes, ok: sumRes === 'sent' });
    }

    // (15ب) المذكرة الموحّدة PDF على تيليجرام الطالب (v9 — قرار Mai
    // 2026-12-11): مذكرة واحدة متفق عليها لكل طلاب الصف والمسار في
    // الدرس نفسه، فيها شرح كامل وأسئلة محلولة جزئية وتراكمية
    // بإجاباتها — مش أسماء دروس ونقاط بس أبدًا. المنصة تبعت محتوى
    // المذكرة منظمًا، والسكربت يبنيه مستند Google ويحوّله PDF
    // ويرسله لتيليجرام الطالب المرتبط بعد إتمام الدرس/الجزئية فقط.
    if (action === 'send_personal_memo') {
      var memoRes = sendUnifiedMemo_(data.studentCode, data.lessonCode, data.fileName, data.caption, data.memo, data);
      return json_({ status: memoRes, ok: memoRes === 'sent' });
    }

    // (15ج) تسجيل ملخص الدرس في ورقة «ملخصات_الدروس» تلقائيًا (v10 —
    // إصلاح Mai 2026-12-13: «في حصص خلصت للاخر ومكنش اسجل هناك
    // فالشيت تلقاءي» — الورقة كانت بتتقرأ بس ومحدش بيكتب فيها
    // أبدًا). المنصة تبعت المذكرة الموحّدة أول ما الحصة تخلص
    // (وبتكمل اللي فات عند الدخول)، والسكربت يبني PDF ويحفظه في
    // Drive ويكتب/يحدّث صف الدرس في الورقة برابط الـPDF — من غير
    // أي تدخل يدوي ومن غير ما يكون ربط تيليجرام الطالب شرطًا.
    if (action === 'save_lesson_summary') {
      var saveRes = saveLessonSummary_(data);
      return json_({ status: saveRes.status, ok: saveRes.status === 'saved' || saveRes.status === 'existing', pdfUrl: saveRes.pdfUrl || '' });
    }

    // (16) الواجبات: إنشاء / تسليم / تصحيح / قائمة
    if (action === 'create_homework') {
      var hwSheet = ensureSheets_().getSheetByName('الواجبات');
      hwSheet.appendRow([new Date(), data.hwCode, data.grade, data.track, data.lesson, data.title, data.desc, data.dueDate]);
      return json_({ status: 'created', ok: true });
    }
    if (action === 'submit_homework') {
      var hwStu = findStudent_(data.studentCode);
      if (!hwStu) return json_({ status: 'no_student', ok: false });
      var hwStuRow = studentRow_(hwStu);
      var subSheet = ensureSheets_().getSheetByName('تسليم_الواجبات');
      subSheet.appendRow([new Date(), data.hwCode, data.studentCode, hwStuRow.name, data.answer, '', '', 'تم التسليم']);
      return json_({ status: 'submitted', ok: true });
    }
    if (action === 'grade_homework') {
      var grSheet = ensureSheets_().getSheetByName('تسليم_الواجبات');
      var grRows = grSheet.getDataRange().getValues();
      for (var gi = 1; gi < grRows.length; gi++) {
        if (String(grRows[gi][1]) === String(data.hwCode) && String(grRows[gi][2]) === String(data.studentCode)) {
          grSheet.getRange(gi + 1, 6).setValue(data.grade);
          grSheet.getRange(gi + 1, 7).setValue(data.note || '');
          grSheet.getRange(gi + 1, 8).setValue('تم التصحيح');
          return json_({ status: 'graded', ok: true });
        }
      }
      return json_({ status: 'not_found', ok: false });
    }
    if (action === 'get_homework') {
      var listSheet = ensureSheets_().getSheetByName('الواجبات');
      var listRows = listSheet.getDataRange().getValues();
      var hwList = [];
      for (var hi = 1; hi < listRows.length; hi++) {
        if (normalizeGrade_(listRows[hi][2]) === normalizeGrade_(data.grade) && normalizeTrack_(listRows[hi][3]) === normalizeTrack_(data.track)) {
          hwList.push({ hwCode: String(listRows[hi][1]), lesson: String(listRows[hi][4]), title: String(listRows[hi][5]), desc: String(listRows[hi][6]), dueDate: String(listRows[hi][7]) });
        }
      }
      return json_({ status: 'ok', ok: true, homework: hwList });
    }
    // التسليمات غير المصححة — يقرأها الوكيل (المعلم الذكي) ليصححها بنفسه
    // ويعيد الدرجة عبر grade_homework؛ المعلم المشرف لا يصحح شيئًا.
    if (action === 'get_homework_submissions') {
      var gsSheet = ensureSheets_().getSheetByName('تسليم_الواجبات');
      var gsRows = gsSheet.getDataRange().getValues();
      var gsList = [];
      for (var si = 1; si < gsRows.length; si++) {
        if (String(gsRows[si][7]) !== 'تم التصحيح') {
          gsList.push({ hwCode: String(gsRows[si][1]), studentCode: String(gsRows[si][2]), studentName: String(gsRows[si][3]), answer: String(gsRows[si][4]) });
        }
      }
      return json_({ status: 'ok', ok: true, submissions: gsList });
    }

    // (17) التحديات: تسجيل نقاط + لوحة ترتيب (قسم التحديات فقط)
    if (action === 'submit_challenge_score') {
      var chStu = findStudent_(data.studentCode);
      if (!chStu) return json_({ status: 'no_student', ok: false });
      var chStuRow = studentRow_(chStu);
      var chSheet = ensureSheets_().getSheetByName('التحديات');
      var chRows = chSheet.getDataRange().getValues();
      var chStreak = 1;
      for (var ci = chRows.length - 1; ci >= 1; ci--) {
        if (String(chRows[ci][1]) === String(data.studentCode)) { chStreak = Number(chRows[ci][5] || 0) + 1; break; }
      }
      chSheet.appendRow([new Date(), data.studentCode, chStuRow.name, data.type, Number(data.points || 0), chStreak]);
      return json_({ status: 'saved', ok: true });
    }
    if (action === 'get_challenge_leaderboard') {
      var lbSheet = ensureSheets_().getSheetByName('التحديات');
      var lbRows = lbSheet.getDataRange().getValues();
      var lbMap = {};
      for (var li = 1; li < lbRows.length; li++) {
        var lbCode = String(lbRows[li][1]);
        if (!lbMap[lbCode]) lbMap[lbCode] = { studentCode: lbCode, studentName: String(lbRows[li][2]), points: 0, streak: 0 };
        lbMap[lbCode].points += Number(lbRows[li][4] || 0);
        if (Number(lbRows[li][5] || 0) > lbMap[lbCode].streak) lbMap[lbCode].streak = Number(lbRows[li][5] || 0);
      }
      var lbList = [];
      for (var lk in lbMap) lbList.push(lbMap[lk]);
      lbList.sort(function (a, b) { return b.points - a.points; });
      return json_({ status: 'ok', ok: true, leaderboard: lbList });
    }

    return json_({ status: 'unknown_action', ok: false });
  } catch (err) {
    return json_({ ok: false, error: String(err) });
  } finally {
    if (lock) lock.releaseLock();
  }
}

/* ---------------- ملخص الدرس PDF + أدوات التطبيع (v8) ---------------- */

function normalizeGrade_(g) {
  var s = String(g || '').trim();
  if (s === '1' || s.indexOf('الأول') === 0) return '1';
  if (s === '2' || s.indexOf('الثاني') === 0) return '2';
  return s;
}
function normalizeTrack_(t) {
  var s = String(t || '').trim().toLowerCase();
  if (s === 'languages' || s.indexOf('لغات') >= 0) return 'languages';
  if (s === 'arabic' || s === 'عربي' || s === 'عربى') return 'arabic';
  return s;
}
function sendTelegramDocument_(chatId, fileUrl, caption) {
  var token = botToken_();
  if (!token || !chatId || !fileUrl) return false;
  var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendDocument', {
    method: 'post', contentType: 'application/json',
    payload: JSON.stringify({ chat_id: String(chatId), document: fileUrl, caption: caption || '' }),
    muteHttpExceptions: true
  });
  return res.getResponseCode() === 200;
}
// يرسل ملخص الدرس PDF لتيليجرام الطالب فقط لو الدرس مكتمل عنده فعلًا في
// ورقة «تقدم_الدروس»، والملخص مأخوذ من ورقة «ملخصات_الدروس» المطابقة
// لصف الطالب ومساره (منع الخلط بين الصفوف والمسارات والتروم).
function sendLessonSummary_(studentCode, lessonCode) {
  var f = findStudent_(studentCode);
  if (!f) return 'no_student';
  var st = studentRow_(f);
  if (!st.studentChat) return 'no_student_telegram';
  var ss = ensureSheets_();
  var prog = ss.getSheetByName('تقدم_الدروس');
  var done = false;
  if (prog) {
    var pr = prog.getDataRange().getValues();
    for (var i = 1; i < pr.length; i++) {
      var cells = pr[i].join(' ');
      if (cells.indexOf(String(studentCode)) >= 0 && cells.indexOf(String(lessonCode)) >= 0 &&
          (cells.indexOf('مكتمل') >= 0 || cells.indexOf('منجز') >= 0 || cells.indexOf('completed') >= 0 || cells.indexOf('تم') >= 0)) { done = true; break; }
    }
  }
  if (!done) return 'not_completed';
  var sumSheet = ss.getSheetByName('ملخصات_الدروس');
  if (!sumSheet) return 'no_summary';
  var rows = sumSheet.getDataRange().getValues();
  var pdfUrl = '';
  for (var j = 1; j < rows.length; j++) {
    if ((String(rows[j][1]) === String(lessonCode) || String(rows[j][4]) === String(lessonCode)) && normalizeGrade_(rows[j][2]) === normalizeGrade_(st.grade) && normalizeTrack_(rows[j][3]) === normalizeTrack_(st.track)) {
      pdfUrl = rows[j][6];
      break;
    }
  }
  if (!pdfUrl) return 'no_summary';
  return sendTelegramDocument_(st.studentChat, pdfUrl, 'ملخص الدرس: ' + lessonCode) ? 'sent' : 'failed';
}

// المذكرة الموحّدة (v9): يبني محتوى المذكرة اللي بعتته المنصة —
// شرح كامل لكل جزئية + أسئلة محلولة جزئية وتراكمية بإجاباتها
// وتعليلها، وهي نفسها لكل طلاب الصف والمسار في الدرس — في مستند
// Google مؤقت، يحوّله PDF، ويرسله لتيليجرام الطالب المرتبط، ثم
// يحذف المستند المؤقت. لا يُرسل إلا لو الدرس/الجزئية مكتمل عند
// الطالب فعلًا في ورقة «تقدم_الدروس» أو المنصة أكّدت الإتمام
// بإرسالها المحتوى نفسه بعد فحصها (المنصة هي حارس الإتمام هنا،
// والسكربت يتحقق من وجود الطالب وربط تيليجرامه).
function sendUnifiedMemo_(studentCode, lessonCode, fileName, caption, memo, meta) {
  if (!memo || !memo.parts || !memo.parts.length) return 'no_memo';
  // تسجيل الملخص في الشيت أولًا وقبل أي شرط تيليجرام: الحصة خلصت
  // فالملخص يتسجل في «ملخصات_الدروس» حتى لو الطالب مش رابط
  // تيليجرام أو قافل البوت (ده كان جزء من الغلط).
  if (meta && meta.lessonCode) {
    try { saveLessonSummary_(meta); } catch (eSave) { /* الإرسال نفسه يكمل */ }
  }
  var f = findStudent_(studentCode);
  if (!f) return 'no_student';
  var st = studentRow_(f);
  if (!st.studentChat) return 'no_student_telegram';
  // v12: the platform rendered the memo PDF itself — forward those
  // exact bytes to Telegram. No DocumentApp/Drive authorization is
  // involved, so delivery cannot die on a missing Google scope.
  if (meta && meta.pdfBase64) {
    var token0 = botToken_();
    if (!token0) return 'failed';
    try {
      var pdfBlob0 = Utilities.newBlob(Utilities.base64Decode(meta.pdfBase64), 'application/pdf', String(fileName || 'memo.pdf'));
      var res0 = UrlFetchApp.fetch('https://api.telegram.org/bot' + token0 + '/sendDocument', {
        method: 'post',
        payload: { chat_id: String(st.studentChat), caption: String(caption || '').slice(0, 1000), document: pdfBlob0 },
        muteHttpExceptions: true
      });
      return res0.getResponseCode() === 200 ? 'sent' : 'failed';
    } catch (err0) {
      return 'failed';
    }
  }
  var built = buildUnifiedMemoPdf_(fileName, memo);
  var doc = built.doc;
  try {
    var pdfBlob = built.pdfBlob;
    var token = botToken_();
    if (!token) return 'failed';
    var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/sendDocument', {
      method: 'post',
      payload: { chat_id: String(st.studentChat), caption: String(caption || '').slice(0, 1000), document: pdfBlob },
      muteHttpExceptions: true
    });
    return res.getResponseCode() === 200 ? 'sent' : 'failed';
  } catch (err) {
    return 'failed';
  } finally {
    try { DriveApp.getFileById(doc.getId()).setTrashed(true); } catch (e) { /* تنظيف فقط */ }
  }
}

// بناء مذكرة الدرس الموحّدة مستند Google وتحويلها PDF — مشترك بين
// الإرسال لتيليجرام الطالب وتسجيل الملخص في الشيت. يعيد المستند
// المؤقت (المستدعي يحذفه بعد الاستخدام) وبلوب الـPDF.
function buildUnifiedMemoPdf_(fileName, memo) {
  var ar = memo.lang !== 'en';
  var docName = String(fileName || 'memo.pdf').replace(/\\.pdf$/i, '');
  var doc = DocumentApp.create(docName);
  try {
    var body = doc.getBody();
    var align = ar ? DocumentApp.HorizontalAlignment.RIGHT : DocumentApp.HorizontalAlignment.LEFT;
    var addPara = function (text, heading) {
      var p = body.appendParagraph(String(text || ''));
      p.setAlignment(align);
      if (heading === 1) p.setHeading(DocumentApp.ParagraphHeading.HEADING1);
      else if (heading === 2) p.setHeading(DocumentApp.ParagraphHeading.HEADING2);
      else if (heading === 3) p.setHeading(DocumentApp.ParagraphHeading.HEADING3);
      return p;
    };
    addPara((ar ? 'مذكرة درس — ' : 'Lesson memo — ') + memo.title, 1);
    addPara(memo.scopeLabel + ' · ' + memo.metaLabel, 0);
    addPara((ar ? 'مرجع الكتاب: ' : 'Book reference: ') + memo.bookRef, 0);
    addPara(ar
      ? 'مذكرة موحّدة لكل طلاب الصف والمسار في الدرس ده: شرح كامل + أسئلة محلولة جزئية وتراكمية بإجاباتها وتعليلها.'
      : 'One unified memo for every student of this grade and track in this lesson: a full explanation plus solved partial and cumulative questions with their answers and reasoning.', 0);
    var qn = 0;
    var letters = ar ? ['أ', 'ب', 'ج', 'د', 'هـ', 'و'] : ['A', 'B', 'C', 'D', 'E', 'F'];
    var addQuestion = function (q) {
      qn++;
      addPara(q.kindLabel + (q.sourceTitle ? ' · ' + q.sourceTitle : '') + (q.code ? ' · ' + q.code : ''), 0);
      addPara((ar ? 'سؤال ' : 'Question ') + qn + ': ' + q.prompt, 0);
      var opts = q.options || [];
      for (var i = 0; i < opts.length; i++) {
        addPara((letters[i] || (i + 1)) + ') ' + opts[i] + (i === q.correctIndex ? ' ✓' : ''), 0);
      }
      if (opts[q.correctIndex]) {
        addPara((ar ? 'الإجابة الصحيحة: ' : 'Correct answer: ') + opts[q.correctIndex] + ' ✓', 0);
      } else {
        addPara(ar ? 'الإجابة النموذجية:' : 'Model answer:', 0);
      }
      if (q.explanation) {
        addPara((opts[q.correctIndex]
          ? (ar ? 'ليه؟ — الحل خطوة بخطوة: ' : 'Why — solved step by step: ')
          : (ar ? 'عناصر الإجابة النموذجية وحلّها: ' : 'The model answer and its elements: ')) + q.explanation, 0);
      }
    };
    for (var pi = 0; pi < memo.parts.length; pi++) {
      var part = memo.parts[pi];
      addPara((ar ? 'الجزئية ' : 'Part ') + part.lessonIdx + ': ' + part.title, 2);
      var blocks = String(part.explanation || '').split(/\\n{2,}/);
      for (var bi = 0; bi < blocks.length; bi++) {
        var lines = blocks[bi].split('\\n');
        for (var li = 0; li < lines.length; li++) {
          var line = lines[li].replace(/^\\s+|\\s+$/g, '');
          if (!line) continue;
          if (line.indexOf('## ') === 0) addPara(line.slice(3), 3);
          else addPara(line.replace(/\\*\\*([^*]+)\\*\\*/g, '$1'), 0);
        }
      }
      addPara(ar ? 'أسئلة جزئية محلولة على الجزئية دي' : 'Solved partial questions on this part', 3);
      var pqs = part.questions || [];
      for (var qi = 0; qi < pqs.length; qi++) addQuestion(pqs[qi]);
    }
    addPara(ar ? 'أسئلة تراكمية محلولة من الأجزاء اللي فاتت' : 'Solved cumulative questions from earlier parts', 2);
    var cum = memo.cumulative || [];
    if (cum.length) {
      addPara(ar
        ? 'الأسئلة دي جاية من جزئيات درستها قبل كده، ومحلولة هنا بإجاباتها وتعليلها — عشان تربط الدرس ده باللي قبله زي ما بيحصل في الامتحان بالظبط.'
        : 'These questions come from parts you studied earlier, solved here with their answers and reasoning.', 0);
      for (var ci = 0; ci < cum.length; ci++) addQuestion(cum[ci]);
    } else {
      addPara(ar
        ? 'دي أول جزئية في المنهج، فلسه مفيش أجزاء سابقة تيجي منها أسئلة تراكمية — من الجزئية اللي جاية هتلاقي هنا أسئلة تراكمية محلولة من كل اللي فات.'
        : 'This is the first part of the curriculum, so there are no earlier parts for cumulative questions yet.', 0);
    }
    addPara(ar
      ? 'أكاديمية ICT — محتوى المذكرة دي كله من كتاب المدرسة المرفوع للمنصة: شرح كامل وأسئلة محلولة، مش أسماء دروس ونقاط بس.'
      : 'ICT Academy — everything in this memo comes from the school book: a full explanation and solved questions, never lesson names and points only.', 0);
    doc.saveAndClose();
    var pdfBlob = DriveApp.getFileById(doc.getId()).getAs(MimeType.PDF);
    pdfBlob.setName(docName + '.pdf');
    return { doc: doc, pdfBlob: pdfBlob };
  } catch (err) {
    try { DriveApp.getFileById(doc.getId()).setTrashed(true); } catch (e) { /* تنظيف فقط */ }
    throw err;
  }
}

// تسجيل ملخص الدرس في ورقة «ملخصات_الدروس» (v10): صف واحد لكل
// درس/صف/مسار/ترم (تحديث في مكانه، من غير تكرار)، وملف PDF
// المذكرة الموحّدة محفوظ في مجلد Drive «ملخصات دروس أكاديمية ICT»
// ورابطه في عمود «رابط PDF». لو الصف موجود برابطه يرجع existing
// من غير ما يعمل ملف جديد. المذكرة موحّدة لكل طلاب الصف والمسار
// ومفيهاش أي بيانات طالب، فالملف مشارك برابطه للعرض فقط عشان
// send_lesson_summary يقدر يبعته لتيليجرام الطالب بعد إتمام الدرس.
function saveLessonSummary_(data) {
  if (!data || !data.lessonCode || !data.memo || !data.memo.parts || !data.memo.parts.length) {
    return { status: 'no_memo', pdfUrl: '' };
  }
  var sheet = ensureSheets_().getSheetByName('ملخصات_الدروس');
  var rows = sheet.getDataRange().getValues();
  var rowIdx = -1;
  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][0]) === String(data.term) && String(rows[i][1]) === String(data.lessonCode) &&
        normalizeGrade_(rows[i][2]) === normalizeGrade_(data.grade) &&
        normalizeTrack_(rows[i][3]) === normalizeTrack_(data.track)) { rowIdx = i; break; }
  }
  if (rowIdx > 0 && String(rows[rowIdx][6] || '').trim()) {
    return { status: 'existing', pdfUrl: String(rows[rowIdx][6]) };
  }
  // v12: prefer the platform-rendered PDF bytes; the Google-Doc
  // build is only the fallback for older platform payloads.
  var built = null;
  var pdfBlob = null;
  if (data.pdfBase64) {
    pdfBlob = Utilities.newBlob(Utilities.base64Decode(data.pdfBase64), 'application/pdf', String(data.fileName || 'memo.pdf'));
  } else {
    built = buildUnifiedMemoPdf_(data.fileName, data.memo);
    pdfBlob = built.pdfBlob;
  }
  try {
    var pdfUrl = '';
    try {
      var folders = DriveApp.getFoldersByName('ملخصات دروس أكاديمية ICT');
      var folder = folders.hasNext() ? folders.next() : DriveApp.createFolder('ملخصات دروس أكاديمية ICT');
      var file = folder.createFile(pdfBlob);
      try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (eShare) { /* الرابط يفضل مكتوب */ }
      pdfUrl = 'https://drive.google.com/uc?export=download&id=' + file.getId();
    } catch (eDrive) { /* الصف يتسجل في الشيت حتى لو Drive غير متاح */ }
    var values = [data.term, data.lessonCode, data.grade, data.track, data.lessonTitle || '', data.fileName || '', pdfUrl];
    if (rowIdx > 0) sheet.getRange(rowIdx + 1, 1, 1, values.length).setValues([values]);
    else sheet.appendRow(values);
    return { status: 'saved', pdfUrl: pdfUrl };
  } finally {
    if (built) { try { DriveApp.getFileById(built.doc.getId()).setTrashed(true); } catch (e) { /* تنظيف فقط */ } }
  }
}

// تشغيل يدوي اختياري من محرر Apps Script لإنشاء الأوراق فورًا
function setup() {
  ensureSheets_();
}

// تشغيل يدوي: ربط بوت تيليجرام بهذا السكربت كـ Webhook
// (يتطلب إضافة خاصية TELEGRAM_BOT_TOKEN في Script properties أولًا)
// مهم: الـ Webhook يُسجَّل على عنوان النشر الحالي لحظة التشغيل — بعد
// أي نشر جديد أعد تشغيل هذه الدالة مرة واحدة، وإلا ظلت تحديثات البوت
// تذهب للنشر القديم ولا يحدث الربط أبدًا.
function setupTelegramWebhook() {
  var token = botToken_();
  if (!token) throw new Error('أضف خاصية TELEGRAM_BOT_TOKEN في Script properties أولًا');
  // getUrl() قد يرجع رابط /dev التجريبي، وهو رابط يرد عليه تليجرام بـ 401 Unauthorized فيصمت البوت تمامًا — لذلك يُسجَّل الـ Webhook دائمًا على رابط /exec الخاص بالنشر الحالي.
  var url = ScriptApp.getService().getUrl().replace(/\\/dev$/, '/exec');
  var res = UrlFetchApp.fetch('https://api.telegram.org/bot' + token + '/setWebhook?url=' + encodeURIComponent(url));
  Logger.log(res.getContentText());
}

// تشغيل يدوي من المحرر فقط (v7): إلغاء تسجيل المعلم المشرف من الشيت نفسه —
// يحذف قفل المعلم وبياناته من Script Properties ومن ورقة «المعلم_المشرف» معًا، فتفتح المنصة تسجيل معلم جديد من الصفر. هذه الدالة
// ليست إجراءً عن بُعد ولا تستطيع المنصة استدعاءها: تشغيلها قرار
// صاحب المشروع وحده من داخل محرر Apps Script.
function resetTeacherLock() {
  var p = PropertiesService.getScriptProperties();
  p.deleteProperty('TEACHER_CODE');
  p.deleteProperty('TEACHER_NAME');
  p.deleteProperty('TEACHER_EMAIL');
  p.deleteProperty('TEACHER_CHAT_ID');
  var f = teacherSheetRow_();
  if (f) f.sheet.getRange(f.row, 1, 1, 5).clearContent();
  Logger.log('تم إلغاء تسجيل المعلم المشرف: حُذف القفل والبيانات من الخصائص وورقة «المعلم_المشرف» — تسجيل معلم جديد مفتوح الآن من المنصة.');
}
`;
