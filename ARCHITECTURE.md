# MeterLine Optimizer architecture

## Implemented system

```mermaid
flowchart LR
    Home["Prerendered Next.js homepage"] --> CTA["Analyze my LLM costs"]
    CTA --> Form["Client workload editor"]
    CSV["Supported usage CSV"] --> Form
    Text["Plain-English description"] --> Intake["POST /api/intake: limit, budget, LLM, schema"] --> Form
    Draft["Versioned localStorage draft"] <-->|Load and save| Form
    Form --> Validation["Required values and per-model token limits"]
    Validation --> Engine["Deterministic TypeScript cost engine"]
    Catalog["Sourced rates and capabilities"] --> Engine
    Evidence["Task-specific quality evidence"] --> Engine
    Engine --> Results["Per-line and total savings report"]
    Results -->|Optional save| Save["POST /api/reports: validate and recalculate"]
    Save --> Store["Supabase reports and private leads, or expiring Redis records"]
    Save --> Email["Configured transactional email"]
    Store --> Public["Public allowlisted report"]
```

The homepage CTA jumps to the analyzer. The editor and report form one interactive subtree under a Suspense boundary, while the surrounding page is prerendered. After the client is available, the editor validates and loads a local draft. Manual entry, structured intake, and supported CSV imports feed the same review editor. Comparison mode can keep the current model, select a model manually, or request the ranked automatic option. Calculation validates all rows together, focuses the first error if needed, and replaces the in-memory report on success. The local estimator makes no provider API calls; optional AI intake and report save use explicit server routes.

The redesign keeps navigation, the editor, and the results on the homepage. A small client component handles the mobile navigation disclosure. The sample chart is rendered from a fixed workload using the same engine as the editor. The Nova theme and CSS motion are documented in [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md).

The catalog maps provider and model identifiers to USD text rates, supported token limits, dated pricing and capability sources, and explicit cache/batch availability. Quality evidence is a separate mapping by task. Automatic switching requires a cheaper standard-rate candidate whose task tier and token limits match. Manual comparisons remain available and surface missing evidence.

### Cost calculation

1. Baseline prices all requests on the current model at uncached standard rates.
2. The scenario reprices that token volume on the selected model. Report its signed difference from the baseline.
3. Price the user?s batch-eligible share at verified batch rates. If those rates are unknown, keep the requests online.
4. Apply cache to the remaining online volume. Repeated-prefix tokens and the hit rate are separate inputs. Model the applicable online cache read and write rates and skip cache changes whose write cost would offset the savings. The forecast assumes writes for eligible misses where the provider bills writes. Batch uses uncached rates even where batch-specific cache discounts exist.
5. If the user supplies an eligible online routing share, substitute a cheaper evidence-backed small model for that share. Subtract the net primary online cost displaced, including the cache savings removed, and substitute uncached routing cost. Leave eligible traffic on the primary model when the alternative costs more or lacks evidence.
6. Apply the optional assumed MeterLine 20% commitment to the remaining scenario spend. Sum line totals before display rounding. Annual figures multiply monthly estimates by 12.

The same average input and billable output tokens apply to each traffic class. Split lines across substantial volume, token, cache, latency or price-band differences. [Pricing sources](PRICING_SOURCES.md) ? [Model tiers](MODEL_TIERS.md) ? [Tests](TESTS.md)

### Stack rationale

Next.js keeps the prerendered homepage and implemented intake and share routes in one deployment. TypeScript gives the form, registry and engine a shared contract. Zod validates local drafts, structured AI output, and report requests. The interface uses the existing Tailwind, shadcn, and Base UI components with keyboard controls. The Node tests exercise the same cost engine imported by the client.

### Milestone acceptance checks

These are the original build criteria, not a current pass report. The latest
offline Node run has three intake-service failures; see [TESTS.md](TESTS.md).

| Day | Acceptance check |
| --- | --- |
| 1 | The repo documents the live and proposed architecture. A clean Node 22 install, lint, type-check, tests and production build run using README commands, and GitHub Actions defines the same checks for pushes to main. |
| 1 | Six direct-provider rate cards link to dated pricing and capability sources. Provider exceptions appear in the pricing ledger. Task tiers link to their own evidence. |
| 1 | The recruiting plan, outreach drafts and 10?15 minute script are ready. Completed notes require three real participants who pay for LLM APIs. |
| 2 | The homepage CTA opens the multi-line manual analyzer. Add, edit, remove, reload and field validation work. The report explains automatic eligibility and reconciles per-workload and aggregate figures. |
| 2 | The deterministic engine covers switching, cache, batch, routing and commitment. Automated tests prove overlap math and cover unavailable rates, zero savings and totals. |

## AI intake milestone data flow

```mermaid
flowchart LR
    Text["Plain-English workload"] --> Intake["Server intake endpoint"]
    Intake --> Budget["Rate limit and reserve request budget"]
    Budget --> Provider["One structured LLM call"]
    Provider --> Schema["Validate against workload schema"]
    Schema --> Review["Review inferred fields and edit"]
    Intake -. "Rejected or unavailable" .-> Form["Manual workload form"]
    Schema -. "Invalid response" .-> Form
    Review --> Form
    Form --> Engine["Deterministic cost engine"]
    Engine --> Report["Show report"]
    Report --> Save["Save or share"]
    Save --> Store["Versioned report storage"]
    Store --> Public["Public URL and social preview"]
    Save --> Lead["Optional private lead fields"]
    Lead --> Store
```

The implemented `POST /api/intake` route extracts one or more workload lines and marks inferred fields. Users review them in the existing editor before any calculation. The manual form remains available through disabled AI, timeouts, rate limits, budget exhaustion, and invalid responses. Both paths use the same model catalog, workload field names, and deterministic cost engine. The route validates the provider response before returning it and never calculates spend in the LLM.

The route uses `METERLINE_INTAKE_API_KEY`, `METERLINE_INTAKE_MODEL`, and an optional `METERLINE_INTAKE_BASE_URL`. The configured Gemini path uses Google's OpenAI-compatible `/chat/completions` endpoint and omits deprecated Gemini 3.x sampling parameters. It requires `METERLINE_INTAKE_DAILY_BUDGET_USD`, `METERLINE_INTAKE_RESERVATION_USD`, `METERLINE_REDIS_REST_URL`, and `METERLINE_REDIS_REST_TOKEN` before making a provider call. The manual calculator does not require any of these variables.

## Shared store, reports, and privacy boundary

Upstash-compatible Redis handles rate limits and AI budget reservations. When both Supabase server variables are configured, Supabase PostgreSQL stores persistent reports and private leads; report saves and reads issue no Redis commands. Redis-only deployments retain the existing expiring report adapter. A partial Supabase configuration is rejected so a missing variable cannot silently move durable reports into Redis. Production requires the Redis variables for the shared safety interface, and never falls back to memory. The in-memory adapter exists only for unit tests or explicit local mock mode.

For local review-flow testing only, `.env.example` enables `METERLINE_DEV_STORAGE=memory` and `METERLINE_INTAKE_DEV_MOCK=true`. Both flags are guarded by `NODE_ENV !== "production"`; the mock is explicitly labelled in the UI, uses sample output, and still passes through the budget/rate-limit adapter. Production never falls back to memory and never uses the mock provider.

The adapter uses atomic Redis Lua commands:

1. `consumeRateLimit` increments `meterline:rate:<sha256(ip)>`, sets a 15-minute expiry on the first request, and rejects counts above five. The IP is hashed before it becomes a key. This is a shared boundary across instances; it is not an in-memory limiter.
2. `reserveBudget` atomically checks and increments `meterline:budget:<UTC day>` in integer cents. The configured reservation is the worst-case cost per call and the hard daily ceiling remains `$5` by default in deployment configuration. The key expires after at least two days so reset behavior is UTC-midnight based.
3. A successful call reconciles at its reservation ceiling when provider usage is not available. Known provider failures and malformed output release the reservation. A timeout retains the reservation because the provider may still have processed the request. Cleanup failures do not log prompts or provider payloads.

With Supabase configured, `meterline_reports` stores the 24-character cryptographically random ID, schema version, calculation timestamp, pricing catalog version, validated workloads, and validated public results. Private lead data is stored separately in `meterline_report_leads` and never read by public routes. Both tables have RLS enabled. Apply every migration: the service role needs explicit table grants even though it bypasses RLS. Only that server role receives select/insert privileges and the two email-status update columns; public client roles receive no access. New `sb_secret_...` keys use the `apikey` header; legacy service-role JWTs also use Authorization. The unique idempotency key is the insert conflict target, so retries return the original immutable report. A normal save uses two inserts, a retry adds one lookup, and a report read uses one select. The Redis-only adapter instead uses expiring `meterline:report:<id>` and separate `meterline:report-lead:<id>` keys.

`POST /api/reports` validates submitted workloads on the server and recalculates them with the deterministic cost engine before persisting the snapshot. `GET /reports/<id>` reads only the validated public snapshot and returns a clear not-found page for invalid, missing, or expired IDs. Database failures reach the report error boundary instead of masquerading as missing reports. Failed saves remain 503 responses; access failures explain that server configuration is needed, while server logs retain only the service, operation, HTTP status, and provider code. Its dynamic `opengraph-image` route uses only the allowlisted savings figure, brand, and catalog date. No query or object field can select private storage keys.

Report email is an explicit server-side provider choice. Resend requires `METERLINE_RESEND_API_KEY` and a verified sender in `METERLINE_RESEND_FROM_EMAIL` or `METERLINE_EMAIL_FROM`; `getEmailConfigurationStatus()` returns only provider, readiness, and missing variable names. The API validates the recipient, public snapshot, report URL, and idempotency key before calling Resend. Resend receives the report idempotency key and an eight-second timeout. Provider failures update email status when the store supports it but do not remove the already-saved public report. SES and Resend are not chained automatically, preventing a transport error after acceptance from causing a duplicate cross-provider send.

Rollback is configuration-based: stop routing save/intake traffic to the deployment or remove the Redis variables to fail closed while the manual calculator continues to work. A production deployment still needs Redis retention/backup policy, secret provisioning, monitoring, and a tested restore policy.

## LLM cost and latency controls

The current manual estimator has zero LLM spend. For planned intake, use one server-side structured generation call with a fixed model, input length and token limits, an output token ceiling, and a short request timeout. Keep the API key server-side. Reject oversized and over-limit requests before calling the provider. A failed or timed-out call will return the manual form path without an automatic retry.

Enforce the $5 daily cap with a shared atomic budget reservation before every call. Reserve the worst-case cost at configured input and output limits. Reconcile against confirmed usage and keep the reservation for an ambiguous timeout until billing can be reconciled. Use a dedicated intake key and provider-side hard spend controls where available. If reservation fails or the budget store is unavailable, return the manual form. Measure latency, timeouts, schema failures, and spend from operational metadata without retaining workload descriptions by default.

## At 10,000 reports per day

- Keep manual calculations local and serve the prerendered landing page through the CDN. Track report creation separately from the share of users who call AI intake so those two workloads can scale independently.
- Use pooled database connections for report writes, an indexed public report ID, and cached public reads and social previews for immutable report versions.
- Move transactional email to a queue with idempotent jobs and retry limits so a slow email provider cannot delay a report.
- Keep quota and budget reservations atomic across pooled instances. Load-test intake and report writes with burst traffic. Monitor p95 intake latency, budget denials, report-save failures, and email backlog.
