import test from 'node:test';
import assert from 'node:assert/strict';
import {runPodRequest,runPodSchedule,runPodPod,runPodState,runPodBackendFailure} from '../../dist-electron/shared/runpod.js';

const id='b3eb824c-18c5-46c2-ab25-c00070a86691';
const values={automatic:true,start_time:'07:00',stop_time:'19:00',weekdays:[5,1,2],idle_minutes:30};

test('runpod: horário válido em ordem, dias únicos de 1 a 7 e minutos sem uso entre 5 e 720', () => {
  assert.deepEqual(runPodSchedule(values),{...values,weekdays:[1,2,5]});
  assert.deepEqual(runPodSchedule({...values,start_time:'07:00:00'}).start_time,'07:00');
  assert.equal(runPodSchedule({...values,stop_time:'07:00'}),null);
  assert.equal(runPodSchedule({...values,weekdays:[]}),null);
  assert.equal(runPodSchedule({...values,weekdays:[1,1]}),null);
  assert.equal(runPodSchedule({...values,weekdays:[8]}),null);
  assert.equal(runPodSchedule({...values,idle_minutes:4}),null);
  assert.equal(runPodSchedule({...values,automatic:'sim'}),null);
});

test('runpod: lista pela view e grava a configuração direto em runpod.pods, só as colunas do horário', () => {
  const list=runPodRequest('list');
  assert.equal(list.view,'pods_overview');
  assert.deepEqual(list.filters,[{column:'status',operator:'eq',value:'active'}]);
  const save=runPodRequest('save',{id,values});
  assert.equal(save.write,'update');
  assert.equal(`${save.schema}.${save.table}`,'runpod.pods');
  assert.deepEqual(Object.keys(save.values).sort(),['automatic','idle_minutes','start_time','stop_time','weekdays']);
  assert.equal(runPodRequest('save',{id:'x',values}),null);
  assert.equal(runPodRequest('save',{id,values:{...values,stop_time:'06:00'}}),null);
});

test('runpod: linhas e estado do backend conferidos; erros do backend viram mensagens da aba', () => {
  const row={id,pod_id:'4aiuw7hmsygvcr',name:'Leitura de documentos',automatic:false,start_time:'07:00:00',stop_time:'19:00:00',weekdays:[1,2,3,4,5],idle_minutes:30,status:'active',updated_at:'2026-12-11T12:00:00Z',integration:{}};
  assert.equal(runPodPod([row]).name,'Leitura de documentos');
  assert.equal(runPodPod({...row,weekdays:null}),null);
  const state=runPodState({id,name:'x',status:'RUNNING',gpu:'NVIDIA A40',gpuCount:1,costPerHour:0.59,startedAt:'2026-12-11T10:00:00Z',stopAt:null});
  assert.equal(state.costPerHour,0.59);
  assert.equal(runPodState({id,name:'x',status:'FLYING'}),null);
  assert.equal(runPodBackendFailure('gpu_unavailable'),'gpu_unavailable');
  assert.equal(runPodBackendFailure('integration_not_configured'),'not_configured');
  assert.equal(runPodBackendFailure('pod_not_found'),'not_found');
  assert.equal(runPodBackendFailure('whatever'),'unavailable');
});
