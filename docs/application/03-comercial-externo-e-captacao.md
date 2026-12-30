# Comercial externo e estrutura de captação

O comercial externo é o ponto de partida proposto pelo usuário para desenvolver o ecossistema do escritório. O objetivo inicial é organizar a captação, os leads, os documentos e a passagem para o cadastro de clientes, preservando os vínculos necessários às etapas seguintes.

## Ecossistema informado pelo usuário

O trabalho abrange prospecção, atendimento, análise, reanálise, monitoramento, finalização e recebimento. Cada setor responde por sua parte na esteira. O recebimento inclui envio de boletos e uso do Asaas. Essa descrição estabelece o contexto do produto; os fluxos de cobrança serão detalhados em outro tópico.

O usuário deseja agentes responsáveis por partes desse ecossistema, integrados para apoiar o trabalho completo. A divisão dos agentes, sua execução e sua coordenação permanecem em definição. O fluxo de trabalho precisa manter continuidade independentemente de qual agente ou colaborador o atende.

Nesta documentação, fluxo ou etapa significa o andamento do trabalho. Demanda jurídica significa uma possibilidade identificada para uma pessoa. Processo jurídico significa o acompanhamento administrativo ou judicial correspondente, quando existir. Esses termos evitam confundir o trabalho interno com um processo jurídico formal.

## Rotina atual de captação

O comercial externo se desloca para regiões com apoio de guias. Preenche formulários para identificar possíveis demandas, recebe documentos e contratos assinados e tira fotos. Ao retornar ao escritório, costuma enviar os documentos digitalizados ao Google Drive.

O usuário posteriormente definiu mobile como uma das plataformas do produto, prevendo seu uso principalmente pelo comercial externo durante as visitas. O fluxo atual de envio após o retorno permanece como contexto da rotina; a proposta futura inclui captura e envio pelo mobile. Dispositivos, conexão e operação offline ainda serão detalhados. Desktop será desenvolvido primeiro. Ver [plataforma mobile](../reference/platforms/mobile/readme.md).

O externo também pode atender um agendamento feito pelo comercial online após contato telefônico. A continuidade entre as duas equipes está em [comercial online e integração com o externo](05-comercial-online-e-integracao-com-externo.md). Captação direta e encaminhamento do online são caminhos do mesmo ecossistema; não implicam duplicar o cadastro da pessoa.

A visita presencial e o envio organizado de documentos, fotos, contratos, áudios e vídeos, com contexto unificado para análise, foram detalhados pelo usuário em 27/11/2026. Ver [visita externa e preparação do contexto](07-visita-externa-documentos-e-contexto.md).

## Recorte inicial do cadastro de lead

O usuário pediu começar de forma simples, apenas documentando os campos abaixo. Os nomes são ilustrativos; tipos, obrigatoriedade, validações e regras de relacionamento ainda não estão fechados.

| Campo em discussão | Finalidade |
| --- | --- |
| `id` | Identificar o registro do lead |
| `nome` | Nome da pessoa |
| `cpf` | CPF informado |
| `telefone` | Telefone de contato |
| `guia_id` | FK para o cadastro do guia |
| `tipo_captacao_id` | FK para o cadastro do tipo de captação |
| `criado_por` | Identificar quem criou o registro |
| `atualizado_por` | Identificar quem realizou a última atualização |
| `criado_em` | Data e hora da criação |
| `atualizado_em` | Data e hora da última atualização |

Guia e tipo de captação são cadastros relacionados, ainda sem detalhamento de seus próprios campos. Quem criou o registro pode ser diferente de quem captou; não equiparar automaticamente esses conceitos.

Endereço, cidade, região, origem comercial, possíveis demandas e documentos fazem parte do contexto já informado, mas não serão acrescentados à tabela inicial do lead neste recorte. Situação comercial, data de conversão e referência ao cliente também ficam para discussão posterior, sem ampliar agora a lista de campos.

A direção revisada em 30/11/2026 é soft delete para operações comuns autorizadas, hard delete somente por papel admin e eventos no schema `audit`. O domínio comercial permanece futuro; a modelagem recomeçou por `users`. Ver [exclusão e auditoria](../plans/exclusao-e-log-de-movimentacoes.md).

O lead é a etapa anterior à condição de cliente. O usuário quer organizar leads e clientes de forma independente na operação. Segundo a regra informada, o lead vira cliente com o enriquecimento das informações pessoais, o recebimento de documentos e a assinatura dos contratos. A documentação pode estar incompleta no momento da conversão.

Os campos mínimos do cadastro, os documentos que precisam ter sido recebidos e os contratos aplicáveis ainda serão detalhados. Também não foi definido se a conversão será acionada por uma pessoa ou executada automaticamente após validação das condições.

## Estrutura de cadastro proposta

| Conceito | Responsabilidade |
| --- | --- |
| Pessoa | Titular das informações coletadas; conceito do domínio, sem exigir uma terceira tabela de pessoas |
| Lead | Registro da captação e qualificação, incluindo contatos que podem nunca se tornar clientes |
| Cliente | Cadastro enriquecido da pessoa que estabeleceu a relação com o escritório |
| Demanda ou oportunidade jurídica | Registrar a necessidade identificada, ramo, tipo de ação, relato e situação da avaliação |
| Documento | Vincular fotos, formulários, contratos e demais arquivos à pessoa e à demanda pertinente |
| Registro de captação | Preservar quem captou, guia, região e contexto da origem |

O usuário propôs separar efetivamente leads e clientes e vinculá-los por chave estrangeira. A direção atual de modelagem usa duas tabelas principais, `leads` e `clientes`, com seus próprios campos, regras e ciclos de trabalho. Leads que não convertem permanecem apenas em `leads`. Uma tabela adicional de pessoas não é exigida por esse desenho.

Para uma etapa posterior, foi sugerida `leads.cliente_id` como referência opcional para `clientes.id`. Esse campo não integra o recorte mínimo atual. Na discussão da conversão, avaliar criar o cliente ou identificar um existente, vincular os registros e preservar origem e histórico, sem fechar agora os campos ou o mecanismo.

Essa direção da chave permitiria que diferentes registros de captação apontassem para o mesmo cliente, se a operação exigir. O tratamento de recapturas e duplicidades ainda será detalhado. Não criar automaticamente um segundo cliente para uma pessoa que já possui cadastro, nem unir pessoas apenas por semelhança de nome ou telefone.

Proposta de consistência: os dados atuais da pessoa são mantidos no cliente após a conversão; os dados coletados no lead preservam o contexto da captação. Correções e enriquecimento precisam de regras explícitas para não formar dois cadastros atuais divergentes. A conversão deve concluir a criação ou identificação do cliente e o vínculo do lead como uma operação consistente, sem duplicar clientes ao repetir uma solicitação.

Documentos e demandas já coletados devem continuar acessíveis pela relação entre os registros, sem copiar os arquivos apenas por causa da conversão. A associação exata de documentos, contratos e demandas será detalhada no esquema físico.

Demandas, documentos, contratos e histórico podem ter registros relacionados próprios. A situação da captação é separada do andamento de cada demanda. Caso um cliente apresente uma nova demanda, a proposta é abrir essa oportunidade vinculada ao cliente, preservando seu cadastro.

Uma pessoa pode ter mais de uma necessidade identificada: propõe-se permitir várias demandas por pessoa, cada uma com sua classificação e andamento. A regra de múltiplas demandas e a relação entre conversão comercial e contratação de cada demanda ainda precisam de confirmação.

## Ramo e tipo de ação

Manter um catálogo configurável de ramos e tipos de ação. Cada tipo de ação pertence a um ramo, como proposta inicial. Os ramos conhecidos são previdenciário, consumidor e trabalhista; os tipos de ação concretos ainda serão informados pelo escritório.

O ramo e o tipo de ação ficam na demanda, sem limitar uma pessoa ou cliente a um único ramo. Informações ainda desconhecidas devem poder permanecer pendentes de classificação. O setor do colaborador continua sendo apenas seu vínculo cadastral; acesso a esses registros depende das permissões.

## Cadastro enriquecido do cliente

Partir dos dados já obtidos no lead e complementar a identificação, os contatos e o endereço completo: CEP, logradouro, número, complemento, bairro, cidade e UF. Registrar separadamente a pessoa que captou e o guia que ajudou na captação, mesmo quando eventualmente coincidirem.

Campos adicionais podem variar conforme o ramo e o tipo de ação. A proposta é usar formulários configuráveis sobre o cadastro do cliente e os dados específicos da demanda, aproveitando as informações coletadas no lead. A lista de campos e a obrigatoriedade por etapa ainda serão definidas.

Preservar a origem comercial ao longo da conversão. Responsável atual pelo atendimento e pessoa que captou são conceitos distintos; mudar o responsável não deve sobrescrever a origem.

## Documentos e dados centrais

Proposta: manter tabelas separadas de leads e clientes, vinculadas por chave estrangeira, além de demandas e referências de documentos no Supabase. O SQLite pode guardar rascunhos locais; funcionamento em campo, sincronização e resolução de duplicidades ainda serão discutidos.

O usuário informou que os documentos identificados e nomeados são enviados a um Drive compartilhado do Google, com estrutura interna existente. Essa organização permanece para detalhamento posterior, sem definir ou executar mudanças. Ver [documentação do cliente e Drive](04-documentacao-do-cliente-e-drive.md).

## Possibilidades de auxílio por agentes

Avaliar preenchimento assistido, extração de dados de formulários e fotos, sinalização de campos ausentes e possíveis duplicidades, organização de documentos e preparação do resumo para o próximo setor. Identificação de ramo e tipo de ação pode começar como sugestão para conferência do responsável.

Essas capacidades ainda são propostas. A automação não deve transformar uma hipótese em demanda aprovada nem converter o lead em cliente sem o evento e as regras definidos pelo escritório. Agentes compartilham registros autorizados e histórico de encaminhamento; não dependem apenas de conversas entre si para manter o andamento do trabalho.

## Detalhamento pendente da conversão

Os critérios gerais estão informados: enriquecimento cadastral, recebimento de documentos e assinatura dos contratos, admitindo documentação incompleta. Detalhar posteriormente os requisitos mínimos para tornar a validação operacional. Leads e clientes permanecem separados na discussão, e o usuário pediu manter apenas o recorte mínimo do lead por enquanto. Nenhum esquema físico ou mecanismo de conversão está fechado.
