<div align="center">
  <img src="docs/reference/assets/edict-mark.svg" width="72" height="72" alt="Símbolo do Edict" />
  <h1>Edict</h1>
  <p><strong>Um ambiente de trabalho para escritórios de advocacia, coordenado por uma assistente de IA.</strong></p>
  <p>Clientes, processos, documentos, peças e atendimento num só lugar, com a Sophia e seus agentes trabalhando sobre o contexto real de cada caso.</p>
  <p>
    <img alt="Status: em desenvolvimento" src="https://img.shields.io/badge/status-em_desenvolvimento-C6AF84?style=flat-square&amp;labelColor=242628" />
    <img alt="Desktop: Electron e React" src="https://img.shields.io/badge/desktop-Electron_%2B_React-929FAD?style=flat-square&amp;labelColor=242628" />
    <img alt="Backend: Node, Fastify e LangGraph" src="https://img.shields.io/badge/backend-Fastify_%2B_LangGraph-A9BCC8?style=flat-square&amp;labelColor=242628" />
    <img alt="Banco: Supabase" src="https://img.shields.io/badge/banco-Supabase-A9BCC8?style=flat-square&amp;labelColor=242628" />
  </p>
  <p>
    <a href="#a-sophia">A Sophia</a> &nbsp;·&nbsp;
    <a href="#o-que-o-edict-faz">O que faz</a> &nbsp;·&nbsp;
    <a href="#arquitetura">Arquitetura</a> &nbsp;·&nbsp;
    <a href="#integrações">Integrações</a> &nbsp;·&nbsp;
    <a href="docs/readme.md">Documentação</a>
  </p>
</div>

<br />

<div align="center">
  <img src="docs/reference/assets/readme/sophia.gif" width="880" alt="A Sophia recebe uma pergunta sobre os processos de uma cliente, a esfera reage enquanto ela consulta os registros e a resposta aparece com fase, etapa e data da perícia" />
  <p><sub>Pergunta em linguagem natural, consulta aos registros e resposta com a situação de cada processo. Todos os dados das imagens são fictícios.</sub></p>
</div>

> [!NOTE]
> **Em desenvolvimento.** O Edict está em construção ativa, e várias partes mudam toda semana. Algumas decisões são deliberadamente provisórias nesta fase: por exemplo, ainda não há permissões por papel, e todo usuário ativo acessa todas as páginas. Este repositório é público para consulta; veja a [licença](LICENSE).

## A Sophia

A Sophia é a assistente do escritório. Ela conversa por texto ou por voz, entende o pedido e coordena agentes especializados que buscam, leem ou executam. Quem pensa e responde é ela; os agentes devolvem fatos com as fontes.

- **Contexto antes de responder.** Para falar de um cliente, ela pede ao Administrador de Contexto um retrato montado por código: cadastro, demandas, documentos lidos, processos com fase e etapa, e pendências.
- **Escrita só com confirmação.** Criar, alterar ou excluir registros passa por uma proposta em cartão, com alvo inequívoco e resultado por item, em lotes de até 50. Nada é gravado sem o "confirmo".
- **Números vêm do banco.** Contagens e listas saem de consultas, nunca de estimativa do modelo.
- **Dados pessoais não saem crus.** CPF, CNPJ, RG, telefone, e-mail e CEP viram marcadores antes de qualquer texto ir ao provedor e voltam só na resposta.
- **Memória com dono.** Memórias pessoais pertencem à pessoa; as do escritório valem para todos. Propostas do modelo ficam pendentes até alguém confirmar.

<table>
  <tr>
    <th align="left">Agente</th>
    <th align="left">O que faz para a Sophia</th>
  </tr>
  <tr><td>Administrador de Contexto</td><td>Retrato completo de uma pessoa (lead ou cliente), em camadas, sem IA própria.</td></tr>
  <tr><td>Registros do Sistema</td><td>Prepara criações, edições e exclusões em clientes, leads, processos e peças, sempre como proposta.</td></tr>
  <tr><td>Leitura de Documentos</td><td>Lê PDFs, imagens, Word e planilhas da pasta do cliente, com a página de cada fato.</td></tr>
  <tr><td>Qualidade e Preparo de Documentos</td><td>Separa, gira, junta frente e verso, identifica tipo e titular e guarda cada documento na pasta certa.</td></tr>
  <tr><td>Criação e Correção de Peças</td><td>Redige e revisa petições sobre o DOCX do escritório, a partir das provas do caso.</td></tr>
  <tr><td>Inspetor de Auditoria</td><td>Responde "o que aconteceu?" lendo a trilha de auditoria e as falhas, sem IA própria.</td></tr>
  <tr><td>Conhecimento Organizacional, Resumo de Conversa</td><td>Quem é quem no escritório; memória de longo prazo das conversas.</td></tr>
</table>

<div align="center">
  <img src="docs/reference/assets/readme/inicio-sophia.png" width="880" alt="Tela inicial com a conversa da Sophia, a sidebar de ícones à esquerda e o compositor na base" />
</div>

## O que o Edict faz

<table>
  <tr>
    <td width="50%" valign="top">
      <h3>Clientes e processos</h3>
      <p>Leads do comercial externo e online, conversão em cliente, pasta de documentos por cliente e processos com fase e etapa. Cada tela tem filtros, busca e paginação por cursor.</p>
    </td>
    <td width="50%" valign="top">
      <h3>Documentos</h3>
      <p>Envio de até 2 GB por arquivo, visualizador próprio para PDF, imagem, áudio e vídeo, e um pipeline que lê cada documento uma vez e compartilha o resultado com todos os agentes.</p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Peças</h3>
      <p>A IA devolve blocos de texto e o código aplica os estilos do modelo Word do escritório. Jurisdição, agência do INSS e temas citáveis vêm de cadastros, não do modelo. Edição no ONLYOFFICE, com presença de quem está editando ou olhando.</p>
    </td>
    <td valign="top">
      <h3>Conversas</h3>
      <p>Atendimento por WhatsApp em filas (Atendimento, Financeiro, RH, Comercial), com o contato identificado pelo telefone no cadastro.</p>
    </td>
  </tr>
  <tr>
    <td valign="top">
      <h3>Voz</h3>
      <p>"Ei, Sophia" ativa a conversa com reconhecimento local. A transcrição e a fala são da ElevenLabs, e a Sophia por voz tem as mesmas capacidades do chat.</p>
    </td>
    <td valign="top">
      <h3>Auditoria e custos</h3>
      <p>Toda movimentação vira evento imutável, falhas são agrupadas por origem e cada chamada de modelo registra tokens e custo por funcionalidade.</p>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%"><img src="docs/reference/assets/readme/processos.png" alt="Tabela de processos com cliente, número, tipo de ação, responsável, fase e etapa" /></td>
    <td width="50%"><img src="docs/reference/assets/readme/conversas.png" alt="Conversas por WhatsApp com a lista de contatos à esquerda e o histórico à direita" /></td>
  </tr>
  <tr>
    <td><img src="docs/reference/assets/readme/clientes.png" alt="Tabela de clientes com documento, bairro, cidade e origem" /></td>
    <td><img src="docs/reference/assets/readme/auditoria.png" alt="Auditoria com resumo do mês, gráfico de eventos por dia e tabela de movimentações" /></td>
  </tr>
</table>

<details>
  <summary><strong>Temas e identidade visual</strong></summary>
  <br />
  <p>Três temas (Dark Gray, Dark Blue e Light) com troca por um clique e transição de tinta, tokens semânticos, densidade que se ajusta à janela e respeito a movimento reduzido. A esfera neural reage aos estados reais da Sophia: ouvindo, lendo, consultando, respondendo.</p>
  <div align="center"><img src="docs/reference/assets/readme/themes.gif" width="880" alt="Troca entre os temas Dark Gray, Dark Blue e Light com transição de tinta" /></div>
  <br />
  <table>
    <tr>
      <td width="50%"><img src="docs/reference/assets/readme/login-dark-gray.png" alt="Login no tema Dark Gray com a esfera neural" /></td>
      <td width="50%"><img src="docs/reference/assets/readme/login-light.png" alt="Login no tema Light" /></td>
    </tr>
    <tr>
      <td colspan="2"><img src="docs/reference/assets/readme/processos-light.png" alt="Processos no tema Light" /></td>
    </tr>
  </table>
</details>

## Arquitetura

```mermaid
flowchart LR
  subgraph Desktop["Desktop · Electron"]
    UI["Interface React<br/>(sem chaves nem conexões privilegiadas)"]
    Main["Processo principal<br/>sessão, arquivos, voz local"]
    UI -- ponte restrita --> Main
  end

  subgraph Backend["Backend · Docker"]
    API["API Fastify"]
    Worker["Worker BullMQ"]
    Sophia["Sophia · LangGraph"]
    Agents["Agentes"]
    Router["ModelRouter<br/>pseudonimização e custo"]
    API --> Sophia --> Agents
    Sophia --> Router
    Agents --> Router
    API -. fila Redis .-> Worker
  end

  subgraph Data["Supabase"]
    PG[("Postgres<br/>RLS, audit, failures, traces")]
    Vault[("Vault<br/>credenciais")]
  end

  Main -- token da sessão --> API
  Main -- leitura e escrita direta com RLS --> PG
  API --> PG
  Worker --> PG
  Backend -. conexão privada .-> Vault
  Router --> Models["OpenAI · Anthropic<br/>modelo visual próprio (RunPod)"]
```

- **O modelo não decide autorização.** O acesso é do banco: RLS, grants por coluna e triggers validam cada escrita, e o backend confere o token da sessão a cada pedido.
- **Sem RPC para CRUD.** Telas gravam direto nas tabelas; validação, metadados e auditoria acontecem no Postgres. Funções existem só para fluxos, contagens, Vault e a Sophia.
- **Credenciais fora dos clientes.** Chaves ficam no Vault do Supabase e são lidas pelo backend por conexão privada; o desktop recebe só metadados.
- **Modelo sem trava de provedor.** Cada fluxo pede um nível (`fast`, `balanced`, `strong`) e uma configuração diz quem atende. Trocar de OpenAI para Anthropic é uma linha; o modelo visual próprio cai para o provedor em uso quando o pod não responde.
- **Observabilidade de ponta a ponta.** O `traceparent` liga a tela ao backend; erros de qualquer camada caem no mesmo schema de falhas, e cada pedido da Sophia guarda o rastro das chamadas de modelo, agentes e ferramentas por 30 dias.
- **Evals.** Um conjunto de casos com usuária e clientes fictícios mede a Sophia depois de cada mudança, com nota por código e comparação com a execução anterior.

## Integrações

| Serviço | Uso |
| :--- | :--- |
| **OpenAI** e **Anthropic** | Modelos da Sophia e dos agentes, por nível; embeddings na OpenAI. |
| **RunPod** (vLLM) | Modelo visual próprio para transcrever e inspecionar documentos, com ligar e desligar pela tela e controle de custo. |
| **ElevenLabs** | Transcrição em tempo real (Scribe) e voz da Sophia. |
| **Vosk** | Ativação por voz local, sem enviar áudio antes do "Ei, Sophia". |
| **Twilio** | WhatsApp das Conversas, com webhook de assinatura conferida no banco. |
| **Supabase** | Postgres, autenticação, RLS e Vault. |
| **Backblaze B2** | Arquivos de clientes, peças e materiais, com envio em partes até 2 GB. |
| **ONLYOFFICE** | Edição de peças em Word dentro do app. |
| **IBGE** e **ViaCEP** | Cidades oficiais e consulta de CEP sob demanda. |

## Stack

**Desktop:** Electron 45, React 19, TypeScript, Vite 8, Tailwind CSS 4, SQLite local por conta, Playwright.<br />
**Backend:** Node.js, TypeScript, Fastify 5, LangGraph, BullMQ e Redis, Docker Compose, `jose` para os tokens do Supabase.<br />
**Dados:** Supabase Postgres em schemas por assunto (`users`, `customers`, `matters`, `documents`, `pleadings`, `sophia`, `messaging`, `audit`, `failures`, `traces`, `ai`, entre outros), com espelhos SQL legíveis por schema.

## Organização

```text
edict-system/
├── edict-desktop-app/   Aplicação desktop (Electron) e testes
├── edict-backend/       API, worker, Sophia, agentes e evals
├── edict-web-app/       Reservado
├── edict-mobile-app/    Reservado
└── docs/                Produto, decisões, planos e espelhos dos bancos
```

## Documentação

| Assunto | Referência |
| :--- | :--- |
| Visão | [Produto e possibilidades](docs/application/00-visao-e-possibilidades.md) · [Decisões](docs/application/02-perguntas-e-decisoes.md) · [Histórico](docs/application/31-historico-de-decisoes.md) |
| Sophia e agentes | [Agentes](docs/application/30-agentes.md) · [Persona e contexto](docs/application/13-sophia-persona-e-contexto.md) · [Contrato de cadastros](docs/application/25-contrato-universal-de-cadastros.md) · [Pseudonimização](docs/application/27-pseudonimizacao.md) |
| Documentos e peças | [Documentos e acervo](docs/application/19-documentos-e-acervo.md) · [Peças](docs/application/29-pecas.md) · [Voz](docs/application/23-voz-da-sophia.md) |
| Dados | [Bancos e espelhos](docs/database/readme.md) · [Auditoria](docs/database/supabase/audit/readme.md) |
| Regras do repositório | [AGENTS.md](AGENTS.md) |

<br />

<div align="center">
  <sub>© 2026 Israel Kessler. Todos os direitos reservados.</sub>
</div>
