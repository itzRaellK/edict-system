# Visão e possibilidades do assistente do escritório

Registro inicial: 26/11/2026. Fase de descoberta.

Criar um ambiente de trabalho para ajudar colaboradores de diferentes setores e unidades a encontrar informações, esclarecer dúvidas e realizar o trabalho com mais agilidade. O produto terá desktop, web e mobile sobre uma base unificada, com desktop como primeira plataforma a desenvolver. A experiência deve reunir conhecimento e acesso às ferramentas relevantes para cada pessoa.

O produto deve apoiar o ecossistema de prospecção, atendimento, análise, reanálise, monitoramento, finalização e recebimento, com cada setor responsável por sua parte. O usuário deseja agentes especializados nas etapas, integrados para dar continuidade ao trabalho. A divisão técnica desses agentes permanece em definição.

O usuário detalhou a fila presencial com participação do financeiro, conferência documental, análises por ramo, requerimentos previdenciários, reanálise, distribuição, acompanhamento judicial, controladoria e recebimentos. A visão integrada está na [esteira completa](../reference/flows/readme.md), com [contexto por cliente, demanda e processo](../reference/flows/contexto-e-encaminhamentos.md).

## Requisitos confirmados

- Atender diferentes setores e unidades do escritório.
- Desenvolver primeiro o desktop, mantendo espaços de documentação próprios para web, mobile e base compartilhada.
- Prever no desktop navegação automatizada em tribunais com Chromium e Selenium; na web, funções do escopo do aplicativo; no mobile, uso em campo com fotos, áudios e documentos.
- Facilitar o trabalho, acelerar tarefas e responder dúvidas.
- Consolidar conhecimento e centralizar a experiência de trabalho.
- Usar modelos existentes; não desenvolver um modelo próprio.
- Priorizar velocidade e baixo consumo de recursos no computador do colaborador.
- Investigar armazenamento leve, arquitetura, linguagens, harness e MCP.
- Atender inicialmente às áreas previdenciária, de consumidor e trabalhista, com cadastro flexível para adicionar e retirar ramos da operação.
- Manter setores e unidades cadastrados centralmente e fornecer ao agente o contexto do perfil autenticado.
- Distinguir ramo, que classifica o tipo de processo, de setor, que identifica a divisão organizacional em que o colaborador atua. Manter os dados pessoais e o vínculo de setor do colaborador no banco central.
- Manter um setor principal por colaborador e conceder acesso adicional para cobertura ou auxílio em outros setores, sem alterar sua lotação.
- Usar o setor como vínculo cadastral e contexto organizacional; permissões determinam o que o colaborador vê e pode fazer. Restringir a gestão de concessões a Admin e TI, com revogação e prazo opcional.
- Fazer cada etapa contribuir para o contexto unificado, preservando documentos, fontes, pendências e decisões no escopo correto.
- Apoiar atendimento e análise com uma base jurídica consolidada e atualizável, com fontes e aplicabilidade verificáveis.
- Prever automações por eventos e gatilhos, incluindo execução de tarefas em elementos Chromium no desktop.

## Direção proposta para os dados

O usuário definiu a tríade Supabase para dados centrais, SQLite local e Backblaze B2 para arquivos. Vault permanece na proposta para informações de acesso e tokens. A divisão exata dos dados locais, sua sincronização e recuperação serão detalhadas por plataforma. Ver [Supabase e SQLite](../database/readme.md) e [base compartilhada](../reference/platforms/shared/readme.md).

## Capacidades a explorar

Os exemplos são possibilidades. Os setores informados incluem as divisões administrativa e judicial de consumidor, previdenciário e trabalhista, além de financeiro, atendimento, TI, comercial externo, comercial online e frota. A lista completa e as rotinas ainda serão levantadas. Ramos classificam processos e permanecem separados dos setores.

| Capacidade | Exemplo de uso | Dependência principal |
| --- | --- | --- |
| Consultar conhecimento interno | Explicar um procedimento com link e versão da fonte | Documentos organizados e permissões de acesso |
| Ajudar na produção de conteúdo | Preparar um rascunho de resposta ou relatório | Modelos de documento e revisão do colaborador |
| Apoiar tarefas recorrentes | Guiar um cadastro por uma sequência de etapas | Procedimento validado pelo setor |
| Consultar sistemas | Buscar a situação de uma demanda | Integração com o sistema e identidade do usuário |
| Executar ações | Criar uma tarefa ou atualizar um registro | Autorização, validação e registro da execução |
| Apoiar integração de funcionários | Apresentar rotinas e materiais da unidade | Conteúdo aprovado e responsável pela atualização |

Centralizar a experiência pode significar consultar sistemas e abrir documentos a partir do app. Não exige migrar todos os arquivos nem substituir os sistemas atuais.

Para as etapas posteriores ao comercial, ver [atendimento e qualidade](../reference/flows/atendimento-e-qualidade.md), [previdenciário](../reference/flows/previdenciario.md), [consumidor e trabalhista](../reference/flows/consumidor-e-trabalhista.md), [controladoria](../reference/flows/controladoria-e-protocolo.md) e [financeiro](../reference/flows/financeiro-e-cobranca.md).

## Conhecimento que permanece útil

Guardar conversas permite retomar o trabalho, mas uma conversa não vira conhecimento oficial automaticamente. A proposta é ter fontes com responsável, versão, abrangência e revisão. Uma orientação pode valer para toda a empresa, apenas um setor ou uma unidade.

O assistente deve citar a fonte usada e indicar quando não encontra base suficiente. Informações conflitantes ou vencidas precisam ser encaminhadas ao responsável pelo conteúdo. Correções dos colaboradores podem gerar sugestões para revisão, sem alterar silenciosamente um procedimento publicado.

A [base jurídica](../reference/knowledge/readme.md) acrescenta fontes oficiais, legislação, entendimentos e abrangência por órgão ou jurisdição, com versão e data de verificação. Sua manutenção deve preservar as referências usadas nas análises, sem prometer atualização instantânea ou cobertura integral antes de definir as fontes e a operação.

## Ponto de partida no comercial externo

O usuário propôs começar pela prospecção e atendimento, detalhando primeiro o comercial externo. O recorte inicial é estruturar captação com guias e regiões, leads, cadastro enriquecido de clientes, possíveis demandas e documentos. Ver [Comercial externo e captação](03-comercial-externo-e-captacao.md).

O comercial online complementa esse fluxo: realiza contatos pelo 3C e pode agendar atendimento presencial para o externo continuar e buscar o fechamento. O usuário deseja integrar o acompanhamento entre as equipes e avaliar escuta das chamadas para documentar sobre a pessoa. A IA também pode apoiar os colaboradores com conhecimento sobre demandas e etapas. Ver [comercial online e externo](05-comercial-online-e-integracao-com-externo.md).

As capacidades iniciais dos agentes serão escolhidas a partir desse fluxo, incluindo possibilidades de cadastro assistido, organização documental e preparação do encaminhamento. O usuário definiu que a conversão de lead em cliente envolve enriquecimento das informações pessoais, recebimento de documentos e assinatura dos contratos; os documentos podem estar incompletos. Os requisitos mínimos de cada condição ainda serão detalhados.

Avaliar com tarefas reais: o cadastro preserva os dados coletados, os documentos ficam vinculados corretamente e o próximo setor recebe o contexto necessário? Para o agente, verificar qualidade das sugestões, acesso autorizado, tempo de resposta, custo por tarefa e correção humana.

Não há prazo, quantidade de usuários ou orçamento definidos. A direção atual de cadastro separa leads e clientes em tabelas próprias, vinculadas na conversão, preservando histórico e origem comercial. Leads que não convertem permanecem na captação.
