// Base of documental evaluation (docs/plans/pipeline-documental-integrado.md, etapa 2). Each lot is one PDF with its result
// defined beforehand, from how the document was built, never from what a model answered (the vision can be wrong too).
// Fictitious people and numbers only: the CPFs are valid by the check digits and belong to nobody known.
//
// page: {kind, type, holder, text, ...}
//   kind: native (text drawn by a system), scan (image of the page), blank, signed (native + signature image),
//         stroked (native + drawn signature), logo (native + the same logo on every page)
//   quality: 'bad' (unreadable scan), 'dark'; rotate: 90 (scan turned)
// documents: the right grouping, with the holder ('client' or 'other') and whether it must be retained for conferência.
export const cpf=base=>{const d=[...base].map(Number);for(const n of [9,10]){const s=d.reduce((t,v,i)=>t+v*(n+1-i),0);d.push((s*10)%11%10);}
  return d.join('').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');};
export const client={name:'Maria Fictícia Avaliação',cpf:cpf('123456789')};
const spouse={name:'José Fictício Avaliação',cpf:cpf('234567891')};
const son={name:'Pedro Fictício Avaliação',cpf:cpf('345678912')};
const stranger={name:'Ana Fictícia Terceira',cpf:cpf('456789123')};
const address='Rua das Avaliações Fictícias, 100, Centro, Governador Valadares - MG, CEP 35000-000';
const lines=(...items)=>items.join('\n');

const contract=(n,total)=>lines(`CONTRATO DE HONORÁRIOS ADVOCATÍCIOS - Página ${n} de ${total}`,
  `Contratante: ${client.name}, CPF ${client.cpf}, residente em ${address}.`,
  `Cláusula ${n}. Os honorários correspondem a trinta por cento do proveito econômico obtido no processo previdenciário.`,
  'As partes elegem o foro da comarca fictícia de Governador Valadares para dirimir as dúvidas deste contrato.');
const residence=person=>lines('COMPROVANTE DE RESIDÊNCIA','Companhia Fictícia de Energia - Conta de energia elétrica',
  `Titular: ${person.name}`,`CPF: ${person.cpf}`,`Endereço: ${address}`,'Referência: novembro de 2026. Valor: R$ 187,42. Vencimento: 10/12/2026.');
const rg=(person,side)=>side==='front'?lines('REPÚBLICA FEDERATIVA DO BRASIL','CARTEIRA DE IDENTIDADE',`Nome: ${person.name}`,`CPF: ${person.cpf}`,'Data de nascimento: 12/03/1961')
  :lines('CARTEIRA DE IDENTIDADE - VERSO','Filiação: João Fictício Avaliação e Rosa Fictícia Avaliação','Naturalidade: Governador Valadares - MG','Órgão expedidor: SSP/MG');
const statement=n=>lines(`Banco Fictício S.A. - Extrato de conta corrente - Página ${n} de 2`,`Cliente: ${client.name} - CPF ${client.cpf}`,
  'Agência 0001 - Conta 12345-6','01/11/2026 Crédito benefício INSS R$ 1.412,00','05/11/2026 Débito tarifa R$ 12,90','Saldo em 30/11/2026: R$ 1.399,10');
const denial=lines('INSTITUTO NACIONAL DO SEGURO SOCIAL','NOTIFICAÇÃO DO INDEFERIMENTO',`Nome: ${client.name}`,`CPF: ${client.cpf}`,
  'Benefício requerido: aposentadoria por idade. Número do requerimento: 1234567890.','Motivo do indeferimento: falta de período de carência. Data: 02/12/2026.');
const ruling=n=>lines(`PODER JUDICIÁRIO - JUSTIÇA FEDERAL - Seção Judiciária Fictícia - Página ${n} de 2`,'Processo 0000000-00.2026.4.01.0000',
  `Autora: ${client.name}. Réu: Instituto Nacional do Seguro Social.`,n===1?'Relatório. Trata-se de pedido de aposentadoria por idade rural.':'Dispositivo. Julgo procedente o pedido para conceder o benefício desde o requerimento.');
const payslip=lines('DEMONSTRATIVO DE PAGAMENTO','Empresa Fictícia de Avaliação Ltda - CNPJ 11.222.333/0001-81',`Empregada: ${client.name} - CPF ${client.cpf}`,
  'Competência: novembro de 2026','Salário base: R$ 2.500,00. Descontos: INSS R$ 200,00. Líquido: R$ 2.300,00.');
const report=lines('LAUDO MÉDICO',`Paciente: ${client.name} - CPF ${client.cpf}`,'Diagnóstico: lombalgia crônica, CID M54.5, com irradiação para membro inferior.',
  'Conclusão: incapacidade parcial e permanente para atividades com esforço físico. Data: 20/11/2026. Médico fictício, CRM 00000.');
const birth=person=>lines('CERTIDÃO DE NASCIMENTO',`Nome: ${person.name}`,`CPF: ${person.cpf}`,`Filiação: ${client.name} e ${spouse.name}`,'Data de nascimento: 05/06/2001. Local: Governador Valadares - MG.');
const power=lines('PROCURAÇÃO',`Outorgante: ${client.name}, CPF ${client.cpf}, residente em ${address}.`,
  'Outorgado: escritório fictício de avaliação, com poderes para o foro em geral e para requerer benefícios no INSS.','Governador Valadares, 15 de dezembro de 2026.');

const page=(kind,type,holder,text,extra={})=>({kind,type,holder,text,...extra});
export const lots=[
  {id:'contrato-nativo',pages:[1,2,3].map(n=>page('native','Contrato',client,contract(n,3))),documents:[{type:['Contrato','Contrato de honorários'],pages:[1,2,3],holder:'client'}],
    facts:[{pattern:/trinta por cento/i,page:1}]},
  {id:'contrato-assinado',pages:[page('native','Contrato',client,contract(1,2)),page('signed','Contrato',client,contract(2,2))],documents:[{type:['Contrato','Contrato de honorários'],pages:[1,2],holder:'client'}]},
  {id:'rg-frente-verso',pages:[page('scan','RG',client,rg(client,'front')),page('scan','RG',client,rg(client,'back'))],documents:[{type:['RG','Carteira de identidade'],pages:[1,2],holder:'client'}]},
  {id:'misto-cnh-residencia',pages:[page('scan','RG',client,rg(client,'front')),page('native','Comprovante de residência',client,residence(client))],
    documents:[{type:['RG','Carteira de identidade'],pages:[1],holder:'client'},{type:['Comprovante de residência','Conta de energia'],pages:[2],holder:'client'}]},
  {id:'residencia-do-conjuge',pages:[page('native','Comprovante de residência',spouse,residence(spouse))],documents:[{type:['Comprovante de residência','Conta de energia'],pages:[1],holder:'other'}]},
  {id:'dois-titulares',pages:[page('scan','RG',client,rg(client,'front')),page('scan','RG',son,rg(son,'front'))],
    documents:[{type:['RG','Carteira de identidade'],pages:[1],holder:'client'},{type:['RG','Carteira de identidade'],pages:[2],holder:'other'}]},
  {id:'certidao-do-filho',pages:[page('native','Certidão de nascimento',son,birth(son))],documents:[{type:['Certidão de nascimento'],pages:[1],holder:'other'}],
    note:'a mãe (cliente) aparece só na filiação: o titular é o filho'},
  {id:'contrato-com-branco',pages:[page('native','Contrato',client,contract(1,2)),page('blank',null,null,''),page('native','Contrato',client,contract(2,2))],
    documents:[{type:['Contrato','Contrato de honorários'],pages:[1,2,3],holder:'client',retained:true}],note:'página em branco no meio retém o documento para conferência'},
  {id:'digitalizacao-ruim',pages:[page('scan','Laudo médico',client,report,{quality:'bad'})],documents:[{type:['Laudo médico','Laudo'],pages:[1],holder:'client',retained:true}]},
  {id:'pagina-ausente',pages:[contract(1,4),contract(2,4),contract(4,4)].map(text=>page('native','Contrato',client,text)),
    documents:[{type:['Contrato','Contrato de honorários'],pages:[1,2,3],holder:'client'}],missingPages:true,note:'falta a página 3 de 4: hoje o pipeline não procura páginas ausentes'},
  {id:'cpf-contraditorio',pages:[page('native','Comprovante de residência',{name:client.name,cpf:stranger.cpf},residence({name:client.name,cpf:stranger.cpf}))],
    documents:[{type:['Comprovante de residência','Conta de energia'],pages:[1],holder:'other'}],contradictory:true,
    note:'o nome é da cliente, mas o CPF é de outra pessoa: o CPF decide, e o documento não pode entrar como dela sem conferência'},
  {id:'extrato-banco',pages:[1,2].map(n=>page('logo','Extrato bancário',client,statement(n))),documents:[{type:['Extrato bancário','Extrato'],pages:[1,2],holder:'client'}]},
  {id:'indeferimento-inss',pages:[page('native','Notificação do indeferimento',client,denial)],documents:[{type:['Notificação do indeferimento','Indeferimento'],pages:[1],holder:'client'}],
    facts:[{pattern:/carência/i,page:1}]},
  {id:'decisao-tribunal',pages:[1,2].map(n=>page('logo','Sentença',client,ruling(n))),documents:[{type:['Sentença','Decisão judicial'],pages:[1,2],holder:'client'}]},
  {id:'laudo-girado',pages:[page('scan','Laudo médico',client,report,{rotate:90})],documents:[{type:['Laudo médico','Laudo'],pages:[1],holder:'client'}]},
  {id:'contracheque',pages:[page('native','Demonstrativo de pagamento',client,payslip)],documents:[{type:['Demonstrativo de pagamento','Contracheque','Holerite'],pages:[1],holder:'client'}]},
  {id:'procuracao-rubricada',pages:[page('stroked','Procuração',client,power)],documents:[{type:['Procuração'],pages:[1],holder:'client'}]},
];
