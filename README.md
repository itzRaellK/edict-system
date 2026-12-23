<div align="center">
  <img src="docs/assets/edict-mark.svg" width="72" height="72" alt="Símbolo do Edict" />
  <h1>Edict</h1>
  <p><strong>Um ambiente de trabalho para o escritório, com agentes de IA.</strong></p>
  <p>Conhecimento, documentos e rotinas conectados ao contexto de cada colaborador.</p>
  <p>
    <img alt="Status: desenvolvimento inicial" src="https://img.shields.io/badge/status-desenvolvimento_inicial-C6AF84?style=flat-square&amp;labelColor=242628" />
    <img alt="Plataforma atual: desktop" src="https://img.shields.io/badge/plataforma-desktop-929FAD?style=flat-square&amp;labelColor=242628" />
    <img alt="Stack: Electron e TypeScript" src="https://img.shields.io/badge/stack-Electron_%2B_TypeScript-A9BCC8?style=flat-square&amp;labelColor=242628" />
  </p>
  <p>
    <a href="#visão">Visão</a> &nbsp;·&nbsp;
    <a href="#checkpoint-atual">Checkpoint atual</a> &nbsp;·&nbsp;
    <a href="#arquitetura">Arquitetura</a> &nbsp;·&nbsp;
    <a href="docs/readme.md">Documentação</a>
  </p>
</div>

<br />

<div align="center">
  <img src="docs/assets/edict-login-dark-gray.png" width="1120" alt="Tela de acesso do Edict no tema Dark Gray, com esfera neural preta ao fundo e formulário de login" />
  <p><sub>Edict · Dark Gray · esfera neural e interface responsiva</sub></p>
</div>

## Visão

O Edict está sendo construído para reunir o trabalho de um escritório jurídico em um único ambiente: da captação e do atendimento à análise documental, acompanhamento, controladoria e financeiro. O agente deverá auxiliar cada etapa com o contexto, as fontes e as ferramentas que o colaborador estiver autorizado a usar.

Ramos de atuação, setores e unidades são conceitos distintos. A estrutura deve permitir ampliar os fluxos do escritório sem fixar toda a aplicação em previdenciário, consumidor ou trabalhista.

<table>
  <tr>
    <td width="33%" valign="top">
      <h3>Contexto contínuo</h3>
      <p>Cadastros, documentos e registros de atendimento contribuindo para a compreensão do cliente e de cada demanda.</p>
    </td>
    <td width="33%" valign="top">
      <h3>Agentes e ferramentas</h3>
      <p>Um harness comum para coordenar modelos, skills e integrações, com MCP onde houver benefício.</p>
    </td>
    <td width="33%" valign="top">
      <h3>Trabalho preservado</h3>
      <p>Ações dentro das permissões vigentes, com conferência de conflitos e preservação do trabalho em andamento.</p>
    </td>
  </tr>
</table>

## Checkpoint atual

A primeira entrega está concentrada no desktop. A interface e a base local já existem; os fluxos operacionais e as integrações do agente serão construídos progressivamente.

| Área            | Estado atual                                                                                                               |
| :-------------- | :------------------------------------------------------------------------------------------------------------------------- |
| Desktop         | Electron, React e TypeScript, com barra de janela própria.                                                                 |
| Acesso          | Supabase Auth e validação do próprio perfil; tokens permanecem no processo principal.                                      |
| Identidade      | Dark Gray como padrão, além de Dark Blue e Light, com troca direta por clique.                                             |
| Movimento e som | Esfera neural preta em repouso, com cor e movimento conforme os estados da Sophia. A troca de tema usa transição de tinta. |
| Início          | Saudação com o nome do perfil e navegação em abas abaixo da barra desktop.                                                 |
| Conteúdo local  | Infraestrutura SQLite por conta, sem painel provisório no Início.                                                          |
| Harness         | Contratos de provedor e ferramentas, validação de argumentos, autorização e limites de execução.                           |
| Bancos          | Espelhos estruturais por esquema e categoria; sem dados de usuários e sem migrations permanentes.                          |
| Geografia       | Base oficial do IBGE carregada: 27 UFs e 5.571 cidades, com identificação estável por código.                              |
| Web e mobile    | Diretórios reservados para etapas futuras.                                                                                 |

> **Em construção:** os adaptadores reais de OpenAI e Claude, o carregamento das permissões corporativas, as integrações MCP e as automações do escritório ainda não estão conectados. O harness atual não gera respostas de IA para os usuários.

<details>
  <summary><strong>Identidade visual e temas</strong></summary>
  <br />
  <p>Tokens semânticos centralizam cores, superfícies, tipografia, espaçamentos e transições. Os mesmos componentes atendem os três temas, e a preferência de movimento reduzido é respeitada.</p>
  <table>
    <tr>
      <th>Dark Gray</th>
      <th>Light</th>
    </tr>
    <tr>
      <td><img src="docs/assets/edict-login-dark-gray.png" alt="Edict em Dark Gray" width="550" /></td>
      <td><img src="docs/assets/edict-login-light.png" alt="Edict em Light" width="550" /></td>
    </tr>
  </table>
</details>

## Arquitetura

<table>
  <tr><th align="left">Camada</th><th align="left">Responsabilidade</th></tr>
  <tr><td><strong>Electron + TypeScript</strong></td><td>Interface desktop, recursos locais e ponte restrita entre a janela e o processo principal.</td></tr>
  <tr><td><strong>SQLite</strong></td><td>Conteúdo local por conta, começando pelos rascunhos do assistente.</td></tr>
  <tr><td><strong>Supabase</strong></td><td>Autenticação atual e base central prevista para cadastros, vínculos e permissões.</td></tr>
  <tr><td><strong>Backblaze B2</strong></td><td>Armazenamento previsto para arquivos; integração ainda pendente.</td></tr>
  <tr><td><strong>Harness</strong></td><td>Contrato comum para provedores, contexto e execução de ferramentas autorizadas.</td></tr>
</table>

O modelo não define a autorização. As regras devem ser aplicadas pelo serviço que executa cada operação. A estrutura inicial de [usuários e permissões](docs/database/supabase/users/readme.md) foi criada e conferida no Supabase; sua integração com as telas e regras operacionais continua em desenvolvimento. SQLite e Supabase têm responsabilidades distintas, sem replicação automática de registros.

## Organização do projeto

```text
next-system/
├── edict-desktop-app/   Aplicação desktop e testes
├── edict-web-app/       Espaço reservado para web
├── edict-mobile-app/    Espaço reservado para mobile
└── docs/              Produto, arquitetura, fluxos e bancos
```

<details>
  <summary><strong>Padrão dos espelhos estruturais</strong></summary>

```text
nome_do_schema/
├── 01_nome_do_schema_tables.sql
├── 02_nome_do_schema_views.sql
├── 03_nome_do_schema_functions.sql
├── 04_nome_do_schema_triggers.sql
├── 05_nome_do_schema_rls.sql
├── 06_nome_do_schema_grants.sql
└── 07_nome_do_schema_reference_data.sql
```

<p>A base existente cobre SQLite <code>main</code> e a extração anterior de Supabase <code>public</code>. O schema <code>users</code> foi recriado no Supabase e possui scripts de criação legíveis por categoria, conferidos e sem dados pessoais; permissões operacionais e integrações continuam em desenvolvimento.</p>
</details>

## Documentação

| Assunto               | Referência                                                                                                                          |
| :-------------------- | :---------------------------------------------------------------------------------------------------------------------------------- |
| Visão e decisões      | [Produto e possibilidades](docs/application/00-visao-e-possibilidades.md) · [Decisões](docs/application/02-perguntas-e-decisoes.md) |
| Esteira do escritório | [Fluxos de trabalho](docs/flows/readme.md)                                                                                          |
| Agentes               | [Harness](docs/harness/readme.md) · [Skills](docs/skills/readme.md) · [MCP](docs/mcp/readme.md)                                     |
| Dados                 | [Bancos e espelhos](docs/database/readme.md) · [Skill de bancos](docs/skills/edict-database-mirrors/SKILL.md)                       |
| Plataformas           | [Desktop, web e mobile](docs/platforms/readme.md)                                                                                   |
| Conhecimento          | [Base jurídica](docs/knowledge/readme.md)                                                                                           |

<br />

<div align="center">
  <sub>Desktop primeiro. Uma base comum para as próximas etapas do Edict.</sub>
</div>
