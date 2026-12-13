# Privacidade e LGPD no Edict

## Estado em 11/12/2026

O desktop tem uma prévia do aviso em **Privacidade e LGPD**, acessível no login e na segunda aba da página **Meu perfil**. A organização aparece como `ORGANIZAÇÃO SERÁ INCLUIDA AQUI`, conforme decisão do usuário. A identificação oficial da organização e o canal de privacidade serão definidos em uma etapa posterior.

**Meu perfil** usa a mesma largura e margens das páginas da plataforma. Em **Meus dados**, CPF e vínculo profissional usam os campos compartilhados em modo somente leitura, com cadeado e valores selecionáveis.

O usuário confirmou a direção de registrar acessos, aplicar a retenção legal pertinente, restringir a consulta a administradores com autorização específica e registrar a ciência dos colaboradores sobre o aviso. O [modelo proposto](../database/supabase/privacy/readme.md) descreve essas funções. A gravação, a consulta administrativa e a confirmação de ciência ainda estão em desenho. A prévia é informativa e pode ser fechada antes de entrar.

## Dados e finalidades a documentar

| Contexto | Dados e finalidade no Edict | Pontos para a versão oficial |
| --- | --- | --- |
| Colaboradores e contas | Identificação, e-mail corporativo, perfil profissional e informações cadastrais de RH. São usados para identificar usuários, organizar equipes e manter registros administrativos. | Informar fontes, quem consulta cada grupo de dados e os prazos aplicáveis. Separar o perfil profissional dos dados pessoais, de RH e financeiros. |
| Acessos e segurança | O Supabase Auth tem dados de sessão, como conta, data e IP. O histórico administrativo previsto será usado para investigar acessos indevidos e incidentes. | Confirmar base legal, fonte do IP, prazo, descarte e alcance do registro exigido em lei. |
| Leads | Identificação, contato, origem e demanda. São usados para triagem, retorno e acompanhamento do atendimento. | Definir as bases e os prazos por etapa, especialmente para leads que não viram clientes e para comunicações opcionais. |
| Clientes, demandas e processos | Identificação, documentos, vínculos, atendimentos e dados processuais. Podem incluir dados de terceiros e dados sensíveis, como informações de saúde. São usados para prestar serviços jurídicos e conduzir processos. | Mapear bases por finalidade, segredo profissional, acesso a documentos, prazos de guarda e preservação para exercício regular de direitos. |
| Documentos, voz e Sophia | Arquivos e extrações quando o recurso é acionado, áudio para transcrição quando a conversa por voz está ativa e textos para respostas da Sophia. | Descrever por operação o que é enviado, a quem, onde é processado e por quanto tempo. A [pseudonimização atual](27-pseudonimizacao.md) abrange certos números em textos e tem limites em arquivos, imagens, vozes e demais dados. |
| Movimentações, falhas e rastros | Eventos de operação, dados de diagnóstico e rastros técnicos apoiam prestação de contas e investigação de problemas. A auditoria pode manter cópias de registros por 90 dias conforme a regra em vigor no produto. | Conferir o conteúdo, a visibilidade e os prazos de cada mecanismo. A restrição administrativa dos registros de acesso se aplica também a consultas, relatórios e exportações desses dados. |

Inventário técnico inicial de destinatários para revisão. Supabase atende autenticação e armazenamento de registros centrais. Backblaze B2 guarda arquivos. O provedor de IA selecionado, o executor de documentos em GPU no RunPod e a ElevenLabs podem tratar dados conforme o fluxo acionado. A consulta de CEP usa ViaCEP quando solicitada. O inventário oficial deve confirmar contratos, localização de processamento, subprocessadores, políticas de retenção e mecanismo aplicável a cada transferência internacional. [Regulamento da ANPD sobre transferências internacionais](https://www.gov.br/anpd/pt-br/acesso-a-informacao/institucional/atos-normativos/regulamentacoes_anpd/resolucao-cd-anpd-no-19-de-23-de-agosto-de-2024).

## Ciência dos colaboradores

O texto será publicado em versões identificáveis e consultável antes da autenticação e pelo perfil. Após a autenticação, a ação **Confirmar ciência** registrará a conta, a versão exata e o horário do servidor. O registro comprova a ciência do aviso. Se um tratamento opcional tiver consentimento como base legal, ele terá manifestação específica, informação sobre as consequências da recusa e possibilidade de revogação. Alterações materiais no aviso podem pedir nova ciência. A primeira entrega preserva a navegação durante a revisão. Qualquer obrigatoriedade ficará para uma decisão própria. [LGPD, arts. 7º a 10 e 18](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).

A seção de direitos da versão oficial deve informar a organização controladora e um canal acessível para confirmação de tratamento, acesso, correção e demais solicitações cabíveis. Leads, clientes e outros titulares externos precisam receber a informação pelo canal em que se relacionam com a organização, mesmo sem conta no Edict. [LGPD, arts. 9º, 18 e 41](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).

## Retenção e autorização antes da ativação

- Para o histórico de acessos, validar o enquadramento da organização no art. 15 do Marco Civil. Quando aplicável, a lei prevê seis meses de guarda sob sigilo para os registros de acesso a aplicações de internet. Definir a cobertura efetiva dessa obrigação antes de usar somente eventos de login como fonte. Processos, documentos, RH e recibos de ciência precisam de prazos próprios. [Marco Civil, arts. 5º e 15](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2014/lei/l12965.htm#art15).
- Se a base avaliada for legítimo interesse, documentar finalidade concreta, necessidade do IP completo, impacto sobre colaboradores e salvaguardas. A LGPD exige base e retenção por finalidade, com eliminação ou outra destinação aplicável ao término do tratamento. [LGPD, arts. 6º, 7º, 10, 15 e 16](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm) · [Guia de legítimo interesse da ANPD](https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-lanca-guia-orientativo-sobre-legitimo-interesse).
- A consulta administrativa futura exige perfil ativo e permissão específica reservada a administradores. Antes de habilitá-la, assegurar que nenhuma escrita hoje disponível a usuários comuns em perfis ou catálogos permita que a própria pessoa se conceda esse acesso. Aplicar a verificação no servidor e no banco, com RLS e grants restritos. A decisão é localizada ao histórico de acessos e aos comprovantes de terceiros.
