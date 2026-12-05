import test from 'node:test';
import assert from 'node:assert/strict';
import {SophiaFeedbackTracker} from '../../dist-electron/shared/sophia-feedback.js';
import {firstName} from '../../dist-electron/shared/profile.js';
import {CubeMotion} from '../../src/ambient/CubeMotion.ts';

const chat=()=>({id:'chat-a',status:'active',pending:'request-a',messages:[]});
const done=(status='completed',kind='reply')=>({requestId:'request-a',status,result:{text:'Resposta',reply:{kind}}});
test('conclusão avisa uma vez mesmo antes da reconciliação da interface',()=>{
 const tracker=new SophiaFeedbackTracker(),source=chat();
 assert.equal(tracker.completion(source,done()),'reply');
 assert.equal(tracker.completion(source,done()),null);
 assert.equal(tracker.connectionFailure(source.id,source.pending),false);
 assert.equal(tracker.completion({...source,id:'chat-b'},done()),'reply');
});
test('histórico, resposta antiga e conversa inativa não reproduzem avisos',()=>{
 const tracker=new SophiaFeedbackTracker();
 assert.equal(tracker.completion({...chat(),pending:'request-b'},done()),null);
 assert.equal(tracker.completion({...chat(),status:'inactive'},done()),null);
 assert.equal(tracker.completion({...chat(),messages:[{role:'assistant',requestId:'request-a'}]},done()),null);
 assert.equal(tracker.completion(chat(),done('active')),null);
});
test('erro do modelo e falha terminal usam aviso de erro; transporte só uma vez até retentar',()=>{
 assert.equal(new SophiaFeedbackTracker().completion(chat(),done('completed','error')),'error');
 assert.equal(new SophiaFeedbackTracker().completion(chat(),{requestId:'request-a',status:'failed'}),'error');
 assert.equal(new SophiaFeedbackTracker().completion(chat(),{requestId:'request-a',status:'completed'}),'error');
 const tracker=new SophiaFeedbackTracker();
 assert.equal(tracker.connectionFailure('chat-a','request-a'),true);
 assert.equal(tracker.connectionFailure('chat-a','request-a'),false);
 tracker.retry('chat-a','request-a');
 assert.equal(tracker.connectionFailure('chat-a','request-a'),true);
 assert.equal(tracker.completion(chat(),done()),'reply');
});
test('saudações locais usam somente o primeiro nome, sem mudar o cadastro',()=>{
 assert.equal(firstName('  Israel Kessler Ramos '),'Israel');
 assert.equal(firstName('Ana	Maria'),'Ana');assert.equal(firstName('João'),'João');assert.equal(firstName(' '),'');
});
test('cubo muda velocidade e bordas sem reiniciar fases ou dar saltos',()=>{
 const motion=new CubeMotion();for(let i=0;i<60;i++)motion.sample(1/60,true);
 const before={...motion.sample(0,true)};motion.setState('thinking');
 assert.deepEqual(motion.sample(0,true),before);
 const next={...motion.sample(1/60,true)};
 assert.ok(Math.abs(next.yaw-before.yaw)<.003);
 for(let i=0;i<180;i++)motion.sample(1/60,true);
 const active={...motion.sample(0,true)};
 assert.ok(active.activity>before.activity);assert.ok(active.scale>=.99&&active.scale<=1.01);
 motion.setState('error');for(let i=0;i<120;i++)motion.sample(1/60,true);
 assert.ok(motion.sample(0,true).error>.99);
 motion.setState('idle');for(let i=0;i<120;i++)motion.sample(1/60,true);
 assert.ok(motion.sample(0,true).error<.001);
});
test('movimento reduzido mantém o cubo estático, com indicação de estado e sem respiração',()=>{
 const motion=new CubeMotion();motion.setState('thinking');const pose={...motion.sample(0,false)};
 for(let i=0;i<120;i++)assert.deepEqual(motion.sample(1/60,false),pose);
 assert.equal(pose.scale,1);motion.setState('error');
 const error={...motion.sample(0,false)};assert.equal(error.yaw,pose.yaw);assert.equal(error.error,1);
 assert.ok(Number.isFinite(motion.sample(Number.NaN,true).yaw));
});


test('processamento tem rotação perceptivelmente mais rápida e retorna à velocidade de repouso',()=>{
 const measure=state=>{const motion=new CubeMotion();motion.setState(state);for(let i=0;i<240;i++)motion.sample(1/60,true);const start=motion.sample(0,true).yaw;for(let i=0;i<120;i++)motion.sample(1/60,true);return (motion.sample(0,true).yaw-start)/2;};
 const idle=measure('idle'),thinking=measure('thinking'),acting=measure('acting');
 assert.ok(thinking/idle>3.5&&thinking/idle<4.5);assert.ok(acting/idle>2.5&&acting/idle<3.5);
 const motion=new CubeMotion();motion.setState('thinking');for(let i=0;i<240;i++)motion.sample(1/60,true);motion.setState('idle');for(let i=0;i<240;i++)motion.sample(1/60,true);const start=motion.sample(0,true).yaw;for(let i=0;i<120;i++)motion.sample(1/60,true);assert.ok(Math.abs((motion.sample(0,true).yaw-start)/2-idle)<.001);
});
