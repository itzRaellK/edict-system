import test from 'node:test';
import assert from 'node:assert/strict';

test('personal numbers become markers, the same number the same marker, and come back',async()=>{
 const {PersonalData}=await import('../dist/privacy/personal-data.js');
 const personal=new PersonalData();
 const text='Cliente Ana, CPF 529.982.247-25 (ou 52998224725), CNPJ 11.222.333/0001-81, RG MG-12.345.678, PIS 120.12345.67-8, telefone (33) 99876-5432, e-mail ana@exemplo.com.br, CEP 35010-000.';
 const safe=personal.protect(text);
 for(const value of ['529.982.247-25','52998224725','11.222.333/0001-81','12.345.678','120.12345.67-8','99876-5432','ana@exemplo.com.br','35010-000'])assert.equal(safe.includes(value),false,value);
 assert.match(safe,/CPF \[CPF_1\] \(ou \[CPF_1\]\)/);assert.match(safe,/\[CNPJ_1\]/);assert.match(safe,/\[EMAIL_1\]/);
 assert.equal(personal.restore(safe).includes('ana@exemplo.com.br'),true);
 // The model may drop the brackets; the number still comes back.
 assert.equal(personal.restore('o CPF é CPF_1.'),'o CPF é 529.982.247-25.');
});
test('numbers that are not personal stay: invalid CPF, dates, values, process numbers, ids',async()=>{
 const {PersonalData}=await import('../dist/privacy/personal-data.js');
 const personal=new PersonalData();
 const text='Processo 5001234-56.2024.8.13.0105, cursou de 2002-2010, valor R$ 1.320,00, em 19/11/2026, protocolo 123456789, número 111.111.111-11, id 3eee237c-4048-41e4-9414-de23a40c3916.';
 assert.equal(personal.protect(text),text);
});
test('the provider sends markers and returns the numbers to whoever reads the answer',async()=>{
 const {OpenAIProvider}=await import('../dist/agents/provider.js');
 const {withPersonalData}=await import('../dist/privacy/personal-data.js');
 let sent;
 const provider=new OpenAIProvider({openAI:async()=>'key'},()=>({responses:{create:async request=>{sent=request;
  return {status:'completed',output_text:'{"cpf":"[CPF_1]","texto":"Achei o CPF_1."}',model:'m',usage:{input_tokens:1,output_tokens:1}};}}}));
 const result=await withPersonalData(()=>provider.respond({model:'fast',instructions:'Responda.',input:[{role:'user',content:'Busque o CPF 529.982.247-25.'}],signal:new AbortController().signal}));
 assert.equal(JSON.stringify(sent.input).includes('529.982.247-25'),false);assert.match(sent.instructions,/marcadores/);
 assert.deepEqual(JSON.parse(result.text),{cpf:'529.982.247-25',texto:'Achei o 529.982.247-25.'});
});

test('a CPF or CNPJ in its full mask or after its label is protected even with wrong check digits (test records, typos)',async()=>{
 const {PersonalData}=await import('../dist/privacy/personal-data.js');
 const personal=new PersonalData();
 const text='Cliente fictícia, CPF 123.456.789-09; empresa 12.345.678/0001-00; CPF: 12345678909; CNPJ 12345678000100.';
 const protectedText=personal.protect(text);
 for(const number of ['123.456.789-09','12.345.678/0001-00','12345678909','12345678000100'])assert.equal(protectedText.includes(number),false,number);
 assert.match(protectedText,/\[CPF_1\].*\[CNPJ_1\]/);
 // Bare 11 digits without the label still need valid check digits.
 assert.equal(personal.protect('protocolo 12345678901'),'protocolo 12345678901');
});
