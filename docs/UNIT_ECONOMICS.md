# Unit economics

All revenue, conversion, and acquisition figures below are planning
assumptions; no paying accounts or observed acquisition costs are established
in the repository. Product costs include shared Redis safety state, optional
Supabase persistence, and report email. AI intake is bounded by a configured
daily budget; live provider bills and delivery costs still need measurement.

This worksheet models a fictional MeterLine launch. Contract values, margins, hours, and conversions are assumptions in USD. No sales or channel results have been measured. The current product estimates costs locally and can save a public report with private lead fields. The scenario assumes later sales follow-up, which is not instrumented as a booking flow in the app.

## What a customer is worth

Assume a paying team commits to $1,500 per month in routed or committed inference spend, yielding $18,000 in annual recurring revenue. At a 25% gross margin after provider capacity and variable serving costs, one account contributes $4,500 in year-one gross profit before acquisition cost. Budget $600 for sales and onboarding per win. That leaves $3,900 in first-year contribution available to cover acquisition. The first three paid accounts should be used to validate average contract size, margin, and onboarding hours.

## Cost to get the first 100 reports

The plan assumes zero paid distribution and values staff time at $75 per hour. Targets match the [go-to-market plan](GTM.md). The final column uses a 2% report-to-paid rate for comparison. Channel-level conversions should replace that simplifying assumption once measured.

| Channel | Hours | Target reports | Cost per report | Implied acquisition cost per win, including $600 sales and onboarding |
| --- | ---: | ---: | ---: | ---: |
| Show HN and follow-up | 6 | 40 | $11.25 | $1,162.50 |
| Community and targeted outreach | 8 | 30 | $20.00 | $1,600.00 |
| Newsletter and peer referrals | 4 | 15 | $20.00 | $1,600.00 |
| MeterLine account reviews | 2 | 15 | $10.00 | $1,100.00 |

The blended distribution cost is $1,500 ÷ 100 = $15 per report. At a 10% report-to-booked-call rate and a 20% booked-call-to-paid rate, 100 reports yield 10 calls and two customers. Blended acquisition cost including sales and onboarding is $15 ÷ 2% + $600 = $1,350. Gross profit less acquisition is $3,150 per customer. At $375 monthly gross profit per customer, acquisition cost pays back in 3.6 months under these assumptions.

Break-even in the first year requires more than $15 ÷ $3,900 = 0.385% report-to-paid conversion. At a 20% booked-call-to-paid rate, book calls from more than 1.92% of completed reports. This is a contribution threshold before fixed engineering, support overhead, and churn.

## Path to $1 million ARR in 18 months

At $18,000 ARR per account, the target requires at least 56 active accounts. After a three-month ramp, four wins per month for 15 months yields 60 wins. At 2% report-to-paid conversion, four monthly wins require 200 completed reports and 20 booked calls each month. That lands at $1.08 million ARR before churn and allows up to four account losses by month 18. The plan depends on proving the conversion funnel, doubling the first-month report target on a sustained basis, keeping gross margin near 25%, and finding enough customers with spend that justifies a commitment.
