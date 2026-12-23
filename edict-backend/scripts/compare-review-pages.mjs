// Free comparison (docs/plans/diagnostico-agentes-documentais.md): a code rule for the pages left out of every document
// (reviewPages), against the grouping decision in the test cases. Nothing in the pipeline changes; no model is called.
// Rule under test: a page stays for review when the inspection gave it no type (nothing to group it by).
const rule=pages=>pages.filter(page=>!page.type.trim()).map(page=>page.page);
const page=(n,type,findings=[])=>({page:n,type,findings});
const cases=[
  // From tests/document-quality.test.mjs (reviewed + grouping): the decision the fixture gives the model.
  {name:'CNH, conta de luz e página ilegível (document-quality)',pages:[page(1,'CNH',['blurred']),page(2,'CNH'),page(3,'Conta de luz'),page(4,'',['unreadable'])],model:[4]},
  {name:'Fotos de RG e contrato de 4 páginas (document-quality)',pages:[page(1,'RG',['blurred']),page(2,'RG'),page(3,'Contrato'),page(4,'Contrato'),page(5,'Contrato'),page(6,'Contrato')],model:[]},
  {name:'RG, laudo e processo (attachments)',pages:[page(1,'RG'),page(2,'Laudo médico'),page(3,'Processo')],model:[]},
  // Edge cases written for this comparison: what a model would be expected to do, by the grouping instructions.
  {name:'Verso do RG em branco (agrupar com o RG: "mantenha frente e verso juntos")',pages:[page(1,'RG'),page(2,'',['blank'])],model:[],expected:true},
  {name:'Página do contrato ilegível, mas no meio dele (continuidade)',pages:[page(1,'Contrato'),page(2,'Contrato',['unreadable']),page(3,'Contrato')],model:[],expected:true},
  {name:'Folha solta sem identificação entre dois documentos',pages:[page(1,'CNH'),page(2,'',['dark']),page(3,'Conta de luz')],model:[2],expected:true},
];
let agree=0;
for(const item of cases){
  const code=rule(item.pages),same=JSON.stringify(code)===JSON.stringify(item.model);agree+=same;
  console.log(`${same?'igual    ':'DIFERENTE'} ${item.expected?'[esperado] ':'[fixture]  '}${item.name}: código ${JSON.stringify(code)}, modelo ${JSON.stringify(item.model)}`);
}
console.log(`${agree} de ${cases.length} iguais`);
