# Go-to-market plan

This is a proposed acquisition plan, not observed traction. The current
product can start with manual entry, structured intake, or supported CSV
usage import, then generate a shareable report. The first outreach should ask
prospects to review their actual usage assumptions and report trade-offs;
conversion targets below remain hypotheses until measured.

The manual estimator has local test coverage, while three current intake-service tests fail. Distribution, launch targets, and account-review scenarios remain proposals pending deployment and customer interviews.

The initial user is the engineering lead at a seed to Series A B2B support automation company with 5–30 engineers. They own production inference costs and have a support assistant running on paid APIs. Their team handles both customer-facing chat and background work such as classifying tickets or summarizing closed conversations. That mix gives them different latency and quality requirements within the same bill. This audience and the channel targets are hypotheses to test in the required customer interviews.

The trigger is a monthly invoice that grew faster than customer volume, or a finance request to explain margins before the next board meeting. The lead pulls usage from the provider dashboard and searches for terms such as “LLM cost calculator cached tokens,” “OpenAI batch savings,” or “cheaper model for ticket classification.” They need an estimate they can explain to a teammate and an experiment that preserves response quality.

Start with [Hacker News Show HN](https://news.ycombinator.com/showhn.html), the [OpenAI Developer Community](https://community.openai.com/), and the [Latent Space newsletter](https://www.latent.space/). The launch example should use a clearly labeled synthetic support workload and expose the price sources, quality assumptions, and what the user would measure before switching.

## First 100 completed reports in 30 days

| Channel | Target reports | Action |
| --- | ---: | --- |
| Show HN and follow-up sharing | 40 | Publish the try-it link with a reproducible support workload. Answer questions about how the baseline, model change, and batch pricing interact. |
| Developer Community and targeted outreach | 30 | Answer relevant cost questions with a worked example where community rules allow it. Invite engineering leads who have discussed inference cost to run their own workload. |
| Newsletter and peer referrals | 15 | Pitch one teardown to Latent Space and ask interview participants for opt-in introductions to peers who own similar bills. |
| MeterLine account reviews | 15 | Offer a capacity and routing review to existing gateway accounts when their own usage shows a sustained change in traffic mix. Give the account owner an opt-in path to build a report with their usage aggregates. |

MeterLine's account reviews use first-party knowledge from its fictional gateway and capacity business. The team already has enough account context to help an engineer validate a candidate and discuss capacity timing during the same conversation. Only use account data with the customer's permission, and confirm which aggregates can appear in a shareable report.

Week-one targets are 60 relevant landing visits, 20 analyzer starts, 10 completed reports, two qualified follow-ups, and the three required customer conversations. Record where users hesitate and what they question about token inputs and model fit. If users start but rarely finish, improve input guidance before expanding distribution. If they finish and can explain the result to a teammate, publish a second teardown for recurring batch work. Track actuals by channel before treating these targets as forecasts.
