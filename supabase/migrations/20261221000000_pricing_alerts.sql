alter table public.meterline_reports
  add column pricing_version bigint not null default 0,
  add column price_dependencies text[];

alter table public.meterline_report_leads add column price_alert jsonb;

create index meterline_report_price_dependencies_idx
  on public.meterline_reports using gin (price_dependencies);
create index meterline_report_unindexed_prices_idx
  on public.meterline_reports (id) where price_dependencies is null;

create table public.meterline_pricing_checks (
  version bigint generated always as identity primary key,
  day date not null unique,
  checked_at timestamptz not null default now(),
  checks jsonb not null,
  prices jsonb,
  changes jsonb not null,
  processed_at timestamptz,
  check ((prices is null) = (changes = '{}'::jsonb))
);

create index meterline_pricing_active_idx
  on public.meterline_pricing_checks (version desc) where prices is not null;
create index meterline_pricing_pending_idx
  on public.meterline_pricing_checks (version) where prices is not null and processed_at is null;

create table public.meterline_price_alerts (
  report_id text not null references public.meterline_report_leads (report_id) on delete cascade,
  pricing_version bigint not null references public.meterline_pricing_checks (version),
  details jsonb not null,
  state text not null default 'pending'
    check (state in ('pending', 'sending', 'sent', 'uncertain')),
  first_attempt_at timestamptz,
  attempted_at timestamptz,
  provider text check (provider in ('ses', 'resend')),
  sent_at timestamptz,
  primary key (report_id, pricing_version)
);

create index meterline_price_alerts_pending_idx
  on public.meterline_price_alerts (attempted_at nulls first, pricing_version, report_id)
  where state in ('pending', 'sending');

alter table public.meterline_pricing_checks enable row level security;
alter table public.meterline_price_alerts enable row level security;
revoke all on public.meterline_pricing_checks, public.meterline_price_alerts from public, anon, authenticated;
grant select on public.meterline_pricing_checks to service_role;
grant update (processed_at) on public.meterline_pricing_checks to service_role;
grant insert on public.meterline_pricing_checks to service_role;
grant select, insert on public.meterline_price_alerts to service_role;
grant update (state, first_attempt_at, attempted_at, provider, sent_at) on public.meterline_price_alerts to service_role;
grant update (price_dependencies, pricing_version, calculated_at, catalog_checked, report)
  on public.meterline_reports to service_role;

-- Serialize snapshot acceptance with creating a report so a new save cannot miss a version.
create function public.meterline_accept_pricing(
  p_day date, p_checked_at timestamptz, p_checks jsonb, p_prices jsonb, p_changes jsonb
) returns void language plpgsql set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(224419001);
  insert into public.meterline_pricing_checks (day, checked_at, checks, prices, changes)
  values (p_day, p_checked_at, p_checks, p_prices, p_changes)
  on conflict (day) do nothing;
end;
$$;

create function public.meterline_save_priced_report(
  p_snapshot jsonb, p_lead jsonb, p_key text, p_dependencies text[]
) returns setof public.meterline_reports language plpgsql set search_path = '' as $$
declare
  v_report public.meterline_reports;
  v_version bigint;
begin
  perform pg_catalog.pg_advisory_xact_lock(224419001);
  select * into v_report from public.meterline_reports where idempotency_key = p_key;
  if found then
    return next v_report;
    return;
  end if;

  select coalesce(max(version), 0) into v_version
    from public.meterline_pricing_checks where prices is not null;
  if v_version <> (p_snapshot->>'pricingVersion')::bigint then
    raise exception using errcode = '40001', message = 'Pricing changed while saving report';
  end if;

  insert into public.meterline_reports (
    id, idempotency_key, schema_version, catalog_checked, calculated_at, workloads, report,
    pricing_version, price_dependencies
  ) values (
    p_snapshot->>'reportId', p_key, (p_snapshot->>'schemaVersion')::integer,
    (p_snapshot->>'catalogChecked')::date, (p_snapshot->>'calculatedAt')::timestamptz,
    p_snapshot->'workloads', p_snapshot->'report', v_version, p_dependencies
  ) returning * into v_report;

  insert into public.meterline_report_leads (report_id, email, company, role, spend_band, price_drop_alert, price_alert, email_status)
  values (v_report.id, p_lead->>'email', p_lead->>'company', p_lead->>'role', p_lead->>'spendBand',
    (p_lead->>'priceDropAlert') is not distinct from 'true', p_lead->'priceAlert', 'pending');

  return next v_report;
end;
$$;

-- The report and its notification become visible in the same transaction.
create function public.meterline_refresh_priced_report(
  p_snapshot jsonb, p_previous_version bigint, p_dependencies text[], p_alert jsonb
) returns boolean language plpgsql set search_path = '' as $$
declare
  v_id text := p_snapshot->>'reportId';
  v_version bigint := (p_snapshot->>'pricingVersion')::bigint;
begin
  update public.meterline_reports set
    pricing_version = v_version, price_dependencies = p_dependencies,
    catalog_checked = (p_snapshot->>'catalogChecked')::date,
    calculated_at = (p_snapshot->>'calculatedAt')::timestamptz, report = p_snapshot->'report'
  where id = v_id and pricing_version = p_previous_version and pricing_version < v_version;
  if not found then return false; end if;

  if p_alert is not null then
    insert into public.meterline_price_alerts (report_id, pricing_version, details)
    values (v_id, v_version, p_alert)
    on conflict (report_id, pricing_version) do nothing;
  end if;
  return true;
end;
$$;

revoke all on function public.meterline_accept_pricing(date, timestamptz, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.meterline_save_priced_report(jsonb, jsonb, text, text[]) from public, anon, authenticated;
revoke all on function public.meterline_refresh_priced_report(jsonb, bigint, text[], jsonb) from public, anon, authenticated;
grant execute on function public.meterline_accept_pricing(date, timestamptz, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.meterline_save_priced_report(jsonb, jsonb, text, text[]) to service_role;
grant execute on function public.meterline_refresh_priced_report(jsonb, bigint, text[], jsonb) to service_role;
