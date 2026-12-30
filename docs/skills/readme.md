# Skills e procedimentos reutilizáveis

Uma skill é um conjunto reutilizável de orientações e recursos para uma tarefa, como preparar um relatório ou conferir dados de um cadastro. No produto proposto, pode combinar instruções, exemplos, modelos de documento e referências oficiais.

## Organização no repositório

As skills mantidas neste repositório ficam em `docs/skills/<nome>/SKILL.md`. Recursos de cada skill, como `agents`, `scripts` e referências, acompanham sua pasta. A regra inclui skills de desenvolvimento e os procedimentos previstos para os colaboradores.

| Skill | Finalidade |
| --- | --- |
| [edict-database-mirrors](edict-database-mirrors/SKILL.md) | Planejar e conferir bancos do Edict e manter seus SQLs de criação organizados |

## Divisão das responsabilidades

| Componente | Papel |
| --- | --- |
| Skill | Explicar como executar uma tarefa do domínio |
| Ferramenta | Consultar ou alterar um recurso de forma estruturada |
| MCP | Padronizar a conexão com ferramentas e recursos |
| Harness | Coordenar contexto e execução |
| Modelo | Interpretar a solicitação e produzir respostas ou chamadas |
| Serviço de autorização | Determinar quais recursos e operações são permitidos |

Essas são as convenções propostas para o projeto. Precisaremos verificar os formatos suportados pelo runtime escolhido. Uma skill pode orientar o uso de ferramentas, mas não pode ampliar as permissões do colaborador.

## Conteúdo proposto para cada procedimento

- Objetivo, condições de uso e resultado esperado.
- Setor e unidades em que se aplica.
- Dados necessários e perguntas que o assistente deve fazer quando faltarem informações.
- Etapas, ferramentas permitidas e situações que exigem revisão humana.
- Exemplos aprovados e referências às fontes oficiais.
- Responsável, versão, vigência e data de revisão.

## Publicação e atualização

Uma sugestão nasce como rascunho, passa pelo responsável do processo e recebe uma versão antes de ser publicada. Correções devem atualizar a fonte e os índices afetados, preservando histórico suficiente para entender qual orientação foi usada.

Começar com poucas skills ligadas ao piloto. A divisão por setor deve refletir diferenças reais de procedimento, evitando duplicar regras que valem para toda a empresa.

## Procedimentos ligados à esteira

O usuário descreveu possibilidades de auxílio e treinamento dos colaboradores em atendimento, conferência documental, análise, requerimentos, reanálise, controladoria e financeiro. Esses procedimentos podem ser organizados por etapa e tipo de demanda, reutilizando o conhecimento comum e as diferenças de cada ramo.

A [base jurídica](../reference/knowledge/readme.md) preserva as fontes externas e suas versões. Uma skill pode orientar como consultar e usar esse material em uma tarefa, sem copiar uma orientação desatualizada para vários setores. Ver [esteira completa](../reference/flows/readme.md) para os escopos operacionais já informados.

## Catálogo no runtime — direção de 03/12/2026

A coordenação deverá conhecer descrições curtas e carregar procedimentos/contratos sob demanda para cada especialista ou etapa. Ferramentas comuns serão reutilizáveis também em execuções fora do chat; o runtime continua responsável por autorização e efeitos. Ver [runtime, catálogo e feedback](../application/16-runtime-catalogo-e-feedback.md). Os arquivos deste diretório ainda não são carregados automaticamente pelo runtime atual.
