# Plataformas e desenvolvimento por etapas

Em 27/11/2026, o usuário definiu o produto para desktop, web e mobile, com uma base unificada e capacidades próprias em cada ambiente. A prioridade é o desktop. Web e mobile serão preparados na documentação para desenvolvimento posterior, sem execução simultânea das três frentes.

## Organização da documentação

| Pasta | Finalidade |
| --- | --- |
| [desktop](desktop/readme.md) | Primeira plataforma, trabalho no computador e automações locais |
| [web](web/readme.md) | Acesso futuro pelo navegador às funções próprias do aplicativo |
| [mobile](mobile/readme.md) | Uso futuro em campo, com fotos, áudios, vídeos e documentos |
| [shared](shared/readme.md) | Base comum de dados, domínio, permissões e continuidade |

Essas pastas contêm a documentação de cada plataforma. O código fica nos diretórios de aplicação na raiz: [edict-desktop-app](../../../edict-desktop-app/readme.md), [edict-web-app](../../../edict-web-app/readme.md) e [edict-mobile-app](../../../edict-mobile-app/readme.md). O usuário escolheu Electron e TypeScript para iniciar o desktop; a interface usa React. Web e mobile permanecem reservados.

## Base definida

A tríade informada pelo usuário é Supabase, SQLite local e Backblaze B2. Supabase concentra cadastros e referências compartilhados; Backblaze B2 guarda o conteúdo dos arquivos; SQLite atende os dados locais conforme a plataforma e o uso. Vault já concentra os segredos de integrações; o backend autorizado utiliza os valores sem distribuí-los aos clientes.

A base comum significa identidade, dados de negócio, regras, permissões e histórico consistentes entre as plataformas. Isso não obriga a repetir todas as funções ou a usar o mesmo mecanismo local em cada ambiente. Persistência no navegador, sincronização entre dispositivos e visibilidade de notas ou conversas locais ainda serão detalhadas.

## Sequência de trabalho

O usuário autorizou começar a implementação do desktop pela interface de login. Os fluxos e a arquitetura comum continuam sendo detalhados conforme necessários. Web e mobile mantêm suas necessidades futuras documentadas, sem iniciar sua implementação.

Preparar separações entre regras do negócio, interface e recursos da plataforma. Navegação automatizada no computador, câmera no celular e armazenamento no navegador são capacidades distintas que não devem se tornar pré-requisitos de toda a base.

## Backend de execução aprovado em 01/12/2026

[edict-backend](../../../edict-backend/readme.md) concentra integrações, processamento documental por APIs externas, Sophia/subfluxos com LangGraph, workers e agendamentos no Docker local. Redis mantém a fila com persistência em disco. Cadastros e funcionalidades comuns continuam nos componentes atuais. O contrato HTTP serve às três plataformas; a conexão das interfaces e o deploy ainda não foram feitos. Navegação automatizada permanece local ao desktop. [Decisão e escopo](../../application/12-backend-de-execucao.md).
