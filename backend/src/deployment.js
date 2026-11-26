const entries=value=>(value||'').split(',').map(value=>value.trim()).filter(Boolean);
function host(value){
 try{const url=new URL(value.includes('://')?value:`https://${value}`);return ['http:','https:'].includes(url.protocol)?url.hostname.toLowerCase():null}catch{return null}
}
function origin(value){
 try{const url=new URL(value);return ['http:','https:'].includes(url.protocol)?url.origin:null}catch{return null}
}
export function deploymentAccess(env=process.env){
 const vercelHosts=env.VERCEL==='1'?[env.VERCEL_URL,env.VERCEL_BRANCH_URL,env.VERCEL_PROJECT_PRODUCTION_URL].filter(Boolean):[];
 return {
  hosts:new Set([...entries(env.ALLOWED_HOSTS),...vercelHosts].map(host).filter(Boolean)),
  origins:new Set(entries(env.ALLOWED_ORIGINS).map(origin).filter(Boolean))
 };
}
