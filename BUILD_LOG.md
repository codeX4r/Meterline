# Build log


## Day 1 – 2026-12-16

**Hours worked:** 3
**Shipped today:** Five commits were made: `9e3c08d` initialized the repository; `89aeafc` added project instructions; `ce8929c` and `fbc6faf` added README material; and `54f6d49` created the Next.js starter. Together, these commits established the repository, basic instructions, initial documentation, and application scaffold.
**Learned:** The project needed a clean application baseline and written context before feature work could begin.
**Stuck on:** No technical blocker is recorded in the commits for this date.
**Tomorrow:** Build the landing experience, workload analyzer, and deterministic cost calculation around the assignment requirements.

## Day 2 – 2026-12-17

**Hours worked:** 4
**Shipped today:** Eleven commits were made: `aad8014` added the animated UI foundation; `f6c5980` added workload input, cost estimation, and the first cost-engine tests; `b3e2b52` added the model registry, expanded cost engine, project documentation, and CI; `0945c2d` improved the analyzer, responsive UI, and Playwright coverage; `b9be431` refined documentation and analyzer clarity; `640f31b` added scroll animation and parallax behavior; `1d13c77` moved the Markdown deliverables into `docs/`; `6e9a538` added structured plain-English AI intake and validation; `5eccd11` added report generation, public sharing, and Redis-backed storage; `41053aa` added local mock configuration and safer error reporting; and `a7a500b` added durable Supabase report storage, the Resend email service, workload data in public snapshots, privacy documentation, a Supabase migration, and related tests.
**Learned:** The cost model must apply pricing levers in a defined order; repeated prefixes do not imply cache hits; routing must account for displaced cache savings; AI should extract structured inputs but never calculate spend; and public reports need an allowlisted privacy boundary. Browser review also exposed that fully transparent scroll entrances could leave a section blank, so the animation had to preserve readability while entering.Resend email features
**Stuck on:** The day exposed several problems that required fixes: a production module-resolution issue from an `.mts` import convention, a restricted-environment Google Fonts fetch failure, and a development process that could lock a native dependency during clean install. Those were resolved. The configured Gemini model can still be unavailable for manual workload extraction, and the Resend path still needs a proper configured-sender verification. Deployment, provider credentials, screenshots, and customer interviews were not completed in the Git history. **Tomorrow:** Properly complete and verify the Resend transactional email service, including configured sender handling and delivery-status updates; fix the Gemini model-unavailable error when fetching manual workload data by validating the configured model and preserving the manual-form fallback; then run the end-to-end save, email, and intake checks. Work on UI of Report page

## Day 3 – 2026-12-18

**Hours worked:** 2
**Shipped today:** Three commits were made. `72f786d` integrated AWS SES for transactional report delivery, added a PDF report attachment, retained Resend as a fallback, and updated the report route and email configuration. `8769f70` refactored the public report component and added report-page styling improvements. `f627cf6` reconciled this build log with the day's work. I also worked on applying the Supabase migration to the cloud; the migration file itself was committed on 17 Dec in `a7a500b`.
**Learned:** Report delivery now depends on server-side provider configuration, AWS SES region and sender settings, and a fallback path when SES cannot send. The report UI benefits from keeping its presentation structure separate from delivery concerns, and the Supabase migration needs to be applied and checked in the cloud environment separately from committing the migration file. **Stuck on:** supabase keys issue causedd errors to store and load reports
**Tomorrow:** Verify the SES and Resend delivery paths with configured credentials, test the generated PDF attachment and public report across the completed flow, and address any issues found in those checks.

## Day 4 – 2026-12-19

**Hours worked:** 2
**Shipped today:** Seven commits were made. `dbe8c53` improved Supabase report-storage integration and error handling, added diagnostics, a permissions migration, and storage tests. `33e03e6` added explicit Resend provider integration and email validation with comprehensive tests and documentation updates. `151dba3` improved the report Open Graph image layout and SpendBar visualization. `cfae20a` enhanced report email content and PDF generation with detailed savings information and added email-service tests. `5615f77` updated this build log and documented the Supabase, Resend, and report work. `719c9a9` added lead-email validation and required fields for report saving, strengthened rate limiting and API error handling, and added route and end-to-end coverage. `267fe38` corrected quality-tier labels, improved evidence-backed candidate options in reports, and expanded UI, cost-engine, model-registry, report-schema, and report-service test coverage.
**Learned:** Report delivery, PDF generation, public previews, persistence, lead validation, and model-option presentation each need their own validation path; explicit provider selection, redacted diagnostics, and evidence-backed labels make failures and recommendations easier to trust.
**Stuck on:** The combined Supabase and Redis usage configuration is still unresolved. The application needs a clear, working configuration for which data is persisted in Supabase and which data is cached or served through Redis, including compatible environment keys and error handling(fixed on same day).
**Tomorrow:**  run the end-to-end report, lead-validation, model-option, PDF, Open Graph image, and email tests with the configured providers.

## Day 5 – 2026-12-20

**Hours worked:** 5
**Shipped today:** Seven commits were made. `29d6f70` added price-drop alert outcomes, schema and storage support, a Supabase migration, and related tests. `e8104c8` corrected inferred-marker visibility and updated the review-confirmation flow tests. `a71553b` adjusted the intake timeout and system prompt, normalized endpoint URLs, and expanded intake tests. `554703f` introduced comparison modes for workload estimation, added workload drafts, updated report handling and UI, and expanded service, route, email, cost, and end-to-end coverage. `19a5ee4` normalized provider models and tightened workload input validation. `93974c9` added CSV usage import, a sample CSV, new workload-intake methods, and CSV parser tests. `a45158e` added the project's foundational documentation and deliverable files.
**Learned:** Workload estimation now has distinct comparison and draft states, so provider normalization and input validation must happen before cost calculation; imported CSV usage needs its own parser validation separate from interactive intake.
**Stuck on:** Bonus feature for spot check , aws bedrock is not allowing to use models due to new account.
**Tomorrow:** check aws bedrock allows to use models implement live spot check .

## Day 6 – 2026-12-21

**Hours worked:** 4
**Shipped today:** Nine commits were made. `6e5496a` implemented the pricing alert system, official pricing retrieval, scheduled pricing checks, alert emails, and related report and cost-engine support. `6127657` added the embeddable widget estimator with input validation and browser coverage. `1a2a6a2` added provider icons and dynamic widget embed code. `42f9fa6` fixed widget embedding by loading the script directly and resizing the host dynamically. `9709293` hardened workload analysis and intake, tightened cost controls and request limits, improved report and email routes, and expanded unit and end-to-end tests. `bbb88cd` removed outdated planning documents from the tracked project direction. `30248e0` corrected currency formatting for savings threshold options. `8a79f79` improved report metadata generation, error handling, and Open Graph support. `7970084` moved the deliverable documents to the repository root, added prompt and test material, and introduced lazy-loaded landing components.
**Learned:** Pricing alerts need official-source checks, scheduled execution, and explicit email handling; an embeddable estimator needs a small host script with dynamic resizing and validation; public reports need metadata and Open Graph generation to fail safely when report data is unavailable.
**Stuck on:** No code-level blocker is recorded in the 21 Dec commits. Live verification of the pricing cron, external pricing sources, alert email delivery, and the widget on a third-party host is not recorded.
**Tomorrow:** LAST DAY


