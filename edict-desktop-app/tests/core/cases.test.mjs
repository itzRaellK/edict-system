import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {caseRequest,caseResponse,caseFields,caseLabel,caseValues,firstStage,secondaryDelta,formatLawsuit,lawsuitDigits}=require('../../dist-electron/shared/cases.js');
const id=n=>'40000000-0000-4000-8000-'+String(n).padStart(12,'0');
const fields={client_id:id(1),practice_area_id:id(2),matter_type_id:id(3),secondary_matter_type_ids:[id(4)],responsible_user_id:id(5),protocol_number:' 123 ',lawsuit_number:'0001234-56.2026.8.13.0024'};
const row={id:id(9),status:'active',created_at:'2026-12-06T12:00:00Z',updated_at:'2026-12-06T12:00:00Z',protocol_number:'123',lawsuit_number:'00012345620268130024',
 client:{id:id(1),name:'Maria',document:'52998224725'},practice_area:{id:id(2),name:'Previdenciário'},matter_type:{id:id(3),name:'Auxílio por incapacidade temporária'},
 secondary_matter_types:[{id:id(4),name:'Auxílio-acidente'}],responsible:{id:id(5),name:'Ana'},stage:{id:id(6),name:'Preparação',track:'administrative'},
 activity:{id:id(7),name:'Reunir documentação'},situation:{id:id(8),name:'Em andamento',closes_case:false}};

test('a process is saved with trimmed fields, CNJ digits and the starting track only on creation',()=>{
 const created=caseRequest('save',{id:null,fields,startTrack:'judicial'});
 assert.deepEqual(created,{save:true,id:null,fields:caseFields(fields),startTrack:'judicial'});
 assert.equal(created.fields.protocol_number,'123');assert.equal(created.fields.lawsuit_number,'00012345620268130024');
 // Direct write: the client and the first stage only on creation; secondary types go to their own table.
 assert.deepEqual(caseValues(created.fields,id(6)),{practice_area_id:id(2),matter_type_id:id(3),responsible_user_id:id(5),protocol_number:'123',lawsuit_number:'00012345620268130024',client_id:id(1),stage_id:id(6)});
 assert.deepEqual(caseValues(created.fields),{practice_area_id:id(2),matter_type_id:id(3),responsible_user_id:id(5),protocol_number:'123',lawsuit_number:'00012345620268130024'});
 assert.equal(caseRequest('save',{id:null,fields}),null);
 assert.equal(caseRequest('save',{id:id(9),fields,startTrack:'judicial'}),null);
 assert.equal(caseRequest('save',{id:null,fields:{...fields,secondary_matter_type_ids:[id(3)]},startTrack:'judicial'}),null);
 assert.equal(caseRequest('save',{id:null,fields:{...fields,lawsuit_number:'123'},startTrack:'judicial'}),null);
});

test('the list filters by the typed search and by option ids, and rows are validated',()=>{
 const query=caseRequest('list',{filters:{search:'529.982',situation:id(8),status:'inactive'}});
 assert.equal(query.view,'cases_overview');
 assert.match(query.filters[0].value,/search\.imatch\."529982"/);
 assert.deepEqual(query.filters.slice(1),[{column:'situation->>id',operator:'eq',value:id(8)},{column:'status',operator:'eq',value:'inactive'}]);
 assert.equal(caseRequest('list',{filters:{situation:'x'}}),null);
 assert.deepEqual(caseResponse('list',[row],{}).rows[0].stage,row.stage);
 assert.equal(caseResponse('list',[{...row,stage:{...row.stage,track:'other'}}],{}),null);
 assert.deepEqual(caseRequest('advance',{id:id(9),activityId:id(7)}),{rpc:'advance_case',args:{p_id:id(9),p_activity_id:id(7)}});
});

test('writes go straight to matters.cases and the secondary links change by delta',()=>{
 assert.deepEqual(caseRequest('setStatus',{id:id(9),status:'inactive'}),{write:'update',schema:'matters',table:'cases',id:id(9),values:{status:'inactive'}});
 assert.deepEqual(caseRequest('setSituation',{id:id(9),situationId:id(8)}),{write:'update',schema:'matters',table:'cases',id:id(9),values:{situation_id:id(8)}});
 assert.deepEqual(caseRequest('remove',{id:id(9)}),{write:'delete',schema:'matters',table:'cases',id:id(9)});
 const links=[{id:id(20),matter_type_id:id(4),status:'active'},{id:id(21),matter_type_id:id(10),status:'inactive'},{id:id(22),matter_type_id:id(11),status:'active'}];
 assert.deepEqual(secondaryDelta(links,[id(4),id(10),id(12)]),{inactivate:[id(22)],reactivate:[id(21)],insert:[id(12)]});
 assert.equal(firstStage([{id:id(30),status:'active',activities:[{status:'inactive'}]},{id:id(31),status:'active',activities:[{status:'active'}]}]),id(31));
 assert.equal(firstStage([]),null);
});

test('the CNJ number is shown with its mask and stored as digits',()=>{
 assert.equal(formatLawsuit('00012345620268130024'),'0001234-56.2026.8.13.0024');
 assert.equal(lawsuitDigits('0001234-56.2026.8.13.0024'),'00012345620268130024');
 assert.equal(caseLabel(row),'0001234-56.2026.8.13.0024');
 assert.equal(caseLabel({...row,lawsuit_number:null}),'123');
 assert.equal(caseLabel({...row,lawsuit_number:null,protocol_number:null}),row.matter_type.name);
});
