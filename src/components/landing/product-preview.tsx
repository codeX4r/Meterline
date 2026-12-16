
import {
  ArrowDownRight,
  ArrowUpRight,
  BrainCircuit,
  ChartNoAxesCombined,
  CircleDollarSign,
} from "lucide-react";

const workloads = [
  {
    name: "Customer support",
    model: "GPT-4 class",
    current: "$420",
    optimized: "$168",
    saving: "60%",
  },
  {
    name: "Text classification",
    model: "GPT-4 class",
    current: "$180",
    optimized: "$42",
    saving: "77%",
  },
  {
    name: "Daily summaries",
    model: "Claude class",
    current: "$260",
    optimized: "$130",
    saving: "50%",
  },
];

export default function ProductPreview() {
  return (
    <section className="mx-auto max-w-6xl px-6 pb-28 md:px-12">
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-slate-900 shadow-2xl shadow-black/40">
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-5">
          <div>
            <p className="font-semibold text-white">Optimization overview</p>
            <p className="mt-1 text-xs text-slate-400">
              Example monthly workload analysis
            </p>
          </div>
          <span className="rounded-full border border-teal-400/20 bg-teal-400/10 px-3 py-1 text-xs text-teal-300">
            Preview
          </span>
        </div>

        <div className="grid gap-4 p-6 md:grid-cols-3">
          <div className="rounded-xl border border-white/10 bg-slate-800/70 p-5">
            <CircleDollarSign className="mb-4 text-slate-400" />
            <p className="text-sm text-slate-400">Current monthly spend</p>
            <p className="mt-2 text-3xl font-bold text-white">$860</p>
          </div>

          <div className="rounded-xl border border-white/10 bg-slate-800/70 p-5">
            <ChartNoAxesCombined className="mb-4 text-teal-400" />
            <p className="text-sm text-slate-400">Optimized monthly spend</p>
            <p className="mt-2 text-3xl font-bold text-white">$340</p>
          </div>

          <div className="rounded-xl border border-teal-400/20 bg-teal-400/10 p-5">
            <BrainCircuit className="mb-4 text-teal-400" />
            <p className="text-sm text-teal-200">Potential monthly savings</p>
            <p className="mt-2 text-3xl font-bold text-teal-300">
              $520
            </p>
            <p className="mt-2 text-xs text-teal-200">
              60.5% estimated reduction
            </p>
          </div>
        </div>

        <div className="px-6 pb-6">
          <h3 className="mb-4 font-semibold text-white">
            Workload breakdown
          </h3>

          <div className="overflow-x-auto">
            <table className="w-full min-w-137.5 text-left text-sm">
              <thead className="border-b border-white/10 text-slate-400">
                <tr>
                  <th className="py-3 font-medium">Workload</th>
                  <th className="py-3 font-medium">Current</th>
                  <th className="py-3 font-medium">Optimized</th>
                  <th className="py-3 font-medium">Savings</th>
                </tr>
              </thead>

              <tbody>
                {workloads.map((item) => (
                  <tr
                    key={item.name}
                    className="border-b border-white/5 text-slate-300"
                  >
                    <td className="py-4">
                      <p className="font-medium text-white">{item.name}</p>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.model}
                      </p>
                    </td>
                    <td className="py-4">{item.current}</td>
                    <td className="py-4">{item.optimized}</td>
                    <td className="py-4">
                      <span className="flex items-center gap-1 text-teal-400">
                        <ArrowDownRight size={15} />
                        {item.saving}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <p className="mt-4 text-center text-xs text-slate-500">
        Illustrative example only. Actual savings depend on workload,
        model pricing and quality requirements.
      </p>
    </section>
  );
}
