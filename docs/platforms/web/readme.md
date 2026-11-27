# Web e acesso pelo navegador

A plataforma web faz parte do produto definido em 27/11/2026. Seu desenvolvimento ficará para depois do desktop. O usuário quer acesso às informações e funções relacionadas ao escopo do próprio aplicativo, sobre a mesma base do escritório.

## Escopo a detalhar

Consumir os dados, documentos, contexto e funcionalidades autorizados pela base comum, com uma interface adequada ao navegador. A relação exata de funções ainda não está definida; não pressupor que toda capacidade do desktop estará disponível na web.

As permissões continuam determinando o que cada usuário vê e pode fazer. Backblaze guarda os arquivos e Supabase mantém os cadastros e referências, com controle de acesso aplicado pelos componentes responsáveis.

## Capacidades específicas

O acesso web não deve depender do navegador Selenium instalado no computador do colaborador. O usuário descreveu a automação de tribunais como uma capacidade do desktop. Um eventual acionamento remoto de tarefas exigiria desenho próprio e não integra o escopo web atual.

A tríade definida para a arquitetura não fecha o armazenamento local do navegador. Cache, rascunhos e persistência web precisam de uma adaptação apropriada; não foi escolhido SQLite para navegador nem outro mecanismo. A base compartilhada de dados e regras deve existir independentemente dessa escolha.

## Situação desta frente

Documentação reservada para evolução futura. Nenhum projeto web, dependência, deploy ou infraestrutura foi criado. O desenvolvimento continua concentrado no desktop e na [base comum](../shared/readme.md).
