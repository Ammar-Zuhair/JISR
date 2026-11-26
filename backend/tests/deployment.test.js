import {test} from 'node:test';
import assert from 'node:assert/strict';
import {deploymentAccess} from '../src/deployment.js';
import {createApp} from '../src/app.js';
import {request} from 'node:http';

test('deployment access normalizes configured URLs and permits only this Vercel project domains',()=>{
 const access=deploymentAccess({VERCEL:'1',VERCEL_URL:'api-preview.vercel.app',VERCEL_BRANCH_URL:'api-git-main.vercel.app',VERCEL_PROJECT_PRODUCTION_URL:'api-production.vercel.app',ALLOWED_HOSTS:' https://API.EXAMPLE/ , custom.example ',ALLOWED_ORIGINS:' https://frontend.example/ , https://second.example/ '});
 for(const hostname of ['api.example','custom.example','api-preview.vercel.app','api-git-main.vercel.app','api-production.vercel.app'])assert.ok(access.hosts.has(hostname));
 assert.ok(!access.hosts.has('unrelated.vercel.app'));
 assert.ok(access.origins.has('https://frontend.example'));
 assert.ok(!access.origins.has('https://unrelated.example'));
 assert.ok(!deploymentAccess({VERCEL_URL:'api-preview.vercel.app'}).hosts.has('api-preview.vercel.app'));
});

test('health accepts this Vercel deployment hostname and rejects another project hostname',async t=>{
 const settings={VERCEL:'1',VERCEL_URL:'api-preview.vercel.app'};
 const previous=Object.fromEntries(Object.keys(settings).map(key=>[key,process.env[key]]));
 Object.assign(process.env,settings);
 t.after(()=>{for(const[key,value]of Object.entries(previous))if(value===undefined)delete process.env[key];else process.env[key]=value});
 const server=createApp({store:{health:async()=>{}}}).listen(0,'127.0.0.1');
 await new Promise(resolve=>server.once('listening',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 const url=`http://127.0.0.1:${server.address().port}/api/health`;
 const get=hostname=>new Promise((resolve,reject)=>{
  const req=request(url,{headers:{Host:hostname}},res=>{let body='';res.on('data',chunk=>body+=chunk);res.on('end',()=>resolve({status:res.statusCode,body:JSON.parse(body)}))});
  req.on('error',reject);req.end();
 });
 const response=await get(settings.VERCEL_URL);
 assert.equal(response.status,200);
 assert.equal(response.body.status,'ok');
 const denied=await get('unrelated.vercel.app');
 assert.equal(denied.status,403);
});
