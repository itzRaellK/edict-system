import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {test} from 'node:test';
import {interactionDefinition,InteractionRecordRequest} from '../dist/context-records.js';
import {clientContext,clientContextTool} from '../dist/context-read.js';
import {contextManagerTool} from '../dist/context-manager.js';

const actor={id:randomUUID(),authId:randomUUID(),name:'Pessoa de Teste'};

test('movimentação liga à demanda ativa do mesmo tipo ou cria uma nova, sempre da mesma pessoa',async()=>{
  const maternity=randomUUID(),loas=randomUUID(),existing=randomUUID(),lead=randomUUID();
  const catalog=[['matter_type',maternity,'Salário-maternidade'],['matter_type',loas,'Benefício de Prestação Continuada (BPC/LOAS)']];
  const queries=[];
  const db={query:async(sql,params)=>{
    queries.push(sql);
    if(sql.includes('context.options'))return {rows:catalog.map(([,value,label])=>({value,label}))};
    if(sql.includes('FROM customers.leads_overview WHERE id'))return {rows:[{cpf:'90123456005'}]};
    if(sql.includes('context.demands_overview'))return {rows:params[1].includes(maternity)?[{id:existing,matter_type_id:maternity}]:[]};
    if(sql.startsWith('INSERT INTO context.demands'))return {rows:[{id:randomUUID()}]};
    return {rows:[]};
  }};
  const definition=interactionDefinition();
  const field=definition.fields.find(item=>item.key==='demands');
  const resolved=await definition.resolveVirtual(db,field,'salario maternidade; bpc',{lead_id:lead,client_id:null});
  assert.equal(resolved.shown,'Salário-maternidade (existente); Benefício de Prestação Continuada (BPC/LOAS) (nova)');
  const links=JSON.parse(resolved.stored);
  assert.deepEqual(links,[{demandId:existing,matterTypeId:maternity},{demandId:null,matterTypeId:loas}]);
  const interaction=randomUUID();queries.length=0;
  await definition.afterCreate(db,interaction,{lead_id:lead,client_id:null,'@demands':resolved.stored});
  assert.deepEqual(queries.map(sql=>sql.split(' (')[0]),['INSERT INTO context.interaction_demands','INSERT INTO context.demands','INSERT INTO context.interaction_demands']);
  assert.match(await definition.resolveVirtual(db,field,'pensao alimenticia',{lead_id:lead,client_id:null}),/não encontrado/);
  assert.equal(InteractionRecordRequest.safeParse({operation:'create',shared:[],items:[{target:null,fields:[{field:'client_id',value:randomUUID()}]}]}).success,false);
});

test('contexto em camadas: assunto em foco, geral da pessoa e outras demandas só como antecedente',async()=>{
  const maternity=randomUUID(),loas=randomUUID();
  const fullSummary='A identidade informa os dados de registro e a autoridade expedidora. '.repeat(320).trim();
  const fullPoints=Array.from({length:20},(_,index)=>`Campo ${index+1} legível, PG. 1`);
  const interaction=(report,demands,when)=>({id:randomUUID(),occurred_at:when,kind:'Atendimento presencial',unit:'Unidade',report,pending:null,registered_by:'Pessoa',demands});
  const rows={
    person:[{kind:'lead',name:'Luciana Fictícia',document:'90123456005'}],
    demands:[{id:maternity,matter_type:{name:'Salário-maternidade',area:'Previdenciário'},case:null,status:'active',created_at:'2026-12-01T12:00:00Z'},
      {id:loas,matter_type:{name:'Benefício de Prestação Continuada (BPC/LOAS)',area:'Previdenciário'},case:{protocol_number:'123',lawsuit_number:null,situation:'Indeferido'},status:'active',created_at:'2026-11-01T12:00:00Z'}],
    interactions:[interaction('Gestação de risco',[{id:maternity,matter_type:'Salário-maternidade'}],'2026-12-01T12:00:00Z'),
      interaction('Pediu BPC para a mãe',[{id:loas,matter_type:'BPC/LOAS'}],'2026-11-01T12:00:00Z'),
      interaction('Atualizou o telefone',[],'2026-12-02T12:00:00Z')],
    documents:[
      {occurred_at:'2026-12-03T12:00:00Z',title:'Exame pré-natal',body:'Exame de 30 semanas',demands:[{id:maternity}],details:{ref:'d1',category:'personal',kind:'Exame',points:['Gestação de 30 semanas (p. 1)'],uncertainties:[],reading:'ready'}},
      {occurred_at:'2026-12-03T12:00:00Z',title:'RG',body:fullSummary,demands:[],details:{ref:'d2',category:'personal',kind:'RG',points:fullPoints,uncertainties:[],reading:'ready'}},
      {occurred_at:'2026-11-03T12:00:00Z',title:'Laudo da mãe',body:'Laudo médico da mãe',demands:[{id:loas}],details:{ref:'d3',category:'personal',kind:'Laudo',points:['CID informado (p. 2)'],uncertainties:[],reading:'ready'}}],
  };
  const client={query:async sql=>{
    if(sql.includes('current_actor_id'))return {rows:[{allowed:true}]};
    if(/^(BEGIN|COMMIT|ROLLBACK)/.test(sql)||sql.includes('set_config'))return {rows:[]};
    if(sql.includes('clients_overview'))return {rows:rows.person};
    // Demands, interactions and documents come together in one query.
    if(sql.includes('json_agg'))return {rows:[{demands:rows.demands,interactions:rows.interactions,documents:rows.documents??[]}]};
    if(sql.includes('demands_overview'))return {rows:rows.demands};
    if(sql.includes('interactions_overview'))return {rows:rows.interactions};
    if(sql.includes('context.timeline'))return {rows:rows.documents??[]};
    return {rows:[]};
  },release:()=>{}};
  const pool={connect:async()=>client};
  const focus=await clientContext(pool,actor,{person:'luciana ficticia',matter_type:'salario maternidade'});
  assert.equal(focus.pessoa.tipo,'lead');
  assert.deepEqual(focus.demandaAtual.map(item=>item.movimentacoes.map(entry=>entry.relato)),[['Gestação de risco']]);
  assert.deepEqual(focus.geral.map(item=>item.relato),['Atualizou o telefone']);
  assert.deepEqual(focus.antecedentes.map(item=>[item.assunto,item.processo.situacao,item.movimentacoes.map(entry=>entry.relato)]),[['Benefício de Prestação Continuada (BPC/LOAS)','Indeferido',['Pediu BPC para a mãe']]]);
  assert.match(focus.regra,/antecedentes: só para entender a pessoa/);
  assert.deepEqual(focus.demandaAtual[0].documentos.map(item=>[item.titulo,item.pontos]),[['Exame pré-natal',['Gestação de 30 semanas (p. 1)']]]);
  assert.deepEqual(focus.documentosGerais.map(item=>item.titulo),['RG']);
  assert.equal(focus.documentosGerais[0].resumo,fullSummary);
  assert.deepEqual(focus.documentosGerais[0].pontos,fullPoints);
  assert.deepEqual(focus.antecedentes[0].documentos.map(item=>[item.titulo,item.pontos]),[['Laudo da mãe',[]]]);
  const overview=await clientContext(pool,actor,{person:'90123456005',matter_type:null});
  assert.deepEqual(overview.demandas.map(item=>item.movimentacoes.length),[1,1]);
  const tool=clientContextTool(pool,actor,async()=>{});
  const result=await tool.run(JSON.stringify({person:'90123456005',matter_type:null}));
  const fromTool=JSON.parse(result.text);
  assert.equal(fromTool.documentosGerais[0].resumo,fullSummary);
  assert.deepEqual(fromTool.documentosGerais[0].pontos,fullPoints);
  const missing=await clientContext(pool,actor,{person:'luciana ficticia',matter_type:'aposentadoria'});
  assert.match(missing.observacao,/não tem demanda de “aposentadoria”/);
  assert.equal(missing.visaoGeral,true);
  assert.equal(missing.documentosGerais[0].resumo,fullSummary);
});

test('o administrador devolve a ficha inteira e conta uma vez os itens ligados a duas demandas',async()=>{
  const cpf='90123456005',name='Luciana Fictícia',moment='2026-12-03T12:00:00Z';
  const process={id:randomUUID(),protocol_number:'123',lawsuit_number:null,situation:'Em andamento'};
  const processStage={...process,stage:'Requerimento administrativo',activity:'Protocolar requerimento',track:'administrative',matter_type:'BPC',status:'active'};
  const unlinked={...processStage,id:randomUUID(),protocol_number:'456',stage:'Preparação judicial',activity:'Elaborar petição inicial',track:'judicial'};
  const demands=['Salário-maternidade','BPC'].map(name=>({
    id:randomUUID(),matter_type:{name,area:'Previdenciário'},case:process,status:'active',created_at:moment,
  }));
  const links=demands.map(demand=>({id:demand.id,matter_type:demand.matter_type.name}));
  const interaction={id:randomUUID(),occurred_at:moment,kind:'Atendimento',unit:'Unidade',report:'Atualização de cadastro',
    pending:'Confirmar o endereço',registered_by:'Pessoa de Teste',demands:links};
  const summary='A certidão informa o nome, a filiação e a data de registro. '.repeat(320).trim();
  const details={ref:randomUUID(),category:'personal',kind:'Certidão',points:['Dados do registro, PG. 1'],uncertainties:[],reading:'ready'};
  const documents=[
    {occurred_at:moment,title:'Certidão',body:summary,demands:links,details},
    {occurred_at:moment,title:'Comprovante',body:null,demands:[],details:{...details,ref:randomUUID(),reading:'stored'}},
  ];
  const registration={id:randomUUID(),name,document:cpf,person_type:'individual',status:'active',updated_at:moment,total:1};
  const lead={id:randomUUID(),name:'Luciana Nome Anterior',cpf,status:'active',updated_at:moment,total:1};
  const queries=[];
  const db={query:async(sql,params)=>{
    if(sql.includes('current_actor_id'))return {rows:[{allowed:true}]};
    if(sql==='COMMIT')return {rows:[]};
    if(sql.includes('customers.client_edit_details')){
      queries.push(params);
      const exact=params[0]===cpf;
      if(exact)assert.match(sql,/v\.document=\$1/);
      return {rows:[{clients:[registration],leads:exact?[lead]:[]}]};
    }
    if(sql.includes('context.timeline'))return {rows:[{demands,interactions:[interaction],documents,cases:[processStage,unlinked]}]};
    assert.fail('Consulta inesperada');
  },release(){}};
  let authorized=0;
  const tool=contextManagerTool({connect:async()=>db},actor,async()=>{authorized++;});
  const result=await tool.run(JSON.stringify({person:name,focus:null}));
  assert.equal(authorized,1);
  assert.equal(queries.length,2);
  assert.ok(result.text.length>18000);
  const {contexto,resumo,pendencias,pessoa,cadastro}=JSON.parse(result.text);
  assert.deepEqual(resumo,{demandas:2,processos:2,movimentacoes:1,documentos:2,documentosAindaNaoLidos:1,pendencias:1});
  assert.equal(contexto.demandas[0].documentos[0].resumo,summary);
  assert.deepEqual(contexto.demandas[0].documentos[0].pontos,details.points);
  assert.equal(contexto.demandas[1].documentos[0].ref,details.ref);
  assert.equal(contexto.demandas[0].processo.ref,process.id);
  assert.equal(contexto.demandas[0].processo.atividade,'Protocolar requerimento');
  assert.equal(contexto.demandas[1].processo.estagio,'Requerimento administrativo');
  assert.deepEqual(contexto.processosGerais.map(item=>[item.ref,item.via]),[[unlinked.id,'judicial']]);
  assert.equal(pendencias[0].assunto,'Salário-maternidade, BPC');
  assert.equal(pessoa.tipo,'cliente');
  assert.equal(cadastro.leads[0].nome,lead.name);
  const byDocument=await tool.run(JSON.stringify({person:'901.234.560-05',focus:null}));
  assert.equal(queries.length,3);
  assert.deepEqual(JSON.parse(byDocument.text).pessoa,pessoa);
  const byWrongFocus=await tool.run(JSON.stringify({person:'901.234.560-05',focus:'documentos'}));
  const overview=JSON.parse(byWrongFocus.text);
  assert.equal(overview.contexto.visaoGeral,true);
  assert.match(overview.contexto.observacao,/não tem demanda de “documentos”/);
  assert.deepEqual(overview.resumo,resumo);
  assert.equal(overview.contexto.demandas[0].documentos[0].resumo,summary);
});
