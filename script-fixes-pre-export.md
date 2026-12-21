# إصلاحات سكربت أكاديمية ICT قبل التصدير

يا مي، دي تعديلات صغيرة داخل سكربتك الحالي فقط. **ما تبعتيش السكربت في الشات**، وما تغيّريش أي رابط أو توكن أو ربط قائم. اعملي الخطوات بالترتيب، وبعد كل خطوة اكتبي «تم» بس.

## قبل ما تبدأي

1. افتحي مشروع Apps Script الحالي نفسه.
2. كل خطوة فيها كلمة بحث واحدة: اضغطي `Ctrl + F` واكتبي الكلمة المذكورة.
3. عدّلي الجزء المحدد فقط، ومتحذفيش أي دالة تانية.
4. **ممنوع تشغيل `setupPolling` تاني.**
5. **ممنوع تشغيل `setupTelegramWebhook`.**
6. النشر في الآخر فقط: **Deploy ← Manage deployments ← تعديل النشر الحالي ← Version: New version ← Deploy**. لازم يكون نفس النشر الحالي، مش نشر جديد.
7. إضافة التنبيهات الـidempotent اللي في ملف `alert-idempotent-script-addition.md` تركب **بعد** إصلاحات الملف ده، ويفضل النشر مرة واحدة بعد الاتنين لو هتعمليهم ورا بعض. المنصة آمنة قبل تركيبها وبتكتشفها تلقائيًا بعد التركيب.

---

## ١) `cleanup_zeroing_rows`: مفيش تعديل في السكربت

المنصة كانت بتنادي أكشن مش موجود في سكربتك. شلنا النداء من المنصة نفسها، فـ**ما تضيفيش أي معالج جديد** وما تدوريش عليه. دي خطوة منتهية من ناحية المنصة.

---

## ٢) حالات «تم» الصادقة في تنبيه الحصة

كلمة البحث: `send_lecture_reminder`

المطلوب: السكربت ما يقولش `reminders_sent` إلا لو رسالة وصلت فعلًا لطالب أو ولي أمر على الأقل. ولازم يرجّع للمنصة الحقول دي بنفس الأسماء:

- `studentSent`
- `parentSent`
- `studentLinked`
- `parentLinked`

استبدلي كتلة `send_lecture_reminder` الحالية بالكتلة دي:

```javascript
if (data.action === "send_lecture_reminder") {
  const info = findStudentByCode(ss, data.studentCode);
  if (!info) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "not_found", ok: false,
      studentSent: false, parentSent: false,
      studentLinked: false, parentLinked: false
    })).setMimeType(ContentService.MimeType.JSON);
  }
  if (info.status !== "موافق ومفعّل") {
    return ContentService.createTextOutput(JSON.stringify({
      status: "not_approved", ok: false,
      studentSent: false, parentSent: false,
      studentLinked: !!info.studentChatId, parentLinked: !!info.parentChatId
    })).setMimeType(ContentService.MimeType.JSON);
  }

  const sheet = ss.getSheetByName("الطلاب");
  sheet.getRange(info.row, 12).setValue(data.lectureTitle + " (" + data.timingText + ")");
  const parentMsg = "⏰ تنبيه لولي أمر الطالب (" + info.name + "):\nنحيطكم علماً بأن لدى ابنكم محاضرة (" + data.lectureTitle + ") " + data.timingText + ".";
  const studentMsg = "⏰ تذكير بالمحاضرة يا " + info.name + "!\nلديك محاضرة (" + data.lectureTitle + ") " + data.timingText + ".\nاستعد للدخول إلى منصة أكاديمية ICT الآن 🚀";

  const studentSent = info.studentChatId
    ? tgDelivered_(sendTelegramMessage(info.studentChatId, studentMsg))
    : false;
  const parentSent = info.parentChatId
    ? tgDelivered_(sendTelegramMessage(info.parentChatId, parentMsg, PARENT_MAIN_MENU))
    : false;

  if (!info.studentChatId && !info.parentChatId) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "no_chat_yet", ok: false,
      studentSent: false, parentSent: false,
      studentLinked: false, parentLinked: false
    })).setMimeType(ContentService.MimeType.JSON);
  }
  if (!studentSent && !parentSent) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "send_failed", ok: false,
      studentSent: false, parentSent: false,
      studentLinked: !!info.studentChatId, parentLinked: !!info.parentChatId,
      studentError: info.studentChatId ? "telegram_rejected" : "",
      parentError: info.parentChatId ? "telegram_rejected" : ""
    })).setMimeType(ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput(JSON.stringify({
    status: "reminders_sent", ok: true,
    studentSent: studentSent, parentSent: parentSent,
    studentLinked: !!info.studentChatId, parentLinked: !!info.parentChatId
  })).setMimeType(ContentService.MimeType.JSON);
}
```

---

## ٣) حالات «تم» الصادقة في تنبيه الامتحان

كلمة البحث: `send_exam_reminder`

استبدلي كتلة `send_exam_reminder` الحالية بالكتلة دي. نفس القاعدة: `exam_reminders_sent` ما تتقالش إلا لو حد استلم فعلًا.

```javascript
if (data.action === "send_exam_reminder") {
  const info = findStudentByCode(ss, data.studentCode);
  if (!info) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "not_found", ok: false,
      studentSent: false, parentSent: false,
      studentLinked: false, parentLinked: false
    })).setMimeType(ContentService.MimeType.JSON);
  }
  if (info.status !== "موافق ومفعّل") {
    return ContentService.createTextOutput(JSON.stringify({
      status: "not_approved", ok: false,
      studentSent: false, parentSent: false,
      studentLinked: !!info.studentChatId, parentLinked: !!info.parentChatId
    })).setMimeType(ContentService.MimeType.JSON);
  }

  const studentMsg = "⏰ تذكير بالامتحان يا " + info.name + "!\nعندك امتحان (" + (data.examTitle || "امتحان") + ") بعد ساعة.\nاستعد للدخول إلى منصة  أكاديمية ICT 🚀";
  const parentMsg = "⏰ تنبيه لولي أمر الطالب (" + info.name + "):\nنحيطكم علماً بأن لدى ابنكم امتحان (" + (data.examTitle || "امتحان") + ") بعد ساعة.";

  const studentSent = info.studentChatId
    ? tgDelivered_(sendTelegramMessage(info.studentChatId, studentMsg))
    : false;
  const parentSent = info.parentChatId
    ? tgDelivered_(sendTelegramMessage(info.parentChatId, parentMsg, PARENT_MAIN_MENU))
    : false;

  if (!info.studentChatId && !info.parentChatId) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "no_chat_yet", ok: false,
      studentSent: false, parentSent: false,
      studentLinked: false, parentLinked: false
    })).setMimeType(ContentService.MimeType.JSON);
  }
  if (!studentSent && !parentSent) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "send_failed", ok: false,
      studentSent: false, parentSent: false,
      studentLinked: !!info.studentChatId, parentLinked: !!info.parentChatId,
      studentError: info.studentChatId ? "telegram_rejected" : "",
      parentError: info.parentChatId ? "telegram_rejected" : ""
    })).setMimeType(ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput(JSON.stringify({
    status: "exam_reminders_sent", ok: true,
    studentSent: studentSent, parentSent: parentSent,
    studentLinked: !!info.studentChatId, parentLinked: !!info.parentChatId
  })).setMimeType(ContentService.MimeType.JSON);
}
```

---

## ٤) رد المعلم على ولي الأمر ما يقولش «تم» كذب

كلمة البحث: `reply_to_parent`

استبدلي كتلة `reply_to_parent` الحالية بدي:

```javascript
if (data.action === "reply_to_parent") {
  const sInfo = findStudentByCode(ss, data.studentCode);
  if (!sInfo) {
    return ContentService.createTextOutput(JSON.stringify({ status: "not_found", ok: false })).setMimeType(ContentService.MimeType.JSON);
  }
  if (!sInfo.parentChatId) {
    return ContentService.createTextOutput(JSON.stringify({ status: "no_chat", ok: false })).setMimeType(ContentService.MimeType.JSON);
  }
  const origText = String(data.originalText || "");
  const delivered = tgDelivered_(sendTelegramMessage(
    sInfo.parentChatId,
    "👨‍🏫 رد المعلم المشرف بخصوص الطالب (" + sInfo.name + ")" + (origText ? " على رسالتك: «" + origText + "»" : "") + ":\n\n" + data.replyText,
    PARENT_MAIN_MENU
  ));
  if (!delivered) {
    return ContentService.createTextOutput(JSON.stringify({ status: "send_failed", ok: false })).setMimeType(ContentService.MimeType.JSON);
  }
  markParentReplied(ss, data.studentCode, data.replyText, origText, Number(data.originalCreatedAt || 0));
  return ContentService.createTextOutput(JSON.stringify({ status: "replied", ok: true })).setMimeType(ContentService.MimeType.JSON);
}
```

---

## ٥) إشعار المعلم برسالة ولي الأمر ما يقولش «تم» كذب

كلمة البحث: `notify_teacher_parent_message`

استبدلي كتلة `notify_teacher_parent_message` الحالية بدي:

```javascript
if (data.action === "notify_teacher_parent_message") {
  const teacher = getTeacherInfo(ss);
  const sInfo = findStudentByCode(ss, data.studentCode);
  if (!sInfo) {
    return ContentService.createTextOutput(JSON.stringify({ status: "not_found", ok: false })).setMimeType(ContentService.MimeType.JSON);
  }
  if (!teacher || !teacher.chatId) {
    return ContentService.createTextOutput(JSON.stringify({ status: "no_chat", ok: false })).setMimeType(ContentService.MimeType.JSON);
  }
  const notifyTeacherText = "📩 رسالة جديدة من ولي أمر الطالب: " + sInfo.name + " [كود:" + sInfo.code + "]\nالصف: " + sInfo.grade + " (" + sInfo.track + ")\n\n💬 الرسالة:\n" + data.text + "\n\n(للرد السريع: اسحب هذه الرسالة لليمين Reply واكتب ردك)" + "\n[مرجع:" + sInfo.code + "|" + Number(data.createdAt || 0) + "]";
  const delivered = tgDelivered_(sendTelegramMessage(teacher.chatId, notifyTeacherText));
  return ContentService.createTextOutput(JSON.stringify({
    status: delivered ? "notified" : "send_failed",
    ok: delivered
  })).setMimeType(ContentService.MimeType.JSON);
}
```

---

## ٦) تقرير ولي الأمر وتذكير المذاكرة والمراجعة

### أ) تقرير ولي الأمر

كلمة البحث: `send_parent_report`

استبدلي كتلته بدي:

```javascript
if (data.action === "send_parent_report") {
  const info = findStudentByCode(ss, data.studentCode);
  if (!info) {
    return ContentService.createTextOutput(JSON.stringify({ status: "not_found", ok: false })).setMimeType(ContentService.MimeType.JSON);
  }
  if (info.status !== "موافق ومفعّل") {
    return ContentService.createTextOutput(JSON.stringify({ status: "not_approved", ok: false })).setMimeType(ContentService.MimeType.JSON);
  }
  if (!info.parentChatId) {
    return ContentService.createTextOutput(JSON.stringify({ status: "no_chat", ok: false })).setMimeType(ContentService.MimeType.JSON);
  }
  const sheet = ss.getSheetByName("الطلاب");
  sheet.getRange(info.row, 11).setValue(data.reportText);
  const delivered = tgDelivered_(sendTelegramMessage(info.parentChatId, data.reportText, PARENT_MAIN_MENU));
  return ContentService.createTextOutput(JSON.stringify({
    status: delivered ? "done" : "send_failed",
    ok: delivered
  })).setMimeType(ContentService.MimeType.JSON);
}
```

### ب) تذكير المذاكرة والمراجعة

كلمة البحث: `function sendStudyReminder`

استبدلي دالة `sendStudyReminder` الحالية بدي، وسيبي `sendReviewReminder` زي ما هي:

```javascript
function sendStudyReminder(studentCode, text) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var info = findStudentByCode(ss, studentCode);
  if (!info) return "no_student";
  if (!info.studentChatId && !info.parentChatId) return "no_chat";
  var studentSent = info.studentChatId
    ? tgDelivered_(sendTelegramMessage(info.studentChatId, text))
    : false;
  var parentSent = info.parentChatId
    ? tgDelivered_(sendTelegramMessage(info.parentChatId, text, PARENT_MAIN_MENU))
    : false;
  return (studentSent || parentSent) ? "sent" : "send_failed";
}
```

---

## ٧) القفل: ما نتجاهلش نتيجة `tryLock`

كلمة البحث: `tryLock`

هتلاقي في أول `doPost` سطر شبه ده:

```javascript
const lock = LockService.getScriptLock();
lock.tryLock(10000);
```

استبدليه بدي:

```javascript
const lock = LockService.getScriptLock();
if (!lock.tryLock(10000)) {
  return ContentService.createTextOutput(JSON.stringify({
    status: "busy", ok: false
  })).setMimeType(ContentService.MimeType.JSON);
}
```

ده بيمنع طلبين يشتغلوا فوق بعض لو القفل ما اتاخدش. **ما تحذفيش `lock.releaseLock()`** اللي في `finally`.

ملحوظة مهمة: القفل لسه بيتحجز أثناء إرسال تيليجرام في التصميم الحالي. ما تحاوليش تفكيه يدويًا من كل مكان؛ فك القفل قبل الإرسال من غير إعادة ترتيب كاملة ممكن يعمل تكرار. الخطوة الآمنة دلوقتي هي احترام نتيجة `tryLock` زي فوق، والمنصة أصلًا بتمنع التكرار بمفاتيح لكل مستلم.

---

## ٨) التأكد إن رقم جهة الاتصال بتاع نفس الشخص

كلمة البحث: `data.message.contact`

في أول كتلة استقبال جهة الاتصال، قبل مقارنة الرقم، زوّدي الفحص ده:

```javascript
const senderId = data.message.from && data.message.from.id
  ? String(data.message.from.id)
  : "";
const contactUserId = data.message.contact.user_id
  ? String(data.message.contact.user_id)
  : "";
if (!senderId || !contactUserId || senderId !== contactUserId) {
  sendTelegramMessage(chatId, "⚠️ لازم تأكيد الرقم يكون من نفس حساب تيليجرام صاحب الرقم. اضغط زر تأكيد الرقم من حسابك إنت، مش من جهة اتصال حد تاني.", { remove_keyboard: true });
  return ContentService.createTextOutput("OK");
}
```

ده بيمنع حد يبعت جهة اتصال شخص تاني ويربط بيها.

---

## ٩) انتهاء صلاحية `Temp_Roles` وتنضيفها

### أ) حفظ الدور المؤقت بدون تراكم

كلمة البحث: `function savePendingRole`

استبدلي الدالة الحالية بدي:

```javascript
function savePendingRole(ss, chatId, role, code) {
  let temp = ss.getSheetByName("Temp_Roles") || ss.insertSheet("Temp_Roles");
  const rows = temp.getDataRange().getValues();
  const cutoff = Date.now() - 30 * 60 * 1000;

  for (let i = rows.length - 1; i >= 0; i--) {
    const rowChat = String(rows[i][0] || "");
    const rowRole = String(rows[i][1] || "");
    const rowTime = rows[i][3] instanceof Date
      ? rows[i][3].getTime()
      : Number(rows[i][3] || 0);
    const samePending = rowChat === String(chatId) && rowRole === String(role);
    const expired = rowTime > 0 && rowTime < cutoff;
    if (samePending || expired) temp.deleteRow(i + 1);
  }
  temp.appendRow([String(chatId), role, String(code), new Date()]);
}
```

### ب) قراءة الدور المؤقت قبل انتهائه فقط

كلمة البحث: `function getPendingRole`

استبدلي الدالة الحالية بدي:

```javascript
function getPendingRole(ss, chatId) {
  const temp = ss.getSheetByName("Temp_Roles");
  if (!temp) return null;
  const rows = temp.getDataRange().getValues();
  const cutoff = Date.now() - 30 * 60 * 1000;

  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0]) !== String(chatId)) continue;
    const rowTime = rows[i][3] instanceof Date
      ? rows[i][3].getTime()
      : Number(rows[i][3] || 0);
    if (!rowTime || rowTime < cutoff) return null;
    return { role: rows[i][1], code: rows[i][2] };
  }
  return null;
}
```

كده أي خطوة ربط مؤقتة صلاحيتها ٣٠ دقيقة، والصفوف القديمة بتتنضف مع كل حفظ جديد.

> ملحوظة مهمة (مراجعة الربط 2026-12-21): الحلقتين بيبدأوا من `i >= 0` مش `i >= 1`، لأن تبويب `Temp_Roles` عندك **من غير صف ترويسة** — أول صف فيه بيانات ربط حقيقية. البدء من 1 كان هيتخطى أول ربط محفوظ ويرجع خطأ «يرجى الدخول أولاً من الرابط» اللي اتصلح قبل كده.

---

## ١٠) منع تكرار تسجيل الطالب المعلق

كلمة البحث: `register_pending_student`

قبل سطر `sheet.appendRow` داخل الكتلة دي، زوّدي الفحص ده. هو بيمنع نفس الكود، أو نفس الاسم ورقمي الطالب وولي الأمر، من عمل صف مكرر:

```javascript
const existingRows = sheet.getDataRange().getValues();
for (let i = 1; i < existingRows.length; i++) {
  const sameCode = String(existingRows[i][0]).trim() === String(data.studentCode).trim();
  const samePerson =
    String(existingRows[i][1]).trim() === String(data.name).trim() &&
    normalizePhone(existingRows[i][5]) === normalizePhone(data.studentPhone) &&
    normalizePhone(existingRows[i][6]) === normalizePhone(data.parentPhone);
  if (sameCode || samePerson) {
    return ContentService.createTextOutput(JSON.stringify({
      status: "pending_saved",
      code: String(existingRows[i][0]).trim(),
      duplicate: true,
      ok: true
    })).setMimeType(ContentService.MimeType.JSON);
  }
}
```

ما تغيّريش سطر الإضافة الأصلي اللي بعد الفحص.

---

## ١١) منع تكرار تسليم الواجب

كلمة البحث: `function submitHomework`

استبدلي الدالة الحالية بدي:

```javascript
function submitHomework(hwCode, studentCode, answer) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var info = findStudentByCode(ss, studentCode);
  if (!info) return "no_student";
  var sheet = ss.getSheetByName("تسليم_الواجبات");
  var rows = sheet.getDataRange().getValues();

  for (var i = 1; i < rows.length; i++) {
    if (String(rows[i][1]) === String(hwCode) &&
        String(rows[i][2]) === String(studentCode)) {
      sheet.getRange(i + 1, 1).setValue(new Date());
      sheet.getRange(i + 1, 4).setValue(info.name);
      sheet.getRange(i + 1, 5).setValue(answer);
      sheet.getRange(i + 1, 8).setValue("تم التسليم");
      return "submitted";
    }
  }

  sheet.appendRow([new Date(), hwCode, studentCode, info.name, answer, "", "", "تم التسليم"]);
  return "submitted";
}
```

---

## ١٢) حذف المعالجات الميتة فقط

دول المنصة ما بتناديهمش في التصميم الحالي. احذفي **الكتلة الكاملة** لكل واحد، من سطر `if (data.action === ...)` لحد قوس إغلاقها، وما تحذفيش اللي بعدها:

1. كلمة البحث: `"event"` — احذفي كتلة `if (data.action === "event")` فقط.
2. كلمة البحث: `"batch"` — احذفي كتلة `if (data.action === "batch")` فقط. **ما تحذفيش `record_batch_v2`.**
3. كلمة البحث: `"fix_sheet_times"` — احذفي الكتلة القديمة دي فقط. **ما تحذفيش `fix_sheet_times_v2`.**
4. كلمة البحث: `"send_lesson_summary"` — احذفي كتلة النداء دي فقط. **ما تحذفيش `save_lesson_summary` ولا `send_personal_memo`.**

لو البحث جاب أكتر من نتيجة، اختاري النتيجة اللي شكلها بالظبط:

```javascript
if (data.action === "event")
```

وما تحذفيش دوال مساعدة لمجرد إن اسمها شبه اسم الأكشن.

---

## ١٣) `record_batch_v2` ما يحذفش صفوف شرعية متطابقة

كلمة البحث: `dedupeTabs`

هتلاقي جزء بيعرّف `dedupeTabs` وبعدين يلف على التبويبات ويحذف أي صفوف متطابقة بالكامل. الجزء ده خطر: ممكن طالب يعمل نفس النشاط الشرعي مرتين في نفس الثانية فيتحذف واحد.

احذفي كتلة حذف الصفوف المتطابقة دي فقط، من سطر تعريف `dedupeTabs` لحد نهاية حلقة الحذف اللي قبل:

```javascript
var added = 0, adopted = 0, skipped = 0;
```

وبعد الحذف، عرّفي `deduped` بصفر قبل بناء الرد النهائي، أو غيّري قيمة `deduped` في الرد إلى `0`. الأسهل: قبل سطر `var added` زوّدي:

```javascript
var deduped = 0;
```

ما تحذفيش:

- حذف الصفوف اللي فيها UUID غلط من `repairUuids`؛ دي لسه مطلوبة لإصلاح الصفوف القديمة.
- عمود `مرجع` المخفي.
- منع التكرار بمفتاح `rec.key`.
- تبنّي الصف الموجود بنفس التوقيع وكتابة مفتاح المرجع عليه؛ ده ما بيحذفش صف.

النتيجة: التكرار الحقيقي بيتمنع بالمفتاح، والصفوف الشرعية المتطابقة ما بتتمسحش.

---

## ١٤) تركيب إضافة التنبيهات بعد الإصلاحات

بعد ما تخلصي الخطوات اللي فوق، ركّبي إضافة التنبيهات من ملف:

`alert-idempotent-script-addition.md`

بنفس خطواته الأصلية. ما تغيّريش ترتيبها، وما تشغّليش أي دالة إعداد.

---

## ١٥) النشر النهائي

1. احفظي المشروع.
2. افتحي **Deploy**.
3. اختاري **Manage deployments**.
4. عدّلي **النشر الحالي نفسه**.
5. في **Version** اختاري **New version**.
6. اضغطي **Deploy**.
7. ما تعمليش نشر جديد منفصل.
8. ما تشغّليش `setupPolling`.
9. ما تشغّليش `setupTelegramWebhook`.
10. ما تبعتيش السكربت أو أي توكن أو رابط في الشات. قولي «تم» بس.

بعد النشر، المنصة هتكتشف إضافة التنبيهات تلقائيًا، والروابط القائمة تفضل زي ما هي.
