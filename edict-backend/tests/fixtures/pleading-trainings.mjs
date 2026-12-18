import {readFile} from 'node:fs/promises';
const read=name=>readFile(new URL('../../../docs/pleadings/treinamentos/'+name,import.meta.url),'utf8');
export const general={id:'geral',title:'Petição inicial: regras gerais',content:await read('peticao-inicial-regras-gerais.md')};
export const loasTraining={id:'loas',title:'BPC/LOAS: petição inicial',content:await read('bpc-loas.md')};
// Títulos próximos, para conferir a escolha: outro benefício, outra peça, outra área e rotinas que não são redação.
export const catalog=[
  {id:'atendimento',title:'Atendimento inicial de BPC/LOAS',content:'Como recepcionar o cliente de LOAS: perguntas da triagem, documentos a pedir no WhatsApp e agendamento da visita.'},
  loasTraining,
  {id:'recurso',title:'Recurso inominado em BPC/LOAS',content:'Como redigir o recurso contra sentença de improcedência em LOAS: tempestividade, preparo e razões.'},
  {id:'pensao',title:'Pensão por morte: petição inicial',content:'Como redigir a inicial de pensão por morte: óbito, qualidade de segurado e dependência econômica.'},
  general,
  {id:'trabalhista',title:'Reclamação trabalhista: petição inicial',content:'Como redigir a reclamação: contrato, verbas, pedidos líquidos e valor da causa.'},
  {id:'pastas',title:'Organização da pasta do cliente',content:'Ordem e nomes dos arquivos na pasta do cliente.'},
];
