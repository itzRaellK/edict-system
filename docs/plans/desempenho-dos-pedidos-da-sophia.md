# Plano: desempenho dos pedidos da Sophia

Data: 08/12/2026. Estado: **em execução**. As medições abaixo foram feitas no worker local (Docker), com o modelo real e o Supabase em `us-west-2`.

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

## Acompanhamento

O log `provider.completed` registra duração e tokens de cada chamada, e `provider.incomplete` registra status e motivo de respostas incompletas, sem conteúdo. Os resultados de cada item serão registrados aqui quando concluídos.
