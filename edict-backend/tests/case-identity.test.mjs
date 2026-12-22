import {test} from 'node:test';
import assert from 'node:assert/strict';
const {caseIdentity,CASE_IDENTITY_RULE}=await import('../dist/case-identity.js');

test('a process is told by its action type and number, the protocol, or that it has no number yet; never an invented one',()=>{
  assert.equal(caseIdentity('Reclamação trabalhista','90000200020265030021',null).identificacao,'Reclamação trabalhista, processo nº 9000020-00.2026.5.03.0021');
  assert.equal(caseIdentity('BPC/LOAS',null,'123456789').identificacao,'BPC/LOAS, protocolo 123456789');
  assert.equal(caseIdentity('Pensão por morte',null,null).identificacao,'Pensão por morte, sem número cadastrado');
  assert.equal(caseIdentity(null,null,null).identificacao,'Processo, sem número cadastrado');
  assert.match(CASE_IDENTITY_RULE,/nunca invente/);assert.match(CASE_IDENTITY_RULE,/sem repetir o número/);
});
