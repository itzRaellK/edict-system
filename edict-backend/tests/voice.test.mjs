import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Voice} from '../dist/voice.js';

const vault={elevenLabs:async()=>'chave-de-teste'};

test('the desktop gets a single-use transcription token; the API key stays in the backend',async()=>{
 const calls=[];
 const voice=new Voice(vault,async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify({token:'sutkn_1'}),{status:200});});
 const session=await voice.transcriptionToken();
 assert.equal(session.token,'sutkn_1');assert.equal(session.model,'scribe_v2_realtime');assert.equal(session.sampleRate,16000);
 assert.equal('key' in session,false);
 assert.match(calls[0].url,/\/v1\/single-use-token\/realtime_scribe\?max_session_duration_seconds=900$/);
 assert.equal(calls[0].init.headers['xi-api-key'],'chave-de-teste');
 const failing=new Voice(vault,async()=>new Response('{}',{status:401}));
 await assert.rejects(failing.transcriptionToken(),/voice_unavailable/);
 const unpaid=new Voice(vault,async()=>new Response(JSON.stringify({detail:{type:'payment_required',status:'payment_issue'}}),{status:401}));
 await assert.rejects(unpaid.speech('Oi.'),/provider_billing_elevenlabs/);
 await assert.rejects(unpaid.transcriptionToken(),/provider_billing_elevenlabs/);
});

test('speech uses the chosen voice, the natural model and its settings, and refuses empty, long or unknown requests',async()=>{
 const calls=[];
 const voice=new Voice(vault,async(url,init)=>{calls.push({url,body:JSON.parse(init.body)});return new Response(new Uint8Array([1,2,3]),{status:200});});
 const audio=await voice.speech(' Olá, tudo bem? ','carla');
 const chunks=[];for await(const chunk of audio)chunks.push(chunk);
 assert.equal(Buffer.concat(chunks).length,3);
 assert.match(calls[0].url,/\/v1\/text-to-speech\/x8FWrDHAK5xiFTJLpnHq\/stream\?output_format=mp3_44100_128$/);
 assert.equal(calls[0].body.text,'Olá, tudo bem?');assert.equal(calls[0].body.model_id,'eleven_multilingual_v2');assert.equal(calls[0].body.language_code,'pt');
 assert.equal(typeof calls[0].body.voice_settings.stability,'number');
 await voice.speech('Bom dia');assert.match(calls[1].url,/PZMcMFpToj1IIYF0QDwX/);
 await assert.rejects(voice.speech('   '),/invalid_request/);
 await assert.rejects(voice.speech('a'.repeat(2501)),/invalid_request/);
 await assert.rejects(voice.speech('Oi','desconhecida'),/invalid_request/);
});

test('each part of a reply carries its neighbours, so the intonation flows across parts',async()=>{
 const calls=[];
 const voice=new Voice(vault,async(_url,init)=>{calls.push(JSON.parse(init.body));return new Response(new Uint8Array([1]),{status:200});});
 await voice.speech('Segunda frase.',undefined,{previous:'Primeira frase.',next:'Terceira frase.'});
 assert.equal(calls[0].previous_text,'Primeira frase.');assert.equal(calls[0].next_text,'Terceira frase.');
 await voice.speech('Sozinha.');assert.equal('previous_text' in calls[1],false);
});

test('replies and kept phrases use the expressive model, whole, without streaming nor neighbours',async()=>{
 const calls=[];
 const voice=new Voice(vault,async(url,init)=>{calls.push({url,body:JSON.parse(init.body)});return new Response(new Uint8Array([1]),{status:200});});
 await voice.speech('Oi! Pode falar.',undefined,{expressive:true});
 assert.equal(calls[0].body.model_id,'eleven_v3');assert.doesNotMatch(calls[0].url,/\/stream\?/);
 await voice.speech('a'.repeat(400),undefined,{expressive:true,previous:'Antes.'});
 assert.equal(calls[1].body.model_id,'eleven_v3');assert.equal('previous_text' in calls[1].body,false);
 await voice.speech('a'.repeat(1600),undefined,{expressive:true});
 assert.equal(calls[2].body.model_id,'eleven_multilingual_v2');
});
