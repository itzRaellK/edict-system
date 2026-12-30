import test from 'node:test';
import assert from 'node:assert/strict';
import {errorReport,failureReport,failedBridgeResult,newTraceId,traceparentOf,failureFetch} from '../../dist-electron/shared/failures.js';
import {FailureReporter} from '../../dist-electron/shared/failures.js';

test('falhas do desktop: erro vira relato com código, mensagem e só o começo da pilha, sem caminhos', () => {
  const error=new TypeError('x is undefined');error.stack='TypeError: x is undefined\n    at load (C:\\Users\\usuario1\\edict\\dist\\assets\\index.js:10:5)\n    at a\n    at b\n    at c\n    at d\n    at e\n    at f';
  const report=errorReport('screen','#/integracoes/runpod',error);
  assert.equal(report.code,'type_error');assert.equal(report.message,'x is undefined');
  assert.equal(report.stack.split('\n').length,6);assert.equal(report.stack.includes('usuario1'),false);assert.match(report.stack,/index\.js:10:5/);
  assert.equal(errorReport('main','x',Object.assign(new Error('y'),{code:'econn_refused'})).code,'econn_refused');
  assert.deepEqual(failureReport({where:'nowhere',place:'x',code:'a'}),null);
  assert.equal(failureReport({where:'bridge',place:'x',code:'Not Snake'}).code,'other');
});

test('falhas do desktop: só unavailable/failed da ponte contam; validação, negação e não encontrado são respostas esperadas', () => {
  assert.equal(failedBridgeResult({ok:false,code:'unavailable'}),'unavailable');
  assert.equal(failedBridgeResult({ok:false,code:'failed'}),'failed');
  for(const code of ['validation','denied','not_found'])assert.equal(failedBridgeResult({ok:false,code}),null);
  assert.equal(failedBridgeResult({ok:true,data:null}),null);
});

test('falhas do desktop: a mesma falha vai uma vez por minuto, e no máximo 30 por minuto', () => {
  let now=0;const sent=[];
  const reporter=new FailureReporter(async report=>{sent.push(report);},()=>now);
  reporter.report({where:'bridge',place:'a',code:'unavailable'});reporter.report({where:'bridge',place:'a',code:'unavailable'});
  assert.equal(sent.length,1);
  for(let index=0;index<40;index++)reporter.report({where:'bridge',place:'p'+index,code:'unavailable'});
  assert.equal(sent.length,30);
  now=61000;reporter.report({where:'bridge',place:'a',code:'unavailable'});
  assert.equal(sent.length,31);
});

test('pacote de cliente: o id do pedido é o mesmo de ponta a ponta (traceparent W3C)', () => {
  assert.equal(newTraceId('4BF92F35-77B3-4DA6-A3CE-929D0E0E4736'),'4bf92f3577b34da6a3ce929d0e0e4736');
  assert.match(newTraceId(),/^[0-9a-f]{32}$/);assert.notEqual(newTraceId(),newTraceId());
  assert.match(traceparentOf('4bf92f3577b34da6a3ce929d0e0e4736'),/^00-4bf92f3577b34da6a3ce929d0e0e4736-[0-9a-f]{16}-01$/);
  assert.equal(failureReport({where:'bridge',place:'x',code:'abc',correlationId:'4bf92f3577b34da6a3ce929d0e0e4736'}).correlationId,'4bf92f3577b34da6a3ce929d0e0e4736');
  assert.equal(failureReport({where:'bridge',place:'x',code:'abc',correlationId:'nope'}).correlationId,undefined);
});

test('pacote de cliente: na web e no mobile, a saída única manda o traceparent e registra rede caída e 5xx com o mesmo id', async () => {
  const reports=[],seen=[];
  const call=failureFetch(async(url,init)=>{seen.push(init.headers.get('traceparent'));if(url==='/down')throw new TypeError('Failed to fetch');return new Response('',{status:url==='/boom'?502:200});},report=>reports.push(report));
  await call('/ok',{place:'GET /ok'});await call('/boom',{place:'GET /boom'});
  await assert.rejects(call('/down',{place:'GET /down'}));
  assert.equal(seen.every(header=>/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/.test(header)),true);
  assert.deepEqual(reports.map(report=>[report.place,report.code]),[['GET /boom','http_502'],['GET /down','type_error']]);
  assert.equal(reports[0].correlationId,seen[1].split('-')[1]);
});
