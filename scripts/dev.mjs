import{spawn}from'node:child_process';
const children=[spawn('npm',['run','dev','--workspace','backend'],{stdio:'inherit'}),spawn('npm',['run','dev','--workspace','frontend'],{stdio:'inherit'})];
function stop(){for(const child of children)child.kill('SIGTERM')}
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,stop);
for(const child of children)child.on('exit',code=>{stop();process.exitCode=code||0});
