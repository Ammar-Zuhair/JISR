import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
 plugins:[react()],
 server:{host:'0.0.0.0',port:3000,allowedHosts:['.dev.remote-ammar.duckdns.org'],proxy:{'/api':{target:process.env.BACKEND_URL||'http://127.0.0.1:3001',changeOrigin:false}}},
 preview:{host:'0.0.0.0',port:3000,allowedHosts:['.dev.remote-ammar.duckdns.org']}
});
