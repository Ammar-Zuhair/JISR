import{spawn}from'node:child_process';
const children=[spawn(process.execPath,['backend/src/index.js'],{stdio:'inherit'}),spawn(process.execPath,['frontend/server.js'],{stdio:'inherit'})];
function stop(){for(const child of children)if(child.exitCode===null)child.kill('SIGTERM')}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,stop);
for(const child of children)child.on('exit',code=>{stop();process.exitCode=code||0});
