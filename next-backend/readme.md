# Backend de execução do Next

Base inicial para web, desktop e mobile, aprovada em 01/12/2026. Escopo: chamadas de integrações, documentos para APIs externas, Nav/subfluxos, workers e agendamentos. Cadastros comuns continuam nos componentes atuais; este serviço não substitui a aplicação nem o Supabase.

## Implementado

- Node.js 24, TypeScript e Fastify: API HTTP autenticada pelo Supabase Auth.
- Perfil/papel/permissões ativos consultados no banco a cada solicitação e novamente no worker.
- Supabase Vault lido somente pelo backend, por conexão PostgreSQL com TLS e CA verificada.
- BullMQ + Redis: trabalhos persistidos, identificadores por usuário, consulta de andamento, limite inicial global de quatro execuções simultâneas.
- LangGraph: Nav central, contrato AgentFlow e subfluxo documental, que retorna evidências à Nav. Não há personas ou procedimentos jurídicos inventados.
- OpenAI Responses API com store:false, orçamento de saída e prazo por execução. Modelo inicial configurável por OPENAI_MODEL; não estabelece uma escolha definitiva do produto.
- Upload temporário de PDF, até 10 MB/arquivo e dois por solicitação, associado ao usuário que enviou. O processamento documental acontece na API da OpenAI, sem OCR local.
- Cron técnico horário para remover uploads temporários com mais de 24 horas. Nenhuma rotina de negócio é agendada automaticamente.
- Eventos automáticos de início/conclusão/falha da Nav e upload em audit.events; números de tokens no término. Mensagens, documentos e credenciais não entram nesses eventos.
- Docker Compose: API e worker usam a mesma imagem, em containers separados; Redis tem volume persistente. Não há navegador na VPS.

Não foram criadas ou alteradas tabelas, funções, grants ou registros de negócio no Supabase. O acesso de teste ao Vault apenas leu a configuração existente, sem exibir o valor e sem chamada paga ao modelo.

## Execução local

Na pasta next-backend:

```powershell
npm ci
npm run build
npm test
npm run check:vault
```

No desenvolvimento, a configuração pode utilizar ../.env.local já existente. Variáveis do processo têm precedência; um arquivo .env local é opcional. Não copie valores privados para nenhum projeto cliente.

O arquivo .env.example documenta os parâmetros. SUPABASE_URL é o endereço HTTPS do projeto; também é aceito o alias existente SUPABASE_DATABASE_URL, incluindo /rest/v1/. A conexão PostgreSQL é SUPABASE_DATABASE_CONNECTION_STRING. DATABASE_CA_FILE aponta para a CA pública em certs/supabase-ca.crt; esse certificado não é uma credencial.

Redis precisa estar acessível. Com ele iniciado, execute em terminais separados:

```powershell
npm start
npm run worker
```

Para desenvolvimento com watch, recompilar os fontes antes de reiniciar o código em dist; os comandos dev/dev:worker observam o JavaScript compilado.

check:vault mostra somente vaultAccessible true/false. Não imprime a chave e não valida seu funcionamento na OpenAI.

## Autenticação e permissões

Os aplicativos enviam o access token de sua sessão Supabase em Authorization: Bearer. O backend verifica o token no Auth; não confia apenas em decodificar o JWT nem em IDs/papéis recebidos no JSON.

Admin ativo pode testar. Para outros papéis, o contrato utiliza a permissão nav.run, que ainda precisa ser aprovada/cadastrada/atribuída no esquema users. Esta implementação não concede permissões automaticamente, nem infere acesso pelo setor TI.

A conexão PostgreSQL é exclusiva do servidor e requer leitura dos cadastros de autorização, metadados das integrações e vault.decrypted_secrets, além de INSERT em audit.events. service_role não ganha esses grants automaticamente. O teste local utiliza a conexão administrativa existente; antes da implantação, configurar uma credencial de banco dedicada com esses privilégios mínimos. Ela permanece no ambiente da VPS, fora da imagem.

OPENAI_SECRET_ID pode indicar o UUID da secret; alternativamente OPENAI_SECRET_NAME procura OPENAI_KEY. Nenhuma correspondência, duplicidade ou integração/secret inativa bloqueia a execução. Não há cache de valor entre chamadas: a próxima utilização consulta a configuração vigente. Não existe endpoint de leitura de credenciais.

## Contrato HTTP v1

| Método/rota | Uso |
| --- | --- |
| GET /health/live | Saúde do processo, sem informações privadas |
| GET /health/ready | Confere banco e fila, exige usuário autorizado |
| POST /v1/documents | multipart/form-data com um campo de arquivo PDF; retorna id |
| POST /v1/nav/runs | Enfileira uma solicitação; retorna 202 e requestId/status |
| GET /v1/nav/runs/:requestId | Retorna somente o trabalho do usuário autenticado |

Exemplo de corpo de POST /v1/nav/runs:

```json
{
  "requestId": "91f3171f-c136-4495-a442-5f3339235c24",
  "conversationId": "d6e65253-f040-4cb9-ad40-142b724b0a55",
  "messages": [
    { "role": "user", "text": "Resuma o documento e indique as pendências." }
  ],
  "documents": ["737933bf-d33c-4489-9301-eb299cb8f404"]
}
```

UUIDs acima são exemplos fictícios. Para uma mensagem sem anexo, usar documents: []. O histórico é enviado pelo cliente, limitado a 40 mensagens e 48 mil caracteres no total; a última mensagem precisa ser do usuário. Não se aceitam system, configuração de modelo, identidade, senha ou chave no corpo.

Poll pode ser feito a cada 1–2 segundos enquanto waiting/active, parando em completed/failed ou ao sair da tela. Não há streaming nesta primeira versão. A mesma requestId/conteúdo reapresenta o trabalho retido; mesma requestId com outro conteúdo gera conflito. Identificadores/resultados expiram com a retenção da fila e não são histórico permanente de chats.

## Docker e VPS

Na VPS, criar .env com a configuração privada preenchida. Em seguida:

```sh
docker compose up -d --build
```

A API publica somente 127.0.0.1:3100. Para acesso remoto, conectar ao proxy HTTPS existente da VPS ou configurar um domínio/proxy antes de abrir aos aplicativos. WEB_ORIGINS deve conter os domínios web autorizados, separados por vírgula. Desktop/mobile utilizam a mesma API autenticada, sem receber credenciais de integração.

Redis não publica porta no host. Limite de dados 256 MB, container até 1 GB, noeviction, AOF everysec, snapshot horário quando há alterações e volume redis-data. Arquivos ficam no volume documents; API/worker compartilham esse volume. Limites iniciais: API 1 GB/1 CPU; worker 2 GB/2 CPUs. Esses números são limites, não consumo previsto nem capacidade comprovada para 200 usuários.

AOF everysec tem uma janela aproximada de até um segundo de perda em falha abrupta. Backups/monitoramento, espaço de uploads, expiração dos resultados e reconciliação após falhas fazem parte da operação da VPS. A persistência local não garante alta disponibilidade.

Há um máximo inicial de 500 trabalhos pendentes como controle de entrada; conferir contagens não é uma reserva atômica exata sob submissões simultâneas. Limites HTTP são por usuário nesta instância da API. A concorrência da Nav é global na fila; múltiplas réplicas de API exigirão rate limiting distribuído antes de ampliar a implantação.

Chamadas pagas não são repetidas cegamente: attempts=1, maxStalledCount=0 e retries automáticos da OpenAI desativados. Uma interrupção pode deixar resultado externo desconhecido; o estado falho não prova que o provedor deixou de cobrar. Para expandir retries, implementar checkpoints/reconciliação das operações.

## Próximos incrementos separados

- Conectar a interface desktop a este contrato, preservando o token no processo principal. Web/mobile ainda são projetos reservados.
- Configurar credencial restrita do banco, HTTPS, domínio, monitoramento e implantação na VPS.
- Persistir chats/execuções no domínio apropriado, com o padrão universal de colunas e revisão da modelagem. Redis não é o banco de negócio nem substitui audit.
- Adicionar skills revisadas, ferramentas com autorização e fluxos jurídicos específicos; sem presumir que a Nav já conhece esses procedimentos.
- Implementar adaptadores Backblaze/ElevenLabs e referências documentais permanentes. Upload atual é apenas trânsito temporário para a API, não um drive.
- Medir carga, limites de tokens e tempo por etapa, incluindo 200 sessões e picos reais. Não foi realizado benchmark para 200 usuários.

Fontes: [LangGraph](https://docs.langchain.com/oss/javascript/langgraph/graph-api), [arquivos na OpenAI](https://developers.openai.com/api/docs/guides/file-inputs), [BullMQ em produção](https://docs.bullmq.io/guide/going-to-production), [Supabase Vault](https://supabase.com/docs/guides/database/vault).

## Validação desta base

Conferido em 01/12/2026:

- Build TypeScript e imagem Docker concluídos.
- Quinze testes passaram, incluindo Redis real isolado: repetição de IDs, separação por usuário, 200 trabalhos fictícios, limite global de concorrência e cadastro de agendamento sem duplicação.
- API e worker iniciados em containers locais; saúde da API e rejeição de chamada sem sessão verificadas.
- Um trabalho pendente permaneceu após reiniciar o Redis com AOF/volume.
- Leitura do Vault confirmada também dentro da imagem, sem imprimir o segredo ou realizar chamadas pagas ao modelo.
- Nenhum deploy, alteração de schema ou conexão da interface desktop realizada.

Os testes do modelo usam um provedor fictício; os 200 trabalhos não representam 200 análises reais nem um benchmark da VPS.

Para incluir o ensaio Redis no npm test, configure TEST_REDIS_URL apontando para uma instância isolada de testes. Sem essa variável, os 14 testes independentes rodam e o ensaio Redis é marcado como skip. O ensaio usa filas de nomes únicos, com dados fictícios, e limpa essas filas ao terminar.
