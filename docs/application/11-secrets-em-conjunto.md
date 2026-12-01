# Cadastro de secrets em conjunto

Escopo aprovado em 01/12/2026: implementar a base comum de integrações e criar várias secrets em um único modal. Não cadastrar valores reais automaticamente.

## Modelo

Nova tabela `integrations.integrations`: `id uuid`, `name varchar(120)`, `status active/inactive`, `created_at/by`, `updated_at/by`, `inactivated_at/by`. Identifica o conjunto, sem catálogo de provedores ou JSON de referências. O ID é a referência estável; nomes de integrações podem se repetir.

A tabela existente `integrations.secrets` recebe `integration_id uuid`, FK com RESTRICT. Continua com o mesmo ID do Vault e sem coluna de valor. A associação fica opcional para preservar cadastros anteriores, sem inventar agrupamentos. Novas criações pelo modal sempre informam a integração.

Dentro de uma integração, nomes de secrets ativas são únicos; inativas não bloqueiam reaproveitamento. Secrets antigas sem integração continuam com a regra anterior, sem unicidade por nome. A interface valida repetições no conjunto. Cada secret e integração mantém o padrão universal e eventos automáticos imutáveis de auditoria.

## Modal

Nome da integração informado uma vez. Começa com uma secret, Nome + Valor, um input por linha. Adicionar secret acrescenta outro bloco; remover descarta somente o bloco ainda não salvo. Pelo menos uma secret, até 100 por operação; cada nome tem até 120 caracteres e cada valor até 65.536.

Salvar chama uma única RPC, `create_secret_batch`, que valida o conjunto, cria a integração e todas as secrets na mesma transação. Falha reverte integração, metadados, Vault e eventos do conjunto. JSON é apenas formato do argumento da RPC; não se cria coluna JSON ou texto contendo referências.

Listagem continua limitada a 100 e opções de filtro a 50. Acrescenta a coluna Integração aos metadados. Editar continua alterando uma secret com valor salvo não recuperado. Excluir a última secret também exclui o cadastro vazio da integração, com auditoria transacional.

## Backblaze

Exemplo visual, com valores fictícios: integração Backblaze; secret `key_id`; secret `application_key`. O nome do bucket `next-system` fica em constante de configuração no backend. Não é terceiro segredo nem campo editável do modal. Não expor essa configuração na ponte para o renderer. O nome/apelido da chave no painel do Backblaze não participa da autenticação.

Este incremento prepara cadastro, vínculo e configuração fixa. Não conecta o serviço de arquivos, não testa credenciais reais e não dá acesso ao conteúdo do Vault à interface.

## Estado

Aplicado em `2026-12-01T15:37:33.464959Z`, conferido em nova conexão em `2026-12-01T15:38:01.156883Z`: duas tabelas, dez funções, seis triggers e view de seis colunas; tabelas privadas com RLS e sete RPCs administrativas. Ensaio com dados fictícios revertido, incluindo falha no segundo item sem gravação parcial.


## Conferência da interface

Build e 26 testes de núcleo passaram. Seis cenários afetados de interface foram validados: criação/edição/status/exclusão, restrição administrativa, paginação e filtros, superfície/modal, exemplo Backblaze com duas secrets, remoção/duplicidade/cancelamento. A prévia usa dados fictícios no servidor local de testes; não foram cadastradas chaves reais nem registros de exemplo persistidos no Supabase.

Imagens reais: `next-desktop-app/.cache/screenshots/backblaze-secrets-create-light.png`, `backblaze-secrets-create-compact.png` e `backblaze-secrets-saved-light.png`. Em janela compacta, o corpo do modal rola sem ocultar o footer. Acesso anônimo à RPC recusado com HTTP 401/42501.

A regra de nomes foi ensaiada em transação revertida: colisão ativa recusada, reaproveitamento após inativar permitido, reativação conflitante recusada e rotação do valor revertida quando o renomeio falha. O limite de cem entradas também foi conferido.
