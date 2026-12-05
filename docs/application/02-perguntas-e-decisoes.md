# Perguntas e decisões do projeto

Registro atualizado em 30/11/2026. Discutir um tópico de cada vez, validando as informações do usuário e apontando inconsistências antes da implementação.

## Recomeço por usuários — direção atual

Em 30/11/2026, após revisar o descritivo, o usuário autorizou excluir e reconstruir `users`. Os sete SQLs foram validados em PostgreSQL 18 local e aplicados em uma transação no Supabase PostgreSQL 17.12, sem migrar ou manter cópias dos registros antigos, conforme orientação do usuário. O novo schema tem onze tabelas vazias, quatro funções e 22 triggers; a conta Auth foi preservada e não houve alteração de objetos externos, exceto a reconstrução necessária dos triggers internos das FKs de `users`. `public.count_records` permaneceu intacta, mas referencia views antigas removidas e exige revisão própria. O checkpoint anterior foi registrado antes da construção de Início. O desktop agora valida o próprio perfil antes de abrir a página principal.

- Cadastro de usuários com informações pessoais, endereço, vestuário e dados financeiros; unidade, setor, papel, tipo de contrato e cargo em tabelas próprias.
- Nome em `name`, com até 120 caracteres; somente e-mail corporativo de login, e-mail pessoal e um celular. Na interface, “Endereço” e “Cidade”. Campos não solicitados de nome preferido, país, admissão/desligamento, periodicidade salarial, titular bancário e conta/chave principal foram removidos do descritivo.
- Salários em `users.salaries`, preservando valor e moeda de cada registro anterior. O usuário solicitou `currency_code`, com códigos como `BRL` e `USD`; proposta de tipo `varchar(3)`. Alterar valor ou moeda inativa o registro anterior e cria o novo. Contas em `users.bank_accounts` e chaves em `users.pix`, cada chave obrigatoriamente vinculada ao usuário e à conta do mesmo usuário, com estado e autoria próprios; a proposta de array foi substituída por decisão do usuário. Todas essas tabelas mantêm `active`/`inactive` e os metadados padrão de criação e atualização.
- Geo: o usuário escolheu somente a base oficial original primeiro, com possibilidade de enriquecimento manual ou por outras fontes no futuro. Foram aplicadas `geo.states` e `geo.cities`, com 27 UFs e 5.571 códigos municipais distintos do IBGE e todos os campos padrão. O código oficial é único e orienta a sincronização; não unir nomes iguais ou importar distritos como cidades adicionais. A FK `users.users.city_id` já referencia `geo.cities.id`.
- Unidade e setor são independentes; flags indicam gestão da unidade e liderança do setor. Confirmado pelo usuário: líder de setor responde somente pelo setor na própria unidade, conforme o par `unit_id` + `sector_id` do usuário.
- Papéis configuráveis recebem permissões. Admin tem todas as permissões e exclusividade no hard delete. Ser do setor TI não confere esse papel.
- RH administra cadastros e dados funcionais; gestores administram a equipe da própria unidade; TI usa o papel admin para administração completa. Telas próprias, com permissões por papel e operação, sem concessão manual por registro.
- Regra universal de arquitetura para tabelas de negócio, em todos os bancos e schemas: `status` (`active`/`inactive`), `created_at`, `created_by`, `updated_at`, `updated_by`, `inactivated_at` e `inactivated_by`. Inclui associações, históricos e geo. Na inativação, registrar data/autor e atualizar a última alteração; na reativação, limpar a inativação e preservar eventos no audit. Os campos de criação permanecem preservados. A exceção de audit foi definida explicitamente pelo usuário; não inventar outras. Unicidade considera inativos conforme cada regra de negócio.
- Esclarecimento do usuário: `audit` é schema próprio para eventos automáticos de movimentações, erros de banco/backend/frontend, integrações e gastos por aplicação/funcionalidade. Não há CRUD manual, edição, inativação ou exclusão de eventos, nem por admin. O bloco de edição/exclusão das tabelas de negócio não se aplica a audit. Cada hard delete concluído na origem gera evento em audit. Triggers de alterações confirmadas não cobrem sozinhos erros, interrupções e gastos.
- CEP: consulta sob demanda pelo ViaCEP, correspondência por `ibge` e conferência de UF; sem tabela global de CEPs. Guardar apenas o CEP/endereço do cadastro. A consulta de exemplo foi validada, mas interface, exposição de geo na Data API e sincronização periódica permanecem futuras.
- SQLs permanentes são scripts de criação legíveis nas sete categorias, sem dumps brutos ou migrations. Após a revisão e autorização, o conjunto inicial foi gerado. Nenhum dado de referência foi inventado; acesso de clientes começa fechado e hard delete fica bloqueado até integrar audit. A implantação posterior de geo concluiu a FK do campo de cidade. A referência pública do IBGE foi explicitamente autorizada e incluída em `07_geo_reference_data.sql`.

A [proposta de `users`](../database/supabase/users/readme.md) descreve as colunas revisadas e os pontos ainda pendentes, incluindo unicidade de CPF e chaves Pix, quantidade de contas/chaves ativas, operações por papel e integração de CEP com a base de [geo](../database/supabase/geo/readme.md). O alcance local da liderança e o padrão universal de estado/autoria estão confirmados. O [padrão de exclusão e auditoria](../database/exclusao-e-log-de-movimentacoes.md) substitui a preferência antiga por hard delete comum. Decisões anteriores abaixo são contexto histórico quando divergirem desta seção.

## Checkpoint anterior

O usuário autorizou iniciar o desktop pela interface de login e escolheu Electron com TypeScript. A base implementada utiliza React para a interface e Supabase Auth para autenticação. A tríade permanece Supabase, SQLite local e Backblaze B2, com desktop primeiro e web e mobile posteriores. A esteira, os agentes, o esquema físico e as demais integrações continuam em documentação e detalhamento.

## Perguntas prioritárias

1. Como detalhar, um tópico de cada vez, fila presencial, critérios documentais e encaminhamentos da esteira? O mapa geral já foi informado. O primeiro incremento técnico é o login do desktop em Electron e TypeScript; o primeiro fluxo operacional ainda será recortado.
2. Quais três tarefas consomem mais tempo? Como são realizadas hoje e qual resultado seria útil?
3. Como organizar os documentos hoje enviados ao Google Drive e quais sistemas participam da captação e do atendimento? O Asaas foi citado na etapa posterior de recebimento.
4. Quantos colaboradores usarão o app, com que simultaneidade e em quais sistemas operacionais? Qual o hardware mais modesto?
5. Como os colaboradores se autenticam hoje? Quais informações podem ser compartilhadas entre setores e unidades?
6. O assistente começará respondendo e preparando rascunhos ou também executará ações? Quais ações?
7. Que informações podem ser enviadas ao provedor de IA? Existem exigências contratuais, de hospedagem ou retenção?
8. Quem aprova os procedimentos e mantém o conhecimento de cada área atualizado?
9. É necessário funcionar sem internet? Quais funções precisam permanecer disponíveis?
10. Qual o orçamento para infraestrutura e IA, e quem manterá o aplicativo?

## Decisões em aberto

| Tema | Hipótese ou proposta atual | Evidência necessária para decidir |
| --- | --- | --- |
| Primeiro domínio em revisão | `users`: cadastro, organização, papéis e permissões | Revisão das colunas e regras antes dos SQLs; comercial fica como contexto futuro |
| Esteira completa | Atendimento, qualidade, setores, requerimentos, reanálise, controladoria e financeiro ligados por contexto compartilhado | Critérios de passagem, responsáveis e variações por demanda |
| Fila presencial | Atendimento geral e financeiro participam da fila; dúvidas, orientações, ligações, coleta e indicações | Unidades, prioridades, transferências e encerramento |
| Qualidade documental | Conferir faltantes, legibilidade, titularidade, documentos de menor e vínculos relacionados | Checklists por etapa, revisão e tratamento de ambiguidades |
| Fluxos dos ramos | Previdenciário com requerimentos e resultado administrativo; consumidor e trabalhista com análise, reanálise e distribuição | Rotas concretas, eventos judiciais e responsabilidades |
| Controladoria | Comunicações administrativas previdenciárias e intimações diárias, montagem, adequação de arquivos e distribuição | Caixas, canais, prazos, portais e regras vigentes de envio |
| Financeiro | Atendimento presencial, recebimentos, honorários, parcelas e avisos a inadimplentes por WhatsApp | Contratos, conciliação Asaas, mensagens e canal de envio |
| Conhecimento jurídico | Base consolidada de leis, entendimentos, jurisdições e procedimentos com fontes | Acervo, versão, atualização, responsáveis e aplicabilidade |
| Gatilhos e automações | Eventos criando tarefas de IA e ferramentas, incluindo Chromium no desktop | Regras de execução, confirmações, repetição, cancelamento e evidências |
| Cadastro comercial | Tabelas separadas de leads e clientes, conforme proposta do usuário; referência opcional `leads.cliente_id` como desenho técnico proposto | Campos por etapa, recapturas, múltiplas demandas e consistência da conversão |
| Recorte inicial do lead | Nome, CPF, telefone, FK do guia, FK do tipo de captação e campos de identificação, autoria e datas | Nomes e tipos físicos, validação e cadastros relacionados; conversão adiada |
| Exclusão e histórico | Soft delete com `active`/`inactive`; hard delete somente por admin; eventos textuais no schema `audit` | Unicidade por campo, dependências, acesso ao audit e tratamento persistente de falhas/interrupções |
| Documentação do cliente | Arquivos identificados e nomeados enviados ao Drive compartilhado | Hierarquia e padrão de nomes já usados pelo escritório |
| Visita do externo | Coleta de documentos, fotos, contratos, áudios e vídeos, com envio pelo aplicativo | Dispositivo em campo, conexão, preparação contratual e conferência do material |
| Organização automática | Identificar material, nomear e enviar à pasta do cliente na unidade; criar pasta se necessário | Configuração dos destinos, nomenclatura existente, ambiguidade e confirmação dos envios |
| Contexto para análise | Cadastro, documentos e relatos transcritos reunidos com fontes; possíveis demandas para avaliação | Representação do contexto, critérios aprovados, pendências e validação pelo responsável |
| Comercial online e externo | Histórico e encaminhamento com continuidade entre as equipes, como proposta | Agendamento, retorno da visita e responsáveis por cada etapa |
| Escuta no 3C | Intenção de acompanhar chamadas e documentar sobre o lead ou cliente, sem atuação de voz pelo agente | Produto e versão, áudio ao vivo ou gravação posterior, permissões e forma de acesso |
| Transcrição | ElevenLabs, conforme preferência do usuário, com separação dos participantes | Modalidade, modelo de transcrição, acesso ao áudio e associação dos falantes ao cadastro |
| Síntese ao final | Dois textos curtos e organizados: registro da conversa e feedback com pontos fortes e melhorias | Modelo de análise, critérios aprovados, revisão, acesso e armazenamento |
| Apoio ao atendimento | Base de conhecimento sobre demandas e etapas para ajudar o colaborador a responder | Conteúdo aprovado, fontes e momentos de intervenção |
| Conversão em cliente | Enriquecimento das informações pessoais, recebimento de documentos e assinatura dos contratos; documentos podem estar incompletos | Requisitos mínimos de cada condição e acionamento da conversão |
| Agentes especializados | Intenção do usuário de integrar agentes responsáveis por partes da esteira | Divisão de responsabilidades, execução e coordenação |
| Plataformas e prioridade | Desktop primeiro; web e mobile posteriores, sobre base unificada | Recorte inicial do desktop e critérios para iniciar cada frente futura |
| Distribuição | Base central comum e recursos específicos por plataforma | Rede, infraestrutura, sincronização e requisitos offline |
| Armazenamento local | SQLite para conversas, textos, anotações e outros dados locais | Delimitação, backup, sincronização e proteção |
| Dados compartilhados | Supabase, integrante da tríade definida pelo usuário | Modelagem, acesso e operação |
| Arquivos da nova arquitetura | Backblaze B2 escolhido; usuário informou já possuir chaves do bucket | Configuração e região efetivas, desempenho, custos e papel futuro do Drive |
| Automação de tribunais | Capacidade prevista no desktop com navegador Chromium e Selenium | Portais, operações, autenticação, distribuição e compatibilidade |
| Segredos de integrações | Supabase Vault, conforme proposta do usuário | Escopo das credenciais e execução autorizada no servidor |
| Ramos de atuação | Classificação dos tipos de processos, com cadastro configurável; inicialmente previdenciário, consumidor e trabalhista | Conteúdo específico de cada ramo e associação opcional com setores jurídicos |
| Contexto do colaborador | Dados pessoais e um setor principal para vínculo cadastral; permissões separadas definem visualização e ações | Vínculos de unidade e catálogo de recursos e operações |
| Integração de IA | Comparar API e runtime pronto | Qualidade, custo e controle na mesma tarefa |
| Modelo e provedor | Sem escolha | Avaliação com exemplos do escritório |
| Integrações | Começar pela fonte prioritária | API disponível, autenticação e permissões |
| MCP | Usar onde houver benefício de interoperabilidade | Conector existente ou necessidade de reutilização |

## Histórico de decisões confirmadas

Em 26/11/2026, o usuário definiu a intenção de criar um assistente desktop para múltiplos setores e unidades, usar modelos existentes e priorizar desempenho. Solicitou iniciar a documentação e explorar as opções antes da implementação.

O usuário informou que o escritório atua principalmente em previdenciário, consumidor e trabalhista e estabeleceu que o produto deve permitir expandir e remover ramos com facilidade. Propôs Supabase para dados centrais e Vault para informações de acesso e tokens, além de SQLite local para conversas, textos e anotações. A distribuição exata dos dados permanece em definição.

Setores e unidades serão cadastrados no Supabase, com o contexto do perfil autenticado fornecido ao agente. O colaborador mantém um setor principal; acessos para cobertura e auxílio são permissões adicionais. A representação dos vínculos de unidade e das concessões ainda será detalhada. Stack desktop, provedor de IA, hospedagem da execução, funções do piloto e orçamento permanecem em aberto.

O usuário pediu conversas separadas por tópico, sem várias perguntas sobre temas diferentes na mesma resposta.

O usuário esclareceu que ramos são os tipos de processos e setores são divisões organizacionais distintas. Citou consumidor administrativo e judicial, previdenciário administrativo e judicial, trabalhista com a mesma divisão, financeiro, atendimento, TI, comercial externo, comercial online e frota, entre outros. O colaborador terá dados pessoais e setor no banco; ramo não deve ser tratado como sinônimo de setor nem como vínculo pessoal obrigatório.

O usuário definiu que o colaborador normalmente pertence a um único setor e mantém esse setor ao cobrir ou auxiliar outra pessoa. A atuação em outro setor deve ser viabilizada por uma permissão de acesso, sem criar uma nova lotação.

O setor tem finalidade cadastral e de contexto organizacional. As permissões determinam o que o colaborador pode ver e fazer. Apenas Admin e TI podem administrar essas concessões; responsáveis comuns de setores não recebem essa atribuição. O usuário aprovou concessões revogáveis e com prazo opcional. Sem prazo, permanecem até revogação; com prazo, deixam de autorizar no vencimento. A identificação técnica dos responsáveis e o catálogo de permissões ainda serão modelados.

Ao fechar uma decisão, registrar data, escolha, motivo e condição que justificaria revê-la. Atualizar também os documentos afetados para manter uma proposta coerente.

## Descoberta do comercial externo

O usuário descreveu a esteira completa, da prospecção ao recebimento, e propôs iniciar pela prospecção e atendimento, detalhando o comercial externo. Esse setor viaja para regiões com guias, preenche formulários, coleta documentos e contratos, tira fotos e costuma enviar os arquivos digitalizados ao Google Drive ao retornar ao escritório.

No contexto mais amplo, o usuário mencionou nome, CPF, telefone, endereço, cidade ou região e guia, com origem comercial identificando a pessoa que captou. Para o recorte inicial, pediu limitar o lead a nome, CPF, telefone, FK do guia e FK do tipo de captação, além dos campos de identificação, autoria e datas. Os demais dados ficam como contexto para detalhamento posterior. O lead normalmente já tem uma possível demanda de um ramo, com tipos de ação dentro de cada ramo. O cadastro do cliente deverá ser mais rico, incluindo endereço completo com CEP e preservação da origem.

O usuário definiu que o lead vira cliente com o enriquecimento das informações pessoais, o recebimento de documentos e a assinatura dos contratos. Não é necessário ter toda a documentação recebida nesse momento. Os requisitos mínimos e o acionamento da conversão ainda serão detalhados.

O usuário propôs tabelas efetivamente separadas de leads e clientes, vinculadas por chave estrangeira, considerando que muitos leads podem nunca converter. Essa passa a ser a direção atual da modelagem. O desenho técnico sugerido usa `leads.cliente_id` opcional apontando para `clientes.id`, preservando o lead na conversão. A direção da chave, o tratamento de recapturas e as regras de consistência continuam como proposta, sem esquema físico fechado. Demandas, documentos e contratos podem ter registros relacionados próprios.

O usuário deseja agentes especializados por partes do ecossistema e integrados no apoio ao fluxo completo. Sua divisão técnica ainda não foi definida. Detalhes e propostas de modelagem ficam em [Comercial externo e captação](03-comercial-externo-e-captacao.md).

O usuário propôs hard delete como padrão e uma tabela única de logs alimentada por triggers. Pediu uma linha por movimentação, com descrição textual de quem fez, o que fez e o que foi apagado, sem FKs nem JSON, JSONB ou BLOB. Identificadores podem aparecer como texto. Campos e funcionamento estão documentados como possibilidades, sem implementação.

O usuário descreveu a documentação do cliente: documentos, contratos, fotos, DOCX, PDF e outros arquivos são identificados, nomeados com dados como nome e CPF e enviados a um Drive compartilhado do Google, que possui estrutura interna própria a conhecer. Ver [documentação do cliente e Drive](04-documentacao-do-cliente-e-drive.md).

## Descoberta do comercial online

O usuário informou que o comercial online costuma contatar a pessoa por chamada no 3C e pode agendar atendimento presencial para o externo visitar e fechar. Pediu explorar a integração entre as equipes, escuta das chamadas para documentar sobre a pessoa e apoio da IA com conhecimento sobre processos e etapas para melhorar as respostas dos colaboradores.

O produto exato chamado 3C não foi confirmado. A disponibilidade pública de APIs e eventos do 3C Plus foi identificada como referência condicional, sem comprovar acesso ao áudio ou capacidades da conta do escritório. Não há decisão de integração, criação de campos ou implementação. Ver [comercial online e integração com o externo](05-comercial-online-e-integracao-com-externo.md).

O usuário especificou ElevenLabs para transcrever a conversa e pediu identificação dos participantes e comportamentos observáveis. Ao final, deseja condensação objetiva em duas frentes: documentação clara do atendimento e feedback para o colaborador, destacando pontos fortes e melhorias. Pediu texto organizado, direto e sem excesso de extensão. O formato e as possibilidades estão em [transcrição e síntese das chamadas](06-transcricao-e-resumo-de-chamadas.md). Transcrição ao vivo ou posterior, modelo de análise e regras de publicação permanecem em exploração.

## Visita externa e preparação para análise

Em 27/11/2026, o usuário descreveu o externo indo ao endereço, registrando o atendimento, fotografando, preparando contratos e recebendo documentos. Áudios e vídeos também podem ser coletados. O material é enviado à pasta do cliente para análise, e a nomenclatura dos documentos é parte essencial da organização.

O usuário deseja automação a partir das fotos ou do envio pelo aplicativo: identificar o material, organizar nomes, localizar ou criar a pasta conforme a unidade, enviar os arquivos e anexar pontos de interesse dos áudios em texto. O conjunto deve formar um contexto unificado com informações pessoais, renda e dificuldades relatadas, apoiando a identificação de possíveis tipos de demandas para avaliação.

As APIs do Drive documentam criação de pastas, uploads e suporte a Drives compartilhados; a configuração e as regras do escritório ainda precisam ser detalhadas. O formato do contexto e os critérios da análise não estão fechados. Ver [visita externa e contexto](07-visita-externa-documentos-e-contexto.md).

## Avaliação de armazenamento dos arquivos

Em 27/11/2026, o usuário propôs Backblaze para os arquivos da nova arquitetura e perguntou sobre disponibilidade no Brasil. O produto em avaliação é B2 Cloud Storage. A documentação regional consultada lista US East, US West, EU Central e Canada East, sem localização no Brasil ou na América do Sul. Uso a partir do Brasil e localização física dos arquivos são questões distintas.

O usuário posteriormente confirmou a tríade Backblaze B2 para arquivos, Supabase para dados centrais e SQLite local e informou já possuir chaves para o bucket. A configuração, a região e a validade dos acessos não foram verificadas. Não houve integração ou migração executada nesta fase. O papel futuro do Drive continua em aberto. Fontes e detalhes em [armazenamento de arquivos](../database/armazenamento-de-arquivos.md).

## Plataformas e sequência de desenvolvimento

Em 27/11/2026, o usuário definiu a intenção de atender desktop, web e mobile com base unificada, mas capacidades próprias. Desktop terá recursos locais para navegação em tribunais com Chromium e automações Selenium. Web atenderá informações e funções pertinentes ao próprio aplicativo. Mobile deverá ser usado principalmente pelo comercial externo, incluindo fotos, áudios e coleta em campo.

O usuário pediu pastas próprias para trabalhar cada frente e estabeleceu a prioridade no desktop, sem desenvolver tudo ao mesmo tempo. A documentação fica em [platforms](../platforms/readme.md). O código tem pastas próprias na raiz: `edict-desktop-app`, `edict-web-app` e `edict-mobile-app`. Apenas o desktop tem projeto executável nesta etapa. O mecanismo de persistência local web e quais dados serão sincronizados ainda serão detalhados.

## Stack e início do desktop

Em 27/11/2026, o usuário decidiu utilizar Electron com TypeScript e deixar Rust para uma eventual avaliação futura. A escolha permite começar com tecnologias web conhecidas e manter Chromium na aplicação. React foi adotado para a interface. A primeira implementação é o login com Supabase Auth, com autenticação no processo principal, ponte restrita e sessão apenas em memória. Ver [projeto desktop](../../edict-desktop-app/readme.md).

A escolha pode ser revista se medições em máquinas representativas apontarem limitações materiais de memória, inicialização ou distribuição. Não há adoção de Rust, Tauri ou Selenium nesta implementação inicial. A base SQLite para rascunhos e os contratos do harness começaram a ser implementados; arquivos Backblaze, perfil, permissões e integração real dos provedores continuam como incrementos posteriores.

## Espelhos de bancos e harness independente do provedor

Em 27/11/2026, o usuário confirmou que os espelhos em `docs/database` devem conter somente a estrutura de SQLite e Supabase, sem dados dos usuários. Determinou que migrations não sejam mantidas: alterações autorizadas serão aplicadas em memória ou por arquivos temporários removidos e, em seguida, os dumps completos da estrutura real serão atualizados. O fluxo foi transformado na [skill edict-database-mirrors](../skills/edict-database-mirrors/SKILL.md).

Foram criados o banco local inicial de rascunhos, seus logs textuais e o respectivo espelho. No Supabase, somente o schema `public` foi observado e exportado; schemas gerenciados ficaram fora do escopo e nenhuma tabela central foi alterada. Espelhos de estrutura não significam replicação automática de dados entre os bancos.

O usuário também definiu que o harness deve aceitar tanto OpenAI quanto Claude por meio de um contrato comum. Os contratos e o ciclo inicial foram implementados com testes; provedores reais, ferramentas operacionais e o carregamento de permissões do escritório ainda não foram conectados.

## Identidade e checkpoint desktop

O nome do produto é Edict. Dark Gray é o tema padrão; Dark Blue e Light também estão disponíveis. O usuário definiu troca direta por clique, com ícone de paleta e transição curva de cor pela janela, sem menu de seleção. O desenho neural deve reutilizar a base do próprio usuário no Friday: 1.400 nós Fibonacci com fios elásticos em Canvas 2D. O experimento com membrana WebGL foi substituído por essa base.

Em 30/11/2026, a direção visual passou para um cubo preto translúcido, com conexões neurais discretas e sem reflexos de iluminação ou acabamento fosco. A marca da barra é apenas a silhueta do cubo. O login não terá rodapé; a barra reúne marca, tema e controles da janela. O formulário deve compactar espaços e dimensões em telas como 1360 × 760 e passar para uma coluna em telas estreitas, preservando ampliação de texto e acesso aos campos. Os projetos web e mobile continuam reservados.

Após aprovar o cubo, o usuário pediu blur nos neurônios internos e rotação lenta e contínua em todos os eixos, sem repetição perceptível de uma sequência curta. O blur fica contido no interior, com contorno nítido; as velocidades dos eixos são distintas e as fases não reiniciam ao completar voltas. A preferência de movimento reduzido continua respeitada.

Após avaliar esse resultado, o usuário decidiu remover os neurônios e manter somente o cubo preto translúcido, com bordas abauladas médias e reflexos de luz nas bordas. O blur passa a ser uma camada acima do cubo e abaixo do formulário e dos textos; a intensidade foi ampliada para 4 px. A rotação contínua nos três eixos foi preservada. Como a abertura ocorre por `npm run dev`, a revisão também reduz o trabalho da renderização inicial e reaproveita a compilação do processo principal.

O checkpoint inclui login Supabase, janela sem moldura padrão, formulário responsivo, efeitos sonoros com teste, rascunhos locais por conta, logs textuais e contratos do harness. O README da raiz apresenta o projeto para o GitHub, sem instruções de execução. A documentação técnica continua nos diretórios de cada plataforma e em `docs`.

## Mapeamento da esteira completa

Em 27/11/2026, o usuário detalhou a fila de atendimento presencial, que também atende o financeiro. A equipe esclarece dúvidas, orienta, faz ligações, recebe e digitaliza documentos e contratos e capta indicações ao final. O material passa por conferência de ausência, qualidade, titularidade e situações como documentação de menores, antes e durante as análises especializadas.

No previdenciário, informou análise, requerimentos, resultados e, quando negativo, reanálise mais profunda, complementação e avaliação da via judicial. Consumidor e trabalhista passam por análise, reanálise e distribuição. Audiências, acórdãos e sentenças foram citados como acontecimentos do acompanhamento, sem estabelecer uma ordem única para todos os casos.

A controladoria acompanha diariamente e-mails administrativos previdenciários e intimações e participa da montagem e distribuição. O usuário destacou conferência e compactação dos arquivos para os tribunais. O desenho propõe regras por destino, preservação do original e confirmação do resultado efetivo do envio.

Após resultado favorável e recebimento, o financeiro acompanha honorários, boletos parcelados e inadimplentes, com avisos por WhatsApp. Resultado, recebimento pelo cliente e baixa de honorários permanecem distintos na proposta de acompanhamento.

O usuário reforçou a importância de automatizar elementos Chromium no desktop com gatilhos e IA e manter uma base jurídica consolidada e atualizada. Cada etapa deve alimentar o contexto global do cliente e o contexto específico da demanda ou processo. Ver [mapa da esteira](../flows/readme.md), [base jurídica](../knowledge/readme.md) e [eventos e automações](../harness/eventos-e-automacoes.md). Nenhuma rotina ou integração foi ativada.

## Gestão de acesso e solicitação de atualização de senha

Em 27/11/2026, o usuário definiu que o formulário de acesso deve oferecer uma requisição de redefinição de senha, atendida pelos responsáveis pela gestão de usuários, sem recuperação autônoma. O nome confirmado para a ação é “Solicitar redefinição de senha”. No front atual, ela abre um aviso para contatar esses responsáveis; o formulário de requisição e seu envio permanecem apenas documentados.

O usuário propôs o seguinte fluxo futuro, registrado apenas como ideia:

1. O colaborador informa seu e-mail na opção “Solicitar redefinição de senha”.
2. A aplicação registra uma solicitação no banco e cria uma notificação para os responsáveis autorizados no painel administrativo. Apenas quem tem acesso autorizado ao painel pode consultar e tratar essa notificação; ela não é distribuída aos demais colaboradores.
3. Um responsável confere a solicitação e gera uma nova senha no painel. A solicitação por si só não altera a senha nem concede acesso.
4. O responsável envia a nova senha ao usuário por um canal ainda a definir.
5. O usuário entra com essa credencial temporária e troca a senha após o acesso. Como proposta para detalhamento, exigir essa troca antes de liberar o uso normal do ambiente.

O detalhamento deverá definir identificação e conferência do solicitante, permissões administrativas de consulta e atendimento, estados da solicitação, prevenção de duplicidades e abuso, canal de entrega e validade da senha temporária. A notificação e os logs não devem conter senhas. A futura mensagem de confirmação ao solicitante deve evitar expor a existência de uma conta para um e-mail informado.

Nenhuma tabela, notificação, geração ou envio de senha foi implementado. Este incremento altera somente os textos e a orientação do formulário existente. A implementação futura deve ser compartilhada pelas plataformas, com as verificações de autorização e de troca obrigatória no serviço responsável pelo acesso.

## Início após o login

O usuário solicitou remover o painel “Conta conectada” e o rascunho provisório. O recorte atual é somente Início com saudação pelo nome do perfil autenticado, com uma topbar de abas abaixo da barra do aplicativo desktop. Início é fixa; futuras páginas poderão ser fechadas por um X vermelho. Preservar a barra desktop acima da topbar de abas; não criar sidebar, outras barras ou conteúdo fictício. Feedbacks visuais e sonoros fazem parte do fluxo e respeitam silêncio e movimento reduzido.

Calendário, tarefas, processos fixados, notificações, mensagens e timeline social do escritório são evolução futura. Schemas `notifications` e `timeline` foram mencionados, mas a criação foi adiada pelo próprio recorte do usuário. Detalhes em [Início e navegação](04-inicio-e-navegacao.md).

Em seguida, o usuário determinou remover os ícones de som e saída da topbar. Ela contém somente as abas. Botões de ação destrutiva devem ter fundo vermelho e ícone branco. A saudação foi reduzida para escala compacta de 18 a 22 px, acompanhando largura e altura e sem alterar o zoom do usuário.

## Revisão visual da Início — próxima imagem

O usuário definiu processos fixados à esquerda, timeline mais larga no centro e calendário mensal vigente à direita, com tarefas em cards abaixo dele para o dia atual. O campo de publicação terá crescimento automático até uma altura máxima a definir, suporte a texto/imagem/vídeo/GIF e rodapé interno sutil com Publicar no canto inferior direito. Os atalhos de navegação da primeira proposta podem ser mantidos provisoriamente.

Na topbar inferior, a ordem à direita será sino de notificações, tema e perfil. O perfil deverá permitir tratar os próprios dados e a intenção de redefinição de senha; o fluxo será detalhado antes da implementação. Esta revisão foi registrada para geração de imagem, sem alterar o aplicativo ou criar schemas. Ver [composição visual da Início](04-inicio-e-navegacao.md#composição-visual-em-definição).

## Sophia e alternância no Início

O usuário definiu Sophia como o agente que coordena os demais agentes do Edict, representado pelo cubo. Propôs duas visualizações no Início: conversa com Sophia e a visão geral já discutida. Pediu criar/excluir conversas e organizar chats em pastas, com histórico por usuário. Considerou guardar no SQLite e depois indicou preferência inicial por centralizar no Supabase para acessar de qualquer dispositivo, mantendo em discussão tamanho e sincronização. A proposta de Supabase central com cache local ainda não é uma decisão de implementação. A referência é a interface de seu Friday; foi analisada uma cópia local vinculada ao repositório informado. Ver [Sophia e conversas](08-sophia-e-conversas.md).

O X das abas deve existir, mas o fundo vermelho permanente da imagem foi rejeitado. A proposta é X neutro em repouso e estado de hover/foco com o vermelho já definido, `--color-close` (`#C33E54`), sem inventar outro tom. Esta revisão visual não altera a regra de exclusão dos registros. Nenhum componente executável foi alterado neste estudo.

### Revisão da composição da Sophia

O usuário pediu uma interface contínua, sem marcações de campos ou blocos. O cubo passa ao fundo, rotacionando, desfocado e atenuado por uma camada preta; as mensagens ficam nítidas por cima. A organização de conversas à direita deve ser mínima e não disputar atenção. O compositor adapta sua altura à mensagem até um limite, e respostas extensas precisam usar o espaço disponível e rolagem sem esconder a escrita. O cubo mudará de cor conforme estados reais de escuta, leitura, pensamento e resposta, inspirado no Friday; cores, intensidades e integração de voz ainda serão detalhadas. Atualização apenas documental e de estudo visual. Ver [Sophia e conversas](08-sophia-e-conversas.md).

### Base inicial aprovada e implementação autorizada

O usuário aprovou a composição contínua da Sophia como base inicial e pediu começar a implementação com fontes menores. A interface foi criada com corpo de 13–14 px, títulos de 16–18 px, cubo desfocado por trás de camada preta e conteúdo nítido. Conversas/pastas funcionam apenas em memória por sessão; não há provedor ou persistência de chats conectado. A imagem aprovada e o recorte entregue estão em [Sophia e conversas](08-sophia-e-conversas.md).

## Secrets e configurações — 01/12/2026

O usuário pediu uma base simples para salvar, atualizar e apagar as secrets que já possui, sem escolher um provedor primeiro. Após esclarecer o papel do Vault, autorizou uma tabela adicional objetiva para os metadados da aplicação. A proposta usa somente ID vinculado ao Vault, nome e o padrão universal de estado/autoria; o valor permanece exclusivamente no Vault. A página prevista é Configurações → Integrações. Foi criado o [descritivo do domínio](../database/supabase/integrations/readme.md), ainda sem SQLs, alteração no banco ou página executável.

Após revisar o modelo mínimo, o usuário autorizou criar os SQLs. Os sete arquivos estruturais de `integrations` foram gerados e validados em PostgreSQL 18 temporário, sem acesso ao Supabase ou a secrets reais. A base contém uma tabela privada e reutiliza os triggers de autoria/estado e proteção de hard delete de `users`. RPCs operacionais, audit e página executável seguem para a próxima etapa; a estrutura não libera acesso direto a clientes. Ver [SQLs de criação](../database/supabase/integrations/readme.md#sqls-de-criação).

Em seguida, o usuário autorizou e solicitou aplicar pelo `psql` com a connection string. Os sete SQLs de `integrations` foram aplicados em transação no Supabase PostgreSQL 17.12 e conferidos em nova conexão em `2026-12-01T12:30:53.809346Z`. O domínio possui uma tabela privada com nove colunas, quatro FKs, três checks e dois triggers reutilizados. RLS está habilitada; clientes não recebem acesso direto. Não foram criados registros nem alteradas secrets ou permissões do Vault. Os SQLs e o [descritivo](../database/supabase/integrations/readme.md) refletem a estrutura conferida.

## Sidebar e leitura dos temas — 01/12/2026

O usuário substituiu a topbar de abas pela sidebar curta de ícones. Perfil e saída ficam na base, com saída sempre vermelha e ícone branco; notificações e tema passam à barra da janela, com divisor sutil antes dos controles nativos. Conversas/pastas começam recolhidas e têm animação suave de abertura/fechamento. A implementação ajusta a opacidade do cubo por tema e escurece o texto discreto do Light para corrigir a área preta que prejudicava a leitura, preservando a composição contínua. Esta decisão substitui as instruções anteriores de manter abas e não criar sidebar. Ver [navegação atual](04-inicio-e-navegacao.md).

Na revisão seguinte, o usuário pediu remover o contorno externo da janela e transformar a sidebar em um componente flutuante sobre a página, arredondado e afastado das bordas, seguindo a referência enviada. A implementação usa largura de 44 px, raio de 16 px e posicionamento absoluto; a página ocupa toda a área e seu conteúdo reserva espaço para as ações.

## Página de configurações e credenciais — 01/12/2026

O usuário pediu remover o border-bottom da barra superior, criar Configurações → Integrações, posicionar a engrenagem abaixo do perfil e arredondar mais os botões. A implementação usa rota interna por hash, preserva o Início e conecta um formulário objetivo de nome/valor ao Vault por RPCs administrativas, sem recuperar o valor salvo. Botões de ação têm raio de 12 px; controles maiores, 16 px.

Para cumprir a auditoria obrigatória das movimentações de secrets, a base inicial `audit.events` foi aplicada junto das operações, com oito campos de evento já previstos no contrato, sem FKs/JSON/segredos e sem campos de CRUD. O ensaio transacional confirmou rollback de rotação se audit falha, imutabilidade e autorização por papel. Instalação conferida em `2026-12-01T13:20:10.241974Z`; API anônima negada. A cobertura geral de erros, gastos e demais domínios continua pendente. Ver [integrações](../database/supabase/integrations/readme.md) e [audit](../database/supabase/audit/readme.md).


## Configurações, tabelas e filtros — 01/12/2026

Confirmado e implementado: abas de Configurações carregam páginas independentes por demanda, começando por Integrações. Componentes de tabela, painel de filtros e input pesquisável são reutilizáveis; tabela carrega no máximo 100 por requisição, opções no máximo 50, ambos com rolagem. O ícone de filtro fica à esquerda de adicionar, apenas um +. Vazio é a primeira opção e representa NULL; limpar retorna a Todos, sem condição.

View privada de metadados `integrations.secrets_overview` e RPCs limitadas foram aplicadas e conferidas no Supabase. A leitura antiga sem limite foi substituída. Não foi criado catálogo de provedores nem tabela adicional. Nenhum valor salvo é exibido. [Regras e componentes](09-tabelas-e-filtros.md).


## Correções de interface e memorização — 01/12/2026

O usuário recusou texto verde, tipografia variável, superfícies divergentes, cubo praticamente invisível e formulários inline. Definiu modal global de header/footer curtos, um input por linha, opções de filtro sobrepostas de até seis linhas e scroll interno, e opção de memorizar usuário/senha.

Correção explícita do fluxo: Limpar remove as seleções e os filtros já aplicados à tabela; Aplicar só confirma quando há modificação. Fechar sem aplicar não altera os dados. [Contrato atualizado](10-componentes-visuais-e-acesso.md).

Em nova correção de 01/12/2026, o usuário definiu rounded-full para os botões e azul como cor principal do Light. Aplicado token de raio 9999 px, ações #2563EB, hover/acentos #1D4ED8 e ícones/textos brancos nas ações principais. [Padrão atualizado](10-componentes-visuais-e-acesso.md).

Configurações de integração: o usuário recusou criar configuração editável/tabela para valores fixos como o nome do bucket. Podem ser constantes do backend, sem envio desnecessário ao frontend. Credenciais continuam no Vault; o processo principal do Electron é distribuído e não deve conter chaves privadas. Nenhuma estrutura adicional foi implementada para esses parâmetros.


## Secrets em conjunto — 01/12/2026

O usuário autorizou implementar a base comum e um modal que cria várias secrets, com visualização do exemplo Backblaze. Nome da integração uma vez, blocos Nome + Valor e adicionar/remover antes de salvar. A gravação usa uma RPC atômica, com rollback de metadados/Vault/audit se qualquer item falha. Cadastro da integração e FK nas secrets foram aplicados, preservando registros anteriores. Bucket next-system permanece constante no backend, conforme a preferência confirmada; não foi criado formulário de configuração para ele. [Fluxo e estado](11-secrets-em-conjunto.md).


## Modal fixo e lista de rascunhos — 01/12/2026

O usuário pediu commitar antes de refinar; checkpoint local `fe746cf` criado. Rejeitou crescimento/deslocamento do modal com mais itens e definiu dimensões fixas. Implementado um editor de secret e lista compacta de nomes abaixo. Adicionar à lista, editar e remover são ações locais; apenas Salvar secrets grava o conjunto. Cabeçalho/rodapé estáveis e rolagem interna. [Fluxo atualizado](11-secrets-em-conjunto.md).


## Podar títulos e experimentar campos — 01/12/2026

Checkpoint local `fe859f0` criado antes do ajuste, conforme pedido. O usuário pediu título Secrets, menos captions/subtítulos e indicação visual dentro dos campos sem preencher dados. Implementado FormInput com placeholder discreto, label acessível preservado e campo realmente vazio. Experiência inicial no modal de secrets; layout fixo e fluxo de rascunhos preservados.


Revisão das tabelas e filtros em 01/12/2026: primeira coluna à esquerda e demais centralizadas; ações compartilhadas com hover azul/branco na edição e vermelho/branco na pausa/exclusão; chips verde ativo e cinza inativo. CRUD atualiza linhas locais sem reiniciar a consulta; animações de entrada/saída preservam conteúdo, foco e dimensões dos modais. O filtro por integração foi incluído nas RPCs e aplicado, mantendo limites 100/50 e Vazio como NULL. [Contrato atualizado](09-tabelas-e-filtros.md) e [tamanhos de fonte](10-componentes-visuais-e-acesso.md).


Densidade responsiva aprovada: em telas como 1360×760, títulos 15 px, subtítulos 12 px e demais textos 10 px. A escala e as medidas de compactação ficam centralizadas, aplicadas automaticamente por largura ou altura da viewport. A base inicial de CSS foi substituída pela adoção de Tailwind CSS 4, preservando os tokens e a escala responsiva. [Regras](10-componentes-visuais-e-acesso.md).


Framework aprovado e adotado: Tailwind CSS 4 integrado ao Vite e aos componentes globais, com tokens próprios por tema e densidade. O login usa frase sem quebra forçada e rótulo Entrar centralizado, com a seta fora do fluxo. [Contrato](10-componentes-visuais-e-acesso.md).
