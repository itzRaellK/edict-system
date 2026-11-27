# Controladoria de comunicações e protocolo

O usuário descreveu a controladoria como responsável por acompanhamento diário de e-mails administrativos previdenciários, assuntos de benefícios do INSS e intimações. Também participa da montagem e distribuição dos processos e da preparação dos arquivos para os tribunais.

## Recebimento e identificação das comunicações

Como proposta, reunir comunicações autorizadas e identificar sua origem, data, anexos, assunto, cliente, demanda e processo relacionado. O canal de entrada não precisa ser o único: o usuário informou e-mails e intimações, mas os sistemas e caixas concretos ainda não foram relacionados.

A IA pode sugerir classificação, produzir resumo e apontar possível exigência, resultado ou tarefa. A correspondência com o processo precisa ser conferida em situações ambíguas. Uma mensagem não deve ser vinculada apenas porque contém um nome semelhante ao do cliente.

O acompanhamento é uma rotina diária relatada pelo usuário. Frequência técnica de consulta, mecanismo de integração e eventual agendamento automático ainda não foram definidos nem ativados.

## Tratamento e encaminhamento

Preservar a mensagem ou referência de origem e os anexos necessários. Separar recebido, identificado, encaminhado e tratado, como estados a detalhar. Ler ou resumir uma comunicação não significa concluir a obrigação nela descrita.

Uma comunicação pode gerar tarefa para análise, requerimentos, reanálise, atendimento ou acompanhamento judicial. Registrar o responsável, o motivo e a informação necessária para a próxima ação.

Se houver prazo, manter a fonte, o acontecimento que o originou e a regra usada para propor o registro. A contagem e a confirmação do prazo precisarão de critérios específicos e conferência do responsável. Nenhum prazo legal, calendário, regra de contagem ou SLA foi definido nesta etapa.

## Montagem do material

A controladoria organiza o conjunto destinado ao sistema administrativo ou judicial: peças, documentos, contratos, laudos e complementos aplicáveis. Conferir a versão, o titular ou vínculo de terceiro, páginas, ordem, classificação e pendências relevantes.

A IA pode preparar checklist e apontar divergências. A origem das peças e sua revisão devem ser distinguíveis. O conjunto considerado pronto precisa ficar identificado, permitindo saber o que efetivamente foi enviado e por quem.

## Adequação e compactação de arquivos

O usuário destacou a necessidade de conferir e compactar arquivos para envio aos tribunais. A proposta é manter regras por sistema de destino, tribunal e versão: formatos aceitos, tamanho, número de arquivos, ordem e demais condições aplicáveis. Não há limites numéricos ou um formato único estabelecido para o produto.

O objetivo é atender aos requisitos efetivos do destino. Não pressupor que compactação signifique reunir os arquivos em ZIP. Redução de tamanho, conversão ou divisão em volumes serão avaliadas quando necessárias e permitidas para aquele envio.

Preservar o original e gerar cópias preparadas, relacionadas à sua origem. Conferir páginas, legibilidade, conteúdo e tamanho após a transformação. Evitar modificar silenciosamente materiais já assinados ou liberar um conjunto apenas por ter ficado menor.

Como referência de que os requisitos são apresentados pelo próprio sistema, o [guia do PJe publicado pelo TJCE](https://portal.tjce.jus.br/uploads/2022/01/MELHORIAS-DA-NOVA-VERSAO-PARA-USUARIOS-EXTERNOS-PJE.pdf) orienta consultar os arquivos suportados na interface. A parametrização do produto precisará da regra vigente em cada destino, sem reaproveitar um limite antigo de outro tribunal.

## Distribuição e confirmação

O desktop é a plataforma prevista para automatizar a interação com elementos do navegador Chromium usando Selenium. Portais, operações e autenticação serão detalhados por integração; não há execução em tribunal nesta fase.

Uma tarefa de envio deve distinguir preparado, em execução, aguardando intervenção, confirmado e falhou, como proposta. Guardar referência ao resultado e comprovante efetivo quando disponível. Um clique ou uma resposta intermediária não basta para marcar distribuição concluída.

Se houver falha ou timeout, consultar o estado antes de repetir para evitar envio duplicado. O lote, seus arquivos e o resultado precisam permanecer relacionados ao processo e ao contexto do cliente.

Ver [eventos e automações](../harness/eventos-e-automacoes.md) e [base jurídica](../knowledge/readme.md). Integrações de e-mail, regras de prazo, divisão de responsabilidades e critérios de liberação continuam em descoberta.
