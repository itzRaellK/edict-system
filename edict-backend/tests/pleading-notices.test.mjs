import {test} from 'node:test';
import assert from 'node:assert/strict';
import {noticeText} from '../dist/pleading-notices.js';

const pleading={id:'p',type:'Petição inicial',client:'Maria Lima',process:'5001234-56.2026.8.13.0025',action:'creation',situation:'reviewing',pendingCount:0};

test('the notice of a pleading is written by code: what, of whom, which process, and the points to check',()=>{
  assert.equal(noticeText(pleading),'Peça pronta para revisar: Petição inicial de Maria Lima (processo 5001234-56.2026.8.13.0025).');
  assert.equal(noticeText({...pleading,pendingCount:2}),'Peça pronta para revisar: Petição inicial de Maria Lima (processo 5001234-56.2026.8.13.0025). Há 2 pontos para conferir.');
  assert.match(noticeText({...pleading,action:'correction',pendingCount:1}),/^Correção pronta para revisar: .*Há 1 ponto para conferir\.$/);
  assert.equal(noticeText({...pleading,situation:'failed'},'run_timeout'),'Não consegui escrever a peça: Petição inicial de Maria Lima (processo 5001234-56.2026.8.13.0025). O tempo de escrita acabou. Você pode pedir de novo.');
  assert.equal(noticeText({...pleading,situation:'failed',action:'correction'},'unknown'),'Não consegui corrigir a peça: Petição inicial de Maria Lima (processo 5001234-56.2026.8.13.0025). Você pode pedir de novo.');
});
