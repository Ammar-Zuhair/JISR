import express from 'express';
import {createProxyMiddleware} from 'http-proxy-middleware';
import {fileURLToPath} from 'node:url';
import {resolve,dirname} from 'node:path';
const app=express();const root=dirname(fileURLToPath(import.meta.url));
app.disable('x-powered-by');
app.use((req,res,next)=>{
 const host=req.hostname;
 if(!['localhost','127.0.0.1','[::1]'].includes(host)&&!host?.endsWith('.dev.remote-ammar.duckdns.org')&&!(process.env.ALLOWED_HOSTS||'').split(',').includes(host))return res.status(403).send('Host not allowed');
 res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','X-Frame-Options':'SAMEORIGIN'});next();
});
// Keep /api intact and forward the original host, cookies, and HTTPS protocol.
app.use(createProxyMiddleware({pathFilter:'/api',target:process.env.BACKEND_URL||'http://127.0.0.1:3001',changeOrigin:false,xfwd:true,on:{error:(err,req,res)=>{if(!res.headersSent)res.writeHead(502,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify({error:'خدمة البيانات غير متاحة مؤقتاً. حاول مرة أخرى.'}))}}}));
app.use('/assets',express.static(resolve(root,'dist/assets'),{immutable:true,maxAge:'1y'}));
app.use(express.static(resolve(root,'dist'),{index:false,maxAge:'1h'}));
app.get('/{*splat}',(req,res)=>{res.set('Cache-Control','no-cache');res.sendFile(resolve(root,'dist/index.html'))});
app.listen(Number(process.env.FRONTEND_PORT||3000),process.env.FRONTEND_HOST||'0.0.0.0',()=>console.log('Jisr frontend ready'));
