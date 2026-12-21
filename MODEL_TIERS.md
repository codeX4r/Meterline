# Model tiers

These are catalog placements used to filter automatic comparison options, not
measured performance on a customer's workload. A manual comparison can still
show an option with a quality warning. The report displays evidence links and
trade-offs; a production switch requires representative evaluation of output
quality, latency, and failures for that task.

Catalog roles in [PRICING_SOURCES.md](PRICING_SOURCES.md) describe each provider’s product lineup. MeterLine?s cost engine uses the task-specific placements below for automatic comparisons and routing. Eligible options and missing-evidence messages appear in the redesigned report. The labels are judgments based on the cited evaluations or product guidance, with limits spelled out below. The three quality requirements accept frontier only, frontier or balanced, and any evidence-backed tier, respectively.

| Task | Eligible placements | Evidence and limits |
| --- | --- | --- |
| Code generation | Frontier: GPT-6.3 Astra. Balanced: GPT-6.2 Sol, GPT-5.4, GPT-5.4 mini. | OpenAI positions Astra for complex coding and cross-service debugging and Sol for everyday coding. OpenAI reports 57.7% and 54.4% SWE-Bench Pro Public for GPT-5.4 and mini at xhigh, supporting repository-edit comparisons. Performance on a particular repo, toolchain and reasoning setting needs evaluation. [Model guide](https://developers.openai.com/api/docs/guides/model-selection) · [Benchmark](https://openai.com/index/introducing-gpt-5-4-mini-and-nano/) |
| Agentic and multi-step | Balanced: GPT-5.4. Economy: GPT-5.4 mini. | OpenAI reports 54.6% and 42.9% Toolathlon at xhigh respectively. Mini is a candidate for bounded substeps. Validate tool compatibility, recovery and sequence reliability with representative workloads. [Benchmark](https://openai.com/index/introducing-gpt-5-4-mini-and-nano/) |
| Classification and extraction | Economy: GPT-6 Luna and Claude Haiku 5.5. | The official model guidance identifies routine extraction for Luna and explicitly positions Haiku for classification and extraction. These are documented use cases without comparable task-specific accuracy figures. Validate labeled examples, field accuracy, and schema adherence. [Luna guidance](https://developers.openai.com/api/docs/guides/model-selection) · [Haiku model card](https://platform.claude.com/docs/en/models/haiku-5-5/overview) |
| RAG and Q&A | Unclassified | The earlier draft recorded vendor MRCR v2 retrieval results of 86.0% and 47.7% for GPT-5.4 and mini at xhigh in the 64K–128K band. Retrieval alone does not establish grounded answer quality or citations. [Benchmark](https://openai.com/index/introducing-gpt-5-4-mini-and-nano/) |
| Chat | Unclassified | Need representative multi-turn transcripts, escalation and tone criteria. |
| Summarization | Unclassified | Need representative source documents and measures for coverage, factuality and material omissions. |

Within a task and user threshold, the engine ranks matching options by standard monthly cost after checking token limits. It keeps the current model when evidence or price advantage is missing. Manual comparisons display an evidence warning where appropriate. Catalog models without a placement can still be priced. Add a source, task, evaluation conditions, and placement rationale before adding automatic eligibility in the [registry](../src/lib/model-registry.ts).
