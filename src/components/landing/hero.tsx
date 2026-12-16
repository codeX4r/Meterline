import { ArrowDownRight, ArrowUpRight, LockKeyhole } from "lucide-react";
import ProductPreview from "./product-preview";

export default function Hero() {
  return (
    <section className="hero-surface" aria-labelledby="hero-title">
      <div className="site-shell hero-layout">
        <div className="hero-copy hero-sequence">
          <p className="product-label hero-step hero-step-1">
            <span aria-hidden="true" /> LLM cost optimizer
          </p>
          <h1 id="hero-title" className="hero-step hero-step-2">
            Make every
            <br />
            token count.
          </h1>
          <p className="hero-summary hero-step hero-step-3">
            See what your AI workloads cost today, then compare model prices,
            caching, and batch rates before you change a thing.
          </p>
          <div className="hero-actions hero-step hero-step-4">
            <a href="#analyzer" className="action action-primary">
              Analyze my LLM costs <ArrowUpRight size={18} aria-hidden="true" />
            </a>
            <a href="#example" className="action action-link">
              See an example <ArrowDownRight size={17} aria-hidden="true" />
            </a>
          </div>
          <p className="hero-note hero-step hero-step-5">
            <LockKeyhole size={15} aria-hidden="true" /> Free to use. No login
            required.
          </p>
        </div>
        <ProductPreview />
      </div>
    </section>
  );
}
