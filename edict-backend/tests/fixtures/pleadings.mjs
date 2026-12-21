// Peças inteiramente fictícias: pessoas, números, empresas e fatos inventados para conferir o visual.
const p=text=>({type:'paragraph',text}),h=(text,numbered=true)=>({type:'heading',text,numbered});
const fixed=(name,values={})=>({type:'fixed',name,values:Object.entries(values).map(([name,value])=>({name,value}))});

export const signatures=[{line:1,position:1,name:'Rafael Moraes Pereira',oab:'MG142862'},{line:1,position:2,name:'Philipe Silva Reis Pereira',oab:'MG167582'},
  {line:2,position:1,name:'Advogada Exemplo',oab:null}];

export const prompt=`
[[texto: inss]]
em face do **INSTITUTO NACIONAL DO SEGURO SOCIAL – INSS**, autarquia federal, inscrita no CNPJ sob o nº 29.979.036/0001-40, com endereço na Agência da Previdência Social de {{cidade_agencia}}, {{endereco_agencia}}, pelos fatos e fundamentos a seguir expostos.
[[fim]]
[[texto: gratuidade]]
A Constituição Federal, em seu art. 5º, inciso LXXIV, assegura a assistência jurídica integral e gratuita aos que comprovarem insuficiência de recursos. Na mesma linha, o art. 98 do Código de Processo Civil garante à pessoa natural com insuficiência de recursos para pagar as custas, as despesas processuais e os honorários advocatícios o direito à gratuidade da justiça.
[[fim]]
[[texto: autenticidade]]
O advogado que subscreve esta petição inicial declara, para os devidos fins e efeitos do artigo 425, IV, do CPC, que os documentos juntados em cópias são autênticos e, portanto, têm o mesmo valor probatório dos originais.
[[fim]]`;

export const loas={
  address:'EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) FEDERAL DO JUIZADO ESPECIAL FEDERAL DA SUBSEÇÃO JUDICIÁRIA DE GOVERNADOR VALADARES/MG',
  body:[
    p('MARIA FICTÍCIA DA SILVA, brasileira, solteira, auxiliar de limpeza, inscrita no CPF sob o nº 000.000.000-00, residente e domiciliada na Rua Exemplo, nº 100, Bairro Modelo, Governador Valadares/MG, por seu procurador infra-assinado (procuração anexa), vem, respeitosamente, à presença de Vossa Excelência propor a presente'),
    {type:'action',text:'AÇÃO DE CONCESSÃO DE BENEFÍCIO ASSISTENCIAL DE PRESTAÇÃO CONTINUADA (BPC/LOAS) À PESSOA COM DEFICIÊNCIA COM PEDIDO DE TUTELA DE URGÊNCIA'},
    fixed('inss',{cidade_agencia:'Governador Valadares',endereco_agencia:'[A conferir: endereço da agência]'}),
    h('DA GRATUIDADE DA JUSTIÇA'),fixed('gratuidade'),
    h('DOS FATOS'),
    p('A parte autora requereu ao INSS, em 10/03/2026, o Benefício de Prestação Continuada à pessoa com deficiência, sob o NB 000.000.000-0. A decisão administrativa está resumida no quadro abaixo.'),
    {type:'summary',rows:[
      {label:'NÚMERO DO BENEFÍCIO',values:['000.000.000-0']},{label:'DATA DO REQUERIMENTO (DER)',values:['10/03/2026']},
      {label:'MOTIVO DO INDEFERIMENTO',values:['Renda familiar por pessoa superior a 1/4 do salário mínimo']},
      {label:'CID E DESCRIÇÃO',values:['M54.5 – Dor lombar baixa','M51.3 – Outra degeneração especificada de disco intervertebral']},{label:'PROFISSÃO',values:['Auxiliar de limpeza']},
      {label:'ESPECIALIDADE PERICIAL',values:['Ortopedia']}]},
    {type:'subheading',text:'Da condição de saúde'},
    p('O relatório médico de 02/02/2026 descreve limitação para esforço físico e permanência em pé, com duração **superior a dois anos**. As limitações restringem a locomoção e a participação da autora em atividades cotidianas.'),
    {type:'subheading',text:'Do vínculo encerrado considerado como renda atual'},
    p('O INSS incluiu no cálculo a remuneração de um vínculo de emprego da autora. A carteira de trabalho e o CNIS registram que esse contrato **terminou em 30/11/2025**, antes do requerimento.'),
    {type:'subheading',text:'Do Bolsa Família'},
    p('O grupo familiar, formado pela autora e por um filho, recebe o Bolsa Família. O extrato de março de 2026 comprova o recebimento. [A conferir: como o INSS tratou essa parcela no demonstrativo de renda]'),
    h('DO DIREITO'),
    p('O art. 203, V, da Constituição Federal garante um salário mínimo de benefício mensal à pessoa com deficiência que comprove não possuir meios de prover a própria manutenção ou de tê-la provida por sua família. A Lei nº 8.742/1993 assim define a pessoa com deficiência:'),
    {type:'quotation',text:'Considera-se pessoa com deficiência aquela que tem impedimento de longo prazo de natureza física, mental, intelectual ou sensorial, o qual, em interação com uma ou mais barreiras, pode obstruir sua participação plena e efetiva na sociedade em igualdade de condições com as demais pessoas. (art. 20, § 2º)'},
    p('A prova médica indica impedimento de longo prazo, e a renda atual do grupo não inclui o salário do vínculo encerrado.'),
    h('DA TUTELA DE URGÊNCIA'),
    p('Nos termos do art. 300 do CPC, a tutela de urgência será concedida quando houver elementos que evidenciem a probabilidade do direito e o perigo de dano ou o risco ao resultado útil do processo. Os documentos juntados demonstram a condição de saúde e a ausência de renda do trabalho.'),
    h('DA DECLARAÇÃO DE AUTENTICIDADE DOS DOCUMENTOS JUNTADOS'),fixed('autenticidade'),
    h('DOS PEDIDOS'),p('Diante do exposto, requer:'),
    {type:'letters',items:['a concessão da gratuidade da justiça;','a concessão da tutela de urgência para implantação imediata do benefício;','a citação do INSS, por meio de seu representante legal, para, querendo, contestar no prazo legal, sob pena de sofrer os efeitos da revelia;','a realização de perícia médica e de avaliação social;','a procedência do pedido, com a concessão do benefício desde **10/03/2026 (DER)** e o pagamento das parcelas vencidas.']},
    h('DO VALOR DA CAUSA'),p('Dá-se à causa o valor de [A conferir: cálculo das parcelas vencidas e vincendas].'),
  ],
  place:'Governador Valadares/MG, data da assinatura eletrônica.',signatures,
  attachments:[
    h('QUESITOS PARA A PERÍCIA MÉDICA'),{type:'numbers',items:['Qual é a condição de saúde da parte autora e desde quando há registro dela?','Há impedimento de natureza física, mental, intelectual ou sensorial?','O impedimento produz efeitos por prazo igual ou superior a dois anos?']},
    h('QUESITOS PARA A AVALIAÇÃO SOCIAL'),{type:'numbers',items:['Quem mora na residência e qual é a renda de cada pessoa?','Quais barreiras a parte autora enfrenta na vida diária?']},
    h('ROL DE DOCUMENTOS ANEXOS',false),{type:'numbers',items:['Procuração','Documento de identidade e CPF','Processo administrativo','Relatório médico','CNIS e carteira de trabalho','CadÚnico e extrato do Bolsa Família']},
  ],
  names:['MARIA FICTÍCIA DA SILVA'],
};

export const consumer={
  address:'EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) DE DIREITO DO JUIZADO ESPECIAL CÍVEL DA COMARCA DE GOVERNADOR VALADARES/MG',
  body:[
    p('JOÃO EXEMPLO DE SOUZA, brasileiro, casado, pedreiro, inscrito no CPF sob o nº 000.000.000-00, residente em Governador Valadares/MG, por seu procurador infra-assinado, vem propor a presente'),
    {type:'action',text:'AÇÃO DECLARATÓRIA DE INEXISTÊNCIA DE DÉBITO C/C INDENIZAÇÃO POR DANOS MORAIS'},
    p('em face de **EMPRESA FICTÍCIA S.A.**, pessoa jurídica de direito privado, inscrita no CNPJ sob o nº 00.000.000/0000-00, pelos fatos e fundamentos a seguir expostos.'),
    h('DOS FATOS'),p('O autor teve o nome inscrito em cadastro de inadimplentes por um contrato que não reconhece.'),
    {type:'summary',rows:[{label:'CONTRATO',values:['0000000']},{label:'VALOR COBRADO',values:['R$ 1.250,00']},{label:'DATA DA INSCRIÇÃO',values:['15/05/2026']}]},
    h('DO DIREITO'),p('O art. 14 do Código de Defesa do Consumidor estabelece que o fornecedor responde, independentemente de culpa, pelos danos causados por defeitos na prestação dos serviços.'),
    h('DOS PEDIDOS'),p('Diante do exposto, requer:'),
    {type:'letters',items:['a citação da ré;','a declaração de inexistência do débito;','a exclusão do nome do autor dos cadastros de inadimplentes;','a condenação da ré ao pagamento de indenização por danos morais.']},
    h('DO VALOR DA CAUSA'),p('Dá-se à causa o valor de [A conferir: soma dos pedidos].'),
  ],
  place:'Governador Valadares/MG, data da assinatura eletrônica.',signatures,attachments:[],names:['JOÃO EXEMPLO DE SOUZA'],
};
