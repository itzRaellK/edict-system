# Agentes do Edict

Decisão do usuário em 20/12/2026: todos são tratados como agentes, com a mesma estrutura base, e a Sophia é a coordenadora. Um agente é o sistema interno que construímos: recebe o pedido da Sophia, usa a função, a tabela ou a pesquisa certa e devolve as informações. Quem junta tudo e responde é a Sophia. Um agente só usa IA própria quando o trabalho dele depende disso, como enxergar a página de um documento ou escrever uma peça. Não acrescentar IA a um agente sem decisão do usuário. A ficha oficial de cada um fica em `edict-backend/src/agents/catalog.ts` e é copiada para o [schema `agents`](../database/supabase/agents/readme.md).

## Agentes

| Agente | O que faz | Quem aciona |
| --- | --- | --- |
| **Sophia** (`sophia`) | Entende o pedido, escolhe os agentes e conversa com a pessoa | A pessoa |
| **Agente de Conhecimento Organizacional** (`organizational_knowledge`) | Conhece pessoas, equipes, setores, unidades e lideranças do escritório | Sophia |
| **Agente de Registros do Sistema** (`record_management`) | Prepara cadastros e alterações para confirmação | Sophia |
| **Agente de Tarefas Treinadas** (`trained_task`) | Faz análises seguindo os treinamentos | Sophia |
| **Agente de Qualidade Documental** (`document_quality`) | Examina a legibilidade de um documento | Sophia |
| **Agente de Preparo de Documentos** (`document_prepare`) | Separa, junta, gira, nomeia e guarda documentos | Sophia |
| **Agente de Leitura de Documentos** (`document_reading`) | Identifica o documento, o titular e os fatos por página | Anexo no chat, Sophia, Preparo e página Peças |
| **Agente Administrador de Contexto** (`context_manager`) | Reúne e organiza tudo sobre um cliente ou lead | Sophia |
| **Agente Inspetor de Auditoria** (`audit_inspector`) | Busca o que aconteceu e o que deu errado | Sophia |
| **Agente de Criação de Peças** (`pleading_creation`) | Escreve a peça | Página Peças |
| **Agente de Correção de Peças** (`pleading_correction`) | Revisa a peça | Página Peças |
| **Agente de Resumo de Conversa** (`conversation_briefing`) | Prepara os pontos para quem atende | Página Conversas |

## Estrutura base

| Parte | Arquivo | Conteúdo |
| --- | --- | --- |
| Ficha | `agents/definition.ts` e `agents/catalog.ts` | Nome, área, objetivo, quando usar, limites, entrega, quem aciona, modelos, conhecimento e ferramentas |
| Agente que raciocina | `createAgent` em `agents/agent.ts` | Recebe o objetivo, escolhe ferramentas, junta evidências, aplica a memória do escritório e devolve a conclusão com fontes |
| Agente de fluxo | `createFlowAgent` em `agents/agent.ts` | Mesma ficha e mesmo contrato, para o sistema interno que busca e devolve dados e para trabalhos com etapas fixas, como tratar um lote |
| Fora da conversa | `runAgent` e `agentIdentity` | O trabalho aparece no rastro com o nome do agente, e o prompt parte da ficha |

O nome, o objetivo e os limites enviados ao modelo vêm da ficha. Para criar um agente: escreva a ficha, use uma das bases e liste as ferramentas. O teste `tests/agents.test.mjs` recusa ficha incompleta e ferramenta fora da ficha.

O Administrador de Contexto e o Inspetor de Auditoria não usam IA: buscam os dados (`person_context` e `audit_query`) e os entregam à Sophia. Em 20/12/2026 eles chegaram a receber um modelo próprio, que aumentou a espera, e o usuário pediu para desfazer.

| IA própria | Agentes |
| --- | --- |
| Não | Administrador de Contexto e Inspetor de Auditoria |
| Sim, dentro do LangGraph, como já era | Conhecimento Organizacional, Registros do Sistema e Tarefas Treinadas |
| Sim, para ver e entender documentos | Leitura, Qualidade e Preparo de Documentos |
| Sim, para escrever | Criação e Correção de Peças e Resumo de Conversa |

## Memória e treinamentos

- A memória pessoal fica só com a Sophia.
- Conhecimento Organizacional, Registros do Sistema e Tarefas Treinadas recebem a memória do escritório e podem pesquisar memórias do escritório e treinamentos.
- Criação e Correção de Peças recebem a memória do escritório e os treinamentos. Resumo de Conversa recebe a memória do escritório.
- Esse conteúdo orienta o trabalho. Não serve de prova e não autoriza ações.

## O que falta

- Leitura, Qualidade e Preparo de Documentos ainda não leem a memória do escritório nem as instruções.
- Revisão de 22/12/2026, em desenho: os agentes passam a ler a memória do escritório e as **instruções** (com arquivos e fichas de contexto), não os treinamentos, que ficam para capacitar colaboradores. Ver [memórias e treinamentos](20-memorias-e-treinamentos.md#revisão-de-22122026-quatro-tipos-com-arquivos-de-referência). Decisão do usuário em 22/12/2026: o Agente de Tarefas Treinadas sai, e o que ele fazia vira uma capacidade comum. Qualquer agente consulta as instruções (fichas e texto integral) pelas mesmas ferramentas e aplica o que for pertinente ao próprio trabalho. Por exemplo, a Correção de Peças confere a minuta pelo padrão do escritório, e a Qualidade Documental, pelos critérios de leitura.
- A Sophia aciona Criação e Correção de Peças desde 22/12/2026: o pedido vira um cartão do Agente de Registros do Sistema (`prepare_pleading_change`) e, confirmado, vai para a fila; `pleading_status` acompanha. Ver [peças pela Sophia](../plans/pecas-pela-sophia.md). Ainda não aciona o Resumo de Conversa.
