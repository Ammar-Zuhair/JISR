# نشر جزأي جِسر على Vercel

أنشئ مشروعين مرتبطين بالمستودع نفسه وفرع `main`. يستخدم كل مشروع ملف `vercel.json` الموجود داخل مجلده. إصدار Node المطلوب هو `22.x`.

## Backend

- Root Directory: `backend`.
- Framework Preset: `Other`.
- ألغِ Overrides القديمة لأوامر البناء ومجلد المخرجات، واستخدم إعدادات المستودع. لا تستخدم أمر تشغيل Render. لا تضبط Output Directory على `.` أو `backend`.
- يحدد `backend/vercel.json` بناء `index.js` بواسطة `@vercel/node` وتحويل كل المسارات إلى الدالة. يستخدم إعداد `builds` الصريح لتجنب تقديم المصدر كملفات ثابتة؛ قد يظهر تحذير بأن إعدادات البناء في لوحة التحكم متجاوزة، وهذا متوقع.
- نقطة الدخول `backend/index.js` تصدّر تطبيق Express دون فتح منفذ دائم. يبقى `backend/src/index.js` لتشغيل Node أو Render.

أضف المتغيرات إلى بيئة Production، وأيضاً Preview إن كنت تختبر نشر المعاينة:

| الاسم | القيمة |
| --- | --- |
| `SUPABASE_URL` | `https://pynmcvnpwxysatmxkxpa.supabase.co` |
| `SUPABASE_SECRET_KEY` | مفتاح خادم Supabase؛ لا يوضع في الواجهة |
| `ALLOWED_HOSTS` | أسماء نطاقات backend وfrontend المستخدمة، مفصولة بفواصل، دون البروتوكول أو المسار |
| `ALLOWED_ORIGINS` | روابط frontend المستخدمة مع `https://`، مفصولة بفواصل، دون شرطة أخيرة |
| `SESSION_COOKIE_SAME_SITE` | `none` للاتصال المباشر بين نطاقين مختلفين؛ يفعّل Secure تلقائياً ويلزم HTTPS |
| `OPENAI_API_KEY` | اختياري لتوليد الأسئلة |

استخدم أسماء النطاقات الدقيقة. لا تسمح بجميع نطاقات `vercel.app`. لا تحتاج رمز إدارة Supabase أو اتصال PostgreSQL للتشغيل؛ الجداول مطبقة مسبقاً.

عند تفعيل Enable access to System Environment Variables في Vercel، يضيف الخادم نطاقات هذا المشروع فقط من `VERCEL_URL` و`VERCEL_BRANCH_URL` و`VERCEL_PROJECT_PRODUCTION_URL` إلى النطاقات المسموحة. يبقى `ALLOWED_HOSTS` متاحاً للنطاقات الإضافية. تُزال المسافات الزائدة، وتُقبل قيم النطاق كرابط كامل أيضاً، ويطبّع `ALLOWED_ORIGINS` الروابط ذات الشرطة الأخيرة.

بعد تعديل المتغيرات أعد النشر. افحص `/api/health` على نطاق Production الثابت. الاستجابة السليمة:

```json
{"status":"ok","app":"Jisr","storage":"supabase"}
```

## Frontend

- Root Directory: `frontend`.
- Framework Preset: `Vite`.
- Build Command: `npm run build`.
- Output Directory: `dist`.
- متغير `VITE_API_BASE_URL` يحتوي رابط backend الثابت كاملاً وينتهي بـ `/api`، دون شرطة أخيرة. اضبطه في متغيرات بيئة مشروع frontend في Vercel قبل البناء ثم أعد النشر.

الواجهة تستخدم `VITE_API_BASE_URL` مباشرة في طلبات المتصفح، ولا يحتوي `frontend/vercel.json` على رابط backend أو تحويل طلبات API. مثال قيمة المتغير: `https://YOUR-BACKEND.vercel.app/api`. احصل على نطاق Production الثابت من Settings → Domains.

اسمح لرابط frontend الدقيق في `ALLOWED_ORIGINS` على backend، وأضف اسم نطاق backend إلى `ALLOWED_HOSTS`. تستخدم الطلبات `credentials: include` وجلسة HttpOnly مع `SameSite=None; Secure` عند ضبط `SESSION_COOKIE_SAME_SITE=none`. قد تمنع المتصفحات التي تحظر ملفات الارتباط من جهات خارجية الجلسة بين نطاقين مختلفين؛ استخدم نطاقين فرعيين تحت نطاقك نفسه لدعم هذه الحالة. يجب أن تسمح حماية Vercel بوصول المتصفح إلى backend.

متغيرات `VITE_` تُدمج في ملفات JavaScript أثناء البناء، ولذلك يلزم إعادة بناء الواجهة عند تغيير الرابط. رابط backend عنوان عام ويمكن رؤيته في المتصفح حتى عند ضبطه عبر متغير البيئة. تبقى مفاتيح Supabase السرية في backend فقط. للتطوير المحلي يمكن ترك المتغير فارغاً لاستخدام وكيل `/api` المحلي.

اختبر `/api/health` من نطاق backend، ثم افتح frontend وتأكد من تبويب Network أن طلبات API تذهب مباشرة إلى العنوان المحدد في متغير البيئة. اختبر التسجيل وتسجيل الدخول وإعادة تحميل الصفحة والخروج.

## تشخيص الأخطاء

- سجلات Build تثبت اكتمال البناء فقط. لخطأ `FUNCTION_INVOCATION_FAILED` افتح Logs في مشروع backend، أرسل طلب `/api/health` جديداً، ثم افتح حدث الخطأ لقراءة Runtime Logs. لا تشارك المفاتيح أو قيم البيئة.
- التحويل إلى `vercel.com/sso-api` يعني أن Deployment Protection يطلب تسجيل دخول Vercel. استخدم نطاق Production العام الثابت أو اضبط حماية النشر للنطاق الذي تريد إتاحته للعامة من Settings → Deployment Protection.
- `Host not allowed` يعني أن اسم نطاق الطلب غير موجود في `ALLOWED_HOSTS`.
- استجابة 503 بصيغة JSON من فحص الصحة تعني أن التطبيق يعمل لكنه لم يتحقق من قاعدة البيانات؛ افحص مفتاح Supabase والرابط والترحيلات.

التحقق المحلي من نقطة دخول Vercel باستخدام قاعدة اختبار مؤقتة:

```bash
npm test
node scripts/test-integration.mjs --vercel
npm run build
```
