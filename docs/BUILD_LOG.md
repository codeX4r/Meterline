# Build log

This log is reconciled with the repository's Git history in IST. It records
only work attributable to each calendar date. Hours are honest estimates because
the repository does not contain a time tracker. Uncommitted changes are not
listed as shipped work.

## Day 1 – 2026-12-15
**Hours worked:** 0
**Shipped today:** No repository commits. I saw the assignment email very late at night and took the day off.
**Learned:** No project work was performed on this date.
**Stuck on:** No technical blocker; the assignment had not yet been started.
**Tomorrow:** Start the repository, understand the brief, and establish the Next.js project baseline.

## Day 2 – 2026-12-16
**Hours worked:** 3
**Shipped today:** Five commits were made: `9e3c08d` initialized the repository; `89aeafc` added project instructions; `ce8929c` and `fbc6faf` added README material; and `54f6d49` created the Next.js starter. Together, these commits established the repository, basic instructions, initial documentation, and application scaffold.
**Learned:** The project needed a clean application baseline and written context before feature work could begin.
**Stuck on:** No technical blocker is recorded in the commits for this date.
**Tomorrow:** Build the landing experience, workload analyzer, and deterministic cost calculation around the assignment requirements.

## Day 3 – 2026-12-17
**Hours worked:** 10 (estimated from the day's commit activity; no time tracker was committed)
**Shipped today:** Ten commits were made: `aad8014` added the animated UI foundation; `f6c5980` added workload input, cost estimation, and the first cost-engine tests; `b3e2b52` added the model registry, expanded cost engine, project documentation, and CI; `0945c2d` improved the analyzer, responsive UI, and Playwright coverage; `b9be431` refined documentation and analyzer clarity; `640f31b` added scroll animation and parallax behavior; `1d13c77` moved the Markdown deliverables into `docs/`; `6e9a538` added structured plain-English AI intake and validation; `5eccd11` added report generation, public sharing, and Redis-backed storage; and `41053aa` added local mock configuration and safer error reporting.
**Learned:** The cost model must apply pricing levers in a defined order; repeated prefixes do not imply cache hits; routing must account for displaced cache savings; AI should extract structured inputs but never calculate spend; and public reports need an allowlisted privacy boundary. Browser review also exposed that fully transparent scroll entrances could leave a section blank, so the animation had to preserve readability while entering.
**Stuck on:** The day exposed several problems that required fixes: a production module-resolution issue from an `.mts` import convention, a restricted-environment Google Fonts fetch failure, and a development process that could lock a native dependency during clean install. Those were resolved. External deployment, provider credentials, shared production infrastructure, email verification, screenshots, and customer interviews were not completed in the Git history.
**Tomorrow:** Configure and verify the external services required by the new routes, run the save/share and public-report browser flow, complete deployment checks, collect the submission screenshots and demo evidence, and conduct the required customer conversations.
