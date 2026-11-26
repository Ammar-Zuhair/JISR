import {createClient} from '@supabase/supabase-js';
import {config} from './config.js';
export function createStore({url=config.supabaseUrl,key=config.supabaseKey}={}){
 if(!url||!key)throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY must be configured in backend/.env');
 const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 async function run(query){const{data,error}=await query;if(error){const err=new Error(error.message);err.code=error.code;err.status=error.code?.startsWith('PT')?Number(error.code.slice(2)):error.code==='23505'?409:undefined;throw err}return data}
 const table=name=>client.from('jisr_'+name);
 const userSelect='*,profile:jisr_profiles(*)';
 return {
 client,
 async health(){await run(table('schema_migrations').select('version').eq('version','202611260003').single());await run(table('domains').select('id').limit(1));return true},
 getUser:id=>run(table('users').select(userSelect).eq('id',id).maybeSingle()),
 getUserByEmail:email=>run(table('users').select(userSelect).eq('email',email).maybeSingle()),
 async getSession(token){const s=await run(table('sessions').select(`user:jisr_users(${userSelect})`).eq('token',token).gt('expires',Date.now()).maybeSingle());return s?.user||null},
 async setSession(token,userId,expires){await run(table('sessions').delete().lt('expires',Date.now()));await run(table('sessions').insert({token,user_id:userId,expires}))},
 deleteSession:token=>run(table('sessions').delete().eq('token',token)),
 async register(data){await run(client.rpc('jisr_register_account',data));return this.getUser(data.p_id)},
 async updateProfile(data){await run(client.rpc('jisr_update_profile',data));return this.getUser(data.p_user_id)},
 async domains(){const rows=await run(table('domains').select('metadata').order('sort_order'));return rows.map(r=>r.metadata)},
 async opportunities(){const rows=await run(table('opportunities').select('*').order('demo').order('created_at',{ascending:false}).order('id'));return rows.map(o=>({...o,companyEn:o.company_en,logo:o.logo||o.company[0]}))},
 getOpportunity:id=>run(table('opportunities').select('*').eq('id',id).maybeSingle()),
 async me(userId){const[attempts,paths,bookmarks,applications]=await Promise.all([
  run(table('attempts').select('*').eq('user_id',userId).order('created_at',{ascending:false}).order('id')),
  run(table('paths').select('*').eq('user_id',userId).order('created_at',{ascending:false}).order('id')),
  run(table('bookmarks').select('opportunity_id').eq('user_id',userId)),
  run(table('applications').select('*').eq('user_id',userId).order('created_at',{ascending:false}))
 ]);return{attempts,paths,bookmarks:bookmarks.map(b=>b.opportunity_id),applications}},
 activeAttempt:(userId,domain)=>run(table('attempts').select('*').eq('user_id',userId).eq('domain',domain).eq('status','active').maybeSingle()),
 async questionHistory(userId,domain){const rows=await run(table('attempts').select('questions').eq('user_id',userId).eq('domain',domain));return rows.flatMap(r=>r.questions)},
 openAttempt:data=>run(client.rpc('jisr_open_assessment',data)),
 ownAttempt:(userId,id)=>run(table('attempts').select('*').eq('user_id',userId).eq('id',id).maybeSingle()),
 async saveAnswers(userId,id,answers){return !!(await run(table('attempts').update({answers}).eq('user_id',userId).eq('id',id).eq('status','active').select('id').maybeSingle()))},
 submitAttempt:data=>run(client.rpc('jisr_submit_assessment',data)),
 getAttemptPath:attemptId=>run(table('paths').select('id').eq('attempt_id',attemptId).maybeSingle()),
 ownPath:(userId,id)=>run(table('paths').select('*').eq('user_id',userId).eq('id',id).maybeSingle()),
 updatePath:(userId,id,completed)=>run(table('paths').update({completed}).eq('user_id',userId).eq('id',id)),
 toggleBookmark:(userId,id)=>run(client.rpc('jisr_toggle_bookmark',{p_user_id:userId,p_opportunity_id:id})),
 apply:(userId,id,note)=>run(client.rpc('jisr_apply',{p_user_id:userId,p_opportunity_id:id,p_note:note})),
 candidates:params=>run(client.rpc('jisr_candidates',params)),
 toggleShortlist:(companyId,graduateId,domain)=>run(client.rpc('jisr_toggle_shortlist',{p_company_id:companyId,p_graduate_id:graduateId,p_domain:domain})),
 async company(userId){const opportunities=await run(table('opportunities').select('*').eq('company_id',userId).order('created_at',{ascending:false}));if(!opportunities.length)return{opportunities,applications:[]};const applications=await run(table('applications').select('*,user:jisr_users(name,profile:jisr_profiles(major,city))').in('opportunity_id',opportunities.map(o=>o.id)).order('created_at',{ascending:false}));return{opportunities,applications:applications.map(({user,...a})=>({...a,name:user?.name,major:user?.profile?.major,city:user?.profile?.city}))}},
 createOpportunity:op=>run(table('opportunities').insert(op)),
 updateApplication:(companyId,id,status)=>run(client.rpc('jisr_update_application',{p_company_id:companyId,p_application_id:id,p_status:status}))
 };
}
export function userView(user){if(!user)return null;const{password,profile,...safe}=user;return{...safe,...profile,id:user.id,user_id:undefined,visible:!!profile?.visible,domains:profile?.domains||[]}}
