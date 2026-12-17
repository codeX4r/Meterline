# ProjectInfo deliverables crosswalk

This file maps the assignment brief to the repository. The canonical engineering
documents remain in `docs/` because that is the existing project structure.

| Brief item | Repository location | Status |
| --- | --- | --- |
| README, quick start, decisions | `README.md` | Implemented; deployment, demo, and screenshots pending |
| Architecture, data flow, stack, cost controls, 10k/day plan | `docs/ARCHITECTURE.md` | Implemented |
| Six-day build log | `docs/BUILD_LOG.md` | Honest dated entries; external work still pending |
| Retrospective | `docs/RETRO.md` | Partially complete; author self-ratings and real intake experiment need author input |
| Automated tests and how to run them | `docs/TESTS.md` | Implemented; 29 Node tests currently pass |
| CI workflow | `.github/workflows/ci.yml` | Implemented |
| Pricing and quality evidence | `docs/PRICING_SOURCES.md`, `docs/MODEL_TIERS.md` | Implemented; unsupported evidence remains labeled |
| Intake prompts and schema | `docs/PROMPTS.md` | Implemented |
| Go-to-market and unit economics | `docs/GTM.md`, `docs/UNIT_ECONOMICS.md` | Assumptions and targets labeled as proposals |
| Three real customer conversations | `docs/CUSTOMER_CONVERSATIONS.md` | Pending; no interviews or quotes are invented |
| Landing copy and FAQ | `docs/LANDING_COPY.md` | Updated for local drafts, saved reports, and private leads |
| Metrics plan | `docs/METRICS.md` | Implemented as a proposed measurement plan |

## Submission blockers

The codebase cannot create evidence for a live deployment, demo video, committed
screenshots, or three real customer conversations. Complete those externally,
then replace the pending markers and add links or dated notes before submitting.
