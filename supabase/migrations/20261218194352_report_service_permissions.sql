-- RLS bypass does not grant table access. Only the server role needs access:
-- public reports and private leads are served through the Next.js boundary.
grant select, insert on public.meterline_reports to service_role;
grant select, insert on public.meterline_report_leads to service_role;
grant update (email_status, emailed_at) on public.meterline_report_leads to service_role;
