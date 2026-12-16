import { ArrowDownRight, ArrowUpRight, LockKeyhole } from "lucide-react";
import ProductPreview from "./product-preview";

export default function Hero() {
  return (
    <section className="hero-surface" aria-labelledby="hero-title">
      <div className="site-shell hero-layout">
        <div className="hero-copy rise-in">
          <p className="product-label">
            <span aria-hidden="true" /> LLM cost optimizer
          </p>
          <h1 id="hero-title">
            Make every
            <br />
            token count.
          </h1>
          <p className="hero-summary">
            See what your AI workloads cost today, then compare model prices,
            caching, and batch rates before you change a thing.
          </p>
          <div className="hero-actions">
            <a href="#analyzer" className="action action-primary">
              Analyze my LLM costs <ArrowUpRight size={18} aria-hidden="true" />
            </a>
            <a href="#example" className="action action-link">
              See an example <ArrowDownRight size={17} aria-hidden="true" />
            </a>
          </div>
          <p className="hero-note">
            <LockKeyhole size={15} aria-hidden="true" /> Free to use. No login
            required.
          </p>
        </div>
        <ProductPreview />
      </div>
    </section>
  );
}
