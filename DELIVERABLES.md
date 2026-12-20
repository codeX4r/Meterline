# ProjectInfo deliverables crosswalk

This file maps the assignment brief to the repository. Submission copies are
at the repository root as requested; the existing `docs/` copies are preserved
for project navigation. Keep both copies synchronized when editing. The build
log and interview worksheet remain in `docs/` and are excluded from this update.

| Brief item | Repository location | Status |
| --- | --- | --- |
| README, quick start, decisions | `README.md` | Implemented; deployment, demo, and screenshots pending |
| Architecture, data flow, stack, cost controls, 10k/day plan | `ARCHITECTURE.md` | Implemented |
| Six-day build log | `docs/BUILD_LOG.md` | Honest dated entries; external work still pending |
| Retrospective | `RETRO.md` | Partially complete; author self-ratings and real intake experiment need author input |
| Automated tests and how to run them | `TESTS.md` | 84 Node tests discovered; 81 pass, 3 intake tests fail locally |
| CI workflow | `.github/workflows/ci.yml` | Implemented |
| Pricing and quality evidence | `PRICING_SOURCES.md`, `MODEL_TIERS.md` | Catalog evidence recorded; recheck live prices before submission |
| Intake prompts and schema | `PROMPTS.md` | Implemented; three intake tests currently fail |
| Go-to-market and unit economics | `GTM.md`, `UNIT_ECONOMICS.md` | Assumptions and targets labeled as proposals |
| Three real customer conversations | `docs/CUSTOMER_CONVERSATIONS.md` | Pending; no interviews or quotes are invented |
| Landing copy and FAQ | `LANDING_COPY.md` | Updated for current intake, sharing, and privacy behavior |
| Metrics plan | `METRICS.md` | Proposed measurement plan; analytics not yet deployed |

## Submission blockers

Submission still needs a live deployment, demo video, committed screenshots,
three real customer conversations, the author's retrospective ratings and prompt
experiment, and a green CI run. The latest local Node suite has three failing
intake tests; resolve those before claiming it is green.
