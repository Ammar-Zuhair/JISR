import {createHash,randomInt} from 'node:crypto';
import {domains,questionBank} from './catalog.js';
const shuffle=arr=>{const a=[...arr];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
const normalize=s=>s.normalize('NFKC').replace(/[\s\p{P}]/gu,'').toLowerCase();
const schema={type:'object',properties:{questions:{type:'array',minItems:10,maxItems:10,items:{type:'object',properties:{text:{type:'string'},options:{type:'array',items:{type:'string'},minItems:4,maxItems:4},correct:{type:'integer',minimum:0,maximum:3},topic:{type:'string'},explanation:{type:'string'},learningTip:{type:'string'}},required:['text','options','correct','topic','explanation','learningTip'],additionalProperties:false}}},required:['questions'],additionalProperties:false};
export async function createQuestions(domainId,previous,{disableAI=false}={}){
 const domain=domains.find(d=>d.id===domainId);
 const used=new Set(previous.map(q=>normalize(q.text)));
 if(process.env.OPENAI_API_KEY&&!disableAI){
  for(let retry=0;retry<2;retry++){
   try{
    const response=await fetch('https://api.openai.com/v1/responses',{
     method:'POST',headers:{'Authorization':`Bearer ${process.env.OPENAI_API_KEY}`,'Content-Type':'application/json'},signal:AbortSignal.timeout(12000),
     body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-4.1-mini',store:false,max_output_tokens:4800,
      instructions:'أنت خبير تقييم مهارات خريجين. أنشئ 10 أسئلة اختيار من متعدد بالعربية، مناسبة لمستوى مبتدئ إلى متوسط، بدقة علمية وبإجابة صحيحة واحدة فقط. نوّع موضع الإجابة الصحيحة. لا تكرر أي سؤال سابق حتى بإعادة الصياغة؛ استخدم حالات تطبيقية جديدة. استخدم الموضوعات المحددة فقط. قدم شرحاً موجزاً للإجابة ونصيحة تعلم عملية لكل سؤال. لا تطلب بيانات شخصية. أعد JSON مطابقاً للمخطط.',
      input:JSON.stringify({domain:domain.name,topics:domain.topics,previousQuestions:previous.map(q=>q.text).slice(-150)}),
      text:{format:{type:'json_schema',name:'skill_assessment',strict:true,schema}}
     })
    });
    if(!response.ok)throw new Error(`AI HTTP ${response.status}`);
    const payload=await response.json();
    const content=payload.output?.flatMap(o=>o.content||[]).filter(c=>c.type==='output_text').map(c=>c.text).join('');
    const {questions}=JSON.parse(content||'{}');
    if(!Array.isArray(questions)||questions.length!==10||questions.some(q=>!q.text||!Array.isArray(q.options)||q.options.length!==4||new Set(q.options).size!==4||!Number.isInteger(q.correct)||q.correct<0||q.correct>3||!domain.topics.includes(q.topic)||used.has(normalize(q.text)))||new Set(questions.map(q=>normalize(q.text))).size!==10)throw new Error('Invalid assessment');
    return {source:'ai',questions:questions.map(q=>({...q,id:createHash('sha256').update(q.text).digest('hex').slice(0,20)}))};
   }catch(error){console.warn(`Assessment AI unavailable (${error.name}); ${retry?'using question bank':'retrying'}.`)}
  }
 }
 const remaining=questionBank[domainId].filter(q=>!used.has(normalize(q.text))&&!previous.some(p=>p.id===q.id));
 if(remaining.length<10){const err=new Error('أكملت أسئلة البنك المتاحة لهذا المجال. جرّب مجالاً آخر، أو أعد المحاولة لاحقاً عند توفر التوليد الذكي.');err.status=409;throw err}
 return {source:'bank',questions:shuffle(remaining).slice(0,10).map(q=>{const order=shuffle([0,1,2,3]);return {...q,options:order.map(i=>q.options[i]),correct:order.indexOf(q.correct)}})};
}
export function makeLearningPath(domainId,assessment){
 const d=domains.find(d=>d.id===domainId);
 const topics=assessment.gaps.length?assessment.gaps:d.topics.slice(0,2);
 return [
 ...topics.map((topic,i)=>({id:`learn-${i}`,title:`طوّر مهارتك في ${topic}`,description:assessment.results.find(q=>!q.isCorrect&&q.topic===topic)?.learningTip||`راجع أساسيات ${topic}، دوّن المفاهيم التي تحتاج إلى تحسين، ثم حلّ ثلاثة تمارين تطبيقية.`,duration:'45 دقيقة',kind:'تعلّم وتطبيق',url:d.resource,resourceName:d.resourceName})),
 {id:'project',title:'حوّل تعلّمك إلى مشروع',description:d.project,duration:'3 ساعات',kind:'مشروع عملي',url:d.resource,resourceName:d.resourceName},
 {id:'retest',title:'اختبر تقدّمك من جديد',description:'أعد التقييم بأسئلة مختلفة. الوصول إلى 70 أو أكثر يؤهلك للظهور للشركات في هذا المجال بعد تفعيل مشاركة ملفك.',duration:'15 دقيقة',kind:'تقييم جديد'}
 ];
}
export function publicAttempt(row){
 return {id:row.id,domain:row.domain,status:row.status,score:row.score,source:row.source,created_at:row.created_at,answers:row.answers,questions:row.questions.map(({correct,explanation,learningTip,...q})=>q)};
}
