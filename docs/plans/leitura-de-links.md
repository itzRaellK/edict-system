# Leitura de links pelos agentes

Proposta de 20/12/2026, ainda não implementada. O usuário pediu para registrar a ideia e deixar a construção para depois.

## Objetivo

Permitir que a Sophia e os subagentes abram um link, leiam a página e respondam com base nela. Hoje nenhum agente do Edict tem essa ferramenta: um link no chat ou num treinamento chega ao modelo só como texto.

Primeiro caso de uso: consulta de jurisdição. A pessoa pergunta qual é a jurisdição de Governador Valadares, o agente encontra a orientação com o link, abre a página, localiza a cidade e a Sophia responde citando a página.

## Ferramenta própria

A leitura fica numa ferramenta do nosso backend, disponível no catálogo comum de leitura. Ela funciona com qualquer provedor de modelo. A busca aberta na internet, oferecida pelos provedores com custo por uso, pode ser avaliada depois, para quando não houver link.

## Quais links podem ser abertos

O usuário não quer aprovar site por site. Colocar o link já é a permissão, sem lista de liberação.

| Origem do link | Comportamento proposto |
| --- | --- |
| Cadastrado numa orientação do escritório | Abre direto |
| Colado no chat pela pessoa | Abre direto |
| Dentro da página aberta, no mesmo site | Abre, para chegar à informação |
| Leva a outro site ou foi sugerido pelo modelo | A Sophia mostra o link e abre se a pessoa pedir |

O último caso evita endereços inventados e impede que uma página induza o agente a enviar dados de clientes dentro de um endereço.

## Leitura

1. O backend abre o link e identifica se é uma página ou um PDF.
2. Extrai o texto e as tabelas, sem menus e propagandas.
3. O agente procura o que foi pedido e pode seguir para outra página do mesmo site.
4. A resposta cita o link e a data da consulta. Se a informação não estiver na página, a Sophia diz que não encontrou, sem completar de memória.

## Cuidados

- Bloquear endereços internos da rede e do servidor, inclusive depois de redirecionamentos.
- Limitar tempo, tamanho e quantidade de páginas por pedido.
- Tratar o conteúdo da página como dado. Ele não altera instruções, não autoriza ações e não vira memória ou treinamento sem confirmação.
- Não enviar dados de clientes no endereço.
- Registrar falhas pela captura comum, conforme a skill `edict-observability`.

## Limites conhecidos

- Páginas que montam o conteúdo na hora ou exigem preencher uma busca podem voltar vazias na leitura simples. Elas pedem um navegador automatizado, que pela decisão atual é exclusivo do desktop.
- Páginas com login ou captcha ficam de fora. A Sophia avisa que não conseguiu abrir.

## Antes de construir

- Receber o link usado hoje para consultar a jurisdição e verificar se a leitura simples basta.
- Definir onde os links ficam cadastrados. As skills da Sophia foram removidas em 20/12/2026; a futura tabela de prompts e documentos dos agentes é candidata.
