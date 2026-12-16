
import Navbar from "@/components/landing/navbar";
import Hero from "@/components/landing/hero";
import ProductPreview from "@/components/landing/product-preview";
import WorkloadAnalyzer from "@/components/landing/workload-analyzer";

export default function Home() {
  return (
    <main className="min-h-screen bg-[#080F1C]">
      <Navbar />

      <Hero />

        <WorkloadAnalyzer />

      <ProductPreview />

      <footer className="border-t border-white/10 px-6 py-8 text-center text-sm text-slate-500">
        © 2026 Meterline. Optimize smarter. Spend less.
      </footer>
    </main>
  );
}
