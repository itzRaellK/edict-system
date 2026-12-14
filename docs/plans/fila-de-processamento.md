# Fila de processamento em segundo plano

## Primeira entrega

O backend usa BullMQ e Redis com AOF. A fila `edict-sophia` executa as conversas, `edict-operations` cuida da manutenção e `edict-processing` executa trabalhos em segundo plano. O primeiro tipo é `documents.process`, usado pelos pedidos do chat com anexos. O Redis guarda referências do pedido e a resposta final fica no histórico da conversa. O Desktop confirma o recebimento, mantém o compositor disponível e exibe a resposta quando o worker termina. O processamento continua com o Desktop fechado.

A fila documental aceita um trabalho ativo por vez e usa o perfil visual `single-4` do backend. O pod dedicado oferece até oito vagas de inferência. Pedidos comuns têm limite de dois minutos e o processamento ativo com anexos tem limite de 30 minutos. O tempo em fila fica fora desse limite. A inspeção de referência do Qwen3.6, com oito chamadas simultâneas, levou 819,55 segundos para 376 páginas.

Os contratos e as etapas abaixo descrevem a evolução prevista. Retomada por página, espera automática por GPU ou crédito, estimativa e integração com o sino seguem pendentes.

Em 12/12/2026, o teste no Electron confirmou o recebimento de um PDF fictício, uma resposta do chat durante o processamento e a entrega posterior na mesma conversa. Os testes com Redis confirmaram capacidade independente, deduplicação e limite de um trabalho ativo. Uma transação revertida no Supabase verificou que o registro documental mantém as três vagas de conversa disponíveis.

No Desktop, o painel de movimentações reúne anexos, envios, downloads e tratamentos. A consulta dos tratamentos usa o dono da conversa autenticado e recupera trabalhos ativos e conclusões da última hora, até 40 itens por consulta, com prioridade para os ativos. O painel mostra a etapa e a contagem medida pelo worker quando ela está disponível. Ao trocar de conta, o Desktop limpa as movimentações locais da sessão anterior e descarta respostas atrasadas. A resposta final do tratamento continua no chat de origem.

Cada envio aceito pela fila tem sua própria confirmação abaixo da mensagem de origem. A resposta final entra na sequência em que ficou pronta e indica o pedido a que se refere quando houve outras mensagens nesse intervalo. Em tratamento em segundo plano, os anexos oferecidos às ferramentas documentais vêm do pedido em execução.

O painel mostra até cinco linhas por vez. Um item concluído recebe um destaque discreto por cinco segundos, depois desliza para a direita e desaparece. Uma tarefa nova reabre o painel sem trazer de volta concluídos vencidos ou dispensados. Falhas permanecem visíveis até serem dispensadas.

O teste de 376 páginas em 12/12/2026 chegou ao salvamento em 13 min 34 s. A resposta falhou com `specialist_context_too_large` porque a entrada do coordenador incluía as medições de consumo por chamada. A contabilização passou a receber esses dados separadamente do relatório que a Sophia usa para responder.

Em outro lote de cinco arquivos, quatro leituras terminaram. A transcrição preliminar de um JPEG atingiu os 8.000 tokens de saída e interrompeu o lote antes do salvamento. A leitura agora tenta novamente só a imagem ou página afetada, com resposta curta e cobertura parcial. Se a transcrição curta de uma imagem também falhar, o tratamento em segundo plano mantém o original disponível para a inspeção visual. A inspeção de qualidade também admite uma tentativa curta por página quando a resposta vem truncada ou inválida.

A recuperação foi verificada com quatro JPEGs e um PDF fictícios. O teste simulou o corte na primeira transcrição de um JPEG, executou a leitura curta e a inspeção com o Qwen3.6 na GPU e completou o fluxo de preparação com agrupamento simulado e armazenamento em memória.

Depois do checkpoint `093c821`, pedidos claros de tratamento de PDFs e imagens passaram a dispensar a transcrição preliminar. A conferência identifica as páginas e o agrupamento produz os PDFs, retendo para revisão as páginas sem grupo seguro e preservando seus originais. O resumo de cada resultado usa o texto já disponível ou os fatos observados nas próprias páginas, com destaque para titular, filiação, números e emissão em identificações, e assunto, decisões, prazos e referências em processos administrativos. O contexto da pasta reutiliza esse resultado sem nova leitura visual. PDFs assinados são preservados byte a byte. Quando há texto legível suficiente em todas as páginas do PDF assinado, o Edict usa esse texto também para classificar e resumir o arquivo. Nos demais casos, o modelo visual faz a conferência.

Na validação da versão instalada do worker, quatro JPEGs e um PDF de duas páginas fictícios percorreram o tratamento com seis chamadas simuladas de conferência e zero chamadas de transcrição preliminar. O pod estava desligado, então essa rodada mediu a quantidade de chamadas do fluxo com respostas simuladas. O resumo é armazenado no contexto do documento na pasta do cliente. O chat conserva a confirmação do tratamento e os anexos preparados.

O padrão de escrita vale para todos os resumos documentais, tanto no tratamento quanto na leitura direta ou reaproveitada. O resumo contextualiza o documento em frases conectadas, com profundidade proporcional ao conteúdo e referências quando disponíveis. Os pontos complementares acrescentam fatos. A mesma resposta do modelo informa quais trechos são nomes de pessoas para ajustar a capitalização no resumo, sem transformar siglas ou alterar o OCR original. O padrão se aplica ao gerar contexto, sem reescrita em lote dos resumos já gravados.

Em 13/12/2026, a inspeção das 376 páginas e a consolidação do resumo terminaram, mas a publicação das 643 seções do contexto excedeu os 5 s padrão do Supabase. A gravação de 643 seções fictícias com a mesma função foi cancelada com 5 s e terminou em 51,7 s com um limite maior. A publicação de índices grandes passou a usar um limite de 120 s restrito à sua transação. O manifesto privado é preservado para que a indexação possa ser retomada sem repetir a inspeção nem a geração do resumo. Uma falha de publicação fica no rastro da tarefa e o resultado distingue PDFs salvos de contextos pendentes.

O resumo passou a ser publicado no Contexto antes da indexação semântica. O PDF assinado permanece byte a byte, e o contexto continua disponível por consulta direta mesmo com falha no índice. O resumo do PDF de 376 páginas foi restaurado do manifesto existente e conferido na visão da linha do tempo. O original manteve o mesmo arquivo e hash. A restauração não chamou o modelo visual nem o provedor de embeddings, e o índice desse documento ficou pendente.

Outra rodada de 376 páginas completou a inspeção, mas mostrou "O resumo automático ficou pendente" após um dos oito blocos da análise textual atingir 2.400 tokens de saída. O tratamento passou a refazer apenas a chamada incompleta com 4.800 tokens e a preservar os resumos dos blocos concluídos se um trecho ou a consolidação falhar. O resumo parcial informa quais limitações exigem consultar a leitura das páginas.

Depois do checkpoint `c86a954`, o tratamento extrai até oito fatos curtos por bloco (1.800 tokens de saída) e valida que cada referência pertence ao bloco. Uma chamada final recebe os fatos e as lacunas, escreve o resumo e cita as páginas (4.200 tokens de saída). Os fatos concluídos e o resultado da inspeção visual são gravados atomicamente no volume privado por usuário e conteúdo, com retenção de 24 horas. Uma nova tentativa com os mesmos arquivos reaproveita a inspeção concluída e extrai os blocos que faltaram. Se a análise não puder terminar, preserva a leitura e informa a pendência do resumo.

Na validação textual com 376 páginas sintéticas, o GPT-5.6 Sol extraiu 16 fatos em três blocos. Os blocos geraram 136 a 152 tokens de saída. A chamada final recebeu 801 tokens de entrada e gerou 252 tokens de saída. O teste de retomada simulou uma referência inválida, guardou os outros dois blocos e refez somente o bloco recusado antes da chamada final.

Após `8fb321a`, a extração de fatos e o resumo final passaram a usar a capacidade do provedor, sem o teto de saída definido pelo Edict nem esforço reduzido imposto ao modelo. A chamada final recebe os fatos e responde com até cinco linhas curtas, incluindo as referências disponíveis. O contrato armazena essas linhas juntas no resumo, sem encurtar a resposta. A Anthropic exige `max_tokens` e recebe o teto nativo de 128 mil tokens da família Claude 5.5 configurada.

Na validação desse contrato com 376 páginas fictícias, três chamadas extraíram 17 fatos e a chamada final produziu cinco linhas. A saída total reportada pela OpenAI para a chamada final foi de 296 tokens. O resumo citou a decisão registrada na última página.

Depois do checkpoint `5aa4258`, a inspeção do fluxo de tratamento usa visão como padrão. A triagem por OCR tradicional é acionada apenas nos testes e benchmarks que escolhem explicitamente essa estratégia. Texto já embutido no PDF continua disponível como fonte, sem OCR. Na titularidade, só entram CPF ou CNPJ com forma e dígitos verificadores válidos. Uma divergência em passaporte pede uma segunda leitura visual focada em nomes, sobrenome e CPF explicitamente identificado. A revisão distingue divergência confirmada de titularidade ainda incerta.

O tratamento organiza os arquivos por documento lógico. Páginas de uma mesma carta ou contrato podem citar pessoas diferentes. Quando a leitura identifica inequivocamente a pessoa principal, o título inclui seu nome em qualquer tipo documental. A pasta segue o cliente solicitado, e a identificação da pessoa no arquivo não exige confirmação. Um pedido explícito para manter tudo em PDF único preserva as páginas no conjunto. As relações são consultadas no Contexto com base nas fontes que registram cada papel, como o contrato que identifica um locatário.

Na validação com páginas fictícias, o GPT-5.6 Sol agrupou duas identidades separadamente, manteve as duas páginas de um contrato de locação juntas e identificou a titular de um título de eleitor. O resumo do contrato manteve os papéis de locadora ou locador e locatária ou locatário conforme a evidência recebida.

No worker atualizado, um passaporte fictício com divergência inicial simulada foi liberado após uma segunda leitura visual pelo Qwen3.6-35B Q4. O modelo confirmou os nomes e o sobrenome e deixou o CPF vazio. A chamada visual levou 1,4 s.

Em 13/12/2026, uma tarefa de cinco anexos falhou na preparação, antes da primeira chamada visual. O diagnóstico encontrou as 15 sessões do papel `edict_backend` ocupadas no Supabase e reproduziu a recusa por limite de sessões. A preparação passou a consultar os metadados dos originais em lote e as chamadas paralelas compartilham a leitura em andamento da chave de inferência. O Edict passou a informar o limite de conexões quando o Supabase o reporta. Com API e worker atualizados, a preparação dos metadados dos cinco anexos passou e oito leituras visuais fictícias simultâneas terminaram em 3,34 s. O conteúdo dos cinco anexos não foi reprocessado nesse diagnóstico.

A segunda tentativa chegou ao subagente de tratamento, onde o Supabase voltou a recusar conexões. A API e o worker agora usam até quatro conexões cada, com uma sessão aquecida por processo e descarte após 30 s de ociosidade acima desse mínimo. Checagens simultâneas de acesso e cancelamento do mesmo pedido compartilham a consulta em andamento. Um lote de cinco PDFs fictícios completou cinco inspeções visuais e o agrupamento em 21,1 s, com checagens reais no Supabase e entrega simulada.

Antes da leitura de PDFs e imagens pelo modelo próprio, o worker verifica se a GPU está disponível e se há tempo até um desligamento configurado. Um pod em modo manual sem horário de desligamento segue em uso até ser desligado pelo operador. Se já houver um horário manual próximo, o pedido recebe um aviso antes de ler páginas. A extensão de prazo só ocorre com o controle automático habilitado. Uma falha do modelo durante a leitura interrompe o pedido e aparece no painel como tratamento não concluído.

### Resumo factual do contexto (14/12/2026)

A anotação da pasta tem um parágrafo breve e uma lista de apontamentos. O tipo fica no cabeçalho. O parágrafo começa pelo dado principal e registra o que a equipe pode consultar depois. Numa identidade, entram titular, identificadores com os respectivos rótulos, filiação, órgão emissor e datas que constem. Num contrato, entram partes e papéis, objeto, valores, datas e obrigações relevantes. Num processo, entram assunto, número, pedido, decisão ou situação e prazos documentados.

A inspeção visual registra marcas como rubrica e selo ou texto de assinatura eletrônica. A extração preserva a diferença entre campo em branco, inscrição ilegível e dado que a leitura não localizou, e conserva números sem rótulo como tais. Quando há texto e inspeção da mesma página, o tratamento junta os dois com uma marca de origem para observações visuais. O caminho rápido de PDF assinado com texto completo só resume o que consta no texto. A descrição de uma marca visual não estabelece a validade de uma assinatura.

Em documentos de identidade, a ficha prioriza a legibilidade da assinatura do titular e informa separadamente a do expedidor ou da autoridade emissora. Registra o que se pode ler de cada traço, inclusive quando é legível apenas em parte ou quando se vê uma rubrica sem nome legível. Campo vazio e área fora de avaliação são situações distintas. O nome impresso e o carimbo são evidências separadas. Uma rubrica sem nome legível, por si só, não conta como defeito na imagem.

A lista pode localizar um campo ou trazer um detalhe de conferência, como um canto cortado ou um desfoque nas bordas da foto. Os achados de qualidade visual entram diretamente nos apontamentos com a página do PDF preparado. O parágrafo se concentra no conteúdo e diz qual dado essencial ficou ilegível quando isso afeta a leitura. O backend acrescenta as páginas dos fatos extraídos pelo modelo e descarta apontamentos com referência inexistente. O painel Contexto mostra os três primeiros e permite expandir os demais. Se a extração terminar sem fatos, o contexto informa a limitação e conserva os achados visuais. As novas instruções também orientam a leitura direta e reaproveitada. Os resumos existentes são reaproveitados conforme a regra de contexto por arquivo.

Uma identidade fictícia poderia ficar assim.

> A carteira identifica Lia da Costa, CPF [valor lido], com o campo RG em branco. Consta a filiação materna a Ana da Costa e o campo de filiação paterna está em branco. A carteira foi expedida pela PCMG e a assinatura da titular é legível como Lia da Costa.

- CPF, PG. 1
- Rubrica do expedidor, PG. 2
- Assinatura da titular legível, PG. 1
- Bordas da foto desfocadas, PG. 1

### Limites de escrita do contexto (14/12/2026)

O comprovante teve a extração recusada depois que a chamada concluiu com 474 tokens de saída. Um fato tinha 181 caracteres, e o esquema aceitava 180. O arquivo foi salvo com o resumo pendente. A revisão retirou as cotas de escrita documental, preservou as verificações de estrutura e referência e passou a entregar a ficha inteira ao painel e à consulta da Sophia. [Diagnóstico, limites atuais e cópias da ficha](limites-e-persistencia-do-contexto-documental.md)

## Contrato dos trabalhos

Uma fila de trabalhos da aplicação, `edict-processing`, usa o Redis existente. Cada tipo registra seu contrato de entrada, etapas, resultado, capacidade necessária e regras de retomada. O primeiro tipo é tratamento de documentos. O chat e a manutenção seguem usando as filas de execução existentes. Uma requisição da Sophia pode criar um trabalho e terminar assim que a criação tiver sido persistida.

| Registro proposto | Dados necessários |
| --- | --- |
| Trabalho | ID, tipo, versão do contrato, solicitante, conversa e pedido de origem, referências das entradas, estado de execução, etapa, contadores, prazo estimado quando houver, última tentativa, próximo horário de tentativa e referência do resultado. |
| Etapa | ID do trabalho, chave da etapa ou do intervalo de páginas, tentativa, estado, prazo da reserva de execução e referência do resultado parcial. |
| Evento de entrega | ID do trabalho, destinatário, destino no chat, tipo do evento e marca de entrega. A chave estável por trabalho e evento torna o envio repetível sem duplicar a mensagem. |

Os estados propostos são aguardando, em execução, aguardando recurso, concluído, falhou e cancelado. O estado de execução fica em campo próprio. Os registros de negócio seguem os campos universais de autoria e inativação. Proposta, estrutura e permissões passam por revisão antes da criação do schema.

O PostgreSQL guarda o estado consultável e a intenção de enfileirar, na mesma transação. Um despachante pode reconstruir os envios pendentes para o BullMQ. O Redis recebe IDs e metadados operacionais. PDF, imagens, texto e resultado ficam no armazenamento privado. O worker revalida o solicitante e os vínculos de acesso antes de ler ou publicar. A limpeza respeita as referências de trabalhos ativos e mantém a retenção prevista para resultados e arquivos.

## Tratamento e volta ao chat

1. A Sophia resolve os anexos e o destino e registra o trabalho. A resposta do turno traz o ID, o estado inicial e a confirmação de que vai avisar quando concluir.
2. O worker lê o PDF, conta as páginas e prepara a inspeção. Pode aproveitar texto embutido ou testar OCR de páginas escaneadas. Páginas que exigem análise visual passam pelo modelo disponível no pod.
3. O worker grava os resultados por intervalos. Depois, consolida titularidade, agrupamento e contexto com referências ao arquivo, à página física e ao hash do original. A publicação na pasta mantém as regras existentes de titularidade e confirmação.
4. Ao concluir, o worker publica um resumo persistente na conversa de origem, com acesso ao resultado. O sino pode mostrar o mesmo evento. A Sophia usa o resumo e as referências quando a pessoa volta a perguntar. A janela do chat pode estar fechada durante toda a execução.

Cada chamada tem tempo limite e cada etapa tem um checkpoint. O trabalho segue após a próxima tentativa sem refazer páginas confirmadas. Uma reserva expirada permite retomada depois da queda de um worker. O resultado e a publicação usam chaves idempotentes. Falta de GPU ou de crédito deixa o trabalho aguardando recurso, com retentativas espaçadas e aviso quando precisar de intervenção. Cancelamento e perda de autorização encerram o trabalho. As falhas seguem a captura central do Edict, com correlação pelo ID do pedido de origem.

## Capacidade da GPU

A configuração de partida da L40S é de **oito requisições visuais simultâneas no pod inteiro**. Um PDF ativo pode usar as oito. Dois PDFs podem avançar juntos com quatro cada, ou usar as vagas livres um do outro. O escalonador distribui vagas entre os trabalhos elegíveis e evita que um PDF longo ocupe toda a capacidade quando houver outros usuários na fila. O limite é compartilhado entre workers e também vale para caminhos visuais acionados pelo chat.

O limite inicial de ativação proposto é um trabalho documental por GPU até validar a concorrência e a retomada. Para liberar dois, medir oito vagas para um PDF por vez contra quatro para cada PDF em paralelo, com a mesma amostra e o mesmo gabarito. Agrupamento, OCR e preparação têm limites próprios porque concorrem por outros recursos. O worker mantém a GPU disponível enquanto houver páginas ativas, com desligamento após o período ocioso configurado.

A estimativa combina páginas por etapa, vazão observada no perfil ativo, trabalho à frente e aquecimento do pod. A interface pode exibir uma faixa e atualizar após a contagem de páginas e ao longo da execução. Durante falta de crédito ou capacidade, o estado de espera substitui a estimativa.

### Ensaio no pod dedicado

Dois PDFs fictícios de 16 páginas rasterizadas cada foram processados pelo Qwen3.6-35B Q4 no pod dedicado. A comparação usou o build atual do backend, desativou o cache de prompt por requisição e completou as 32 páginas nos dois regimes.

| Regime | Primeiro PDF pronto | Ambos prontos | Pico total de chamadas |
| --- | ---: | ---: | ---: |
| Um PDF por vez, oito chamadas | 26,78 s | 52,91 s | 8 |
| Dois juntos, quatro chamadas por PDF | 56,92 s | 56,92 s | 8 |

O segundo regime confirmou que dois documentos podem progredir juntos dentro do limite do pod. Nessa amostra curta, o regime sequencial entregou o primeiro e os dois documentos antes. A primeira validação da fila pode usar um documento por vez, com retomada e aviso de resultado. A decisão de intercalar PDFs de usuários diferentes depende de medições com cargas e tamanhos representativos.

## Validação antes de ativar o fluxo

- Dois PDFs fictícios com conteúdo diferente, processados sequencialmente e em paralelo. Medir vazão total, tempo de cada PDF, erros, VRAM e volume máximo de requisições ativas.
- PDFs escaneados reais fornecidos para o teste, incluindo páginas retas, giradas e de baixa legibilidade. Comparar texto, nome e CPF/CNPJ, orientação e evidência por página no OCR e na visão. O PDF pessoal da rodada anterior tem autorização restrita ao pod em que foi testado.
- Reiniciar o worker durante um documento e conferir retomada, entrega única e preservação de acesso. Simular falta de GPU ou crédito. Verificar que uma conversa nova continua respondendo enquanto o trabalho anterior executa.
