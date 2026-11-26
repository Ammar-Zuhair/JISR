export function grade(questions,answers){
 const results=questions.map((q,i)=>({...q,selected:answers[i]??null,correctAnswer:q.correct,isCorrect:answers[i]===q.correct}));
 const score=Math.round(results.filter(r=>r.isCorrect).length/questions.length*100);
 const gaps=[...new Set(results.filter(r=>!r.isCorrect).map(r=>r.topic))];
 return {score,qualified:score>=70,gaps,results};
}
