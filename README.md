# Meterline Optimizer

Estimate the cost of LLM API workloads and see which changes could reduce spend. Meterline Optimizer is for developers and engineering leads who need to compare model prices, batching, caching and routing before changing their stack.

## Quick start

Use Node.js 22 and npm from the repo root.

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000) and choose **Analyze my LLM costs**. Add a workload for each model and usage pattern you want to price. You can keep your current model, choose a comparison, or let the estimator suggest a cheaper model where it has matching task evidence. The draft stays in the current browser.

```bash
npm run lint
npm run type-check
npm test
npm run build
npm start
```

The current manual estimator requires no environment variables. The production build fetches the project’s Geist fonts from Google Fonts. GitHub Actions runs the verification commands on pushes and pull requests targeting `main`. For a later deployment, select the Next.js preset and use the same build and start commands.

## Live demo and screenshots

The public deployment URL, demo video link and three submission screenshots are pending.

## Decisions

1. **Calculate in the browser.** The manual flow needs no API key or network round trip. A versioned local draft survives reloads.
2. **Keep checked prices with the code.** The six-provider catalog is reproducible and each entry links to official pricing and capability sources. Changes need a source review.
3. **Require task evidence for automatic switching.** Manual comparisons stay available when users have their own evaluation results. Catalog roles alone do not establish task quality.
4. **Keep forecast token volumes fixed.** The same inputs make cost differences reproducible. Model tokenizers and billed reasoning can change the real bill.
5. **Price batch and online traffic separately.** Routing replaces the applicable net online cost and the optional commitment applies last. A separate batch-cache forecast needs batch-specific usage assumptions.

[Architecture](ARCHITECTURE.md) · [Pricing sources](PRICING_SOURCES.md) · [Quality placements](MODEL_TIERS.md) · [Tests](TESTS.md) · [Build log](BUILD_LOG.md)
