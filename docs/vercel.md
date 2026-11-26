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
| `OPENAI_API_KEY` | اختياري لتوليد الأسئلة |

استخدم أسماء النطاقات الدقيقة. لا تسمح بجميع نطاقات `vercel.app`. لا تحتاج رمز إدارة Supabase أو اتصال PostgreSQL للتشغيل؛ الجداول مطبقة مسبقاً.

بعد تعديل المتغيرات أعد النشر. افحص `/api/health` على نطاق Production الثابت. الاستجابة السليمة:

```json
{"status":"ok","app":"Jisr","storage":"supabase"}
```

## Frontend

- Root Directory: `frontend`.
- Framework Preset: `Vite`.
- Build Command: `npm run build`.
- Output Directory: `dist`.
- متغير `VITE_API_BASE_URL=/api` قبل البناء، ثم إعادة النشر.

يحوّل `frontend/vercel.json` طلبات `/api/*` إلى `https://backend-beta-ten-55.vercel.app/api/*`، وهو عنوان backend الثابت الذي قُدّم أثناء إعداد النشر. تأكد أنه نطاق Production لمشروعك من Settings → Domains. إذا كان العنوان مختلفاً، غيّر وجهة التحويل في الملف ثم ادفع التعديل وأعد نشر frontend. تجنب ربط التحويل بعنوان نشر يتغير مع كل commit.

تحافظ هذه الطريقة على طلبات API وملف جلسة الدخول تحت نطاق الواجهة. لا تضبط `VITE_API_BASE_URL` على رابط backend الخارجي مع إعداد الجلسات الحالي. يجب أن تسمح حماية Vercel للطلبات العامة بالوصول إلى نطاق backend الثابت المستخدم للتحويل.

اختبر `/api/health` من نطاق backend ثم من نطاق frontend، وبعدها اختبر التسجيل وتسجيل الدخول وإعادة تحميل الصفحة.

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
