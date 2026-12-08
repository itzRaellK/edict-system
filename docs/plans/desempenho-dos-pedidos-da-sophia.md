# Plano: desempenho dos pedidos da Sophia

Data: 08/12/2026. Estado: **itens 1 a 4 implementados em 08/12/2026**, aguardando medição de ponta a ponta pelo app. As medições abaixo foram feitas no worker local (Docker), com o modelo real e o Supabase em `us-west-2`.

## Problema

Pedidos de cadastro em lote (por exemplo, 10 leads) levam de 25 a 30 s. Os pedidos comuns também parecem lentos. Parte do tempo é dos modelos; parte é do nosso fluxo.

## Medições

| Etapa | Tempo | Origem |
| --- | --- | --- |
| Decisão da Sophia (`terra`, ~9,5 mil tokens de entrada) | ~7 s | modelo |
| Subagente de cadastros monta a proposta de 10 leads (`sol`) | ~8,6 s | modelo |
| Segunda rodada do subagente, só para concluir depois da ferramenta | ~2 s | fluxo |
| Resposta final da Sophia depois da delegação, descartada quando há cartão de cadastro | ~5–7 s | fluxo |
| Consulta ao Supabase pelo pooler (ida e volta) | 220–880 ms | conexão |
| Abertura de conexão nova com o banco | 5,1 s | conexão |

O preparo de um lote faz consultas em sequência: uma por opção de catálogo (tipo de ação, cidade, situação), além das de clientes, leads, sessão e transação. Com a latência atual, essas consultas somam vários segundos.

## Ataque

1. **Sem resposta final redundante.** Quando o subagente de cadastros prepara um cartão, a Sophia não faz a chamada de resposta final, porque o texto dela seria substituído pelo texto fixo do cartão ("Preparei N leads para revisão."). Ganho esperado: 5–7 s por pedido de cadastro.
2. **Subagente conclui com a proposta.** Quando a ferramenta de cadastro devolve uma proposta pronta, o subagente encerra sem a segunda rodada do modelo. Esclarecimentos (dado faltando, canal, ambiguidade) continuam passando pelo modelo. Ganho esperado: ~2 s.
3. **Consultas do lote agrupadas.** O preparo busca de uma vez todas as opções citadas no lote (um `ANY` por campo) e mantém uma consulta para clientes e uma para leads. Ganho esperado: de ~15 idas e voltas para 3 ou 4 num lote de 10.
4. **Conexão com o banco.** Investigar os 5 s de abertura de conexão: resolução de nome (DNS e IPv6 no Docker), TLS e autenticação pelo pooler (Supavisor). Comparar o pooler em modo sessão (5432) e em modo transação (6543), e a conexão direta, se houver IPv4. Também manter conexões aquecidas, para que o primeiro pedido depois de um período ocioso não pague a abertura. Qualquer troca de modo de conexão preserva o papel `edict_backend`, o TLS com certificado e o `set_config` local à transação.

## Fora do escopo

- Trocar os modelos ou reduzir o raciocínio, porque isso afeta a qualidade.
- Streaming parcial da resposta. O contrato atual usa resposta estruturada inteira.

## Investigação da conexão (item 4)

Medido no worker em 08/12/2026:

| Medida | Resultado |
| --- | --- |
| DNS do pooler | 5–244 ms, só IPv4 |
| TCP até o pooler | 231 ms (distância Brasil → `us-west-2`, piso físico) |
| Sessão nova no pooler em modo sessão (5432): TLS e autenticação | 1,6 a 6,1 s, variável |
| Pooler em modo transação (6543) | 4,7–5,5 s para conectar, 320–450 ms por consulta: sem ganho |
| Conexão direta ao banco | inviável: o host direto só tem IPv6, e o Docker local não tem IPv6 |

Conclusões: o modo de conexão fica como está (pooler em modo sessão, papel `edict_backend`, TLS com certificado). O ganho está em não abrir sessão durante um pedido e em fazer menos idas e voltas. Migrar o projeto Supabase para São Paulo (`sa-east-1`) reduziria a ida e volta de ~230 ms para algumas dezenas, mas é uma migração de projeto e exige decisão própria.

## Resultado

1. **Resposta final redundante removida.** Um resultado de especialista pode vir marcado como final (`final`). Quando todos os resultados da rodada são finais, a Sophia encerra com eles, sem outra chamada ao modelo.
2. **Subagente conclui com a proposta.** Uma ferramenta pode encerrar o subagente (`conclude`). O cadastro usa isso quando a proposta fica pronta. Esclarecimentos continuam com o modelo. Teste: um pedido de cadastro faz só duas chamadas, a decisão da Sophia e uma rodada do subagente.
3. **Consultas do lote agrupadas.** As opções de catálogo do lote inteiro saem em até duas consultas, uma para nomes exatos e outra para correspondências parciais. As comparações ignoram acentos e maiúsculas: "pensao" encontra "Pensão por morte" e "teofilo otoni - mg" encontra "Teófilo Otoni - MG". Na correspondência parcial, as palavras valem em ordem e no começo de uma palavra: "aposentadoria idade" encontra "Aposentadoria por idade", mas não "…incapacidade…". Um nome ambíguo ("auxilio") lista as opções no item. Preparo real de 10 leads: ~2 s.
4. **Sessões aquecidas.** A API e o worker abrem três sessões cada na inicialização (`warmConnections`), não as fecham por ociosidade (`min`), usam keepalive TCP e conferem as sessões a cada 60 s fora dos pedidos (`keepDatabaseWarm`). Os scripts de verificação não aquecem. Conferido: 6 sessões ociosas do `edict_backend` no pooler.

5. **Confirmação em uma instrução.** Ao confirmar, o lote inteiro vai num único `INSERT` (de `jsonb_to_recordset`). CPFs que viraram cliente são recusados antes, numa consulta, e o modo item a item fica só para recusas raras. Medido no banco real (com ROLLBACK): 10 leads em 0,7 s; 10 com um CPF de cliente em 1,4 s. Antes, a gravação item a item passava de 15 s, estourava o prazo da ponte e a tela mostrava erro mesmo com os leads gravados. A ponte do desktop também dá 60 s à confirmação de cadastro.

Estimativa para um lote de 10 leads: de ~25–30 s para ~15–18 s. O restante é o tempo dos modelos (decisão da Sophia e montagem da proposta).

## Capacidade (08/12/2026)

Limites revistos para muitos usuários ao mesmo tempo: papel `edict_backend` com até 40 conexões, 15 por processo e 12 pedidos simultâneos da Sophia no worker. Detalhes e decisões pendentes (compute do Supabase e migração para `sa-east-1`) em `docs/application/14-ambiente-backend-local.md`, seção "Capacidade de conexões e de pedidos".

## Acompanhamento

O log `provider.completed` registra duração e tokens de cada chamada, e `provider.incomplete` registra status e motivo de respostas incompletas, sem conteúdo. Os resultados de cada item serão registrados aqui quando concluídos.
