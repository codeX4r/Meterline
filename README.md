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

The redesigned homepage, optional plain-English intake, manual workload editor, and results report are complete and verified locally. AI intake extracts a bounded draft on the server, marks inferred fields, and requires review before the deterministic cost engine runs. Pricing assumptions expand inside each workload. The report presents monthly and annual spend, savings, and their underlying rates. The interface uses CSS motion and honors the system?s reduced-motion preference.

The last redesign verification passed lint, TypeScript, the production build, eight engine tests, and two Playwright tests. The later MeterLine naming correction passed TypeScript and desktop and mobile browser checks. See [TESTS.md](TESTS.md) for coverage and browser setup.

Desktop, mobile, and report screenshots were captured during local QA. The public deployment URL, demo video, and screenshots in the submission repository are pending. Public report sharing and dynamic social previews are implemented; email delivery, deployment, and the three customer interviews are still pending.

AI intake requires server-side `METERLINE_INTAKE_API_KEY`,
`METERLINE_INTAKE_MODEL`, `METERLINE_INTAKE_DAILY_BUDGET_USD`,
`METERLINE_INTAKE_RESERVATION_USD`, `METERLINE_REDIS_REST_URL`, and
`METERLINE_REDIS_REST_TOKEN`. `METERLINE_INTAKE_BASE_URL` can point to a
compatible provider endpoint; `METERLINE_INTAKE_TIMEOUT_MS` is optional. The
shared Redis REST store provides atomic IP-window limits, daily budget
reservations, and expiring report snapshots. If the budget, provider, or store
configuration is missing, AI and saving fail closed while the local manual
calculator remains available.

Reports are saved with **Save and share report** after calculation. The public
route exposes only an allowlisted immutable result snapshot and pricing catalog
version. Email, company, role, and spend-band fields are private lead data and
are never returned by the public route or Open Graph image. Snapshots expire
after `METERLINE_REPORT_RETENTION_SECONDS` (default: 90 days). The Redis store
is required for multi-instance deployment; the test-only in-memory adapter is
not a production fallback.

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
remove both development flags and provide the Redis and provider variables
listed above. `METERLINE_INTAKE_BASE_URL` is optional because the implementation
defaults to `https://api.openai.com/v1`.

## Decisions

1. **Calculate in the browser.** The manual flow needs no API key or network round trip. A versioned local draft survives reloads.
2. **Keep checked prices with the code.** The six-provider catalog is reproducible and each entry links to official pricing and capability sources. Changes need a source review.
3. **Require task evidence for automatic switching.** Manual comparisons stay available when users have their own evaluation results. Catalog roles alone do not establish task quality.
4. **Keep forecast token volumes fixed.** The same inputs make cost differences reproducible. Model tokenizers and billed reasoning can change the real bill.
5. **Price batch and online traffic separately.** Routing replaces the applicable net online cost and the optional commitment applies last. A separate batch-cache forecast needs batch-specific usage assumptions.

[Design system](DESIGN_SYSTEM.md) · [Architecture](ARCHITECTURE.md) · [Pricing sources](PRICING_SOURCES.md) · [Quality placements](MODEL_TIERS.md) · [Tests](TESTS.md) · [Build log](BUILD_LOG.md)
