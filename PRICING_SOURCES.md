# Pricing sources

Rates are in USD per million text tokens. Checked 2026-12-17.

## OpenAI

| Model | Input | Cached input | Output | Official source |
| --- | ---: | ---: | ---: | --- |
| GPT-5.4 | $2.50 | $0.25 | $15.00 | [Model pricing](https://developers.openai.com/api/docs/models/gpt-5.4) |
| GPT-5.4 mini | $0.75 | $0.075 | $4.50 | [Model pricing](https://developers.openai.com/api/docs/models/gpt-5.4-mini) |

[OpenAI Batch API](https://developers.openai.com/api/docs/guides/batch) charges 50% of standard rates for eligible asynchronous requests with a 24-hour completion window.

The estimator uses standard global rates for workloads with up to 272,000 input tokens per request. The comparison keeps token volumes constant and applies the relevant model rates first, then the batch rate to eligible traffic and the cached-input rate to estimated online cache hits.
