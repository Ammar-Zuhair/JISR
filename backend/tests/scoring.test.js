import {test} from 'node:test';
import assert from 'node:assert/strict';
import {grade} from '../src/scoring.js';
import {questionBank} from '../src/catalog.js';
import {createQuestions} from '../src/ai.js';
const questions=questionBank.frontend.slice(0,10);
function answers(n){return Object.fromEntries(questions.map((q,i)=>[i,i<n?q.correct:(q.correct+1)%4]))}
test('qualification threshold is exactly 70, independently for each field',()=>{assert.equal(grade(questions,answers(6)).qualified,false);assert.equal(grade(questions,answers(7)).qualified,true);assert.equal(grade(questions,answers(7)).score,70);assert.equal(grade(questions,answers(10)).score,100)});
test('gaps contain only incorrectly answered topics, without duplicates',()=>{const r=grade(questions,answers(6));assert.deepEqual(r.gaps,[...new Set(questions.slice(6).map(q=>q.topic))]);assert.equal(r.results.filter(q=>q.isCorrect).length,6)});
test('fallback excludes every previously used question and stops when exhausted',async()=>{for(const domain of Object.keys(questionBank)){const one=await createQuestions(domain,[],{disableAI:true});const two=await createQuestions(domain,one.questions,{disableAI:true});assert.equal(one.questions.length,10);assert.equal(two.questions.length,10);assert.equal(two.questions.some(q=>one.questions.some(p=>p.id===q.id||p.text===q.text)),false);for(const q of [...one.questions,...two.questions])assert.equal(q.options[q.correct],questionBank[domain].find(p=>p.id===q.id).options[questionBank[domain].find(p=>p.id===q.id).correct]);await assert.rejects(()=>createQuestions(domain,[...one.questions,...two.questions],{disableAI:true}),{status:409})}});
