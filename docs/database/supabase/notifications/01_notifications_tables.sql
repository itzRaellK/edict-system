-- Edict | schema notifications | tables
-- Scripts de criacao para schema novo; nao sao migrations. Pre-requisitos: users (set_record_metadata, current_actor_id), audit. Ordem: readme.md.

CREATE SCHEMA notifications;

-- Aviso da propria aplicacao para uma pessoa (sino), escrito por codigo, sem IA.
CREATE TABLE notifications.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users.users (id) ON DELETE CASCADE,
  -- Catalogo no codigo (edict-backend/src/notifications.ts).
  kind text NOT NULL CHECK (kind IN ('pleading_ready', 'pleading_failed')),
  -- Estrutura universal de um aviso: titulo, assunto (de quem), detalhe (partes separadas por ' · ', que nunca se partem)
  -- e observacao opcional. Texto puro, montado por codigo.
  title varchar(160) NOT NULL CHECK (btrim(title) <> ''),
  subject varchar(200) NOT NULL CHECK (btrim(subject) <> ''),
  detail varchar(300) NOT NULL,
  note varchar(300) CHECK (note IS NULL OR btrim(note) <> ''),
  -- Rota do app aberta pelo aviso (ex.: #/pecas/previdenciario/<id>).
  link varchar(200) CHECK (link IS NULL OR link ~ '^#/[a-z0-9/_-]+$'),
  read_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  created_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  updated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  inactivated_at timestamptz,
  inactivated_by uuid REFERENCES users.users (id) ON DELETE SET NULL,
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX notifications_user_recent ON notifications.notifications (user_id, created_at DESC, id DESC) WHERE status = 'active';
CREATE INDEX notifications_user_unread ON notifications.notifications (user_id) WHERE status = 'active' AND read_at IS NULL;
