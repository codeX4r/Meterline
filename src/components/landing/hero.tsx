
import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";

export default function Hero() {
  return (
    <section className="mx-auto max-w-7xl px-6 pb-16 pt-24 text-center md:px-12 md:pt-32">
      <div className="mx-auto mb-8 flex w-fit items-center gap-2 rounded-full border border-teal-400/20 bg-teal-400/10 px-4 py-2 text-sm text-teal-300">
        <span className="h-2 w-2 rounded-full bg-teal-400" />
        Intelligent LLM cost optimization
      </div>

      <h1 className="mx-auto max-w-4xl text-5xl font-bold leading-tight tracking-tight text-white md:text-7xl">
        Stop overpaying for
        <span className="block text-teal-400">
          AI infrastructure.
        </span>
      </h1>

      <p className="mx-auto mt-7 max-w-2xl text-lg leading-8 text-slate-400">
        Discover where your LLM budget goes, find cheaper models
        that meet your quality requirements, and optimize your
        AI infrastructure without compromising performance.
      </p>

      <div className="mt-10 flex flex-col items-center justify-center gap-4 sm:flex-row">
        <Link
          href="#analyzer"
          className="flex items-center gap-2 rounded-xl bg-teal-400 px-7 py-4 font-semibold text-slate-950 transition-colors hover:bg-teal-300 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal-300"
        >
          Analyze my LLM costs
          <ArrowRight size={18} aria-hidden="true" />
        </Link>

        <a
          href="#how-it-works"
          className="rounded-xl border border-white/15 px-7 py-4 font-medium text-white transition hover:bg-white/5"
        >
          How it works
        </a>
      </div>

      <div className="mt-9 flex flex-wrap items-center justify-center gap-6 text-sm text-slate-400">
        <span className="flex items-center gap-2">
          <CheckCircle2 size={16} className="text-teal-400" />
          Free analysis
        </span>
        <span className="flex items-center gap-2">
          <CheckCircle2 size={16} className="text-teal-400" />
          No login required
        </span>
        <span className="flex items-center gap-2">
          <CheckCircle2 size={16} className="text-teal-400" />
          Actionable insights
        </span>
      </div>
    </section>
  );
}
