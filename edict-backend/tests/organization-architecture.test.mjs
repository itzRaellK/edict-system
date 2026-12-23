import {test} from 'node:test';
import assert from 'node:assert/strict';
const {organizationalTools,ORGANIZATION_RULES}=await import('../dist/agents/organizational-knowledge.js');
const {ORGANIZATION_ARCHITECTURE,SOPHIA_PROMPT_LAYOUT}=await import('../dist/settings.js');

test('architecture B gives the Sophia the organizational tools with the same schema and the agent rules; B and the cached layout are the default',()=>{
  assert.equal(ORGANIZATION_ARCHITECTURE,'tools');assert.equal(SOPHIA_PROMPT_LAYOUT,'cached');
  const context={actor:{name:'x'},profile:null,leaders:[]};
  const reader={query:async()=>({version:1,operation:'units',totalCount:0,complete:true,nextCursor:null,rows:[],profile:null})};
  const tools=organizationalTools(context,async()=>{},{reader,authId:'00000000-0000-4000-8000-000000000000',history:{summary:'',summarizedThroughTurn:0,messages:[]}});
  assert.deepEqual(tools.map(tool=>tool.id),['get_my_organization','query_organization']);
  const query=tools[1];
  assert.equal(query.kind,'tool');assert.ok(query.requestSchema);assert.ok(query.description.includes(ORGANIZATION_RULES.slice(0,60)));
  // Without the directory (no reader), only the profile prepared in the turn.
  assert.deepEqual(organizationalTools(context,async()=>{}).map(tool=>tool.id),['get_my_organization']);
});
