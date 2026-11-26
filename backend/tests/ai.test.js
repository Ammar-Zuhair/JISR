import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createQuestions} from '../src/ai.js';
import {questionBank} from '../src/catalog.js';
test('AI request uses strict schema and does not store responses; valid questions are accepted',async t=>{
 const original=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='local-test-placeholder';t.after(()=>{if(original===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=original});
 const questions=questionBank.frontend.slice(0,10).map((q,i)=>({...q,text:`سياق جديد ${i}: ${q.text}`,learningTip:'طبّق المفهوم في مشروع صغير.'}));
 t.mock.method(globalThis,'fetch',async(url,options)=>{assert.equal(url,'https://api.openai.com/v1/responses');const body=JSON.parse(options.body);assert.equal(body.store,false);assert.equal(body.text.format.type,'json_schema');assert.equal(body.text.format.strict,true);assert.equal(JSON.parse(body.input).domain,'تطوير الواجهات');return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({questions})}]}]})}});
 const result=await createQuestions('frontend',[]);assert.equal(result.source,'ai');assert.equal(result.questions.length,10);assert.ok(result.questions.every(q=>q.id.length===20));
});
test('AI retries once then falls back when response is invalid, preserving non-repetition',async t=>{
 const original=process.env.OPENAI_API_KEY;process.env.OPENAI_API_KEY='local-test-placeholder';t.after(()=>{if(original===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=original});
 let requests=0;t.mock.method(console,'warn',()=>{});t.mock.method(globalThis,'fetch',async()=>{requests++;return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'{"questions":[]}'}]}]})}});
 const previous=questionBank.frontend.slice(0,10);const result=await createQuestions('frontend',previous);assert.equal(requests,2);assert.equal(result.source,'bank');assert.equal(result.questions.some(q=>previous.some(p=>p.id===q.id)),false);
});
