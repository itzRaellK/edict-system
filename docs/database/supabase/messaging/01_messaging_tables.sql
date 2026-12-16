-- Edict | schema messaging | tabelas do primeiro recorte
CREATE SCHEMA messaging;

CREATE TABLE messaging.queues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL UNIQUE CHECK (btrim(name)<>''),
  sector_id uuid REFERENCES users.sectors(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.ticket_stages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  queue_id uuid NOT NULL REFERENCES messaging.queues(id),
  name varchar(80) NOT NULL CHECK (btrim(name)<>''),
  sort_order int NOT NULL CHECK (sort_order>=0),
  category text NOT NULL CHECK (category IN ('open','waiting','closed')),
  is_initial boolean NOT NULL DEFAULT false,
  CHECK (NOT is_initial OR category='open'),
  UNIQUE (queue_id,id),
  UNIQUE (queue_id,name),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.inbox_views (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL UNIQUE CHECK (btrim(name)<>''),
  list_kind text NOT NULL CHECK (list_kind IN ('tickets','commercial')),
  sort_order int NOT NULL UNIQUE CHECK (sort_order>=0),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.inbox_view_queues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  view_id uuid NOT NULL REFERENCES messaging.inbox_views(id),
  queue_id uuid NOT NULL REFERENCES messaging.queues(id),
  UNIQUE (view_id,queue_id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.channels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name varchar(80) NOT NULL CHECK (btrim(name)<>''),
  provider text NOT NULL CHECK (provider IN ('simulated','meta','twilio')),
  provider_account_id text,
  provider_channel_id text NOT NULL CHECK (btrim(provider_channel_id)<>''),
  display_number text,
  integration_id uuid REFERENCES integrations.integrations(id),
  default_queue_id uuid REFERENCES messaging.queues(id),
  CHECK (provider NOT IN ('meta','twilio') OR (provider_account_id IS NOT NULL AND integration_id IS NOT NULL)),
  UNIQUE (provider,provider_channel_id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name varchar(160) CHECK (btrim(display_name)<>''),
  lead_id uuid REFERENCES customers.leads(id) ON DELETE SET NULL,
  client_id uuid REFERENCES customers.clients(id) ON DELETE SET NULL,
  user_id uuid REFERENCES users.users(id) ON DELETE SET NULL,
  CHECK (num_nonnulls(lead_id,client_id,user_id)<=1),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.channel_contacts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_id uuid NOT NULL REFERENCES messaging.channels(id),
  contact_id uuid NOT NULL REFERENCES messaging.contacts(id),
  provider_contact_id text CHECK (btrim(provider_contact_id)<>''),
  phone_digits text CHECK (phone_digits ~ '^[0-9]{5,15}$'),
  CHECK (num_nonnulls(provider_contact_id,phone_digits)>=1),
  UNIQUE (channel_id,provider_contact_id),
  UNIQUE (channel_id,phone_digits),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel_contact_id uuid NOT NULL UNIQUE REFERENCES messaging.channel_contacts(id),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.tickets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES messaging.conversations(id),
  queue_id uuid NOT NULL,
  stage_id uuid NOT NULL,
  assignee_user_id uuid REFERENCES users.users(id) ON DELETE SET NULL,
  subject varchar(160),
  FOREIGN KEY (queue_id,stage_id) REFERENCES messaging.ticket_stages(queue_id,id),
  UNIQUE (conversation_id,id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.ticket_progress (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id uuid NOT NULL REFERENCES messaging.tickets(id),
  from_stage_id uuid REFERENCES messaging.ticket_stages(id),
  to_stage_id uuid NOT NULL REFERENCES messaging.ticket_stages(id),
  from_assignee_user_id uuid REFERENCES users.users(id) ON DELETE SET NULL,
  to_assignee_user_id uuid REFERENCES users.users(id) ON DELETE SET NULL,
  reason varchar(1000),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE TABLE messaging.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES messaging.conversations(id),
  ticket_id uuid,
  direction text NOT NULL CHECK (direction IN ('inbound','outbound','internal')),
  kind text NOT NULL CHECK (kind IN ('text')),
  body text NOT NULL CHECK (char_length(btrim(body)) BETWEEN 1 AND 4096),
  occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  provider_message_id text,
  delivery_status text CHECK (delivery_status IN ('queued','sending','sent','delivered','read','failed')),
  delivery_code varchar(80) CHECK (delivery_code ~ '^[a-zA-Z0-9_]+$'),
  CHECK ((direction='outbound')=(delivery_status IS NOT NULL)),
  CHECK (delivery_code IS NULL OR delivery_status='failed'),
  FOREIGN KEY (conversation_id,ticket_id) REFERENCES messaging.tickets(conversation_id,id),
  UNIQUE (conversation_id,provider_message_id),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','inactive')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid,
  inactivated_at timestamptz,
  inactivated_by uuid,
  CHECK ((status='active' AND inactivated_at IS NULL AND inactivated_by IS NULL)
    OR (status='inactive' AND inactivated_at IS NOT NULL))
);

CREATE UNIQUE INDEX messaging_initial_stage ON messaging.ticket_stages(queue_id) WHERE is_initial AND status='active';
CREATE INDEX messaging_contact_threads ON messaging.channel_contacts(contact_id);
CREATE INDEX messaging_conversation_order ON messaging.conversations(last_message_at DESC,id DESC) WHERE status='active';
CREATE INDEX messaging_tickets_queue ON messaging.tickets(queue_id,conversation_id) WHERE status='active';
CREATE INDEX messaging_messages_history ON messaging.messages(conversation_id,occurred_at DESC,id DESC) WHERE status='active';
