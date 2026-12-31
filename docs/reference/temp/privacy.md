# `privacy` · Aviso e proposta de registro de acesso

Proposta em Markdown. Este schema não tem DDL versionado.

## Caminho na aplicação

- **Hoje.** O aviso no [componente PrivacyNotice](../../../edict-desktop-app/src/components/privacy/PrivacyNotice.tsx) é apresentado pelo desktop no login e no perfil. O login real segue [Users](users.md).
- **Desenho em revisão.** `access_events` teria `id`, `occurred_at`, `user_id`, `client`, `outcome`, `ip` e `source_event_id`. `notice_versions` teria `id`, `version`, `body` e `published_at`. `notice_acknowledgments` teria `id`, `user_id` e `notice_version_id`. Os metadados e regras de guarda da proposta estão no descritivo.

## Banco

[Descrição do schema](../../database/supabase/privacy/readme.md)

## Pontos de revisão

A origem confiável de eventos de autenticação e o vínculo com a ciência do aviso ainda são pontos do desenho. O aviso que aparece hoje é independente das tabelas propostas.
