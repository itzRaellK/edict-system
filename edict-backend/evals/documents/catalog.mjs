// A fictitious office catalog for the documental base (etapa 6), in the shape of documents.document_catalog.
export const catalog={version:'catalogo-de-teste-1',types:[
  {id:'00000000-0000-4000-8000-000000000001',name:'RG',description:'Carteira de identidade civil.',aliases:['Carteira de identidade'],
    markers:[{phrase:'Carteira de identidade',place:'title'}],settings:{category:'personal',titlePattern:'{tipo} - {titular}',reviewBackSide:true,reviewValidDays:null}},
  {id:'00000000-0000-4000-8000-000000000002',name:'Contrato',description:null,aliases:['Contrato de honorários'],
    markers:[{phrase:'Contrato de honorários advocatícios',place:'title'},{phrase:'Contrato de honorários',place:'title'}],settings:{category:'office',titlePattern:null,reviewBackSide:false,reviewValidDays:null}},
  {id:'00000000-0000-4000-8000-000000000003',name:'Comprovante de residência',description:'Conta de consumo ou declaração com o endereço.',aliases:['Conta de energia'],
    markers:[{phrase:'Comprovante de residência',place:'title'}],settings:null},
]};
