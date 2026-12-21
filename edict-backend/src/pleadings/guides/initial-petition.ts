import type {PleadingGuide} from './contract.js';

/** Rules of the office for any initial petition (orientação do escritório, passo 2) and its opening and closing. */
export const initialPetition:PleadingGuide={
  id:'initial-petition',title:'Petição inicial: regras gerais',
  covers:'Vale para toda petição inicial, de qualquer área ou assunto. Não vale para recurso, embargos ou outra peça. O guia do assunto completa e prevalece.',
  information:[
    {id:'parte',name:'Qualificação da parte autora (nome, nacionalidade, estado civil, profissão, RG, CPF e endereço)',required:true,documents:['procuração','documento de identidade','declarações assinadas']},
    {id:'residencia',name:'Residência, com titular e data do comprovante',required:true,documents:['comprovante de residência','declaração de residência']},
    {id:'representante',name:'Representante, vínculo e documento que dá poderes',required:true,documents:['certidão de nascimento','termo de curatela','procuração'],when:'Só quando a parte é menor, curatelada ou representada.'},
    {id:'hipossuficiencia',name:'Declaração de hipossuficiência',required:true,documents:['declaração de hipossuficiência']},
    {id:'jurisdicao',name:'Juízo competente (subseção ou comarca)',required:false,documents:['orientação do responsável','processo']},
    {id:'valor_causa',name:'Valor da causa',required:false,documents:['cálculo do valor da causa']},
  ],
  types:[],points:[],
  sections:[
    {name:'Endereçamento',instructions:'em maiúsculas, no padrão da jurisdição. Na Justiça Federal: "EXCELENTÍSSIMO(A) SENHOR(A) JUIZ(A) FEDERAL DO JUIZADO ESPECIAL FEDERAL DA SUBSEÇÃO JUDICIÁRIA DE CIDADE/UF". Use a subseção de <juizo>, que nem sempre tem o nome do município da parte autora; sem ela, [A conferir: subseção judiciária de MUNICÍPIO/UF].'},
    {name:'Qualificação da parte autora',instructions:'nome completo em maiúsculas, nacionalidade, estado civil, profissão, RG, CPF e endereço completo (com a identidade nova, a CIN, só o CPF, sem RG), sem data de nascimento nem nome dos pais. Com representante, informe o vínculo, o nome completo em maiúsculas e negrito, estado civil, profissão, RG e CPF. Depois, "por seu procurador infra-assinado (procuração anexa)" e termine em "vem, respeitosamente, à presença de Vossa Excelência propor a presente".'},
    {name:'Nome da ação',instructions:'em maiúsculas, com ", COM PEDIDO DE TUTELA DE URGÊNCIA" quando houver.'},
    {name:'Qualificação do réu',instructions:'nome em negrito, terminando em "pelos fatos e fundamentos a seguir expostos.". Se for o INSS, use o texto fixo inss: cidade e endereço da agência vêm de <juizo> e, sem eles, [A conferir: ...].'},
    {name:'DA GRATUIDADE DA JUSTIÇA',instructions:'só o texto fixo gratuidade.'},
    {name:'Seções do assunto',instructions:'conforme o guia do assunto.'},
    {name:'DOS PEDIDOS',instructions:'abra com "Diante do exposto, requer:" e liste em alíneas, na ordem em que os assuntos aparecem na peça.'},
    {name:'DO VALOR DA CAUSA',instructions:'"Dá-se à causa o valor de R$ ... (... por extenso)." Sem cálculo: "Dá-se à causa o valor de [A conferir: cálculo do valor da causa]."'},
    {name:'Depois das assinaturas',instructions:'os quesitos, quando o assunto pedir, em seções numeradas; por último, ROL DE DOCUMENTOS ANEXOS, sem número, só com os documentos recebidos, na ordem em que vieram. O fecho, as assinaturas e a data já estão no documento: não os escreva.'},
  ],
  writing:[
    'Português formal, frases diretas, um assunto por parágrafo. Chame a pessoa de "a parte autora" e siga o gênero dos documentos na qualificação.',
    'Cite o documento e a data em cada fato relevante.',
    'Subtítulos só com a inicial maiúscula. Negrito só no nome do réu, do representante e no que o guia do assunto mandar.',
    'Profissão e endereço: prevalecem os documentos assinados e o comprovante de residência.',
    'Cite apenas leis e súmulas que estejam nos guias, nos treinamentos ou nos documentos, e temas de tribunais que estejam em <precedentes>. Não cite julgados por conta própria.',
  ],
  checks:[
    'Nome, RG, CPF, profissão e endereço iguais aos dos documentos assinados; divergência entre documentos registrada em notes.',
    'Assinatura diferente da do documento de identidade registrada em notes.',
    'Comprovante de residência dentro do aceito na subseção. Use a idade em meses calculada em <caso>, sem fazer a conta: só está vencido se a idade for maior que o prazo. Manhuaçu: 3 meses, aceita terceiro. Ipatinga: 3 meses. Teófilo Otoni, Itambacuri e Almenara: 8 meses, só a própria parte ou declaração em nome próprio. Ponte Nova: 3 meses, terceiro exige declaração de próprio punho. Governador Valadares: 12 meses. Vitória da Conquista: 12 meses, parte ou familiar com prova do vínculo, declaração e identidade do titular. Belo Horizonte: 3 meses, parte ou declaração sob a Lei nº 7.115/83, com declaração de renúncia. Espírito Santo: 3 meses, parte ou declaração com comprovante e identidade do declarante. Demais: 6 meses.',
    'Curador com termo de curatela. Em Teófilo Otoni, estado civil e profissão do representante presentes.',
    'Cada pedido tem fundamento na peça, e cada fundamento tem pedido.',
    'O rol lista só documentos recebidos.',
  ],
  fixed:{
    gratuidade:[
      'A Constituição Federal, em seu art. 5º, inciso LXXIV, assegura a assistência jurídica integral e gratuita aos que comprovarem insuficiência de recursos. Na mesma linha, o art. 98 do Código de Processo Civil garante à pessoa natural com insuficiência de recursos para pagar as custas, as despesas processuais e os honorários advocatícios o direito à gratuidade da justiça.',
      'No caso, a parte autora não possui condições de arcar com as custas e os honorários sem prejuízo do próprio sustento, conforme declaração de hipossuficiência anexa. Requer, assim, a concessão dos benefícios da gratuidade da justiça, nos termos do art. 98 do CPC.'],
    inss:['em face do **INSTITUTO NACIONAL DO SEGURO SOCIAL – INSS**, autarquia federal, inscrita no CNPJ sob o nº 29.979.036/0001-40, com endereço na Agência da Previdência Social de {{cidade_agencia}}, {{endereco_agencia}}, pelos fatos e fundamentos a seguir expostos.'],
  },
};
