import { ArrowUpRight } from "lucide-react";
import { MobileNavigation } from "./mobile-navigation";

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <a
      href="#"
      aria-label="MeterLine home"
      className={`brand ${light ? "brand-inverse" : ""}`}
    >
      <span className="brand-mark" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      MeterLine
      <span className="brand-period" aria-hidden="true">
        .
      </span>
    </a>
  );
}

export default function Navbar() {
  return (
    <header className="site-header">
      <nav aria-label="Main navigation" className="site-shell nav-layout">
        <Brand />
        <div className="nav-links">
          <a href="#method">How it works</a>
          <a href="#example">Example</a>
          <a href="#faq">FAQ</a>
          <a href="/widget">Widget</a>
        </div>
        <div className="nav-actions">
          <a href="#analyzer" className="action action-primary nav-cta">
            Open analyzer <ArrowUpRight size={15} aria-hidden="true" />
          </a>
          <MobileNavigation />
        </div>
      </nav>
    </header>
  );
}
