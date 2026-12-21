import type {PleadingGuide} from './contract.js';

/** From the LOAS part of the office guidance (passo 3), the seven LIA models and the RMadv prompts. */
export const bpcLoas:PleadingGuide={
  id:'bpc-loas',title:'BPC/LOAS: petição inicial',
  covers:'Petição inicial de Benefício de Prestação Continuada (BPC/LOAS) à pessoa com deficiência: concessão negada, pedido sem decisão, restabelecimento e parte menor de idade. Para pessoa idosa ainda não há orientação do escritório: escreva só o que os documentos sustentam e registre isso em notes.',
  information:[
    {id:'requerimento',name:'Número do benefício (NB) ou do requerimento (NR)',required:true,documents:['processo administrativo','comunicação de decisão','protocolo']},
    {id:'data_base',name:'Data do requerimento (DER) ou, no restabelecimento, da cessação (DCB)',required:true,documents:['processo administrativo','comunicação de decisão']},
    {id:'motivo',name:'Motivo do indeferimento ou da cessação',required:true,documents:['comunicação de decisão','processo administrativo'],when:'Não se aplica ao pedido sem decisão.'},
    {id:'doenca',name:'Doença com CID, início e duração',required:true,documents:['laudo médico','relatório médico']},
    {id:'limitacoes',name:'Limitações e barreiras descritas',required:true,documents:['laudo médico','relatório médico','exames']},
    {id:'cadunico',name:'Inscrição e renda no CadÚnico',required:true,documents:['CadÚnico']},
    {id:'renda_inss',name:'Renda considerada pelo INSS, por pessoa e origem',required:false,documents:['processo administrativo']},
    {id:'vinculos',name:'Vínculos de trabalho, com datas e última remuneração',required:false,documents:['CNIS','carteira de trabalho']},
    {id:'beneficios',name:'Bolsa Família, pensão ou outro benefício recebido',required:false,documents:['extrato do benefício','CadÚnico']},
    {id:'despesas',name:'Despesas com saúde e notas de medicamentos',required:false,documents:['notas fiscais','recibos']},
  ],
  types:[
    {name:'Concessão negada',when:'há decisão de indeferimento.',treatment:'use DER, NB e motivo do indeferimento. Ação: "AÇÃO DE CONCESSÃO DE BENEFÍCIO ASSISTENCIAL DE PRESTAÇÃO CONTINUADA (BPC/LOAS) À PESSOA COM DEFICIÊNCIA".'},
    {name:'Pedido sem decisão',when:'há protocolo e o pedido segue em análise.',treatment:'use o NR, descreva o protocolo e o andamento e não trate a demora como indeferimento.'},
    {name:'Restabelecimento',when:'o benefício foi recebido e cessou.',treatment:'troque CONCESSÃO por RESTABELECIMENTO no nome da ação e use a DCB no lugar da DER, inclusive na conclusão e nos pedidos. Informe a concessão anterior, o motivo da cessação e o que permanece igual.'},
    {name:'Parte menor de idade',when:'a parte tem menos de 18 anos; combina com qualquer outro tipo.',treatment:'qualifique o representante, trate do desenvolvimento e da participação próprios da idade, adapte os quesitos e omita a profissão.'},
  ],
  points:[
    {name:'Bolsa Família',when:'o recebimento está comprovado.',treatment:'mostre o recebimento e como o INSS tratou o valor no cálculo da renda. Não afirme que a exclusão é automática.'},
    {name:'Renda atribuída pelo INSS',when:'o INSS somou renda que os documentos contestam.',treatment:'compare o demonstrativo com CNIS, carteira de trabalho e extratos, por pessoa e mês. Faça novo cálculo só se todas as parcelas puderem ser conferidas. Falta de vínculo formal, sozinha, não prova falta de renda.'},
    {name:'Vínculo encerrado',when:'a renda contestada vem de um contrato que já terminou; nesse caso, use este ponto e não o anterior.',treatment:'mostre a data do fim e a última remuneração, que o INSS a tratou como renda atual, e se o fim foi antes da DER.'},
    {name:'Pensão alimentícia',when:'há pensão fixada ou recebida.',treatment:'diferencie o valor fixado do valor recebido no período.'},
    {name:'Divergência de endereço',when:'os documentos informam endereços diferentes.',treatment:'diga o que cada um informa e o efeito na visita social.'},
    {name:'Dispensa da avaliação social',when:'há avaliação social anterior favorável e atual.',treatment:'fundamente nos fatos e inclua nos pedidos.'},
  ],
  sections:[
    {name:'DOS FATOS',instructions:'abertura com benefício, data e número; quadro-resumo com os rótulos NÚMERO DO BENEFÍCIO (ou DO REQUERIMENTO), DER (ou DCB), MOTIVO DO INDEFERIMENTO (ou DA CESSAÇÃO), CID (número e nome da doença, um por linha), PROFISSÃO e ESPECIALIDADE DA PERÍCIA (a de <juizo> para a condição de saúde comprovada; sem ela, a do médico que assina o laudo); impedimento, com "Conforme documentação médica em anexo" e o que os laudos dizem sobre doença, duração, limitações e barreiras; miserabilidade, com a inscrição no CadÚnico e a situação econômica; pontos do caso, cada um com subtítulo; conclusão sem subtítulo, requerendo o benefício desde a DER ou a DCB.'},
    {name:'DO DIREITO',instructions:'o texto fixo direito_loas e, depois, um parágrafo para cada tema de <precedentes> que se aplique diretamente, com o tema, o tribunal, a tese e a ligação com o caso. Sem tema aplicável, só o texto fixo.'},
    {name:'DA TUTELA DE URGÊNCIA',instructions:'três parágrafos: o texto fixo tutela; a probabilidade do direito, com impedimento superior a dois anos decorrente do CID e nome da doença e miserabilidade comprovada, sem citar renda por pessoa, preenchidos os dois requisitos do art. 20 da Lei nº 8.742/1993; o perigo de dano, porque a parte autora não tem como prover a própria manutenção, requerendo a implantação imediata sob pena de multa diária, sem prazo e sem tratar de irreversibilidade.'},
    {name:'DA CONDENAÇÃO AOS HONORÁRIOS CONTRATUAIS',instructions:'só o texto fixo honorarios.'},
    {name:'DA DECLARAÇÃO DE AUTENTICIDADE DOS DOCUMENTOS JUNTADOS',instructions:'só o texto fixo autenticidade.'},
    {name:'DOS PEDIDOS',instructions:'nesta ordem e, entre aspas, com esta redação: (1) "a concessão da gratuidade da justiça;" (2) a tutela de urgência, com a implantação imediata do benefício, sob pena de multa diária; (3) "a citação do INSS, por meio de seu representante legal, para, querendo, contestar no prazo legal, sob pena de sofrer os efeitos da revelia;" (4) a perícia médica, com a especialidade em negrito, e a avaliação social; (5) "após a apresentação dos laudos periciais, em obediência ao princípio do contraditório (arts. 9º e 10 do CPC), a abertura de vista à parte autora, a fim de que possa se manifestar sobre o conteúdo dos laudos, solicitar eventuais esclarecimentos e apresentar parecer de assistente técnico, nos termos do art. 477, § 1º, do CPC;" (6) a procedência, com o benefício em negrito, desde a DER ou a DCB, e o pagamento das parcelas vencidas, corrigidas e acrescidas de juros de mora (Súmula 148 do STJ); (7) "a condenação do INSS ao pagamento de honorários advocatícios, se houver recurso;" (8) "a produção de todas as provas em direito admitidas, especialmente documental, pericial e testemunhal;" (9) "a condenação do INSS ao pagamento dos honorários contratuais, no percentual de 30% (trinta por cento), nos termos do art. 389 do Código Civil." Em Ipatinga e Manhuaçu, se o valor da causa passar de 60 salários mínimos, inclua a renúncia ao excedente.'},
    {name:'Quesitos, depois das assinaturas',instructions:'QUESITOS PARA A PERÍCIA MÉDICA, baseados na documentação médica e nos requisitos do benefício; QUESITOS PARA A AVALIAÇÃO SOCIAL (ESTUDO SOCIOECONÔMICO), sobre moradia, despesas, barreiras e apoio na vida diária, sem perguntar sobre o CadÚnico ou a composição do grupo familiar. Cada pergunta trata de um ponto e não admite resposta de duplo sentido.'},
  ],
  writing:[
    'Na documentação médica, indique documento, data e nome do médico, sem CRM, RQE ou especialidade.',
    'Não escreva nomes e número de pessoas do grupo familiar, código familiar, data da entrevista ou CRAS.',
    'Informe a renda por pessoa só se estiver dentro do limite legal; acima dele, omita no texto e registre em notes.',
    'Veículo ou outro bem e falta de notas de medicamentos vão em notes, nunca no texto.',
  ],
  checks:[
    'DER ou DCB, NB ou NR e motivo iguais no quadro, nos fatos, na conclusão e nos pedidos, e iguais ao documento.',
    'O tipo de pedido corresponde à situação administrativa comprovada: concessão, sem decisão ou restabelecimento. Requerimento de outro benefício vai em notes.',
    'CID, doença, duração e limitações são o que o laudo afirma, sem ampliar.',
    'Renda por pessoa acima do limite, dados do grupo familiar, código familiar, entrevista, CRAS e bens não aparecem no texto.',
    'Vínculos, remunerações e benefícios conferem com CNIS, carteira de trabalho e extratos.',
    'Todas as seções e os nove pedidos presentes e em ordem; quesitos médicos e sociais presentes.',
    'Em Manhuaçu, existência de processo anterior registrada em notes. Em Ipatinga e Manhuaçu, renúncia com declaração assinada quando couber.',
  ],
  fixed:{
    direito_loas:[
      'O art. 203, V, da Constituição Federal garante um salário mínimo de benefício mensal à pessoa com deficiência que comprove não possuir meios de prover a própria manutenção ou de tê-la provida por sua família. A matéria é regulamentada pelo art. 20 da Lei nº 8.742/1993 (LOAS) e pelo Decreto nº 6.214/2007.',
      'Nos termos do art. 20, § 2º, da Lei nº 8.742/1993, considera-se pessoa com deficiência aquela que tem impedimento de longo prazo de natureza física, mental, intelectual ou sensorial, o qual, em interação com uma ou mais barreiras, pode obstruir sua participação plena e efetiva na sociedade em igualdade de condições com as demais pessoas. O § 10 do mesmo artigo define impedimento de longo prazo como aquele que produz efeitos pelo prazo mínimo de 2 (dois) anos.',
      'O requisito econômico está previsto no art. 20, § 3º, da Lei nº 8.742/1993, segundo o qual tem direito ao benefício a pessoa com deficiência cuja renda familiar mensal per capita seja igual ou inferior a 1/4 do salário mínimo, considerando-se família, nos termos do § 1º do mesmo artigo, o grupo que vive sob o mesmo teto. O § 11 do mesmo dispositivo admite, ainda, a utilização de outros elementos probatórios da condição de miserabilidade do grupo familiar e da situação de vulnerabilidade.'],
    tutela:['Nos termos do art. 300 do CPC, a tutela de urgência será concedida quando houver elementos que evidenciem a probabilidade do direito e o perigo de dano ou o risco ao resultado útil do processo.'],
    honorarios:[
      'Os requisitos para condenação da autarquia estão descritos no artigo 389 do Código Civil: “Art. 389. Não cumprida a obrigação, responde o devedor por perdas e danos, mais juros e atualização monetária segundo índices oficiais regularmente estabelecidos, e honorários de advogado.”',
      'Devendo ser usado para compensar a parte lesada que contratou serviços advocatícios para fazer valer seu direito e educar a ré, mostrando que a demora na prestação jurisdicional não impedirá que ele arque com suas obrigações.',
      'Desta forma pelo “princípio da restituição integral” deve ser reposto pela parte ré os 30% gastos pelo requerente com honorários advocatícios.'],
    autenticidade:['O advogado que subscreve esta petição inicial declara, para os devidos fins e efeitos do artigo 425, IV, do CPC, que os documentos juntados em cópias são autênticos e, portanto, têm o mesmo valor probatório dos originais.'],
  },
};
