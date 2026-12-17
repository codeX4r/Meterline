import { Suspense } from "react";
import {
  ArrowDown,
  ArrowUpRight,
  Database,
  ScanLine,
  SlidersHorizontal,
  ShieldCheck,
  Plus,
  Minus,
} from "lucide-react";
import Navbar, { Brand } from "@/components/landing/navbar";
import Hero from "@/components/landing/hero";
import WorkloadAnalyzer from "@/components/landing/workload-analyzer";
import { providers } from "@/lib/model-registry";

const steps = [
  {
    title: "Start with your usage",
    detail:
      "Bring your monthly request count and average input and billable output tokens.",
    icon: Database,
  },
  {
    title: "Build a scenario",
    detail:
      "Compare models and estimate the impact of batching, caching, and routing.",
    icon: SlidersHorizontal,
  },
  {
    title: "Read the difference",
    detail:
      "See monthly and annual estimates, with each change and its pricing source shown.",
    icon: ScanLine,
  },
];

const questions = [
  [
    "Where do I find my token counts?",
    "Open your provider’s usage dashboard or logs. Divide total input and billed output tokens by total requests for the same period. Include billed reasoning tokens in your output figure.",
  ],
  [
    "How accurate is the estimate?",
    "MeterLine uses published text-token rates and the volumes you enter. Check the baseline against your invoice, especially if you already receive discounts or use different pricing tiers.",
  ],
  [
    "What happens to my usage data?",
    "The calculator runs in your browser and drafts are saved locally. If you choose Save and share report, the server stores an allowlisted result snapshot and any optional lead fields separately as private data.",
  ],
  [
    "Can I use a report to choose a model?",
    "Evidence-backed options are a starting point. Run representative requests before switching and check output quality, latency, and failure rates against your own requirements.",
  ],
];

export default function Home() {
  return (
    <>
      <a href="#analyzer" className="skip-link">
        Skip to the analyzer
      </a>
      <Navbar />
      <main>
        <Hero />
        <section
          aria-label="Supported pricing providers"
          className="provider-strip"
        >
          <div className="site-shell provider-layout">
            <p>Pricing coverage</p>
            <ul>
              {Object.values(providers).map((provider) => (
                <li key={provider}>{provider}</li>
              ))}
            </ul>
          </div>
        </section>

        <section
          id="method"
          tabIndex={-1}
          className="site-shell method-section"
          aria-labelledby="method-title"
        >
          <div className="section-intro">
            <h2 id="method-title" className="scroll-reveal">
              From usage to a decision.
            </h2>
            <a href="#analyzer" className="action action-link">
              Try the analyzer <ArrowDown size={16} aria-hidden="true" />
            </a>
          </div>
          <ol className="method-steps">
            {steps.map(({ title, detail, icon: Icon }, index) => (
              <li className="scroll-reveal" key={title}>
                <div className="step-top">
                  <Icon size={22} strokeWidth={1.65} aria-hidden="true" />
                  <span>0{index + 1}</span>
                </div>
                <h3>{title}</h3>
                <p>{detail}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          id="analyzer"
          aria-labelledby="analyzer-title"
          className="workspace-surface"
        >
          <div className="site-shell workspace-layout">
            <div className="workspace-intro">
              <h2 id="analyzer-title" className="scroll-reveal">
                Analyze your
                <br className="hidden lg:block" /> LLM costs.
              </h2>
              <p>
                Enter one workload for each model or task you want to compare.
                Use averages from your provider’s usage dashboard.
              </p>
              <div className="privacy-note">
                <ShieldCheck size={19} aria-hidden="true" />
                <span>Your draft stays in this browser.</span>
              </div>
            </div>
            <Suspense
              fallback={
                <div
                  className="workbench-panel workspace-placeholder"
                  role="status"
                >
                  <p>Loading workload editor…</p>
                  <div aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              }
            >
              <WorkloadAnalyzer />
            </Suspense>
          </div>
        </section>

        <section
          id="faq"
          tabIndex={-1}
          className="site-shell faq-layout"
          aria-labelledby="faq-title"
        >
          <h2 id="faq-title" className="scroll-reveal">
            Good to know.
          </h2>
          <div className="faq-list">
            {questions.map(([question, answer]) => (
              <details key={question}>
                <summary>
                  {question}
                  <Plus size={19} className="faq-open" aria-hidden="true" />
                  <Minus size={19} className="faq-close" aria-hidden="true" />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer className="site-footer">
        <div className="site-shell footer-layout">
          <div className="scroll-reveal">
            <Brand light />
            <p>Understand your LLM spend.</p>
          </div>
          <a href="#analyzer" className="action action-light scroll-reveal">
            Open analyzer <ArrowUpRight size={16} aria-hidden="true" />
          </a>
        </div>
        <div className="site-shell footer-end">
          <span className="scroll-reveal">© 2026 MeterLine</span>
          <a className="scroll-reveal" href="#method">
            How it works
          </a>
          <a className="scroll-reveal" href="#faq">
            FAQ
          </a>
        </div>
      </footer>
    </>
  );
}
