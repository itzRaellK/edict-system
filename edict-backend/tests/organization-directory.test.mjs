import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {zodTextFormat} from 'openai/helpers/zod';
import {OrganizationDirectory,OrganizationResearch,DirectoryQuerySchema} from '../dist/organization-directory.js';
import {organizationalKnowledgeAgent} from '../dist/agents/organizational-knowledge.js';
const ref=name=>({id:randomUUID(),name}),unitA=ref('Unidade A'),unitB=ref('Unidade B'),sector=ref('TI'),job=ref('Analista');
const person=(name,unit=unitA)=>({userId:randomUUID(),name,jobPosition:job,unit,sector,isSectorLeader:false,isUnitManager:false});
const profile=p=>({...p,sectorLeaders:[],unitManagers:[],sectorLeadersTotal:0,unitManagersTotal:0});
const self=profile(person('Pessoa autenticada')),anaA=person('Ana',unitA),anaB=person('Ana',unitB),bruno=person('Bruno',unitB);
const history={summary:'',summarizedThroughTurn:0,messages:[]};
const reference=(kind,value=null)=>({kind,value});
const request=extra=>({operation:'profile',person:null,unit:null,sector:null,leadership:'all',projection:'list',limit:20,after:null,...extra});
function fixture(){
 const calls=[];const reader={query:async(auth,q)=>{
  DirectoryQuerySchema.parse(q);calls.push({auth,q});
  if(q.operation==='profile'){const p=[self,anaA,anaB,bruno].find(p=>p.userId===q.personId);return {version:1,operation:'profile',profile:p?profile(p):null,rows:[],totalCount:p?1:0,complete:true,nextCursor:null};}
  let rows=q.operation==='people'?[self,anaA,anaB,bruno]:q.operation==='units'?[unitA,unitB]:[sector];
  rows=rows.filter(p=>(!q.query||p.name===q.query)&&(!q.unitId||p.unit?.id===q.unitId)&&(!q.sectorId||p.sector?.id===q.sectorId));
  return {version:1,operation:q.operation,profile:null,rows:q.projection==='count'?[]:rows,totalCount:rows.length,complete:true,nextCursor:null};
 }};return {reader,calls,research:new OrganizationResearch(reader,'auth-bound',self,history)};
}
test('named colleagues are searched across units; homonyms require a choice and use the same professional projection',async()=>{
 const {research,calls}=fixture();
 const result=JSON.parse((await research.query(request({person:reference('name','Ana')}))).text);
 assert.equal(result.status,'clarify');assert.equal(result.candidates.length,2);assert.equal(calls[0].q.unitId,null);
 const choice=result.candidates.find(p=>p.unit===unitB.name);
 const selected=JSON.parse((await research.query(request({person:reference('reference',choice.reference)}))).text);
 assert.equal(selected.unit,unitB.name);assert.equal(selected.jobPosition,job.name);assert.equal('role' in selected,false);
});
test('my team means sector AND unit; my unit includes every sector and never follows a previously mentioned colleague',async()=>{
 const {research,calls}=fixture();await research.query(request({person:reference('name','Bruno')}));
 const team=JSON.parse((await research.query(request({operation:'members',person:reference('self')}))).text);
 assert.equal(team.rows.every(p=>p.unit===unitA.name),true);assert.equal(calls.at(-1).q.sectorId,sector.id);
 const ownUnit=JSON.parse((await research.query(request({operation:'members',unit:reference('self')}))).text);
 assert.equal(ownUnit.rows.every(p=>p.unit===unitA.name),true);assert.equal(calls.at(-1).q.sectorId,null);
 const ownProfile=JSON.parse((await research.query(request({person:reference('self')}))).text);assert.equal(ownProfile.name,self.name);
});
test('verified conversational references are re-read, kept within one conversation, and reject arbitrary IDs',async()=>{
 const {reader,research}=fixture(),result=await research.query(request({person:reference('name','Bruno')}));
 const prior={...history,messages:[{role:'assistant',reply:{sources:result.sources}}]};
 const next=new OrganizationResearch(reader,'auth-bound',self,prior);
 assert.equal(JSON.parse((await next.query(request({person:reference('context')}))).text).name,'Bruno');
 assert.equal(JSON.parse((await new OrganizationResearch(reader,'auth-bound',self,history).query(request({person:reference('context')}))).text).status,'clarify');
 assert.equal(JSON.parse((await next.query(request({person:reference('reference',bruno.userId)}))).text).status,'clarify');
 assert.equal(JSON.parse((await next.query(request({person:reference('reference','person:1'),unit:reference('name',unitA.name)}))).text).status,'not_found');
});
test('missing own scope never becomes an organization-wide query; repeated lookups share only the current turn cache',async()=>{
 const {reader,calls,research}=fixture();const query=request({person:reference('name','Bruno')});await research.query(query);await research.query(query);assert.equal(calls.length,2);
 const unavailable=new OrganizationResearch(reader,'auth-bound',{...self,unit:null},history);
 assert.equal(JSON.parse((await unavailable.query(request({operation:'members',unit:reference('self')}))).text).status,'scope_unavailable');assert.equal(calls.length,2);
});
test('directory uses a parameterized closed RPC and rejects access fields in responses',async()=>{
 let statement,args;
 const db={query:async(sql,params)=>{statement=sql;args=params;return {rows:[{data:{version:1,operation:'profile',profile:{...self,role:'admin'},rows:[],totalCount:1,complete:true,nextCursor:null}}]};}};
 const directory=new OrganizationDirectory(db),q={operation:'profile',personId:self.userId,unitId:null,sectorId:null,leadership:null,query:null,projection:'list',limit:20,after:null};
 await assert.rejects(directory.query('auth-session',q),/organizational_context_unavailable/);assert.equal(statement,'SELECT users.query_organization($1,$2::jsonb) AS data');assert.equal(args[0],'auth-session');
 await assert.rejects(directory.query('auth-session',{...q,table:'users.salaries'}));
});
test('LangGraph specialist can resolve a colleague then query leadership using a verified reference in a later round',async()=>{
 const {reader,calls}=fixture();let modelCalls=0;
 const response=value=>({text:JSON.stringify(value),model:'sol',inputTokens:1,outputTokens:1});
 const provider={respond:async call=>{
  modelCalls++;zodTextFormat(call.schema,'organization');
  if(modelCalls===1)return response({kind:'tools',text:'',toolCalls:[{toolId:'query_organization',request:request({person:reference('name','Bruno')})}],sourceIds:[]});
  if(modelCalls===2){assert.match(JSON.stringify(call.input),/Unidade B/);return response({kind:'tools',text:'',toolCalls:[{toolId:'query_organization',request:request({operation:'leaders',person:reference('context'),leadership:'unit'})}],sourceIds:['organization:person:'+bruno.userId]});}
  return response({kind:'result',text:'Contexto consultado.',toolCalls:[],sourceIds:['organization:person:'+bruno.userId]});
 }};
 const agent=organizationalKnowledgeAgent(provider,self,new AbortController().signal,async()=>{}, {reader,authId:'auth-session',history});
 const result=await agent.run('Quem é o gestor da unidade do Bruno?');assert.equal(modelCalls,3);assert.equal(result.usage.length,3);assert.equal(calls.at(-1).q.unitId,unitB.id);assert.equal(calls.at(-1).q.sectorId,null);
});
