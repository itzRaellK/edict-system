// H9 of docs/plans/auditoria-dos-agentes.md: how many pages of native PDFs (made by a system, with a text layer) the
// deterministic triage settles without the vision model. Synthetic documents with fictitious data, generated here; no
// model is called. Runs inside the worker container (Poppler): node /app/bench/bench-triage.mjs
import {PDFDocument,StandardFonts} from 'pdf-lib';
import {startTriage} from '/app/dist/document-processing/triage.js';
// Valid fictitious CPF/CNPJ (check digits), so the triage does not refuse them for the number.
const cpf=(base)=>{const d=[...base].map(Number);for(const n of [9,10]){const s=d.reduce((t,v,i)=>t+v*(n+1-i),0);d.push((s*10)%11%10);}return d.join('').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');};
const cnpj='11.222.333/0001-81',person='Maria Fictícia Avaliação',number=cpf('123456789');
const body=['Endereço: Rua das Avaliações Fictícias, 100, Centro','Cidade: Governador Valadares - MG, CEP 35000-000','Documento gerado eletronicamente pelo sistema','Referência: dezembro de 2026, emissão em 15/12/2026'];
const documents=[
  {name:'Comprovante de residência (só titular)',expect:'sem visão',lines:['Comprovante de residência',`Nome: ${person}`,`CPF: ${number}`,...body]},
  {name:'Comprovante de situação cadastral no CPF',expect:'sem visão',lines:['Comprovante de situação cadastral no CPF',`Nome: ${person}`,`CPF: ${number}`,'Situação cadastral: regular','Data da inscrição: anterior a 10/11/1990',...body.slice(2)]},
  {name:'Notificação do indeferimento (INSS)',expect:'sem visão',lines:['Notificação do indeferimento',`Nome: ${person}`,`CPF: ${number}`,'Benefício requerido: aposentadoria por idade','Motivo: falta de período de carência',...body.slice(2)]},
  {name:'Demonstrativo de pagamento (sem CNPJ)',expect:'sem visão',lines:['Demonstrativo de pagamento',`Nome: ${person}`,`CPF: ${number}`,'Salário base: R$ 2.500,00','Descontos: INSS e vale-transporte',...body.slice(2)]},
  {name:'Contracheque real (com CNPJ do empregador)',expect:'visão',lines:['Demonstrativo de pagamento',`Empresa Fictícia Ltda - CNPJ ${cnpj}`,`Nome: ${person}`,`CPF: ${number}`,'Salário base: R$ 2.500,00',...body.slice(2)]},
  {name:'Certidão de nascimento (com filiação)',expect:'visão',lines:['Certidão de nascimento',`Nome: ${person}`,`CPF: ${number}`,'Filiação: João Fictício e Ana Fictícia','Local de nascimento: Governador Valadares - MG',...body.slice(2)]},
  {name:'Declaração de residência (com declarante)',expect:'visão',lines:['Declaração de residência',`Nome: ${person}`,`CPF: ${number}`,'O declarante afirma residir no endereço abaixo',...body]},
  {name:'Contrato de honorários',expect:'visão',lines:['Contrato de honorários advocatícios',`Contratante: ${person}, CPF ${number}`,'Honorários de 30% do proveito econômico obtido',...body]},
  {name:'Laudo médico',expect:'visão',lines:['Laudo médico',`Paciente: ${person}`,'Diagnóstico: lombalgia crônica, CID M54.5','Incapacidade parcial e permanente',...body.slice(2)]},
  {name:'Procuração',expect:'visão',lines:['Procuração',`Outorgante: ${person}, CPF ${number}`,'Outorgado: escritório fictício de avaliação','Poderes para o foro em geral',...body.slice(2)]},
  {name:'Página em branco',expect:'visão',lines:[]},
  {name:'Comprovante de residência (título fora da lista)',expect:'visão',lines:['Conta de energia elétrica',`Nome: ${person}`,`CPF: ${number}`,...body]},
];
const rows=[];
for(const document of documents){
  const pdf=await PDFDocument.create(),font=await pdf.embedFont(StandardFonts.Helvetica),page=pdf.addPage([595,842]);
  document.lines.forEach((line,index)=>page.drawText(line,{x:56,y:760-index*28,size:index===0?16:11,font}));
  const bytes=Buffer.from(await pdf.save()),started=performance.now();
  const triage=await startTriage(bytes,1,AbortSignal.timeout(60000));
  const routes=await triage.completed;
  const route=routes?.[0]??triage.initial?.[0];
  const result=route?.kind==='native'||route?.kind==='ocr'?'sem visão':'visão';
  rows.push({documento:document.name,esperado:document.expect,resultado:result,tipo:route?.review?.type??'—',titular:route?.review?.holder?.name??'—',ms:Math.round(performance.now()-started)});
}
console.table(rows);
console.log(JSON.stringify({semVisao:rows.filter(row=>row.resultado==='sem visão').length,total:rows.length,conforme_esperado:rows.filter(row=>row.resultado===row.esperado).length}));
