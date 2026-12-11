# Plano: controle dos pods do RunPod em Configurações

Proposta registrada em 11/12/2026, a pedido do usuário. **Ainda não implementada.** Substitui a ideia anterior de uma aba GPU na Auditoria: a Auditoria fica só para acompanhar eventos.

## Objetivo

Uma aba **RunPod** em Configurações para controlar os pods de GPU (hoje, o que lê documentos com o modelo próprio): ver o estado, ligar e desligar à mão, ativar o controle automático com horário configurável e acompanhar saldo e gastos.

## O que já existe

- **Schema `runpod`** (aplicado em 10/12/2026): `pods` (configuração: automático, `start_time`, `stop_time`, `weekdays`, `idle_minutes`), `balances` (saldo) e `charges` (gasto por período), com views e a RPC `charge_totals`. Pod `4aiuw7hmsygvcr` cadastrado, automático desligado, das 7h às 19h, de segunda a sexta.
- **Backend** (`integrations/runpod.ts`): API REST v2 do RunPod com a chave `RUNPOD_API_KEY` do Vault (permissão Pods). Já sabe ler o estado do pod, ligar com horário de parada (`stopAt`), estender a parada e esperar o modelo responder. O controle automático está desligado por `pod.automatic=false` em `settings.ts`, até este painel existir.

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

## Ordem

1. Rotas do backend: estado, ligar e desligar manual.
2. Aba RunPod em Configurações: estado, botões e horário editável.
3. Configuração do automático vinda do banco e a chave Automático.
4. Saldo e gastos, depois da permissão Billing.
