alter table public.meterline_report_leads
  add column if not exists price_drop_alert boolean not null default false;
