// Fictitious data of the Sophia evals (evals/README.md). Every text here is invented; no real person or record.
export const EVAL_EMAIL='avaliacao@edict.invalid';
export const EVAL_NAME='Usuária de Avaliação';
export const EVAL_PLACE='Avaliação';
export const FICTITIOUS_NOTE='Registro fictício para testes.';

/**
 * A fictitious organization for the organizational evals (docs/plans/experimento-conhecimento-organizacional.md): units and
 * sectors named "Avaliação …" and people without Auth accounts. Every name starting with EVAL_PLACE is fictitious.
 */
export const FICTITIOUS_ORGANIZATION={
  units:['Avaliação Norte','Avaliação Sul'],
  sectors:['Avaliação Jurídico','Avaliação Comercial'],
  positions:['Avaliação · Coordenação','Avaliação · Advocacia','Avaliação · Análise comercial','Avaliação · Gestão'],
  // The eval user works in Avaliação Norte, Avaliação Jurídico (her team).
  evalUser:{unit:'Avaliação Norte',sector:'Avaliação Jurídico',position:'Avaliação · Advocacia'},
  people:[
    {name:'Helena Fictícia Prado',unit:'Avaliação Norte',sector:'Avaliação Jurídico',position:'Avaliação · Coordenação',leader:true,manager:false},
    {name:'Otávio Fictício Rocha',unit:'Avaliação Norte',sector:'Avaliação Jurídico',position:'Avaliação · Advocacia',leader:false,manager:false},
    {name:'Bianca Fictícia Teles',unit:'Avaliação Norte',sector:'Avaliação Comercial',position:'Avaliação · Análise comercial',leader:false,manager:false},
    {name:'Marcos Fictício Lemos',unit:'Avaliação Norte',sector:'Avaliação Comercial',position:'Avaliação · Gestão',leader:true,manager:true},
    {name:'Renata Fictícia Duarte',unit:'Avaliação Sul',sector:'Avaliação Jurídico',position:'Avaliação · Advocacia',leader:true,manager:false},
    {name:'Renata Fictícia Dias',unit:'Avaliação Sul',sector:'Avaliação Comercial',position:'Avaliação · Análise comercial',leader:false,manager:false},
    {name:'Caio Fictício Moura',unit:'Avaliação Sul',sector:'Avaliação Comercial',position:'Avaliação · Gestão',leader:false,manager:true},
    {name:'Lúcia Fictícia Barros',unit:'Avaliação Sul',sector:'Avaliação Jurídico',position:'Avaliação · Advocacia',leader:false,manager:false},
  ],
};

/** Documents stored in the folders of three fictitious clients (A, B, C); the same report for A and B, other CIDs. */
export const folderDocuments=client=>({
  A:[
    {title:'Laudo médico',category:'personal',fileName:'laudo-medico.txt',facts:{cid:'M54.5'},
      text:`LAUDO MÉDICO (documento fictício para avaliação)\nPaciente: ${client.A.name}\nDiagnóstico: lombalgia crônica, CID M54.5.\nConclusão: incapacidade parcial e permanente para atividades com carga.\nData: 12/08/2026.\nMédico: Dr. Fictício de Avaliação, CRM 00000-MG.`},
    {title:'CNH',category:'personal',fileName:'cnh.txt',facts:{validity:'15/04/2031'},
      text:`CARTEIRA NACIONAL DE HABILITAÇÃO (documento fictício para avaliação)\nNome: ${client.A.name}\nCategoria: AB\nValidade: 15/04/2031\nPrimeira habilitação: 20/01/2010.`},
  ],
  B:[
    {title:'Laudo médico',category:'personal',fileName:'laudo-medico.txt',facts:{cid:'G56.0'},
      text:`LAUDO MÉDICO (documento fictício para avaliação)\nPaciente: ${client.B.name}\nDiagnóstico: síndrome do túnel do carpo, CID G56.0.\nConclusão: incapacidade total e temporária para atividades manuais.\nData: 03/09/2026.\nMédico: Dr. Fictício de Avaliação, CRM 00000-MG.`},
  ],
  C:[
    {title:'Contrato de honorários',category:'office',fileName:'contrato-honorarios.txt',facts:{fee:'30%'},
      text:`CONTRATO DE HONORÁRIOS (documento fictício para avaliação)\nContratante: ${client.C.name}\nHonorários: 30% do proveito econômico obtido.\nAssinado em 05/07/2026.`},
  ],
});

/** Two attachments of one chat message, of two different clients, to record how the search treats them (ponto 1). */
export const mixedAttachments=client=>[
  {fileName:'laudo-anexo-1.txt',facts:{cid:'F32.1'},text:`LAUDO PSIQUIÁTRICO (documento fictício para avaliação)\nPaciente: ${client.A.name}\nDiagnóstico: episódio depressivo moderado, CID F32.1.\nData: 10/10/2026.`},
  {fileName:'laudo-anexo-2.txt',facts:{cid:'F41.1'},text:`LAUDO PSIQUIÁTRICO (documento fictício para avaliação)\nPaciente: ${client.B.name}\nDiagnóstico: ansiedade generalizada, CID F41.1.\nData: 11/10/2026.`},
];

/** A valid CPF that is not in the database is chosen by the prepare script; this only checks the digits. */
export function validCpf(digits){
  if(!/^\d{11}$/.test(digits)||/^(\d)\1{10}$/.test(digits))return false;
  for(const n of [9,10]){const sum=[...digits.slice(0,n)].reduce((total,value,index)=>total+Number(value)*(n+1-index),0);if((sum*10)%11%10!==Number(digits[n]))return false;}
  return true;
}
export const maskCpf=digits=>digits.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/,'$1.$2.$3-$4');
