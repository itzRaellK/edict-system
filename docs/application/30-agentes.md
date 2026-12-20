# Agentes do Edict

Decisão do usuário em 20/12/2026: todos são tratados como agentes, com a mesma estrutura base, e a Sophia é a coordenadora. Cada agente recebe informações, analisa e devolve o resultado. A ficha oficial de cada um fica em `edict-backend/src/agents/catalog.ts` e é copiada para o [schema `agents`](../database/supabase/agents/readme.md).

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
| **Agente Administrador de Contexto** (`context_manager`) | Reúne e interpreta tudo sobre um cliente ou lead | Sophia |
| **Agente Inspetor de Auditoria** (`audit_inspector`) | Investiga o que aconteceu e o que deu errado | Sophia |
| **Agente de Criação de Peças** (`pleading_creation`) | Escreve a peça | Página Peças |
| **Agente de Correção de Peças** (`pleading_correction`) | Revisa a peça | Página Peças |
| **Agente de Resumo de Conversa** (`conversation_briefing`) | Prepara os pontos para quem atende | Página Conversas |

## Estrutura base

| Parte | Arquivo | Conteúdo |
| --- | --- | --- |
| Ficha | `agents/definition.ts` e `agents/catalog.ts` | Nome, área, objetivo, quando usar, limites, entrega, quem aciona, modelos, conhecimento e ferramentas |
| Agente que raciocina | `createAgent` em `agents/agent.ts` | Recebe o objetivo, escolhe ferramentas, junta evidências, aplica a memória do escritório e devolve a conclusão com fontes |
| Agente de fluxo | `createFlowAgent` em `agents/agent.ts` | Mesma ficha e mesmo contrato, para trabalhos com etapas fixas, como tratar um lote |
| Fora da conversa | `runAgent` e `agentIdentity` | O trabalho aparece no rastro com o nome do agente, e o prompt parte da ficha |

O nome, o objetivo e os limites enviados ao modelo vêm da ficha. Para criar um agente: escreva a ficha, use uma das bases e liste as ferramentas. O teste `tests/agents.test.mjs` recusa ficha incompleta e ferramenta fora da ficha.

O Administrador de Contexto e o Inspetor de Auditoria deixaram de ser só consulta. As consultas prontas viraram ferramentas deles (`person_context` e `audit_query`), e os números continuam saindo do banco. O Administrador devolve a análise junto com os dados exatos. Com homônimos, devolve as opções sem chamar o modelo.

## Memória e treinamentos

- A memória pessoal fica só com a Sophia.
- Os agentes de raciocínio recebem a memória do escritório e podem pesquisar memórias do escritório e treinamentos.
- Criação e Correção de Peças recebem a memória do escritório e os treinamentos. Resumo de Conversa recebe a memória do escritório.
- Esse conteúdo orienta o trabalho. Não serve de prova e não autoriza ações.

## O que falta

- Leitura, Qualidade e Preparo de Documentos ainda não leem a memória do escritório nem os treinamentos.
- Leitura, Qualidade, Preparo, Criação, Correção e Resumo usam inteligência dentro de etapas fixas e ainda não escolhem as próprias ferramentas.
- A Sophia ainda não aciona Criação e Correção de Peças nem Resumo de Conversa.
