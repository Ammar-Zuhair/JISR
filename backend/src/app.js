import express from 'express';
import rateLimit from 'express-rate-limit';
import {randomBytes,randomUUID,createHash,scryptSync,timingSafeEqual} from 'node:crypto';
import {userView} from './store.js';
import {domains} from './catalog.js';
import {grade} from './scoring.js';
import {createQuestions,makeLearningPath,publicAttempt} from './ai.js';
const clean=(v,max=500)=>typeof v==='string'?v.trim().slice(0,max):'';
const digest=s=>createHash('sha256').update(s).digest('hex');
const isUUID=s=>typeof s==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
const selectedDomains=v=>[...new Set(Array.isArray(v)?v.filter(d=>domains.some(x=>x.id===d)):[])];
export function validAnswers(value,count){return value&&typeof value==='object'&&!Array.isArray(value)&&Object.entries(value).every(([k,v])=>/^(0|[1-9][0-9]*)$/.test(k)&&Number(k)<count&&Number.isInteger(v)&&v>=0&&v<4)}
export function createApp({store}){
 const sameSite=(process.env.SESSION_COOKIE_SAME_SITE||'lax').trim().toLowerCase();
 if(!['lax','strict','none'].includes(sameSite))throw new Error('SESSION_COOKIE_SAME_SITE must be lax, strict or none');
 const sessionCookie=req=>({httpOnly:true,sameSite,secure:sameSite==='none'||req.secure,path:'/'});
 const app=express();app.disable('x-powered-by');app.set('trust proxy','loopback');
 app.use((req,res,next)=>{
  const host=req.hostname;
  if(!['localhost','127.0.0.1','[::1]'].includes(host)&&!host?.endsWith('.dev.remote-ammar.duckdns.org')&&!(process.env.ALLOWED_HOSTS||'').split(',').includes(host))return res.status(403).json({error:'Host not allowed'});
  res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'SAMEORIGIN','Cache-Control':'no-store'});
  const origin=req.get('origin');const allowed=(process.env.ALLOWED_ORIGINS||'').split(',').filter(Boolean);
  if(origin){try{if(new URL(origin).host!==req.get('host')&&!allowed.includes(origin))return res.status(403).json({error:'مصدر الطلب غير مسموح.'});if(allowed.includes(origin))res.set({'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Credentials':'true','Vary':'Origin'})}catch{return res.status(403).json({error:'مصدر غير صالح.'})}}
  if(req.method==='OPTIONS'){res.set({'Access-Control-Allow-Methods':'GET,POST,PUT,PATCH,OPTIONS','Access-Control-Allow-Headers':'Content-Type'});return res.sendStatus(204)}next();
 });
 app.use(express.json({limit:'40kb'}));
 app.get('/api/health',async(req,res)=>{try{await store.health();res.json({status:'ok',app:'Jisr',storage:'supabase'})}catch(error){console.error('Database health unavailable',{code:error.code||error.name});res.status(503).json({status:'unavailable',app:'Jisr',storage:'supabase',error:'تعذّر الوصول إلى جداول البيانات. تحقق من الاتصال وتشغيل الترحيلات.'})}});
 function sessionToken(req){return(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith('jisr_session='))?.split('=')[1]}
 app.use('/api',async(req,res,next)=>{try{const token=sessionToken(req);if(token&&/^[0-9a-f]{64}$/.test(token))req.user=await store.getSession(digest(token));next()}catch(e){next(e)}});
 const auth=(req,res,next)=>req.user?next():res.status(401).json({error:'سجّل الدخول للمتابعة.'});
 const role=kind=>(req,res,next)=>req.user?.role===kind?next():res.status(403).json({error:'هذه الصفحة مخصصة لحسابات '+(kind==='company'?'الشركات.':'الخريجين.')});
 const authLimit=rateLimit({windowMs:15*60*1000,limit:30,standardHeaders:true,legacyHeaders:false,message:{error:'محاولات كثيرة. أعد المحاولة بعد قليل.'}});
 const examLimit=rateLimit({windowMs:60*60*1000,limit:12,keyGenerator:req=>req.user.id,standardHeaders:true,legacyHeaders:false,message:{error:'وصلت لحد الاختبارات في الساعة. يمكنك متابعة اختباراتك المحفوظة.'}});
 async function setSession(req,res,id){const token=randomBytes(32).toString('hex');await store.setSession(digest(token),id,Date.now()+7*86400000);res.cookie('jisr_session',token,{...sessionCookie(req),maxAge:7*86400000})}
 app.get('/api/bootstrap',async(req,res)=>{const [catalog,opportunities]=await Promise.all([store.domains(),store.opportunities()]);res.json({domains:catalog,opportunities,user:userView(req.user),stats:{domains:catalog.length,opportunities:opportunities.length,companies:new Set(opportunities.map(o=>o.company)).size},aiConfigured:!!process.env.OPENAI_API_KEY})});
 app.post('/api/auth/register',authLimit,async(req,res)=>{
  const{name,email,password,role:kind,major,city,domains:chosen,company}=req.body||{};const normalized=clean(email,160).toLowerCase();
  if(!clean(name,80)||!/^\S+@\S+\.\S+$/.test(normalized)||typeof password!=='string'||password.length<8||password.length>128||!['graduate','company'].includes(kind))return res.status(400).json({error:'أكمل الاسم والبريد الصحيح وكلمة مرور من 8 أحرف على الأقل.'});
  const selected=selectedDomains(chosen);if(kind==='graduate'&&(!clean(major,120)||!selected.length))return res.status(400).json({error:'حدّد تخصصك ومجالاً واحداً على الأقل.'});if(kind==='company'&&!clean(company,120))return res.status(400).json({error:'أدخل اسم الشركة.'});
  const id=randomUUID(),salt=randomBytes(16).toString('hex');const hash=scryptSync(password,salt,64).toString('hex');let u;
  try{u=await store.register({p_id:id,p_name:clean(name,80),p_email:normalized,p_password:salt+':'+hash,p_role:kind,p_major:clean(major,120),p_city:clean(city,80),p_domains:selected,p_company:clean(company,120)})}catch(e){if(e.code==='23505')return res.status(409).json({error:'هذا البريد مسجّل بالفعل. يمكنك تسجيل الدخول.'});throw e}
  await setSession(req,res,id);res.status(201).json({user:userView(u)});
 });
 app.post('/api/auth/login',authLimit,async(req,res)=>{
  const u=await store.getUserByEmail(clean(req.body?.email,160).toLowerCase());let valid=false;
  if(u&&typeof req.body?.password==='string'&&req.body.password.length<=128){const[salt,hash]=u.password.split(':');valid=timingSafeEqual(Buffer.from(hash,'hex'),scryptSync(req.body.password,salt,64))}else{scryptSync('invalid','invalid',64)}
  if(!valid)return res.status(401).json({error:'البريد الإلكتروني أو كلمة المرور غير صحيحة.'});await setSession(req,res,u.id);res.json({user:userView(u)});
 });
 app.post('/api/auth/logout',async(req,res)=>{const token=sessionToken(req);if(token)await store.deleteSession(digest(token));res.clearCookie('jisr_session',sessionCookie(req));res.json({ok:true})});
 app.get('/api/me',auth,async(req,res)=>{const m=await store.me(req.user.id);res.json({...m,user:userView(req.user),attempts:m.attempts.map(publicAttempt)})});
 app.put('/api/profile',auth,async(req,res)=>{
  const{name,major,city,bio,domains:chosen,visible,company}=req.body||{};const selected=selectedDomains(chosen);
  if(!clean(name,80)||(req.user.role==='graduate'&&(!clean(major,120)||!selected.length))||(req.user.role==='company'&&!clean(company,120)))return res.status(400).json({error:'أكمل البيانات الأساسية واختر مجالاً واحداً على الأقل للخريج.'});
  const u=await store.updateProfile({p_user_id:req.user.id,p_name:clean(name,80),p_major:clean(major,120),p_city:clean(city,80),p_bio:clean(bio,1200),p_domains:selected,p_visible:visible===true,p_company:clean(company,120)});res.json({user:userView(u)});
 });
 app.post('/api/attempts',auth,role('graduate'),examLimit,async(req,res)=>{
  const domain=domains.find(d=>d.id===req.body?.domain);if(!domain)return res.status(400).json({error:'اختر مجالاً صالحاً.'});if(!userView(req.user).domains.includes(domain.id))return res.status(400).json({error:'أضف هذا المجال إلى ملفك أولاً لتفتح التقييم الخاص به.'});
  const active=await store.activeAttempt(req.user.id,domain.id);if(active)return res.json({attempt:publicAttempt(active),resumed:true});
  const history=await store.questionHistory(req.user.id,domain.id);const assessment=await createQuestions(domain.id,history,{disableAI:process.env.DISABLE_AI==='1'});
  const opened=await store.openAttempt({p_user_id:req.user.id,p_domain:domain.id,p_questions:assessment.questions,p_source:assessment.source});res.status(opened.resumed?200:201).json({attempt:publicAttempt(opened.attempt),resumed:opened.resumed});
 });
 async function ownAttempt(req,res){const a=isUUID(req.params.id)?await store.ownAttempt(req.user.id,req.params.id):null;if(!a)res.status(404).json({error:'التقييم غير موجود.'});return a}
 app.patch('/api/attempts/:id',auth,role('graduate'),async(req,res)=>{const a=await ownAttempt(req,res);if(!a)return;if(a.status!=='active')return res.status(409).json({error:'تم تسليم هذا التقييم.'});if(!validAnswers(req.body?.answers,a.questions.length))return res.status(400).json({error:'إجابات غير صالحة.'});if(!await store.saveAnswers(req.user.id,a.id,req.body.answers))return res.status(409).json({error:'تم تسليم هذا التقييم.'});res.json({saved:true})});
 app.post('/api/attempts/:id/submit',auth,role('graduate'),async(req,res)=>{
  let a=await ownAttempt(req,res);if(!a)return;
  if(a.status==='active'){const answers=req.body?.answers;if(!validAnswers(answers,a.questions.length)||Object.keys(answers).length!==a.questions.length)return res.status(400).json({error:'أجب عن جميع الأسئلة قبل تسليم التقييم.'});const assessment=grade(a.questions,answers);a=await store.submitAttempt({p_user_id:req.user.id,p_attempt_id:a.id,p_answers:answers,p_steps:makeLearningPath(a.domain,assessment)})}
  res.json({result:{...grade(a.questions,a.answers),domain:a.domain,attemptId:a.id},path:await store.getAttemptPath(a.id)});
 });
 app.get('/api/attempts/:id/result',auth,async(req,res)=>{const a=await ownAttempt(req,res);if(!a)return;if(a.status!=='submitted')return res.status(409).json({error:'التقييم لم يُسلّم بعد.'});res.json({result:{...grade(a.questions,a.answers),domain:a.domain,attemptId:a.id}})});
 app.patch('/api/paths/:id',auth,role('graduate'),async(req,res)=>{const p=isUUID(req.params.id)?await store.ownPath(req.user.id,req.params.id):null;if(!p)return res.status(404).json({error:'المسار غير موجود.'});const completed=req.body?.completed;if(!Array.isArray(completed)||!completed.every(id=>p.steps.some(s=>s.id===id)))return res.status(400).json({error:'خطوات غير صالحة.'});await store.updatePath(req.user.id,p.id,[...new Set(completed)]);res.json({ok:true})});
 app.post('/api/bookmarks/:id',auth,role('graduate'),async(req,res)=>res.json({saved:await store.toggleBookmark(req.user.id,clean(req.params.id,80))}));
 app.post('/api/applications',auth,role('graduate'),async(req,res)=>{try{const applied=await store.apply(req.user.id,clean(String(req.body?.opportunityId||''),80),clean(req.body?.note,1200));res.status(201).json(applied)}catch(e){if(e.code==='23505')return res.status(409).json({error:'سبق أن تقدّمت لهذه الفرصة.'});throw e}});
 app.get('/api/candidates',auth,role('company'),async(req,res)=>{res.json({candidates:await store.candidates({p_company_id:req.user.id,p_domain:clean(req.query.domain,40),p_q:clean(req.query.q,100),p_min:Math.max(70,Math.min(100,Number(req.query.min)||70))})})});
 app.post('/api/shortlist',auth,role('company'),async(req,res)=>{const{graduateId,domain}=req.body||{};if(!isUUID(graduateId)||!domains.some(d=>d.id===domain))return res.status(400).json({error:'بيانات المرشح غير صالحة.'});res.json({shortlisted:await store.toggleShortlist(req.user.id,graduateId,domain)})});
 app.get('/api/company',auth,role('company'),async(req,res)=>res.json(await store.company(req.user.id)));
 app.post('/api/opportunities',auth,role('company'),async(req,res)=>{
  const b=req.body||{};if(!clean(b.title,120)||!clean(b.description,2500)||!domains.some(d=>d.id===b.domain)||!['تدريب تعاوني','مشروع عملي','تدريب مهني','وظيفة مبتدئة'].includes(b.type)||!['حضوري','هجين','عن بُعد'].includes(b.mode)||!clean(b.location,80)||!clean(b.duration,80))return res.status(400).json({error:'أكمل تفاصيل الفرصة واختر المجال ونوع العمل.'});
  const id=randomUUID();await store.createOpportunity({id,company_id:req.user.id,title:clean(b.title,120),company:userView(req.user).company,domain:b.domain,type:b.type,location:clean(b.location,80),mode:b.mode,duration:clean(b.duration,80),description:clean(b.description,2500),requirements:clean(b.requirements,1200).split('\n').filter(Boolean).slice(0,10),color:domains.find(d=>d.id===b.domain).color,demo:false});res.status(201).json({id});
 });
 app.patch('/api/company/applications/:id',auth,role('company'),async(req,res)=>{if(!isUUID(req.params.id))return res.status(404).json({error:'الطلب غير موجود.'});if(!['pending','shortlisted','accepted','rejected'].includes(req.body?.status))return res.status(400).json({error:'حالة غير صالحة.'});if(!await store.updateApplication(req.user.id,req.params.id,req.body.status))return res.status(404).json({error:'الطلب غير موجود.'});res.json({ok:true})});
 app.use((req,res)=>res.status(404).json({error:'الصفحة غير موجودة.'}));
 app.use((err,req,res,next)=>{const status=err.status>=400&&err.status<500?err.status:500;console.error('Request failed',{method:req.method,path:req.path,code:err.code||err.type||err.name});res.status(status).json({error:err.code?.startsWith('PT')?err.message:status===409?'تعارض في البيانات. أعد تحميل الصفحة.':status===400?'بيانات الطلب غير صالحة.':'تعذّر إكمال العملية. حُفظت بياناتك؛ حاول مرة أخرى.'})});
 return app;
}
