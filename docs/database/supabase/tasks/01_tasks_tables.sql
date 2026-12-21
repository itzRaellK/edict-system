-- Edict | schema tasks | tables
-- Scripts de criacao para schema novo; nao sao migrations.
-- Pre-requisitos: users, customers, matters e audit. Ordem: readme.md.

CREATE SCHEMA tasks;

-- Tarefa: sempre de um processo, com um responsavel. Autor = created_by; o cliente vem do processo.
CREATE TABLE tasks.tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES matters.cases (id) ON DELETE CASCADE,
  description varchar(4000) NOT NULL CHECK (btrim(description) <> ''),
  responsible_user_id uuid NOT NULL REFERENCES users.users (id) ON DELETE RESTRICT,
  starts_on date NOT NULL,
  due_on date NOT NULL,
  completed_at timestamptz,
  completed_by uuid,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CONSTRAINT tasks_period_check CHECK (due_on >= starts_on),
  CHECK (completed_at IS NOT NULL OR completed_by IS NULL),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
CREATE INDEX tasks_case_idx ON tasks.tasks (case_id);
CREATE INDEX tasks_due_idx ON tasks.tasks (due_on, id);
CREATE INDEX tasks_responsible_idx ON tasks.tasks (responsible_user_id, due_on);

-- Acompanhantes: so acompanham.
CREATE TABLE tasks.task_followers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  task_id uuid NOT NULL REFERENCES tasks.tasks (id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users.users (id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  UNIQUE (task_id, user_id),
  CHECK (
    (status = 'active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status = 'inactive' AND inactivated_at IS NOT NULL)
  )
);
