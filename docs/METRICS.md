# Metrics

Measurement plan for MeterLine. Product analytics and booking events are planned. Local Playwright and Chrome checks measure interface behavior and load performance.

The current product offers manual, AI-assisted, and CSV intake, but the
repository does not show a deployed analytics pipeline or booking integration.
Until those events are instrumented, completion and conversion targets below
are definitions and goals, not observed results. Segment the first measured
funnel by intake method and report outcome, including saved price-drop opt-in
requests. No notification delivery is implemented or measured yet.

## North Star

Count qualified optimization calls booked per rolling 30 days. A qualified call is a confirmed booking tied to a completed report, explicit contact consent, and a prospect whose stated workload or savings warrants a capacity or routing conversation. Count one booking per organization per window. Successful bookings measure whether the report helps an engineer take a concrete next step and gives MeterLine a plausible opportunity. The expected usage pattern is occasional analysis after an invoice spike, pricing change, or model migration.

## Three input metrics

1. **Relevant analyzer starts.** Count unique sessions that begin the form from a tagged acquisition channel. Review the absolute volume and start rate by channel to see which messages bring in engineers with a live cost question.
2. **Start-to-report completion rate.** Divide sessions that render a valid report by sessions that start the analyzer. Break this down by manual, plain-English, and CSV input. Track field-level validation failures in aggregate to find where users need help.
3. **Qualified report-to-booking rate.** Divide qualified booked calls by eligible completed reports. Match bookings to report IDs after opt-in, and monitor duplicate bookings and attribution gaps. Report the numerator and denominator together so small cohorts stay visible.

## Instrumentation and thresholds

Instrument analyzer start, successful report render, and validation failure first. Then measure save/share attempts and outcomes; add confirmed bookings only after a booking and consent flow exists. Record acquisition channel, input method, pricing version, and a coarse savings band. Keep free-text prompts, raw usage details, and email addresses out of general analytics.

If fewer than 40 of the first 100 analyzer starts produce a report, pause channel expansion and run observed sessions to fix the highest-friction input. Once a booking offer exists and 50 eligible reports have seen it, fewer than two confirmed bookings would trigger a review of qualification, savings credibility, and CTA wording. These are proposed decision thresholds for the first cohort.
