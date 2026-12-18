# Peças

Data: 18/12/2026. Estado: **proposta em revisão, não implementada.**

O módulo prepara e corrige petições a partir do processo, dos documentos do cliente e dos modelos do escritório. A IA escolhe o modelo, preenche e revisa. Uma pessoa confere, edita o DOCX e conclui.

A referência é o módulo já testado no RMadv, descrito em `docs/archives/petition/pecas.md`. As tabelas estão no [schema `petitions`](../database/supabase/petitions/readme.md).

## O que muda em relação ao RMadv

| Assunto | RMadv | Edict |
| --- | --- | --- |
| Entrada | Tarefa importada do ADVBOX a cada 5 minutos | Pessoa inicia pelo processo |
| Tipo de peça | Tipo de processo do ADVBOX mapeado para benefício | Tipo de ação do processo (`matters`) |
| Provas | Pasta do Drive lida em cada geração | Pasta do cliente, com a leitura já guardada por documento |
| Modelos e rascunhos | Volume do editor e SQLite por 48 horas | Backblaze, com cada versão preservada |
| Fila | Tabela `operacoes` com reservas | BullMQ no worker, com o resultado no banco |
| Modelo de IA | Fixo em `config.json` | Nível por fluxo em `FLOW_MODELS` |
| Acesso ao banco | RPCs do schema `core` | Escrita direta com RLS |
| Destino | Publicação no Google Drive | Pasta do processo no Edict |

## O que se mantém

- Roteiro com instruções de criação e de revisão, e versões publicadas imutáveis.
- DOCX com `{{campo}}` como base visual. A IA devolve texto por campo e o código aplica no arquivo.
- Duas passagens da IA: criação e revisão, com saída estruturada e validada.
- Fonte por campo, pendências explícitas e `[A conferir: ...]` em vermelho quando falta prova.
- Conferência humana obrigatória antes da conclusão.

## Fluxo

1. **Início.** No processo, a pessoa escolhe **Nova peça** e o roteiro, que já vem selecionado quando só um atende ao tipo de ação. Pode escrever uma orientação para o caso.
2. **Provas.** O backend reúne o cadastro, o processo e os documentos da pasta do cliente. Documentos ainda sem leitura são lidos neste momento. Os que não puderem ser lidos, como arquivos acima de 10 MB, viram pendência.
3. **Modelo.** A IA escolhe entre os modelos do roteiro pela orientação de uso e pelas provas. Se as provas não permitem decidir, a geração para e pergunta à pessoa.
4. **Campos do sistema.** O código preenche o que já é conhecido: nome da parte, responsável pelo processo e valor da causa por extenso.
5. **Criação.** A IA preenche os demais campos, cada um com documento e página.
6. **Validação.** O código confere campos obrigatórios, existência das fontes citadas, formato de datas e do NB.
7. **Revisão.** Outra chamada compara a minuta com as provas e propõe ajustes só em campos variáveis. O texto fixo do modelo não muda; uma correção necessária nele vira pendência.
8. **Conferência.** A pessoa vê o DOCX, as pendências e as fontes, e edita.
9. **Conclusão.** O DOCX vai para a pasta do processo como `{CPF/CNPJ} - Petição inicial.docx`. A atividade "Elaborar petição inicial" continua sendo concluída em Andamento.

A correção segue o mesmo caminho a partir do rascunho atual ou de um DOCX enviado.

## Interface

- **Processos:** ação **Peças** na linha, com as peças daquele processo e **Nova peça**.
- **Página Peças:** tabela de todas as peças, com cliente, processo, roteiro, responsável, situação e Atualizado em.
- **Conferência:** documento ao centro; pendências e fontes ao lado.
- **Roteiros:** instruções e modelos DOCX, com rascunho e publicação.

Todas usam `WorkspacePage`, `DataTable`, `Modal` e o toaster globais, com as partes específicas na pasta da rota.

## Encaixe no código

| Parte | Local previsto |
| --- | --- |
| Leitura e preenchimento do DOCX, sem IA | `edict-backend/src/petitions/docx.ts` |
| Reunião das provas | `edict-backend/src/petitions/evidence.ts` |
| Escolha, criação e revisão | `edict-backend/src/petitions/generation.ts` |
| Fila própria, para não disputar vaga com o chat | `edict-petitions` em `jobs.ts` |
| Modelos por fluxo | `petitionWriting` e `petitionReview` em `FLOW_MODELS` |
| Telas | `edict-desktop-app/src/components/petitions` |

O backend já tem `jszip` para abrir o DOCX. Falta uma biblioteca para alterar o XML; `saxes`, usada hoje, apenas lê. Nos sete modelos tratados, todo `{{campo}}` está inteiro em um único trecho de formatação, o que simplifica o preenchimento. Modelos editados no Word podem quebrar um campo em vários trechos, então o envio do modelo precisa conferir isso.

Roteiros são separados dos treinamentos da Sophia. Treinamento é texto consultado por assunto; roteiro tem versão imutável, dois conjuntos de instruções e arquivos DOCX. A Sophia poderá iniciar uma peça e informar sua situação pelo mesmo backend, em etapa posterior.

## Dados pessoais

- A [pseudonimização](27-pseudonimizacao.md) troca CPF, RG, telefone e outros números antes do envio ao modelo. Nome, CID e conteúdo de laudos seguem em texto, porque a peça depende deles.
- Os DOCX de `docs/archives/petition/loas-originais` contêm dados de casos reais e ficam fora do Git. Os modelos usados pelo produto são os tratados, sem CPF nem NB.

## Etapas

1. **Estrutura:** revisar este desenho, gerar e aplicar os SQLs de `petitions`.
2. **Motor DOCX:** ler campos, preencher, remover seção vazia e renumerar, com testes nos sete modelos LOAS.
3. **Roteiros:** tela, publicação e carga do roteiro LOAS.
4. **Geração:** provas, escolha do modelo, criação, validação e revisão.
5. **Conferência:** primeiro com baixar e reenviar o DOCX; depois com o [ONLYOFFICE](22-editor-de-documentos.md).
6. **Correção** de peça existente e início pela Sophia.

## Decisões pendentes

1. **Início da peça.** Recomendação: sempre por uma pessoa. A alternativa é gerar sozinha quando o processo chegar a "Elaborar petição inicial".
2. **Rascunhos após a conclusão.** Recomendação: guardar todos, para comparar o texto da IA com o final e melhorar o roteiro. A alternativa é apagar os intermediários.
3. **Agências do INSS e jurisdições.** Recomendação: trazer os cadastros do RMdata, ligados a `geo` pelo código IBGE. Sem eles, o endereçamento sai sempre para conferência.
