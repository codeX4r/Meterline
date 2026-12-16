
import { Suspense } from "react";
import Navbar from "@/components/landing/navbar";
import Hero from "@/components/landing/hero";
import ProductPreview from "@/components/landing/product-preview";
import WorkloadAnalyzer from "@/components/landing/workload-analyzer";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#080F1C]">
      <a href="#analyzer" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded focus:bg-teal-400 focus:p-3 focus:text-slate-950">Skip to the analyzer</a>
      <Navbar />

      <Hero />

      <section id="analyzer" aria-labelledby="analyzer-title" className="mx-auto max-w-6xl scroll-mt-8 px-4 pb-24 sm:px-6 md:px-12">
        <h2 id="analyzer-title" className="text-3xl font-bold text-white">Analyze your LLM costs</h2>
        <p className="mt-2 text-slate-300">Estimate current spend and savings across your text workloads.</p>
        <Suspense fallback={<p className="mt-6 text-slate-300">Loading workload form…</p>}>
          <WorkloadAnalyzer />
        </Suspense>
      </section>

      <ProductPreview />

      <footer className="border-t border-white/10 px-6 py-8 text-center text-sm text-slate-500">
        © 2026 Meterline. Optimize smarter. Spend less.
      </footer>
    </main>
  );
}
