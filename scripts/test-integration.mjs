import{spawn}from'node:child_process';
import{readFile,readdir,mkdir}from'node:fs/promises';
import{randomBytes,createHmac}from'node:crypto';
import{fileURLToPath}from'node:url';
import pg from'pg';
import{createServer,request}from'node:http';
const root=fileURLToPath(new URL('../',import.meta.url));
const children=[];let output='';let database;let admin;let gateway;
const databaseName='jisr_test_'+randomBytes(6).toString('hex');
function launch(command,args,env={}){const child=spawn(command,args,{cwd:root,env:{...process.env,...env},stdio:['ignore','pipe','pipe']});children.push(child);child.stdout.on('data',b=>output+=b);child.stderr.on('data',b=>output+=b);return child}
async function ready(url){for(let i=0;i<150;i++){try{const r=await fetch(url);if(r.ok)return}catch{}await new Promise(r=>setTimeout(r,100))}throw Error('Service did not become ready: '+url)}
function jwt(secret,role){const header=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');const payload=Buffer.from(JSON.stringify({role,exp:Math.floor(Date.now()/1000)+3600})).toString('base64url');const body=header+'.'+payload;return body+'.'+createHmac('sha256',secret).update(body).digest('base64url')}
try{
 const connection=process.env.TEST_DATABASE_URL?{connectionString:process.env.TEST_DATABASE_URL}:{host:'/var/run/postgresql',database:'postgres',user:process.env.USER||'postgres'};
 if(connection.connectionString&&!['localhost','127.0.0.1',''].includes(new URL(connection.connectionString).hostname))throw Error('Integration tests require local PostgreSQL. Remote databases are refused.');
 admin=new pg.Client(connection);await admin.connect();
 await admin.query("DO $$ BEGIN IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon NOLOGIN; END IF; IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF; IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF; END $$");
 await admin.query(`create database ${databaseName}`);
 const dbConfig=connection.connectionString?{connectionString:connection.connectionString.replace(/\/[^/?]*(\?|$)/,'/'+databaseName+'$1')}:{...connection,database:databaseName};
 database=new pg.Client(dbConfig);await database.connect();
 const directory=new URL('../backend/supabase/migrations/',import.meta.url);const files=(await readdir(directory)).filter(f=>f.endsWith('.sql')).sort();
 // Execute twice to verify idempotent migrations and seed data.
 for(let pass=0;pass<2;pass++)for(const file of files)await database.query(await readFile(new URL(file,directory),'utf8'));
 const secret=randomBytes(32).toString('hex');const serviceKey=jwt(secret,'service_role');const anonymousKey=jwt(secret,'anon');
 const baseEnv={JISR_ENV_FILE:'/nonexistent/jisr-test.env',SUPABASE_URL:'http://127.0.0.1:3113',SUPABASE_SECRET_KEY:serviceKey,SUPABASE_PUBLISHABLE_KEY:anonymousKey,DISABLE_AI:'1',OPENAI_API_KEY:'',NODE_ENV:'test'};
 let dbUri;if(connection.connectionString){const u=new URL(connection.connectionString);u.pathname='/'+databaseName;dbUri=u.toString()}else dbUri=`postgresql:///${databaseName}?host=${connection.host}&user=${connection.user}`;
 launch(process.env.POSTGREST_BIN||root+'.test-tools/postgrest',['+RTS','-N2','-RTS'],{PGRST_DB_URI:dbUri,PGRST_DB_SCHEMAS:'public',PGRST_DB_ANON_ROLE:'anon',PGRST_JWT_SECRET:secret,PGRST_SERVER_HOST:'127.0.0.1',PGRST_SERVER_PORT:'3112',PGRST_LOG_LEVEL:'error'});
 await ready('http://127.0.0.1:3112/');

 gateway=createServer((req,res)=>{const upstream=request({hostname:'127.0.0.1',port:3112,path:req.url.replace(/^\/rest\/v1/,'')||'/',method:req.method,headers:req.headers},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res)});upstream.on('error',()=>{res.writeHead(502);res.end()});req.pipe(upstream)});await new Promise(r=>gateway.listen(3113,'127.0.0.1',r));
 const backendArgs=process.argv.includes('--vercel')?['--input-type=module','-e',"import app from './backend/index.js'; app.listen(Number(process.env.PORT), process.env.HOST);"]:['backend/src/index.js'];
 launch(process.execPath,backendArgs,{...baseEnv,PORT:'3109',HOST:'127.0.0.1'});await ready('http://127.0.0.1:3109/api/health');
 const anonResponse=await fetch('http://127.0.0.1:3112/jisr_users?select=id&limit=0',{headers:{Authorization:'Bearer '+anonymousKey}});if(![401,403].includes(anonResponse.status))throw Error('Private tables are accessible to anonymous role');
 console.log('Migrations applied twice; RLS blocks direct browser access.');
 const run=launch(process.execPath,['--test','backend/tests/integration.mjs'],{...baseEnv,TEST_API_URL:'http://127.0.0.1:3109/api'});run.stdout.on('data',b=>process.stdout.write(b));run.stderr.on('data',b=>process.stderr.write(b));const status=await new Promise(r=>run.on('exit',r));if(status)throw Error('Backend integration tests failed');
 if(process.argv.includes('--ui')){
  launch(process.execPath,['frontend/server.js'],{FRONTEND_PORT:'3110',FRONTEND_HOST:'127.0.0.1',BACKEND_URL:'http://127.0.0.1:3109'});await ready('http://127.0.0.1:3110/');await mkdir(root+'artifacts',{recursive:true});
  const ui=launch(process.execPath,['frontend/tests/ui.mjs'],{...baseEnv,TEST_FRONTEND_URL:'http://127.0.0.1:3110'});ui.stdout.on('data',b=>process.stdout.write(b));ui.stderr.on('data',b=>process.stderr.write(b));if(await new Promise(r=>ui.on('exit',r)))throw Error('Browser tests failed');
 }
 console.log('PostgreSQL + PostgREST + Supabase client integration passed.');
}catch(error){console.error(error.message);if(process.env.TEST_VERBOSE==='1')console.error(output);process.exitCode=1}finally{
 for(const child of [...children].reverse())if(child.exitCode===null){child.kill('SIGTERM');await new Promise(resolve=>{child.once('exit',resolve);setTimeout(resolve,1500)})}
 if(gateway)await new Promise(r=>gateway.close(r));
 await database?.end();if(admin){await admin.query(`drop database if exists ${databaseName} with (force)`).catch(()=>{});await admin.end()}
}
