# MeterLine

MeterLine helps developers and engineering leads estimate LLM API spend and compare model prices, batching, caching, and routing before changing their stack.

## Quick start

Use Node.js 22 and npm from the repo root.

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and choose **Analyze my LLM costs**. Add a workload for each model and usage pattern you want to price. You can keep your current model, choose a comparison, or let the estimator suggest a cheaper model where it has matching task evidence. The draft stays in the current browser.

```bash
npm run lint
npm run type-check
npm test
npm run build
npm start
```

The current manual estimator requires no environment variables. The production build fetches the project’s Geist fonts from Google Fonts. GitHub Actions runs the verification commands on pushes and pull requests targeting `main`. For a later deployment, select the Next.js preset and use the same build and start commands.

## Current status

The homepage supports optional plain-English intake, manual and CSV workload entry, local drafts, comparison modes, results reports, report storage, and transactional report email. AI intake extracts a bounded draft on the server, marks inferred fields, and requires review before the deterministic cost engine runs. Pricing assumptions expand inside each workload. The report presents monthly and annual spend, workload volumes, savings, and their underlying rates. The interface honors the system's reduced-motion preference.

The Node suite currently has 84 tests, with 81 passing and three intake-service failures in the latest local run. See [TESTS.md](TESTS.md) for the failing cases and browser setup.

Desktop, mobile, and report screenshots were captured during local QA. The public deployment URL, demo video, and committed submission screenshots are still pending. Public report sharing and dynamic social previews use Supabase Postgres for durable reports, Redis for shared rate and budget controls, and Resend for transactional email when configured. Deployment and the three customer interviews remain external submission work. See [DELIVERABLES.md](DELIVERABLES.md).

AI intake requires server-side `METERLINE_INTAKE_API_KEY`,
`METERLINE_INTAKE_DAILY_BUDGET_USD`,
`METERLINE_INTAKE_RESERVATION_USD`, `METERLINE_REDIS_REST_URL`, and
`METERLINE_REDIS_REST_TOKEN`. `METERLINE_INTAKE_BASE_URL` can point to a
compatible provider endpoint; `METERLINE_INTAKE_MODEL` and
`METERLINE_INTAKE_TIMEOUT_MS` are optional. The
shared Redis REST store provides atomic IP-window limits and daily budget
reservations. With both `METERLINE_SUPABASE_URL` and
`METERLINE_SUPABASE_SERVICE_ROLE_KEY` configured, Supabase stores durable
public reports and private leads. A Redis-only deployment uses expiring
reports; partial Supabase configuration fails closed.
`METERLINE_EMAIL_PROVIDER=resend`, `METERLINE_RESEND_API_KEY`, and a verified
sender in `METERLINE_RESEND_FROM_EMAIL` or `METERLINE_EMAIL_FROM` enable
transactional report email. Missing intake configuration disables AI intake;
missing storage configuration prevents report saving. The local calculator
remains available in both cases.

The configured Gemini path uses
`https://generativelanguage.googleapis.com/v1beta/openai/` with Bearer
authentication and one bounded structured call. Verify `gemini-3.5-flash-lite`
with the Gemini `/models` endpoint before enabling live intake. The app makes
no paid-model fallback request; Google account billing and free-tier
eligibility remain external provider controls.

Reports are saved with **Save and share report** after calculation. The public
route exposes only an allowlisted immutable result snapshot and pricing catalog
version. Email, company, role, and spend-band fields are private lead data and
are never returned by the public route or Open Graph image. Reports are stored
durably in Upstash Redis by default. The test-only in-memory adapter is not a
production fallback.

### Local configuration

No credentials are committed. Copy `.env.example` to `.env.local` for an
explicit local-only mock flow:

```powershell
Copy-Item .env.example .env.local
npm.cmd run dev
```

This enables `METERLINE_INTAKE_DEV_MOCK=true` and
`METERLINE_DEV_STORAGE=memory`. The UI labels extracted values as development
sample data, and the mock still applies the configured budget guard. These flags
are ignored in production. For real intake and shared report persistence,
remove both development flags and provide Redis and the provider variables
listed above. Add both Supabase variables for durable report storage; otherwise
reports use Redis with expiry. For live Gemini mode, set
`METERLINE_INTAKE_DEV_MOCK=false`, `METERLINE_DEV_STORAGE=false`, provide the
Redis and Gemini variables, and verify the selected model first.

For report email, set `METERLINE_EMAIL_PROVIDER=resend`,
`METERLINE_RESEND_API_KEY`, and either `METERLINE_RESEND_FROM_EMAIL` or
`METERLINE_EMAIL_FROM`. The API key remains server-side. Email is attempted only
when the user submits the save/share form after the report is visible; the
public report remains available if Resend is unavailable. Resend requests use
the report idempotency key and an eight-second timeout. Configure the sender in
Resend before using a production domain.

## Decisions

1. **Calculate in the browser.** The manual flow needs no API key or network round trip. A versioned local draft survives reloads.
2. **Keep checked prices with the code.** The six-provider catalog is reproducible and each entry links to official pricing and capability sources. Changes need a source review.
3. **Require task evidence for automatic switching.** Manual comparisons stay available when users have their own evaluation results. Catalog roles alone do not establish task quality.
4. **Keep forecast token volumes fixed.** The same inputs make cost differences reproducible. Model tokenizers and billed reasoning can change the real bill.
5. **Price batch and online traffic separately.** Routing replaces the applicable net online cost and the optional commitment applies last. A separate batch-cache forecast needs batch-specific usage assumptions.

## Submission evidence

- Live URL: pending deployment.
- Demo video: pending recording and upload.
- Screenshots: none are committed in this repository; add at least three real desktop and mobile captures before submitting.
- Customer conversations: pending three real interviews. No participant notes or quotes are fabricated in this repository.

[Design system](docs/DESIGN_SYSTEM.md) · [Architecture](docs/ARCHITECTURE.md) · [Pricing sources](docs/PRICING_SOURCES.md) · [Quality placements](docs/MODEL_TIERS.md) · [Tests](docs/TESTS.md) · [Build log](docs/BUILD_LOG.md)
