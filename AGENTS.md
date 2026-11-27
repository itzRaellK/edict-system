# Next

- Trabalhe a partir da raiz do repositório. O código executável fica em `next-desktop-app`; `next-web-app` e `next-mobile-app` estão reservados. Não coloque arquivos de aplicação soltos na raiz.
- Antes de trabalhar com bancos ou seus espelhos, leia e siga [next-database-mirrors](docs/database/skill/next-database-mirrors/SKILL.md). A cópia no repositório permite continuar o fluxo em outra máquina, sem depender da instalação global da skill.
- Mantenha os espelhos estruturais por schema, com os sete SQLs numerados. Não mantenha migrations permanentes nem dados de usuários nos espelhos. SQLite e Supabase não são réplicas de registros um do outro.
- Preserve a separação Electron principal/preload/interface. Chaves privadas e conexões privilegiadas não entram no renderer ou nos artefatos distribuídos. A conta da sessão determina o acesso ao SQLite.
- O tema padrão é Dark Gray. O botão de paleta alterna diretamente Dark Gray, Dark Blue e Light, com transição de tinta e respeito a movimento reduzido. Não reintroduza menu de temas ou botão de pausa.
- A esfera reutiliza a base do autor em `friday-voice-tutor`, adaptada em `ReferenceOrbRenderer.ts`. Preserve os nós Fibonacci e fios elásticos; não volte à membrana sólida experimental.
- O harness usa um contrato independente do provedor. Os adaptadores reais das APIs, permissões corporativas e ferramentas operacionais ainda não estão conectados; não apresente respostas fictícias como geração real.
- Consulte a documentação técnica e de validação em [next-desktop-app/readme.md](next-desktop-app/readme.md). Atualize os documentos afetados quando uma decisão mudar.
- O README da raiz apresenta o projeto no GitHub, com HTML e imagens reais; não deve virar um guia de instalação ou execução.
