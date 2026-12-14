# Plano: controle dos pods do RunPod (página Integrações)

Proposta registrada em 11/12/2026, a pedido do usuário. **Etapas 1 a 3 implementadas em 11/12/2026** (estado, ligar e desligar, horário e Automático vindos do banco); a etapa 4 (saldo e gastos) aguarda a permissão Billing. Substitui a ideia anterior de uma aba GPU na Auditoria: a Auditoria fica só para acompanhar eventos.

## Objetivo

Uma aba **RunPod** em Configurações para controlar os pods de GPU (hoje, o que lê documentos com o modelo próprio): ver o estado, ligar e desligar à mão, ativar o controle automático com horário configurável e acompanhar saldo e gastos.

## O que já existe

- **Schema `runpod`** (aplicado em 10/12/2026): `pods` (configuração: automático, `start_time`, `stop_time`, `weekdays`, `idle_minutes`), `balances` (saldo) e `charges` (gasto por período), com views e a RPC `charge_totals`. Pod `4aiuw7hmsygvcr` cadastrado, automático desligado, das 7h às 19h, de segunda a sexta.
- **Backend** (`integrations/runpod.ts`): API REST v2 do RunPod com a chave `RUNPOD_API_KEY` do Vault (permissão Pods). Já sabe ler o estado do pod, ligar com horário de parada (`stopAt`), estender a parada e esperar o modelo responder. Até 11/12/2026, o controle automático ficava desligado por `pod.automatic=false` em `settings.ts`; agora vem de `runpod.pods.automatic`.

## Aba RunPod

1. **Estado do pod:** ligado, parado ou ligando, a GPU e há quanto tempo está ligado. Lido da API do RunPod na hora em que a aba abre e ao atualizar; não é gravado.
2. **Ligar e Desligar** (manual): para testar quando precisar. Ligar à mão não define horário de parada automática; o pod fica ligado até alguém desligar (ou até o automático, se estiver ativo).
3. **Automático** (chave): liga o pod no horário configurado e o desliga no fim do horário ou depois de `idle_minutes` sem uso fora dele. Desligado por padrão.
4. **Horário:** hora de ligar e de desligar (padrão 7h às 19h) e dias da semana, sempre em horário de Brasília. Gravados direto em `runpod.pods` pelo desktop (escrita direta, grants por coluna, audit pelo trigger único).
5. **Saldo e gastos:** saldo atual e gasto do dia e do mês (`charge_totals`), com o histórico paginado em tabela. Requer a permissão **Billing → Read** na `RUNPOD_API_KEY`.

## Backend

- **Rotas da API** (a chave do RunPod não sai do backend): estado do pod, ligar, desligar e sincronizar saldo e gastos. Cada ação grava um evento no audit.
- **Configuração vinda do banco:** o controle automático passa a ler `runpod.pods` (automático, horário, dias, minutos sem uso) em vez das constantes `pod.id`, `pod.hours`, `pod.automatic` e `idleMinutes` de `settings.ts`, que saem. Ficam em `settings.ts` só o endereço da API e os intervalos técnicos.
- **Agendamento sem pessoa na sessão:** o worker liga o pod no horário e sincroniza saldo e gastos. Para ler a configuração e gravar sem sessão, uma função restrita ao `edict_backend` (decisão a tomar na implementação).
- **Leitura de documento com o pod parado:** com o automático ativo, liga e espera, como o código já faz. Com o automático desligado, a leitura falha como provedor indisponível e a pessoa liga pela aba.

## Como ficou (11/12/2026)

- **Banco:** `runpod.backend_pods()` (SECURITY DEFINER, só `edict_backend`) entrega a configuração dos pods ativos sem pessoa na sessão. O backend guarda por um minuto, então uma mudança na aba chega à leitura e ao agendamento em até um minuto.
- **Backend:** `RunPodControl` lê o pod e o horário do banco. Rotas `GET /v1/runpod/pods/:id` (estado), `POST …/start` e `POST …/stop`, com audit `runpod.pod_start`/`runpod.pod_stop`. Ligar à mão não define `stopAt` (com o automático ativo, usa o do horário). O worker confere a cada 5 minutos e liga o pod nos 5 minutos antes da hora de ligar, nos dias marcados, com `stopAt` no fim do horário; o uso empurra o `stopAt` só com o automático ativo. GPU indisponível no RunPod devolve `gpu_unavailable`.
- **Desktop:** a aba saiu de Configurações e virou a primeira da página **Integrações** (sidebar, abaixo da Auditoria; `#/integracoes/runpod`), no molde comum a todas as integrações: cartões de resumo (pods ligados, custo por hora agora, automático), tabela de pods (estado, GPU, custo por hora, horário do automático, atualizado em) com Ligar/Desligar e editar, e modal com Automático, hora de ligar e de desligar (30 em 30 min), minutos sem uso e dias, gravados direto em `runpod.pods`. Enquanto um pod liga, o estado é lido a cada 10 s. A aba Integrações de Configurações passou a se chamar Secrets.
- **Billing:** a `RUNPOD_API_KEY` foi recriada com Pods (leitura e escrita) e Billing → Read em 11/12/2026; `GET /v2/billing/pods?bucketSize=day` responde com os gastos por dia. O endpoint do saldo ainda será localizado na etapa 4.

## Criar um pod de documentos no Edict (14/12/2026)

Em Integrações → RunPod, o botão de adicionar abre a lista de GPUs NVIDIA de pelo menos 48 GB com disponibilidade no Secure Cloud, com preço em USD por hora, data center e estoque. A consulta usa o catálogo oficial `GET /v2/catalog/gpus` com disponibilidade para Pods e exige `catalog:read`. As ofertas ficam ordenadas por preço e o backend consulta de novo a disponibilidade e o valor escolhido antes de solicitar a criação.

O inventário da página também mostra apenas pods confirmados como Secure Cloud. O seletor de oferta fica em um diálogo curto, com atualização no cabeçalho.

**Criar e ligar** usa o perfil do Qwen3.6 já validado. O backend envia a imagem fixa, o launcher versionado, o volume global de pesos e a chave de inferência do Vault. O Electron cadastra o novo pod direto em `runpod.pods` com a sessão da pessoa e o controle manual. O trigger registra o cadastro no audit. A solicitação usa um identificador estável para recuperar um pod já criado quando se tenta concluir o vínculo de novo. Um pod cadastrado fica elegível para leitura assim que o modelo responde. A criação não troca o cadastro de um pod anterior nem o exclui.

O custo da GPU enquanto o pod estiver ligado e o armazenamento são cobrados pela RunPod. A criação depende de capacidade no instante da colocação. Neste fluxo, uma recusa por falta de capacidade volta para a seleção de oferta.

## Ordem

1. Rotas do backend: estado, ligar e desligar manual.
2. Aba RunPod em Configurações: estado, botões e horário editável.
3. Configuração do automático vinda do banco e a chave Automático.
4. Saldo e gastos, depois da permissão Billing.
