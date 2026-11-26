# تشغيل جسر

المجلد الرئيسي: `/workspace/shiraa`، الواجهة في `frontend` والخادم في `backend`.

المتغيرات السرية في `backend/.env` أو Containers → Secrets. لا تُرسل إلى الواجهة أو Git. يقرأ backend إعداداته عند البدء، لذا أعد تشغيله بعد تعديل المفاتيح.

## التهيئة

1. `npm ci`.
2. ضبط Supabase في `backend/.env` من ملف المثال.
3. `npm run db:migrate` برمز إدارة أو اتصال قاعدة البيانات، أو تشغيل ملفات SQL يدوياً بالترتيب.
4. `npm run db:check`.
5. `npm run build`.
6. `./scripts/start-services.sh`.

يقوم `/workspace/setup.sh` باستدعاء `scripts/setup.sh` بعد إعادة تجهيز الحاوية، لإعادة تثبيت المتطلبات وبناء الواجهة وتشغيل الخدمتين. يتوقف الإعداد بوضوح عند عدم جاهزية Supabase بدلاً من التحويل إلى SQLite.

## التحقق

```bash
systemctl is-active jisr-frontend-3000 jisr-backend-3001
systemctl status jisr-frontend-3000 jisr-backend-3001 --no-pager
ss -ltnp '( sport = :3000 or sport = :3001 )'
curl -fsS http://127.0.0.1:3001/api/health
curl -fsS http://127.0.0.1:3000/api/health
journalctl -u jisr-backend-3001 -u jisr-frontend-3000 -n 50 --no-pager
```

يجب أن تكون الواجهة على `0.0.0.0:3000` والخادم على `127.0.0.1:3001`. الرابط الخارجي هو `https://<project-slug>--3000.dev.remote-ammar.duckdns.org` باستخدام معرّف المشروع المعلن في remote.futrx. لا يُستنتج هذا المعرّف من اسم مستودع GitHub أو معرّف Supabase.

## التحديث

```bash
git pull
npm ci
npm run db:migrate
npm run db:check
npm run build
systemctl restart jisr-backend-3001 jisr-frontend-3000
```

لا تُحذف البيانات عند إعادة بناء الواجهة أو إعادة تشغيل الخادم؛ تبقى في Supabase. لإيقاف التطبيق استخدم `systemctl stop jisr-frontend-3000 jisr-backend-3001`.

## المفاتيح

`SUPABASE_SECRET_KEY` خاص بالتطبيق ويتيح بياناته، أما `SUPABASE_ACCESS_TOKEN` فخاص بالإدارة وتطبيق migrations. يمكن إزالة رمز الإدارة بعد إنشاء الجداول؛ لا يحتاجه التشغيل العادي. يستخدم مفتاح GitHub عند الرفع فقط ولا يحتاجه التطبيق.
