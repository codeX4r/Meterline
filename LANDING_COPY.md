# Landing copy

Proposed landing copy for the MeterLine LLM cost analyzer. The FAQ reflects implemented behavior; the social-proof block below is explicitly mocked and must not be presented as a customer claim.

## Hero headline

Make every token count.

## Hero subheadline

See what your AI workloads cost today, then compare models, caching, batching, and routing before you change a thing.

## Primary CTA

Analyze my LLM costs

## Product example

**Spend comparison** shows a labeled synthetic code workload of one million monthly requests, averaging 2,000 input and 100 billed output tokens per request. With no cache, batch, routing, or commitment adjustment, the catalog's standard text-token rates give GPT-5.4 at $6,500 per month and GPT-5.4 mini at $1,950, a $4,550 modeled difference. These are estimates, not a customer result.

## Social proof block (mocked example)

“We could see which assumptions drove the estimate before changing models.” — Illustrative engineering-lead quote, **mocked; not a customer testimonial**. Do not publish it as evidence of customer adoption.

## Analyzer behavior

Users can enter workloads manually, use structured intake, or import usage from the supported CSV format. They can compare current and candidate models, inspect the effect of caching, batching, and routing, and save a local draft before choosing **Save and share report**.

## FAQ

### Where do I find my token counts?

Open your provider’s usage dashboard or logs. Divide total input and billed output tokens by total requests for the same period. Include billed reasoning tokens in your output figure.

### How accurate is this?

MeterLine uses published text-token rates and the volumes you enter. Check the baseline against your invoice, especially if you already receive discounts or use different pricing tiers.

### Is my data stored?

Drafts stay in your browser's local storage. Imported CSV data is used to build
the current analysis. If you choose **Save and share report**, validated
workload volumes and modeled results are stored by the server so the public
report URL works. With Supabase configured, reports and leads use separate
tables; a Redis-only configuration uses expiring records. Email, company, role,
and spend-band are private lead fields and never appear in the public report.

### How is my data protected?

The public report contains only the allowlisted model, volume, pricing, and
savings projection. Lead fields are stored separately and are not read by the
public report or its social preview.

### Can I use a report to choose a model?

Evidence-backed options are a starting point, not a guarantee. Run representative requests before switching and check output quality, latency, and failure rates against your own requirements.

### Can I import usage data?

Yes. Use the supported CSV format and review the imported workload values before
running the estimate. The analyzer still treats the result as an estimate based
on the pricing catalog and the usage data provided.
