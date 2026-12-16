# Customer conversations

Recruiting and interview worksheet for MeterLine. All three required conversations are pending. The redesigned manual estimator is ready for observed sessions.

## Recruiting plan

Recruit three people with a paid LLM API bill who personally reviewed usage, approved spend, or acted on a model or pricing decision in the last 90 days. Screen for the provider, the most recent bill or spend decision, their role, and willingness to share a rough monthly range. A personal chatbot subscription alone does not qualify.

| Slot | Who to recruit | Where to look | What to learn |
| --- | --- | --- | --- |
| 1 | Technical founder at a small B2B SaaS company with a production chat workload | Founder warm introductions or an indie SaaS community | What prompts a spend review and what data they can get quickly |
| 2 | Engineering lead responsible for a growing AI product with at least two workloads | Former teammates, engineering Slack groups, or a local AI meetup | How a team approves a lower-cost model and protects quality |
| 3 | Developer who owns paid API usage for a high-volume extraction or summarization job | Developer meetups, open-source contacts, or an introductions thread | How batch deadlines and cache hits are measured in practice |

Start with two screened prospects per slot. Ask for two times within the assignment window, then send one follow-up after a day to people who have not replied. Use warm introductions first and ask permission before recording or quoting. Track invitations and bookings separately from interview notes. These outreach drafts have not been sent.

### Outreach drafts

**Founder DM**

> Hi [name], I’m researching how SaaS founders decide when to revisit their LLM API bill. If you’ve reviewed a paid bill recently, could I ask you about that experience for 10–15 minutes this week? No prep or invoice required. A rough spend range is plenty. Would [time A] or [time B] work?

**Engineering lead email**

> Subject: 15 minutes on how your team reviews LLM costs
>
> Hi [name], I’m building a small LLM cost estimator and would like to understand a recent model or spend decision your team made before I refine it. I’d ask what triggered the review, which figures were available, and how you evaluated quality. I can use initials in my notes and avoid identifying company details. Would [time A] or [time B] work this week?

**Developer DM**

> Hi [name], do you own the bill for a paid batch, extraction, or summarization workload? I’m looking for a developer to walk me through how they measure cost for one real job. It would take 10–15 minutes and you can speak in ranges. Are you free at [time A] or [time B]?

**Follow-up**

> Hi [name], checking once in case this got buried. If you have 10–15 minutes this week, I’d value a walkthrough of your last LLM API spend decision. If timing is tight, no worries.

## Conversation 1

Pending a real interview.

## Conversation 2

Pending a real interview.

## Conversation 3

Pending a real interview.

## Note format for each conversation

- Date and duration
- Name or initials, role, company stage, and approximate monthly LLM spend
- Recent cost or model-selection decision and how they handled it
- At least three direct quotes captured during the conversation
- The most surprising thing they said
- What changed in the product as a result, with a concrete example or repo reference

## Interview guide (10–15 minutes)

1. **0–2 minutes.** Confirm role, company stage, API providers, and approximate monthly LLM spend. Ask if you may take notes and quote them by name or initials. Avoid sharing invoices, API keys or customer data.
2. **2–5 minutes.** “Tell me about the last time you reviewed your LLM bill or changed a model because of cost. What triggered it? Who made the decision? What happened next?”
3. **5–8 minutes.** “Pick one workload from that review. How did you get request counts and token averages? What did you measure about repeated prefixes, cache hits or requests that could wait? Which figures were guesses?”
4. **8–11 minutes.** “What cheaper option did you actually consider? What data, evaluation or rollback plan did you need before adopting it? What stopped you?”
5. **11–14 minutes.** Show the estimator after hearing their current process. Ask them to enter a representative workload from memory. “Which input would you get stuck on? Which number in the report would you check first, and how?”
6. **14–15 minutes.** Read back the most relevant statements for accuracy and confirm quote permissions. Record three verbatim quotes and keep the eventual write-up to 150–300 words. Link the product change to the specific observation that prompted it.
