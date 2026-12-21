# إضافة منع تكرار التنبيهات في سكربت أكاديمية ICT

دي إضافة واحدة صغيرة لسكربتك الطويل الحالي. المنصة شغالة من غيرها بالمسار الآمن، وأول ما تتركّب وتتنشر المنصة هتكتشفها لوحدها في فحص التسخين (٣:٥٠ و٤:٢٠) وتخليها هي المسار المعتمد الوحيد للتنبيهات.

**فكرتها ببساطة:** كل تنبيه لكل مستلم له مفتاح ثابت (نوع التنبيه + التاريخ + كود الطالب + طالب/ولي أمر). السكربت بيحجز المفتاح قبل الإرسال ويسجل رقم رسالة تيليجرام بعد الوصول. أي إعادة بنفس المفتاح بترجع النتيجة القديمة من غير ما تبعت نسخة تانية — حتى لو الرد ضاع في الطريق بعد ما الرسالة وصلت فعلًا.

قواعد ثابتة:
- الإضافة في الكود الطويل بس، مش في كود إنشاء تبويبات الشيت، و`createMySheets` متتلمسش.
- متبعتش السكربت ولا التوكن في الشات. تأكيدك كلمة «تم» بس.
- قبل لصق أي قطعة ابحثي بـ Ctrl+F عن `send_alert_idempotent` — لو موجودة متلصقيهاش تاني.
- لو كلمة البحث مش موجودة بالحرف وقفي وابعتِي سكرين شوت للمكان بس.

---

## الخطوة ١ من ٢ — الدوال المساعدة

ابحثي عن كلمة واحدة: `doPost`

هتلاقي سطر بيبدأ بـ `function doPost`. الصقي القطعة دي **قبله على طول**:

```javascript
function alertIdemProps_() {
  return PropertiesService.getScriptProperties();
}
function alertIdemCleanup_() {
  // مفاتيح التنبيهات القديمة (أكتر من ١٤ يوم) تتمسح عشان التخزين ميمتلاش.
  var props = alertIdemProps_();
  var all = props.getProperties();
  var cutoff = Date.now() - 14 * 24 * 60 * 60 * 1000;
  for (var k in all) {
    if (k.indexOf('alert:v1:') !== 0) continue;
    try {
      var rec = JSON.parse(all[k]);
      if (rec && rec.at && rec.at < cutoff) props.deleteProperty(k);
    } catch (e) { props.deleteProperty(k); }
  }
}
function sendAlertIdempotent_(ss, data) {
  if (data.probe === true) {
    // فحص المنصة قبل موعد التنبيه: بيبعتش أي رسالة لأي حد.
    try { alertIdemCleanup_(); } catch (eClean) {}
    return { ok: true, status: 'idempotent_supported', supported: true };
  }
  var text = String(data.text || '');
  var recipients = Array.isArray(data.recipients) ? data.recipients : [];
  var info = null;
  try { info = findStudentByCode(ss, data.studentCode || data.code || ''); } catch (eFind) {}
  var props = alertIdemProps_();
  var results = [];
  for (var i = 0; i < recipients.length; i++) {
    var r = recipients[i] || {};
    var who = String(r.who || '');
    var key = String(r.key || '');
    if (!key || !text) {
      results.push({ who: who, state: 'definite_failed', error: 'bad_request' });
      continue;
    }
    var existing = props.getProperty(key);
    if (existing) {
      var rec = null;
      try { rec = JSON.parse(existing); } catch (eParse) {}
      if (rec && rec.state === 'confirmed') {
        // نفس المفتاح وصل قبل كده: نرجّع رقم الرسالة من غير إرسال تاني.
        results.push({ who: who, state: 'confirmed', messageId: String(rec.messageId || ''), duplicate: true });
      } else {
        // محجوز قبل كده والنتيجة مش مؤكدة: ممكن يكون وصل، فمنبعتش تاني أبدًا.
        results.push({ who: who, state: 'unknown', error: 'claimed_unconfirmed' });
      }
      continue;
    }
    var chatId = '';
    if (info) chatId = String((who === 'parent' ? info.parentChatId : info.studentChatId) || '');
    if (!chatId) chatId = String(r.chatId || '');
    if (!chatId) {
      results.push({ who: who, state: 'definite_failed', error: 'no_chat' });
      continue;
    }
    // الحجز قبل الإرسال: لو السكربت وقع بعد ما الرسالة وصلت،
    // المفتاح محجوز ومفيش إعادة هتبعت نسخة تانية.
    props.setProperty(key, JSON.stringify({ state: 'claimed', at: Date.now(), who: who }));
    var res = null;
    try { res = sendTelegramMessage(chatId, text); } catch (eSend) { res = null; }
    if (res && res.ok === true) {
      var mid = res.result ? String(res.result.message_id || '') : '';
      props.setProperty(key, JSON.stringify({ state: 'confirmed', messageId: mid, at: Date.now(), who: who }));
      results.push({ who: who, state: 'confirmed', messageId: mid });
    } else if (res && res.ok === false && res.error_code && res.error_code >= 400 && res.error_code < 500 && res.error_code !== 408) {
      // تيليجرام رفض قطعًا (حظر/شات مش موجود): مفيش حاجة وصلت،
      // نمسح الحجز عشان الإعادة المجدولة تقدر تحاول بنفس المفتاح.
      props.deleteProperty(key);
      results.push({ who: who, state: 'definite_failed', error: 'telegram_http_' + res.error_code });
    } else {
      // الرد مش مؤكد: الحجز يفضل مكانه ومفيش نسخة تانية هتتبعت.
      results.push({ who: who, state: 'unknown', error: 'telegram_unconfirmed' });
    }
  }
  return { ok: true, status: 'alert_idempotent_done', results: results };
}
```

## الخطوة ٢ من ٢ — ربط المعالج في doPost

ابحثي عن كلمة واحدة: `unknown_action`

هتلاقي سطر الرجوع الأخير اللي فيه `unknown_action`. الصقي القطعة دي **قبله على طول**:

```javascript
    if (data.action === "send_alert_idempotent") {
      return ContentService.createTextOutput(JSON.stringify(sendAlertIdempotent_(ss, data))).setMimeType(ContentService.MimeType.JSON);
    }
```

## النشر

1. احفظي.
2. Publish ← **New version** على **نفس الـ deployment** بس.
3. **من غير** `setupPolling` و**من غير** `setupTelegramWebhook` — الربط والبولينج زي ما هما.
4. قولي «تم» بس.

## إيه اللي هيحصل بعدها لوحده

- فحص التسخين الجاي (٣:٥٠ قبل تنبيه الامتحان، ٤:٢٠ قبل تنبيه الحصة، أيام حد/تلات/خميس) هيجرّب المعالج بفحص مبيبعتش أي رسالة، وسجل المنصة هيقول: «المسار المعتمد: الجسر بمفتاح منع التكرار لكل مستلم».
- من اللحظة دي التنبيه بيتبعت مرة واحدة بالجسر بمفتاح لكل مستلم، وأي إعادة مجدولة بنفس المفتاح مستحيل تكرر الرسالة — بترجع برقم الرسالة الأصلية.
- لو لسه مركبتيهاش، المنصة شغالة بالمسار الآمن الحالي: فحص قبل الإرسال، ومفيش تبديل مسار بعد نتيجة غير مؤكدة، ومفيش إعادة للي ممكن يكون وصله التنبيه.
