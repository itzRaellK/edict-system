import {test} from 'node:test';
import assert from 'node:assert/strict';
import {areaPath,pleadingNotification,NOTIFICATION_KINDS} from '../dist/notifications.js';

const run={state:'completed',kind:'creation',pleadingId:'4f1c2b6e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',type:'Petição inicial',client:'Maria Lima',process:'5001234-56.2026.8.13.0025',
  area:'Previdenciário',pendingCount:2,requestedBy:'a',responsible:'b'};

test('the bell tells what finished, for who asked and the person responsible, and opens the pleading',()=>{
  const ready=pleadingNotification(run);
  assert.deepEqual(ready,{kind:'pleading_ready',title:'Peça pronta para revisar',subject:'Maria Lima',detail:'Petição inicial · Processo 5001234-56.2026.8.13.0025',
    note:'2 pontos para conferir',link:'#/pecas/previdenciario/4f1c2b6e-1a2b-4c3d-8e9f-0a1b2c3d4e5f',recipients:['a','b']});
  assert.equal(pleadingNotification({...run,process:'sem número'}).detail,'Petição inicial · Sem número de processo');
  assert.equal(pleadingNotification({...run,kind:'correction',pendingCount:0}).title,'Correção pronta para revisar');
  // The same person asked and is responsible: one notice.
  assert.deepEqual(pleadingNotification({...run,responsible:'a'}).recipients,['a']);
  const failed=pleadingNotification({...run,state:'failed'});
  assert.equal(failed.kind,'pleading_failed');assert.equal(failed.title,'Não consegui escrever a peça');assert.equal(failed.note,null);
  assert.deepEqual([...NOTIFICATION_KINDS],['pleading_ready','pleading_failed']);
});

test('the route of an area is the tab of Peças',()=>{
  assert.equal(areaPath('Previdenciário'),'previdenciario');assert.equal(areaPath('Consumidor'),'consumidor');assert.equal(areaPath('Trabalhista'),'trabalhista');
  assert.equal(areaPath(null),'previdenciario');
  // The route is accepted by the database check of the link.
  assert.match(`#/pecas/${areaPath('Previdenciário')}/${run.pleadingId}`,/^#\/[a-z0-9/_-]+$/);
});
