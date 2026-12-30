import test from 'node:test';
import assert from 'node:assert/strict';
import {SophiaFeedbackTracker} from '../../dist-electron/shared/sophia-feedback.js';
import {firstName} from '../../dist-electron/shared/profile.js';
import {OrbMotion} from '../../src/ambient/OrbMotion.ts';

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
 assert.equal(firstName('  Teodoro Ferrante Ramos '),'Teodoro');
 assert.equal(firstName('Ana	Maria'),'Ana');assert.equal(firstName('João'),'João');assert.equal(firstName(' '),'');
});
test('esfera suaviza a troca de estado sem reiniciar a rotação',()=>{
 const motion=new OrbMotion();for(let i=0;i<60;i++)motion.sample(1/60,true);
 const before={...motion.sample(0,true)};motion.setState('thinking');
 assert.deepEqual(motion.sample(0,true),before);
 const next={...motion.sample(1/60,true)};
 assert.ok(Math.abs(next.yaw-before.yaw)<.003);
 for(let i=0;i<180;i++)motion.sample(1/60,true);
 const active={...motion.sample(0,true)};
 assert.ok(active.light>before.light);assert.ok(active.wave>before.wave);
 motion.setState('error');for(let i=0;i<120;i++)motion.sample(1/60,true);
 assert.ok(motion.weights.error>.99);
 motion.setState('idle');for(let i=0;i<120;i++)motion.sample(1/60,true);
 assert.ok(motion.weights.error<.001);
});
test('movimento reduzido mantém a esfera estática com indicação de estado',()=>{
 const motion=new OrbMotion();motion.setState('speaking');const pose={...motion.sample(0,false)};
 for(let i=0;i<120;i++)assert.deepEqual(motion.sample(1/60,false,1),pose);
 assert.equal(pose.wave,0);assert.equal(pose.audio,0);motion.setState('error');
 const error={...motion.sample(0,false)};assert.equal(error.yaw,pose.yaw);assert.equal(motion.weights.error,1);
 assert.ok(Number.isFinite(motion.sample(Number.NaN,true).yaw));
});

test('processamento acelera a rotação e só os estados de voz reagem ao volume',()=>{
 const motion=new OrbMotion();
 const settle=(state,level)=>{
  motion.setState(state);
  for(let i=0;i<150;i++)motion.sample(1/60,true,level);
  const before=motion.sample(0,true).yaw;
  const pose=motion.sample(.02,true,level);
  return {speed:(pose.yaw-before)/.02,audio:pose.audio};
 };
 const idle=settle('idle',1),thinking=settle('thinking',1),speaking=settle('speaking',1),quiet=settle('speaking',0);
 assert.ok(thinking.speed>idle.speed*3);
 assert.equal(thinking.audio,0);
 assert.ok(speaking.audio>.05);
 assert.ok(quiet.audio<.001);
 assert.ok(Math.abs(settle('idle',0).speed-idle.speed)<.001);
});
