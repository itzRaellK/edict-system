# Desktop e automações locais

Desktop é a primeira plataforma a desenvolver. Em 27/11/2026, o usuário escolheu Electron e TypeScript e autorizou iniciar a interface, começando pelo login. A interface utiliza React. A implementação fica em [edict-desktop-app](../../../edict-desktop-app/readme.md), com web e mobile reservados para etapas posteriores. Rust não integra a stack atual.

## Escopo informado

Disponibilizar a base funcional do escritório no computador, com cadastros, documentos, contexto dos atendimentos e apoio dos agentes conforme as permissões. Usar Supabase para os dados compartilhados, Backblaze B2 para arquivos e SQLite local para os usos locais já discutidos.

O usuário também deseja acessar portais de tribunais pelo desktop, utilizando um navegador baseado em Chromium e Selenium para automatizar algumas tarefas. Tribunais, operações e credenciais aplicáveis ainda não foram especificados.

O usuário reforçou que o desktop será crucial para ligar eventos, gatilhos, IA e ações nos elementos dos sites, apoiando os colaboradores na esteira. A proposta separa evento de negócio, tarefa e resultado efetivo. Ver [eventos e automações](../../harness/eventos-e-automacoes.md) e [controladoria e protocolo](../../flows/controladoria-e-protocolo.md).

## Navegador e execução das tarefas

O [Selenium WebDriver](https://www.selenium.dev/documentation/webdriver/) controla um navegador real, local ou remoto. Para a proposta do desktop, avaliar uma instância local de Chrome ou Chromium adequada aos portais escolhidos. O termo emulação usado na conversa representa essa intenção de navegação automatizada; não é necessário presumir uma simulação do portal.

Electron hospeda a interface do aplicativo. O navegador usado na automação dos portais permanece uma responsabilidade separada; o recorte de login não carrega sites de tribunais nem oferece ferramentas de automação à interface.

Como proposta, isolar a execução dessas rotinas em um componente local acionado sob demanda. A ferramenta deve informar andamento, resultado, falha ou necessidade de intervenção e permitir cancelamento. A identidade de execução, sessão do portal e evidências de conclusão precisam corresponder à tarefa e ao colaborador autorizado.

Detalhar compatibilidade por portal, autenticação, dependências do navegador e instalação antes de prometer um fluxo automatizado. As regras de confirmação para operações que produzem efeitos serão definidas por tarefa. Não há navegação ou ação em tribunal sendo executada nesta fase.

## Base local e continuidade

SQLite local preserva as responsabilidades já previstas para preferências, conversas, textos e anotações. Quais desses dados ficam apenas no computador e quais precisam aparecer nas outras plataformas ainda será definido. Compartilhar uma conversa entre dispositivos exige um fluxo central explícito, não acesso direto ao arquivo SQLite de outro dispositivo.

Credenciais corporativas de Backblaze e provedores permanecem fora do instalador. A gestão das sessões locais de portais e a forma de obter as credenciais necessárias serão detalhadas com cada integração.

## Próximas definições do desktop

O primeiro recorte implementado é login com e-mail e senha no Supabase Auth e confirmação da sessão. Perfil, setor, permissões, navegação interna e armazenamento local ainda serão acrescentados. A automação de tribunais terá definição e implementação próprias. Ver [base compartilhada](../shared/readme.md), [decisão de tecnologia](../../application/01-arquitetura-e-tecnologias.md) e [execução do desktop](../../../edict-desktop-app/readme.md).
