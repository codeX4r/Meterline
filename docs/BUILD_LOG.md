# Build log

Dates below follow the repository commit timestamps in IST. The commit history starts on 2026-12-16 and records project milestones through the MeterLine redesign on 2026-12-17. Work hours were not recorded. Verification notes describe checks recorded during the work session; commits themselves do not prove those checks ran.

## Day 1 – 2026-12-16
**Hours worked:** Unknown
**Shipped today:** Initialized the Next.js and TypeScript starter (`54f6d49`, 2026-12-16 20:18 IST).
**Learned:** The starter provided the app shell and lint setup for the first milestone.
**Stuck on:** No blocker was recorded.
**Tomorrow:** Build the landing page and connect its primary action to a working estimator.

## Day 2 – 2026-12-17
**Hours worked:** Unknown
**Shipped today:** The commit sequence records these milestones, all dated 2026-12-17 IST: `aad8014` added the initial animated landing page and UI components; `f6c5980` added the manual workload analyzer, cost estimation, and an overlap regression test; `b3e2b52` added the sourced model registry, expanded multi-workload cost engine and tests, project documentation, and CI workflow; `0945c2d` refined the analyzer and delivered the responsive MeterLine redesign with Playwright coverage. Session verification recorded lint, type-checking, a clean install, production build, eight cost-engine tests, two browser tests across six viewport widths, keyboard and reload checks, invalid-input feedback, a two-line hand-calculated reconciliation, and an axe scan of the analyzer. A Chrome production trace recorded 385 ms LCP and 0.00 CLS. These are work-session results, not claims inferred from commit metadata.
**Learned:** Model pricing must be applied before discounts. Batch pricing applies to eligible traffic, and cached-input pricing applies to the remaining online traffic. A repeated prefix can have zero cache hits. A scroll reveal that started fully transparent left a blank section in the first full-page mobile capture; the revised animation preserves readability while the steps move into place. Routing must subtract the cache savings displaced from the original online cost before adding the smaller model’s cost.
**Stuck on:** The first production build could not fetch Google Fonts in the restricted environment; the build passed with network access. An existing development process locked a native dependency during clean install; installation passed after stopping that process. The pricing ledger still records rate and quality evidence gaps. Three real customer interviews remain pending.
**Tomorrow:** Conduct the real interviews and build the plain-English intake with schema validation, review before calculation, and a manual fallback. Public sharing, email, and deployment also remain future work unless the assignment flow changes.

## Day 3 - 2026-12-17
**Hours worked:** Unknown
**Shipped today:** Added the server-side plain-English intake route, strict shared Zod output validation, mocked provider tests, local-only rate and budget guards, and an editable review step that must be confirmed before calculation.
**Learned:** The intake must preserve incomplete values as blanks rather than guessing, and the deterministic engine must remain the only place where spend is calculated.
**Stuck on:** A shared production rate limiter and atomic budget store still require infrastructure; no provider credentials are stored in the repository or CI.
**Tomorrow:** Add persistence and shareable reports only after the intake boundary is deployed and its budget controls have a shared backing store.

## Day 4 - 2026-12-17
**Shipped today:** Added a server-owned Upstash-compatible Redis REST adapter for shared rate limiting, atomic daily budget reservations, reconciliation, and expiring immutable report snapshots. Added server-side workload validation and deterministic recalculation for report saves, a public allowlisted report page, dynamic Open Graph image, private lead-field capture, idempotent save behavior, focused storage/privacy tests, and documentation of deployment and rollback requirements.
**Verification:** The unit suite passed 23 tests, including concurrent reservation ceilings, release behavior, shared rate limits, snapshot persistence, pricing-version preservation, public-field exclusion, not-found handling, and OG projection. Type-checking, linting, and the production build remain required release checks. Browser verification of save/share and OG output requires a configured external Redis store and browser tooling; no external evidence is claimed here.
**Stuck on:** No Redis project, deployment URL, credentials, provider call, CI execution, or production browser environment is present in the repository. The new routes fail closed without the required shared-store variables, while manual calculation remains local.
**Next:** Configure a managed Redis project in a non-production environment, run the browser save/share and public-route checks at 375px and desktop widths, then add deployment smoke checks and a retention/privacy review.
