create table if not exists public.meterline_reports (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{24}$'),
  idempotency_key text not null unique check (length(idempotency_key) between 16 and 128),
  schema_version integer not null check (schema_version = 1),
  catalog_checked date not null,
  calculated_at timestamptz not null,
  workloads jsonb not null,
  report jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists public.meterline_report_leads (
  report_id text primary key references public.meterline_reports(id) on delete cascade,
  email text,
  company text,
  role text,
  spend_band text,
  email_status text not null default 'not_requested' check (email_status in ('not_requested', 'pending', 'sent', 'failed')),
  emailed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists meterline_reports_created_at_idx on public.meterline_reports (created_at desc);
alter table public.meterline_reports enable row level security;
alter table public.meterline_report_leads enable row level security;
