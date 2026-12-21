# Meterline Production Readiness Report

## Status

READY WITH WARNINGS

The production build and local regression gates pass. Live service configuration, provider connectivity, and deployed Lighthouse scores remain unverified.

## Executive Summary

The launch blocker was intake cost control. A configurable reservation could be lower than a billable request, and several charged-but-unusable responses released that reservation. Production now admits only the Gemini model and endpoint with a documented cost bound and retains each reservation after dispatch. Other fixes address provider logging, API body limits, a manual model-search crash, report delivery, and widget resizing. The deterministic engine, pricing catalog, existing flows, and visual design were preserved.

## Production Issues Found

| Severity | Area and evidence | Production risk | Resolution and verification |
|---|---|---|---|
| P0 | `src/lib/intake-service.ts` accepted unbounded model pricing and refunded reservations for unusable output and uncertain network errors. | Visitors could consume more than the daily budget. | Fixed. Enforced a provider/model bound, used a conservative reservation, and retained it after dispatch. Tested concurrent IPs, rollover, unavailable configuration, and malformed billed output. |
| P1 | `src/lib/intake-service.ts` logged provider bodies and stopped the timeout when headers arrived. Model cleanup also converted missing or non-string model fields into valid nulls. | Workload details could reach logs, stalled responses could defeat manual fallback, and invalid model fields could enter review. | Fixed. Logs contain status only, the timeout covers body reading, and malformed fields still fail schema validation. Intake tests cover timeout, malformed JSON, percentages, unsupported names, and invalid field types. |
| P1 | `src/app/api/intake/route.ts` and `src/app/api/reports/route.ts` checked actual bytes after buffering the request. | Oversized streams could consume memory before the application limit took effect. | Fixed. Byte limits stop reading early. Focused tests cover streamed UTF-8 and cancellation. |
| P1 | `src/components/landing/workload-analyzer.tsx` fed model objects to a filter that expected model IDs and omitted the comparison preference's inferred marker. | Searching for a manual comparison crashed the editor. Users could miss an inferred comparison setting. | Fixed. Browser tests cover typing and choosing a comparison, saving a draft, and inferred markers. |
| P1 | `src/app/api/reports/route.ts` derived sent links from the request, swallowed mail errors, and could record a confirmed send as failed if its status write threw. SES report sends lacked the alert path's request timeout. `src/app/reports/[reportId]/page.tsx` did not use the configured origin for social images. | Email or social links could use the wrong origin, and a saved report could lack delivery feedback. | Fixed. Shared origin resolution, bounded SES sends, and partial-failure handling retain the share link. Browser coverage verifies failed-delivery feedback, absolute social metadata, and PNG responses. |
| P1 | Three baseline intake tests failed against the current extraction contract. Playwright had stale selectors and its local server relied on storage configuration absent from CI. | The configured release gate did not reliably validate current features. | Fixed. Tests now exercise the current JSON mode, invalid output protection, and active controls. The managed browser server uses a dev-only store and disables outbound intake/mail. All 109 automated and 8 browser tests passed. |
| P2 | `src/components/widget/widget-embed-resizer.tsx` measured a viewport-sized document, which prevented shrink after clearing results. | Narrow embeds retained unnecessary empty space. | Fixed. The bridge measures the card plus padding. An external-origin browser test verifies growth and shrink. |

## Changes Made

| Files | Smallest change and why | Regression risk and check |
|---|---|---|
| `src/lib/intake-service.ts`, `src/app/api/intake/route.ts`, `.env.example` | Enforced a conservative spend bound, removed raw response logging, kept the timeout over parsing, rejected malformed model fields, and documented the supported paid configuration. | Other provider/model combinations are disabled in production until verified. Manual entry, extraction review, JSON mode, legitimate unset fields, and the cost engine are preserved. Intake regressions passed. |
| `src/lib/read-bounded-body.ts`, `src/app/api/reports/route.ts`, `tests/read-bounded-body.test.mjs` | Enforced existing incoming byte limits during streaming and bounded upstream intake JSON. | Valid JSON and UTF-8 decoding are preserved. Streaming tests and browser save flows passed. |
| `src/lib/public-origin.ts`, `src/lib/email-service.ts`, `src/app/api/reports/route.ts`, `src/app/api/cron/pricing/route.ts`, `src/app/reports/[reportId]/page.tsx`, `src/components/landing/savings-report.tsx` | Reused the alert link origin for outgoing report links and metadata. Bounded SES delivery attempts and separated delivery status from persistence and status-write errors. | Share URLs in the browser, adapters, and notification consent are preserved. Email unit tests and browser report checks passed. |
| `src/components/landing/workload-analyzer.tsx` | Aligned grouped comparison options with the model IDs the combobox consumes and surfaced the selected inferred preference. | Model choices, comparison rules, and styling are preserved. Browser search and inferred-value tests passed. |
| `public/widget.js`, `src/components/widget/widget-embed-resizer.tsx` | Measured actual card height and stopped sending the host referrer on iframe navigation. | Loader URL, sizing bounds, iframe isolation, estimator and handoff are preserved. Loader tests and a cross-origin browser test passed. |
| `playwright.config.ts`, `tests/intake-service.test.mjs`, `tests/e2e/credix.spec.ts`, `tests/e2e/p0.spec.ts`, `tests/e2e/report-options.spec.ts`, `tests/e2e/widget-embed.spec.ts` | Isolated browser test startup from external services. Updated stale UI drivers and added budget, timeout, HTML privacy, social preview, delivery failure, and embed regressions. | Existing assertions on cost, persistence, review, privacy, and keyboard access still run against the current flows. |

## Security Review

| Area | Result | Evidence |
|---|---|---|
| Secrets, environment, server/client boundaries | PASS | Only `.env.example` is tracked among environment files. Gemini, Upstash, Supabase service-role, and mail credentials are read server-side. Raw Gemini response logging was removed. |
| Supabase access controls | PASS | Repository SQL enables RLS for report, lead, pricing-check, and alert tables and restricts privileged grants and RPCs. Live project grants were not inspected. |
| Public-report privacy | PASS | Public snapshot schema, report lookup allowlist, HTML checks, and social preview tests cover the public boundary. |
| API validation and abuse protection | PASS | The intake and report handlers validate and cap input, use distinct shared rate-limit counters, and fail closed on store failure. Proxy overwrite behavior remains a hosting assumption. |
| LLM daily budget enforcement | PASS | Admission accounting is atomic and conservative for the verified Google endpoint/model. The conditions and verification limits are below. |
| Dependency/security findings | PASS | npm reported zero advisories for production dependencies. Clean install also reported zero advisories. |

## LLM Cost-Safety Review

- Intake admits up to five attempts per IP in a 15-minute window. It rejects descriptions above 4,000 characters and streamed request bodies above 16,000 bytes.
- Redis checks and increments the shared budget in one Lua operation. Each UTC admission day has its own key retained for at least 48 hours. Parallel callers and retries each need a reservation. Redis denial, timeout, or misconfiguration blocks provider execution.
- Production supports Gemini 3.5 Flash-Lite at Google's OpenAI-compatible endpoint. At Google's published standard rates, the full published input and output limits cost under $0.48, including thinking. The request also specifies a 1,200 completion-token limit and exposes zero tools. The application reserves at least $0.48 per attempt and never refunds an attempt after dispatch. A $5 budget therefore admits at most ten attempts at the minimum reservation.
- Gemini errors, malformed responses, and timeouts return safe errors with the manual editor available. Intake can be unavailable while manual calculation and draft editing still work.
- **Can a visitor cause Meterline intake to exceed $5/day? No, for requests admitted per UTC day under the verified model rates and limits, using one shared, non-evicting Redis ledger.** This is an application admission cap. Billing outside Meterline, provider billing-day attribution, rate changes, and resetting or evicting the Redis ledger are outside that guarantee. Live billing was not exercised.

## Cost Engine Review

Verified current cost, evidence-backed model downgrade, caching, batch, routing, 20% committed capacity, optimized spend, monthly savings, and annual savings. The engine prices the candidate model, separates batch and online traffic, applies cache economics to eligible online prefixes, and uses the resulting online net cost when modeling a routed share. Committed capacity applies to the remaining total. Unit tests cover the no-double-counting invariant, cache-write premiums, unsupported levers, and candidate limits.

Validation rejects out-of-range percentages, unknown models, impossible token counts, empty reports, and oversized workloads. Explicit manual comparisons can legitimately increase costs and the report identifies that outcome. No formulas changed.

## Pricing Review

`src/lib/model-registry.ts` and `PRICING_SOURCES.md` map OpenAI, Anthropic, Gemini, Mistral, DeepSeek, and Groq-hosted models to sources and USD per million input and output tokens. Cache reads and writes and batch rates are separate. Unknown models are rejected at report validation, and unsupported lever pricing is skipped. The official-source monitor preserves last accepted prices when verification fails. Existing catalog rates, quality tiers, and deprecated model policy were preserved. Current rates for all catalog entries were not independently reverified live.

The new intake bound uses Google's published $0.30 input and $2.50 output per million tokens with full model limits, checked against the [official pricing table](https://ai.google.dev/gemini-api/docs/pricing) and [model reference](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) on 2026-12-21.

## Data & Privacy Review

**PII CAN APPEAR IN PUBLIC REPORTS: NO** for captured lead fields. Supabase separates private leads from report JSON, and the Redis adapter stores them in separate keys. Public reads validate a strict snapshot that exposes workload parameters and modeled results. They omit email, company, role, spend band, request diagnostics, and internal lead metadata. The public ID is a 24-character URL-safe random value. Anyone with the URL can view the intentionally public modeled report.

## Supabase / Database Review

`supabase/migrations/` enables RLS, restricts table and RPC access, and defines primary keys, idempotency uniqueness, lead foreign keys, and pricing/dependency indexes. Public reads are server-mediated with explicit columns. Lead writes use server credentials. SQL and mocked adapter tests verify access boundaries, read errors, safe retry behavior, and legacy report support. Apply all migrations and confirm the same grants in the destination project.

## Performance Review

Core pages and widget compile statically. Saved reports and images are dynamic, and Redis/Supabase requests have explicit timeouts. API streams are bounded before parsing. The iframe estimator and deterministic calculations remain client-side. No measured result justified a bundle, rendering, or animation refactor. Deployed Lighthouse Performance, Accessibility, and Best Practices scores were not measured.

## Accessibility Review

Playwright verified responsive layout, keyboard/mobile navigation, accessible form controls, report focus, and the current Axe assertions. The report exposes monetary values alongside charts. The review included labels, focus states, headings, and error announcements in the affected flows. Full screen-reader and deployed contrast audits remain unverified.

## Reliability Review

- Gemini and store errors preserve the manual calculator. Invalid data fails before paid work or publication. Provider timeouts bound the response download, and uncertain attempts retain their reservations.
- Report writes precede email. A delivery or email-status failure leaves the public report available. Write retries reuse the report ID and Resend uses a stable email idempotency key. SES lacks cross-request send deduplication.
- Unknown public IDs use not-found behavior. Application storage outages are handled separately from absence. The daily pricing monitor uses a Redis lock, preserves previously verified provider pricing on partial failures, and records notification state.

## Dependency Review

`npm audit --omit=dev` and an isolated `npm ci` reported zero advisories. npm emitted peer-range warnings for ESLint 10 and existing Next lint plugins, but the clean install and lint completed. No vulnerability or observed runtime incompatibility justified a dependency change.

## CI / Build Review

| Check | Result | Notes |
|---|---|---|
| Lint | PASS | `npm run lint` |
| Type-check | PASS | `npm run type-check` |
| Tests | PASS | 109 Node tests and 8 local Playwright tests in Chrome |
| Production build | PASS | `npm run build` on Node 22.23.4 |
| GitHub Actions / CI | NOT RUN | `.github/workflows/ci.yml` was inspected. It covers Node 22, clean install, lint, type-check, unit tests, build, and Chromium tests on main pushes and pull requests. Hosted status was not checked. |

## Tests

Verified cost calculations, lever interactions, catalog and pricing-monitor behavior, intake schema and fallback, budget reservations and rate limiting, lead validation, snapshot persistence, and report privacy. Added coverage for stalled and unusable provider responses, parallel attempts, UTC rollover, streamed byte limits, and external widget resizing. Browser tests also verified edit/review behavior, validated lead save, failed email feedback, public HTML privacy, Open Graph PNGs, and Twitter card metadata. Live `tests/report-storage.integration.mjs` was not run because it writes to the configured project.

## Deployment Readiness

- Use the existing Vercel Next.js configuration and Node 22 as in CI. The package builds successfully, including routes for reports, Open Graph images, and the widget. The daily pricing route is scheduled at 04:00 UTC.
- Set `METERLINE_REDIS_REST_URL` and `METERLINE_REDIS_REST_TOKEN` for report and intake safety. Use a shared, non-evicting budget ledger. Set `METERLINE_SUPABASE_URL` and `METERLINE_SUPABASE_SERVICE_ROLE_KEY` and apply the migrations for durable reports.
- For intake, set `METERLINE_INTAKE_API_KEY`, `METERLINE_INTAKE_DAILY_BUDGET_USD`, and `METERLINE_INTAKE_RESERVATION_USD`. Keep the verified default model and endpoint. Production ignores mock intake, memory storage, and local alert preview flags.
- Configure `METERLINE_PUBLIC_ORIGIN` for the canonical HTTPS domain. For transactional email, configure the selected provider and a verified sender. For price alerts, configure `CRON_SECRET` plus Supabase, Redis, email, and the public origin. Verify the target deployment's proxy overwrites forwarded IP headers.
- Live Supabase, Upstash, Gemini, transactional email, and Vercel cron execution were not exercised. No deployment was performed.

## Existing Code Deliberately Left Untouched

- Cost formulas, 20% commitment, lever order, quality evidence, model tiers, and existing catalog prices.
- Workload draft persistence, CSV parser, visual styling, layout, navigation, and animation.
- Supabase migrations, Redis Lua admission logic, public snapshot schema, and existing pricing-alert processing.

## Remaining Risks

- P1 — Live production settings. The browser suite used an isolated test store, and cloud adapters were tested with mocks. Confirm migrations, non-evicting Redis, proxy headers, the canonical domain, and the real providers in staging before enabling external integrations.
- P1 — Deployed Lighthouse thresholds. The specification requires scores from a deployed URL. Run Lighthouse against the production build after deployment. Needs manual review — insufficient evidence to change safely.
- P2 — Provider drift and SES retries. Recheck the official intake rates and model limits when Google changes the offering. Resend deduplicates repeated sends in its provider window. SES can duplicate mail across client retries, so use the existing Resend path if that guarantee is required.

## Deployment Blockers

None identified.

## Verification Summary

| Check | Result | Notes |
|---|---|---|
| Lint | PASS | Existing lint script |
| Type-check | PASS | Existing TypeScript script |
| Automated tests | PASS | 109 automated and 8 browser tests |
| Production build | PASS | Next.js production build on Node 22 |
| Dependency/security review | PASS | Zero npm advisories for production dependencies |
| LLM budget protection | PASS | Reviewed Lua admission and tested concurrency and failure with the store adapter. Live billing unverified. |
| Public-report privacy | PASS | Schema, serialized browser HTML, metadata and preview checks |
| Supabase access controls | PASS | Repository migration and adapter review. Live grants unverified. |
| Rate limiting | PASS | Unit-tested limits; requires trusted production proxy configuration |
| Gemini failure fallback | PASS | Mocked timeouts, failure and invalid output tests |

## Final Recommendation

SAFE TO DEPLOY AFTER LISTED WARNINGS ARE ACCEPTED

1. The cost-safety blocker was corrected and local gates passed.
2. Confirm the destination environment, migrations, providers, and Redis policy before enabling paid paths.
3. Measure the deployed Lighthouse targets.
