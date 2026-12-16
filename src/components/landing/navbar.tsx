
import Link from "next/link";
import { ArrowUpRight, Zap } from "lucide-react";

export default function Navbar() {
  return (
    <nav className="flex items-center justify-between border-b border-white/10 px-6 py-5 md:px-12">
      <Link href="/" className="flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-400 text-slate-950">
          <Zap size={20} fill="currentColor" />
        </div>
        <span className="text-xl font-bold tracking-tight text-white">
          meterline
        </span>
      </Link>

      <div className="hidden items-center gap-8 text-sm text-slate-400 md:flex">
        <a href="#features" className="transition hover:text-white">
          Features
        </a>
        <a href="#how-it-works" className="transition hover:text-white">
          How it works
        </a>
      </div>

      <Link
        href="#analyzer"
        className="flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-teal-300"
      >
        Get started <ArrowUpRight size={16} />
      </Link>
    </nav>
  );
}
