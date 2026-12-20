# Tests

Run these from the repo root with Node.js 22.

```bash
npm ci
npm run lint
npm run type-check
npm test
npm run build
```

The Node test runner strips TypeScript types and uses the same deterministic cost engine as the homepage.

## Current local result

The latest `npm test` run discovered 84 tests: 81 passed and 3 failed, all in
`tests/intake-service.test.mjs`: “formats Gemini OpenAI-compatible requests
without deprecated temperature,” “rejects invalid percentages and invalid
token values,” and “rejects unsupported model IDs.” This is a local result,
not a claim that CI or the deployed app passes.

## Automated test inventory

Run the `.test.mjs` files below with `npm test`. The separately named
`tests/report-storage.integration.mjs` is an opt-in live check against the
configured database. After setting the required test environment, run
`npm run build` and then `node tests/report-storage.integration.mjs`; it is
not part of the offline Node suite.

| File | Main coverage |
| --- | --- |
| `tests/cost-engine.test.mjs` | Model prices, lever ordering, double-counting, routing, comparison modes, and quality options |
| `tests/intake-service.test.mjs` | Structured LLM output, inferred fields, invalid input, timeouts, and budget behavior |
| `tests/email-service.test.mjs` | Resend configuration, payload validation, timeout, and idempotency |
| `tests/report-service.test.mjs` | Public snapshot validation, sharing, privacy, and older report compatibility |
| `tests/report-storage.integration.mjs` | Opt-in live report save/read check against configured storage; separate command above |
| `tests/reports-route.test.mjs` | Report API lead validation, rate limit, save, and email boundaries |
| `tests/report-outcome.test.mjs` | Savings thresholds and price-drop outcome selection |
| `tests/workload-draft.test.mjs` | Local draft migration and comparison preference persistence |
| `tests/usage-csv.test.mjs` | CSV format detection, aggregation, model validation, and malformed data |

Run browser specs with `npx playwright test`: `tests/e2e/p0.spec.ts`
(primary flow and accessibility), `tests/e2e/report-options.spec.ts`
(comparison choices), and `tests/e2e/credix.spec.ts` (additional UI flow).

### AI intake service tests

Run `npm test`. `tests/intake-service.test.mjs` injects a mocked provider and
covers:

- valid structured output with explicit inferred fields;
- malformed JSON and invalid structured output;
- out-of-range percentages and invalid token values;
- unsupported model IDs;
- oversized descriptions rejected before a provider call;
- missing budget policy rejected before a provider call;
- provider errors and timeout fallback;
- the injected shared-store per-IP rate limit.
- Gemini OpenAI-compatible request formatting without deprecated sampling
  parameters;

The intake tests do not use a real API key. The route itself remains a thin
HTTP boundary around the tested service contract.

### Persistence and sharing tests

Run `npm test`. `tests/report-service.test.mjs` injects a test-only store and
covers:

- atomic concurrent budget reservations and the daily ceiling;
- reservation release after failure and shared rate-limit behavior;
- fail-closed behavior when production store configuration is unavailable;
- Redis-only production configuration without Supabase credentials;
- validated immutable snapshot write/read, idempotent retry, and pricing-version preservation;
- cryptographically sized report IDs and invalid/not-found reads;
- public-field allowlisting, private lead-field exclusion, workload-volume persistence, and the Open Graph savings projection.

CI does not need Redis, Supabase, provider credentials, email credentials, or a
deployment URL. The in-memory adapter is never selected by production code.

The report suite mocks HTTP at the storage boundary to verify Supabase secret-key
headers, legacy JWT compatibility, insert conflict targeting, immutable retries,
separate private leads, access failures, network failures, and rejection of
partial Supabase configuration. It checks that Supabase report operations make
no Redis or LLM calls. Run it with
`node --experimental-strip-types --test tests/report-service.test.mjs`.

For an opt-in live check, run `npm run build` followed by
`node tests/report-storage.integration.mjs`. It starts and stops its own production
servers, saves one synthetic report without an email, retries its stable key,
checks retrieval and the Open Graph image after a restart, and verifies the 503
and report error boundary with invalid credentials confined to a child process.
It needs the real Supabase and Redis configuration and does not run in CI.

For a manual local browser check without credentials, copy `.env.example` to
`.env.local` and run `npm.cmd run dev`. The explicit development mock reaches
the editable review step and labels its sample values. It is not a production
provider substitute.

| Automated test in [tests/cost-engine.test.mjs](tests/cost-engine.test.mjs) | Coverage |
| --- | --- |
| Model switching, batching, and caching do not double-count savings | The model price changes first, then only online traffic contributes cache savings. The lever deltas sum to the report. |
| Repeated-prefix tokens alone do not earn cache savings | A workload with a 50% repeated prefix and zero hits receives zero cache savings. |
| Routing replaces net online cost before commitment | Routed traffic replaces the primary price after accounting for cache savings displaced. The commitment is charged on the remaining scenario cost. |
| Unverified batch billing keeps DeepSeek requests online | A 100% batch-eligible workload gets no batch discount if its rate is unknown. |
| No eligible savings | Missing task evidence yields no automatic switch and unchanged cost. |
| Multi-line aggregation | Sums both workloads before rounding or annualizing. |
| Metered cache writes | Low reuse can make writes cost more than hits save. The engine keeps standard pricing in that case. |
| Model limits | Manual comparison rejects workloads that exceed the candidate’s output cap. |

### Regression proof

The zero-hit assertion failed against the original estimator with $2,304 in unexpected cache savings. The updated suite passed. Deliberately including batched input in the cache calculation and treating zero hits as full hits made the two targeted tests fail with $675 instead of $337.50 and $2,304 instead of $0. Restoring the implementation returned all eight tests to green.

## Browser hand calculation

Run `npm run test:e2e` for the MeterLine browser suite. The tests cover the responsive navigation at 360, 390, 768, 1024, 1440, and 1920px and exercise the published equivalence scenario, validation, local draft reload, keyboard focus, and axe. In the editor, expand **Pricing assumptions** to enter cache and batch inputs. Browser setup is documented in the [design system](docs/DESIGN_SYSTEM.md).

1. Start the production server with `npm start` and select **Analyze my LLM costs** on the homepage.
2. Keep GPT-5.4 as the current model and manually choose GPT-5.4 mini. Set task to code generation and quality to good enough. Enter 1,000,000 requests, 2,000 average input tokens, 100 output tokens, 64% repeated input, 78.125% estimated hits on that prefix, and 50% batch eligibility. Leave routing and commitment off.
3. The line uses 2,000M input and 100M output tokens. The baseline is $6,500 and the comparison model’s standard estimate is $1,950. Batch saves $487.50 on half the volume. Of the 1,000M online input tokens, 500M hit the cache, saving $337.50. This yields $1,125 scenario spend and $5,375 monthly savings.
4. Add a DeepSeek Flash workload with 100,000 requests, 1,000 input tokens, 100 output tokens, and 100% batch eligibility. The peak-rate baseline and scenario both cost $42. Batch is skipped because pricing is unverified.
5. The totals are $6,542 current and $1,167 scenario per month. Monthly savings are $5,375 and annual savings are $64,500. Verify reload persistence, removal and undo. Set requests to zero and verify the label and inline validation focus before correcting the value.

Verified against the production build in Playwright on 2026-12-17. Keyboard CTA, add, undo and submit passed. Reload restored both workloads including the fractional hit assumption. The invalid request field received focus and displayed inline feedback. At 375px the page had no horizontal overflow. The analyzer and populated report had zero axe violations at desktop width, and the browser reported no console errors during the final run.

### Redesign verification

The redesign passed lint, type-checking, the production build, eight engine tests, and two Playwright tests. Playwright covered keyboard menu and FAQ operation, workload editing and reload, validation focus, report totals, and layout at the six listed widths. Axe reported zero violations in the tested flow. Browser checks confirmed that the chart animation is disabled when reduced motion is enabled. After the MeterLine naming correction, TypeScript and desktop and mobile wordmark and title checks passed.

A single unthrottled local production Chrome trace recorded 385 ms LCP and 0.00 CLS. Deployed Lighthouse measurements remain pending.

### Browser release checks

The existing Playwright suite remains the release check for the manual flow,
keyboard navigation, reload persistence, responsive layout, and axe coverage.
The save/share flow fails closed when shared storage is unavailable. The
configured deployment uses Redis for shared safety state and Supabase for
persistent reports. Email configuration is optional for creating a public URL.
`tests/email-service.test.mjs` mocks the provider boundary and covers redacted
configuration status, successful Resend delivery, invalid recipient and report
validation, provider failure, timeout, and duplicate retry idempotency headers.
These tests never contact Resend or send a real email.
Direct API verification returned 201 for saving, 200 for the report and Open
Graph image after a production server restart, 404 for an invalid ID, and 503
for saving with rejected database credentials. Concurrent retries left one
report and one lead row. The report outage returned 500 rather than 404.
These were local production-server checks against the configured services;
browser hydration and a deployed environment were not tested in this run.
