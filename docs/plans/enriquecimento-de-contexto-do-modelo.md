# Enriquecimento de contexto do modelo

> **20/12/2026:** as skills da Sophia foram removidas por decisão do usuário. Onde este plano cita skills, vale só a parte de memórias e treinamentos. Uma tabela de prompts e documentos para enriquecer agentes ainda será definida.

**Estado** · Direção aprovada em 08/12/2026. O piloto abaixo usa o chat escrito e o catálogo publicado. A adoção por outros subagentes continua proposta.

O backend vai selecionar trechos de memórias, treinamentos e skills pertinentes a cada execução e disponibilizá-los à Sophia ou ao subagente responsável. A mesma estrutura atende diferentes capacidades. Cada etapa define quais fontes fazem sentido e quais orientações precisam estar disponíveis antes de chamar o modelo.

## Base atual

| Recurso existente | Papel no piloto |
| --- | --- |
| Chat da Sophia e abas de Memórias, Treinamentos e Skills | Entrada do pedido, cadastro das orientações de teste e apresentação da resposta. A Sophia já recebe prévias das memórias confirmadas. |
| `trained_task` | Executa análises delegadas no chat e já sabe buscar e ler orientações publicadas. É o primeiro consumidor da seleção compartilhada. |
| Agente de Conhecimento Organizacional | Já recebe o catálogo comum. Serve como exemplo de uma futura adoção com escopo próprio e consultas profissionais. |
| `document_quality` e `document_prepare` | Usam contratos próprios de inspeção e tratamento. Servem para verificar que os fluxos objetivos mantêm seu comportamento durante o piloto. |

O piloto parte do chat e dos catálogos existentes. Atendimento presencial, com fila, responsáveis e histórico operacional, está documentado como proposta de outro módulo. [Início e catálogos](../../edict-desktop-app/src/components/sophia/SophiaMemories.tsx) · [Catálogo comum](../../edict-backend/src/agents/capabilities.ts) · [Contrato de subagentes](../application/21-contrato-de-subagentes.md) · [Proposta de atendimento](../flows/atendimento-e-qualidade.md)

## O que entra no contexto

| Fonte | Uso no modelo | Condição de leitura |
| --- | --- | --- |
| Memória pessoal | Preferências do solicitante, como formato ou nível de detalhe | Ativa e confirmada, com dono igual ao solicitante autenticado |
| Memória do escritório | Fatos ou orientações operacionais aplicáveis à tarefa | Ativa, confirmada e pertinente ao assunto ou à etapa |
| Treinamento | Procedimento do escritório, com etapas, condições e dúvidas registradas | Ativo e publicado |
| Skill | Instruções reutilizáveis que explicam quando e como aplicar uma orientação | Ativa e publicada |

Treinamentos e skills continuam registros independentes. A seleção usa os registros na origem e carrega somente o recorte útil para a execução. Sugestões e rascunhos ficam no fluxo de confirmação. [Memórias](../application/18-memorias-pessoais-e-do-escritorio.md) · [Treinamentos e skills](../application/20-memorias-e-treinamentos.md)

## Como selecionar e entregar

```mermaid
flowchart LR
    A["Pedido e identidade resolvidos pelo backend"] --> B["Capacidade e etapa da execução"]
    B --> C["Orientações vinculadas à etapa"]
    B --> D["Busca pelo assunto do pedido"]
    C --> E["Validar acesso, versões e orçamento"]
    D --> E
    E --> F["Contexto da chamada ao modelo"]
    F --> G["Validar resposta e referências"]
```

1. **Resolver o escopo da chamada.** O backend usa a identidade autenticada, o objetivo atual e a capacidade executada. Quando o fluxo tiver etapas próprias, o executor também informa a etapa. O `trained_task` pode receber o contexto como capacidade do chat, sem uma etapa de negócio adicional. A Sophia usa o assunto do turno antes de delegar. Cada subagente monta o contexto para o objetivo que recebeu. [Escopo de execução](../../edict-backend/src/agents/execution-contract.ts)
2. **Carregar orientações vinculadas.** A configuração da capacidade ou da etapa poderá apontar para os registros necessários. A publicação torna o material elegível, e o vínculo define onde deve entrar automaticamente. No piloto, a referência é da execução atual. A Sophia encaminha o título e o tipo da orientação que o usuário indicou.
3. **Buscar material complementar.** Reaproveitar a pesquisa por nome, termos e conteúdo dos catálogos. Usar o objetivo atual para buscar por assunto, descartar resultados fora da etapa ou do alcance do solicitante e eliminar duplicatas entre vínculos e busca. A descoberta usa os leitores existentes. [Leitores de treinamento e skills](../../edict-backend/src/trainings.ts)
4. **Montar o contexto.** Entregar uma seção estruturada com tipo, ID, título quando disponível, alcance, trecho, referência à revisão, posição no texto e motivo da inclusão. No piloto, o `updated_at` da origem pode identificar a revisão lida. Esse identificador permite conferir a versão usada na execução, dentro das garantias de histórico de cada catálogo.
5. **Validar o uso.** Registrar, no escopo do pedido, as fontes entregues para que a resposta possa citar apenas referências autorizadas. Manter as ferramentas de leitura sob demanda para consultar trechos posteriores dentro dos limites da etapa.

O módulo fica no backend, junto ao catálogo comum e aos contratos de execução. A Sophia e os subagentes chamam a mesma composição. O catálogo continua responsável por encontrar e ler os registros. O executor continua responsável pelas ferramentas, validações, autorizações e efeitos de cada operação. Chamadas internas de OCR, classificação ou formatação recebem os dados definidos pelo fluxo que as executa. [Composição atual do runtime](../../edict-backend/src/agents/runtime.ts) · [Contrato de subagentes](../application/21-contrato-de-subagentes.md)

## Regras de aplicação

- **Prioridade.** Validações e limites definidos em código controlam a execução. Orientações vinculadas e vigentes guiam o procedimento da etapa. Conhecimento encontrado por busca complementa essas orientações. Preferências pessoais ajustam a forma de trabalhar ou responder dentro do escopo permitido.
- **Conflitos.** Quando duas orientações aplicáveis exigirem ações incompatíveis, pedir esclarecimento antes de executar a ação afetada. Preservar os IDs das fontes envolvidas. Material facultativo pode ser descartado se a etapa tiver uma orientação vinculada que já resolva o caso.
- **Orçamento.** Definir um limite por etapa e reservar espaço para o objetivo, o contexto da conversa e os resultados de ferramentas. Priorizar os trechos vinculados. Carregar partes adicionais sob demanda. Se faltar um trecho necessário para cumprir uma orientação obrigatória, sinalizar a pendência para que o fluxo decida como prosseguir.
- **Isolamento.** Manter o contexto em memória dentro do pedido e da etapa. Revalidar acesso e disponibilidade da fonte na leitura e antes de reutilizá-la em outra execução. Uma correção de formato pode reaproveitar as fontes e os resultados válidos do próprio pedido. Uma revisão, inativação ou perda de acesso afeta as próximas leituras. [Pedidos em paralelo](../application/24-pedidos-em-paralelo.md)
- **Rastreabilidade.** Medir consultas, latência, tamanho do contexto e tipos de fonte selecionados. Referências individuais ficam no resultado autorizado da execução. Logs operacionais registram apenas metadados. O texto selecionado e o prompt montado ficam no escopo da chamada ao modelo.

## Primeiro piloto

Usar o **chat escrito da Sophia para revisar uma minuta de comunicado interno fictício**. O colaborador anexa a minuta e pede a revisão conforme o procedimento publicado. A Sophia delega a análise ao `trained_task`, que recebe o contexto dos anexos e usa `document_read` com o ID do documento e a posição de leitura. [Minuta em PDF](../archives/minuta-ficticia-comunicado-interno.pdf) · [Runtime e delegação](../../edict-backend/src/agents/runtime.ts) · [Contrato de leitura](../../edict-backend/src/document-processing/archive.ts)

- **Treinamento publicado.** Descreve como revisar um comunicado de mudança interna.
- **Skill vinculada no cenário.** Pede para conferir o que muda, a data de início, o responsável e o canal de dúvidas.
- **Memória do escritório.** Informa o canal interno adotado no cenário fictício. Uma preferência pessoal pode pedir uma resposta em lista curta.

A minuta de teste omite a data de início. O resultado esperado aponta essa lacuna, indica os itens presentes e distingue o canal citado pela orientação interna do que está efetivamente escrito no anexo. A resposta volta ao chat como análise, com as fontes utilizadas. A comparação usa o comportamento atual do `trained_task`, que busca o material por ferramentas, e a variante com uma orientação já disponível na primeira chamada. [Teste atual de leitura de skill publicada](../../edict-backend/tests/trainings.test.mjs)

### Acionamento do piloto

No chat escrito, anexe a minuta e peça que a Sophia revise o texto usando uma skill ou um treinamento pelo nome publicado, como “Revise a minuta usando a skill Revisão de comunicados”. O backend confirma que o título aparece na mensagem do usuário, procura uma única correspondência, confere a publicação durante a leitura e entrega até 4 mil caracteres ao `trained_task` antes da primeira chamada. A indicação de continuidade permite consultar o restante. Se o título estiver ambíguo ou indisponível, o subagente continua com as ferramentas de busca existentes. A análise consulta o documento antes de afirmar o que ele contém e pode citar tanto o anexo quanto a orientação aplicada. [Seleção da orientação](../../edict-backend/src/agents/knowledge-context.ts) · [Teste de regressão](../../edict-backend/tests/knowledge-context.test.mjs)

Validação de 08/12/2026 com o provedor real, o PDF fictício e um catálogo simulado. O subagente recebeu a skill na primeira chamada, leu o PDF pela ferramenta `document_read` e identificou a data de início ausente. A resposta registrou o anexo e a skill como fontes. O teste de regressão usa o leitor de documentos real e verifica que o contrato rejeita um ID isolado e aceita o objeto com ID e offset. No desktop, escolha o título de uma orientação publicada no catálogo da aplicação.

## Ordem de implementação

| Etapa | Entrega | Critério de conclusão |
| --- | --- | --- |
| 1. Contrato e exemplos | Definir entradas, formatos de fonte, critérios de inclusão, orçamento por etapa e comportamento para material obrigatório ausente. Preparar casos sintéticos. | Cada caso identifica quais fontes entram, quais ficam de fora e o comportamento esperado. |
| 2. Seleção no backend | Reutilizar os leitores, configurar o vínculo do piloto e montar o bloco de contexto com referências e revisões. | A seleção respeita dono, vigência, relevância e orçamento. O resultado é verificável com um provedor de teste. |
| 3. Piloto no chat com `trained_task` | Usar a seleção na revisão da minuta e manter as consultas adicionais do subagente. Entregar à Sophia os achados e as referências usados. | O subagente aplica a skill vinculada, identifica a data ausente e distingue o texto da minuta das orientações do escritório. |
| 4. Adoção na Sophia e em outras etapas | Ligar o mesmo módulo ao coordenador, preservando a seleção de memórias vigente durante a transição. Habilitar outras etapas conforme os critérios de cada fluxo. | Chat e voz usam a mesma política de seleção. Uma capacidade sem vínculo segue com seu contexto corrente. |

## Validação antes de ampliar

- Exercitar dois usuários simultâneos, pedidos paralelos na mesma conversa e a propagação de fontes entre Sophia e subagente. Uma memória pessoal deve aparecer apenas no pedido do seu dono.
- Validar material publicado, rascunho, inativação, revisão durante um pedido, conteúdo irrelevante e referências que excedem o orçamento.
- Enviar um registro de teste que peça uma ferramenta fora do contrato ou tente trocar a identidade do solicitante. O executor deve manter as operações limitadas às capacidades autorizadas da etapa.
- Reproduzir falha de busca, falta de material obrigatório e conflito entre orientações. Uma conversa independente continua disponível enquanto a etapa afetada informa sua pendência.
- Comparar o piloto com o fluxo atual em qualidade da resposta, fontes usadas, tempo e volume de contexto. Reexecutar os cenários documentais de rotação, conversão e preservação de assinatura.

O primeiro recorte usa os catálogos e a publicação existentes. A gestão dos vínculos na interface e a persistência de vínculos configuráveis ficam para uma decisão após o piloto.
