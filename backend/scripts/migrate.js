import '../src/config.js';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
const directory=fileURLToPath(new URL('../supabase/migrations/',import.meta.url));
const files=(await readdir(directory)).filter(f=>f.endsWith('.sql')).sort();
let database;
try{
 if(process.env.DATABASE_URL){const host=new URL(process.env.DATABASE_URL).hostname;database=new pg.Client({connectionString:process.env.DATABASE_URL,ssl:['localhost','127.0.0.1',''].includes(host)?false:{rejectUnauthorized:true}});await database.connect()}
 if(!database&&!process.env.SUPABASE_ACCESS_TOKEN){console.error('Schema creation requires SUPABASE_ACCESS_TOKEN (Management API, database write) or DATABASE_URL. The application secret key is for data access only.');process.exitCode=2}
 else{
  const ref=process.env.SUPABASE_PROJECT_REF||new URL(process.env.SUPABASE_URL).hostname.split('.')[0];
  for(const file of files){const query=await readFile(new URL('../supabase/migrations/'+file,import.meta.url),'utf8');if(database)await database.query(query);else{const response=await fetch(`https://api.supabase.com/v1/projects/${encodeURIComponent(ref)}/database/query`,{method:'POST',headers:{Authorization:`Bearer ${process.env.SUPABASE_ACCESS_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({query}),signal:AbortSignal.timeout(45000)});if(!response.ok)throw Object.assign(new Error('Supabase Management API rejected the migration'),{safeCode:'HTTP_'+response.status})}console.log('Applied migration: '+file)}
  console.log('Jisr Supabase schema is ready.');
 }
}catch(error){console.error('Migration failed:',error.safeCode||error.code||error.name);process.exitCode=1}finally{await database?.end()}
