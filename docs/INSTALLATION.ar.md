<div dir="rtl">

# تثبيت Snag يدويًا

[English](INSTALLATION.md)

Snag غير متوفر في متاجر الإضافات، لذلك تجد هنا خطوات تثبيته يدويًا. اختر متصفحك:

| المتصفح | الملف الذي تنزّله من [صفحة الإصدارات](../../../releases/latest) | القسم |
|---|---|---|
| Chrome و Brave و Vivaldi و Arc | `snag-chrome-<version>.zip` | [Chrome](#chrome-و-brave-و-vivaldi-و-arc) |
| Microsoft Edge | `snag-edge-<version>.zip` | [Edge](#microsoft-edge) |
| Opera | `snag-chrome-<version>.zip` | [Opera](#opera) |
| Opera GX | `snag-chrome-<version>.zip` | [Opera GX](#opera-gx) |
| Firefox (الإصدار 140 أو أحدث) | `snag-firefox-<version>.xpi` | [Firefox](#firefox) |

الملفان `snag-chrome` و `snag-edge` هما النسختان الكاملتان، وفيهما تنزيل يوتيوب والتحديث التلقائي. لا تحتاج إلى بقية الملفات في التثبيت اليدوي.

> **ملاحظة عن أسماء الأزرار:** نكتب أسماء الأزرار بالإنجليزية كما تظهر في المتصفح. إن كانت لغة متصفحك العربية فستجد الزر نفسه مترجمًا في المكان ذاته.

## قبل أن تبدأ (متصفحات Chromium)

1. نزّل الملف `snag-chrome-<version>.zip` (أو `snag-edge-<version>.zip` لمتصفح Edge).
2. فك ضغطه في مكان دائم، مثل `Documents/Snag`. يحمّل المتصفح Snag من هذا المجلد في كل مرة يعمل فيها، فلا تحذفه ولا تنقله لاحقًا.
3. تأكد أن الملف `manifest.json` موجود مباشرة داخل المجلد الذي ستختاره.

## Chrome و Brave و Vivaldi و Arc

![تثبيت Snag في Chrome](install/chrome.ar.gif)

1. افتح `chrome://extensions`. في Brave افتح `brave://extensions`، وفي Vivaldi افتح `vivaldi://extensions`. أما Arc فيفتح صفحة Chrome نفسها.
2. فعّل **Developer mode** (وضع المطوّر) من أعلى يمين الصفحة.
3. اضغط **Load unpacked**.
4. اختر مجلد Snag بعد فك الضغط، ثم أكّد الاختيار.
5. يظهر Snag تحت **All Extensions**. اضغط زر الإضافات (قطعة البازل) بجانب شريط العنوان وثبّت Snag ليبقى على بُعد نقرة واحدة.

## Microsoft Edge

![تثبيت Snag في Microsoft Edge](install/edge.ar.gif)

1. افتح `edge://extensions`.
2. فعّل **Developer mode**. في Edge تجد هذا المفتاح أسفل القائمة الجانبية اليسرى.
3. اضغط **Load unpacked** أعلى الصفحة.
4. اختر مجلد `snag-edge` بعد فك الضغط، ثم أكّد الاختيار.
5. يظهر Snag تحت **From other sources**. اضغط زر الإضافات بجانب شريط العنوان، ثم أيقونة العين ليظهر Snag في شريط الأدوات.

Snag غير موجود في متجر إضافات Edge، فهو يحدّث نفسه من GitHub (راجع [التحديث](#التحديث)).

## Opera

![تثبيت Snag في Opera](install/opera.ar.gif)

1. افتح `opera://extensions`.
2. فعّل **Developer mode** من أعلى يمين الصفحة.
3. اضغط **Load unpacked**.
4. اختر مجلد Snag بعد فك الضغط، ثم أكّد الاختيار.
5. يظهر Snag في القائمة. افتح قائمة الإضافات بجانب شريط العنوان وثبّته.

## Opera GX

![تثبيت Snag في Opera GX](install/opera-gx.ar.gif)

يستخدم Opera GX الصفحة والخطوات نفسها التي يستخدمها Opera:

1. افتح `opera://extensions`.
2. فعّل **Developer mode**.
3. اضغط **Load unpacked**.
4. اختر مجلد Snag بعد فك الضغط، ثم أكّد الاختيار.
5. ثبّت Snag من قائمة الإضافات.

## Firefox

![تثبيت Snag في Firefox](install/firefox.ar.gif)

لا يقبل Firefox إلا الإضافات الموقّعة من Mozilla، لذلك استخدم ملف `.xpi` من صفحة الإصدارات وليس ملف zip.

1. افتح `about:addons`.
2. اضغط زر الترس ⚙.
3. اختر **Install Add-on From File…**.
4. اختر الملف `snag-firefox-<version>.xpi`.
5. يعرض Firefox الأذونات التي يحتاجها Snag. اضغط **Add**.
6. اضغط **Okay**. تم تثبيت Snag. ثبّته من زر الإضافات (قطعة البازل) في شريط الأدوات.

طريقة أسرع: اسحب ملف `.xpi` وأفلته على أي نافذة Firefox، ثم اضغط **Add**.

لتجربة نسخة غير موقّعة: افتح `about:debugging#/runtime/this-firefox`، واضغط **Load Temporary Add-on…**، ثم اختر `manifest.json` داخل مجلد `snag-firefox` بعد فك ضغطه. يحذف Firefox الإضافات المؤقتة عند إعادة تشغيله.

## التحديث

يبحث Snag عن إصدار جديد عند فتح المتصفح ومرة كل يوم. إذا وجد إصدارًا جديدًا يظهر لك إشعار وشريط تنبيه أعلى نافذة Snag.

| طريقة التثبيت | ماذا يفعل الزر |
|---|---|
| Chrome و Edge و Brave و Vivaldi و Opera (`snag-chrome` و `snag-edge`) | **Update**: يثبّت Snag التحديث بنفسه. في المرة الأولى يطلب منك اختيار مجلده، ثم يستبدل ملفاته ويعيد تشغيل نفسه. إذا أوقفت **Install updates inside Snag** من الإعدادات ← About، يصبح الزر **Download** ويفتح صفحة الإصدار. |
| Firefox (ملف `.xpi`) | **Download**: يفتح صفحة الإصدار. نزّل ملف `.xpi` الجديد وثبّته بالطريقة نفسها التي ثبّته بها أول مرة، وسيستبدل Firefox النسخة القديمة. |

للتحديث يدويًا في متصفحات Chromium: فك ضغط الإصدار الجديد فوق المجلد نفسه، ثم اضغط زر إعادة التحميل في بطاقة Snag بصفحة الإضافات.

تبقى إعداداتك وسجل التنزيلات كما هي بعد التحديث.

## إزالة Snag

افتح صفحة الإضافات في متصفحك (`chrome://extensions` أو `edge://extensions` أو `opera://extensions` أو `about:addons`)، واضغط **Remove** في بطاقة Snag، ثم احذف المجلد الذي فككت ضغطه.

## حل المشكلات

| الرسالة أو المشكلة | الحل |
|---|---|
| "Manifest file is missing or unreadable" | اخترت مجلدًا خاطئًا. اختر المجلد الذي يحتوي على `manifest.json` مباشرة، لا المجلد الأعلى منه ولا ملف zip. |
| اختفى Snag بعد إعادة تشغيل المتصفح | نُقل المجلد أو حُذف. أعده إلى مكانه، أو فك الضغط من جديد وحمّله مرة أخرى. |
| تحذير عند فتح المتصفح بخصوص إضافات وضع المطوّر | أغلق الرسالة ليبقى Snag مفعّلًا. يظهر هذا التحذير لكل إضافة ليست من متجر. |
| Firefox: "This add-on could not be installed because it has not been verified" | استخدمت ملف zip غير الموقّع. ثبّت ملف `.xpi` من صفحة الإصدارات. |
| زر **Load unpacked** غير موجود | وضع المطوّر غير مفعّل. فعّله (الخطوة 2). |
| جهاز العمل أو الجامعة يمنع التثبيت | تتحكم سياسة مؤسستك في الإضافات. تواصل مع مسؤول النظام. |

---

الرسم المتحرك الخاص بـ Chrome مسجّل من Chrome for Testing (صفحة الإضافات نفسها في Chrome)، أما نافذة اختيار الملفات فمرسومة في كل الرسوم لأنها تتبع نظام التشغيل. صفحات Edge و Opera و Opera GX و Firefox مرسومة لتطابق تلك المتصفحات.

</div>
