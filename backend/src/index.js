import {config} from './config.js';
import {createStore} from './store.js';
import {createApp} from './app.js';
const store=createStore();const app=createApp({store});
const server=app.listen(config.port,config.host,()=>console.log(`Jisr backend ready on ${config.host}:${config.port}`));
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>server.close(()=>process.exit(0)));
