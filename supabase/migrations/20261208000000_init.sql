create table public.leads (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique,
  name text,
  token uuid not null unique default gen_random_uuid(),
  needs_help boolean not null default false,
  first_reply_sent_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id),
  direction text not null check (direction in ('in', 'out')),
  channel text not null check (channel in ('whatsapp', 'sim', 'voice')),
  reason text check (reason in ('first_reply', 'answer', 'booking_link_after_yes', 'confirmed', 'ask_to_move')),
  body text not null,
  external_id text unique,
  created_at timestamptz not null default now(),
  check (direction = 'out' or reason is null)
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null unique references public.leads (id),
  slot_start timestamptz unique,
  previous_slot_start timestamptz,
  status text not null check (status in ('booked', 'confirmed', 'move_requested')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.calls (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null references public.leads (id),
  summary text,
  raw jsonb not null,
  external_id text unique,
  created_at timestamptz not null default now()
);

create table public.login_attempts (
  id uuid primary key default gen_random_uuid(),
  ip text not null,
  created_at timestamptz not null default now()
);

create index messages_lead_id_idx on public.messages (lead_id, created_at);
create index calls_lead_id_idx on public.calls (lead_id);
create index login_attempts_ip_idx on public.login_attempts (ip, created_at);

alter table public.leads enable row level security;
alter table public.messages enable row level security;
alter table public.bookings enable row level security;
alter table public.calls enable row level security;
alter table public.login_attempts enable row level security;
