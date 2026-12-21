import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {dateToBrazilian,dateFromBrazilian,dateFromPaste,formatBrazilianDateInput}=require('../../dist-electron/shared/dates.js');
const {postalDigits,parsePostalResponse}=require('../../dist-electron/shared/postal-code.js');
const {lookupPostalAddress}=require('../../dist-electron/electron/postal-code.cjs');
test('Brazilian dates round-trip without timezone changes and reject invalid dates',()=>{
 assert.equal(dateToBrazilian('1990-12-31'),'31/12/1990');
 assert.equal(dateFromBrazilian('31/12/1990'),'1990-12-31');
 assert.equal(dateFromBrazilian('29/02/2024'),'2024-02-29');
 for(const value of ['29/02/2023','31/04/2026','12/31/1990','2026-12-31'])assert.equal(dateFromBrazilian(value),undefined);
 assert.equal(dateFromBrazilian(''),null);
 for(const [typed,shown] of [['31121990','31/12/1990'],['5/','05/'],['05/3/','05/03/'],['5/3/1996','05/03/1996'],['05/03/19967','05/03/1996'],['5','5'],['05/3','05/3']])assert.equal(formatBrazilianDateInput(typed).replace(/\/$/,''),shown.replace(/\/$/,''));
});
test('a pasted date is read in the usual formats and anything else is left to the person',()=>{
 for(const text of ['05/03/1996',' 5/3/1996 ','5-3-1996','05.03.1996','05 03 1996','05031996','5/3/96','1996-03-05','1996-03-05T10:20:00Z','05/03/1996 10:20','5 de março de 1996','05 mar 1996'])assert.equal(dateFromPaste(text,'2026-12-21'),'1996-03-05',text);
 assert.equal(dateFromPaste('1/2/30','2026-12-21'),'2030-02-01');
 for(const text of ['31/02/1996','12/31/1990','texto','123.456.789-01',''])assert.equal(dateFromPaste(text),null,text);
});
const address={cep:'01001-000',logradouro:'Praça Exemplo',bairro:'Centro',uf:'SP',ibge:'3550308'};
test('postal lookup accepts only eight digits, validates the provider response and resolves the exact IBGE/UF',async()=>{
 assert.equal(postalDigits('01001-000'),'01001000');
 for(const value of ['https://example.com','010010000','abc01001000'])assert.equal(postalDigits(value),null);
 assert.equal(parsePostalResponse({...address,cep:'99999-999'},'01001000'),null);
 let queries=[],url;
 const city={id:'10000000-0000-4000-8000-000000000001',name:'Cidade - SP'};
 const client={schema:schema=>({rpc:async(rpc,args)=>{queries.push({schema,rpc,args});return {data:city,error:null};}})};
 const fetcher=async target=>{url=target;return new Response(JSON.stringify(address));};
 const result=await lookupPostalAddress(client,'01001-000',fetcher);
 assert.deepEqual(queries,[{schema:'users',rpc:'resolve_postal_city',args:{p_ibge_code:'3550308',p_state:'SP'}}]);
 assert.equal(url,'https://viacep.com.br/ws/01001000/json/');
 assert.deepEqual(result,{ok:true,data:{postal_code:'01001-000',address:'Praça Exemplo',neighborhood:'Centro',city}});
 queries=[];assert.equal((await lookupPostalAddress(client,'01001000',async()=>new Response('{"erro":true}'))).code,'not_found');assert.equal(queries.length,0);
 const missing={schema:()=>({rpc:async()=>({data:null,error:null})})};
 assert.equal((await lookupPostalAddress(missing,'01001000',fetcher)).data.city,null);
 const denied={schema:()=>({rpc:async()=>({data:null,error:{code:'42501'}})})};
 assert.equal((await lookupPostalAddress(denied,'01001000',fetcher)).code,'denied');
});
