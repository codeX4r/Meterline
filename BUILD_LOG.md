# Build log

This log was reconstructed from the repo and recorded session checks. Dates use IST and take the first repo commit as Day 1. Work hours were not recorded.

## Day 1 – 2026-12-16
**Hours worked:** Unknown  
**Shipped today:** Initialized the Next.js and TypeScript repo (`54f6d49`).  
**Learned:** The starter provided the app shell and lint setup for the first milestone.  
**Stuck on:** No blocker was recorded.  
**Tomorrow:** Build the landing page and connect its primary action to a working estimator.

## Day 2 – 2026-12-17
**Hours worked:** Unknown  
**Shipped today:** Added the landing page (`aad8014`), wired the CTA to a manual form, and added a sourced two-model cost engine and an overlap regression test (`f6c5980`). Verified lint, type-checking, the production build, and the CTA-to-report flow in Chrome. Drafted the architecture and build log. Later on the same date, extended the manual form to multiple saved workload lines, added model pricing from six providers, implemented routing and the optional commitment, documented automatic eligibility, and prepared GitHub Actions checks and recruiting drafts. A clean install and eight engine tests passed. The production browser test covered keyboard actions, reload, validation, a two-line hand calculation and an axe scan of the analyzer.  
**Learned:** Model pricing must be applied before discounts. Batch pricing applies to eligible traffic, and cached-input pricing applies to the remaining online traffic. A repeated prefix can have zero cache hits. Routing must subtract the cache savings displaced from the original online cost before adding the smaller model’s cost.  
**Stuck on:** The first production build could not fetch Google Fonts in the restricted environment. The build passed with network access. An existing development process locked a native dependency during the clean install, which passed after stopping that process. The pricing ledger records missing rate and quality evidence. Three real interviews remain pending.  
**Tomorrow:** The originally planned multi-workload form and broader catalog were completed on Day 2. Next, conduct the real interviews and build the plain-English intake with schema validation, review before calculation, and a manual fallback.
