"use client";

import { useRef } from "react";
import { Menu, X } from "lucide-react";

const links = [
  { href: "#method", title: "How it works" },
  { href: "#example", title: "Example" },
  { href: "#faq", title: "FAQ" },
  { href: "/widget", title: "Widget" },
];

export function MobileNavigation() {
  const trigger = useRef<HTMLElement>(null);

  return (
    <details
      className="mobile-nav"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          event.currentTarget.open = false;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && event.currentTarget.open) {
          event.currentTarget.open = false;
          trigger.current?.focus();
        }
      }}
    >
      <summary ref={trigger} aria-label="Navigation menu">
        <Menu className="menu-open" size={20} aria-hidden="true" />
        <X className="menu-close" size={20} aria-hidden="true" />
      </summary>
      <div className="mobile-nav-links">
        {links.map(({ href, title }) => (
          <a
            key={href}
            href={href}
            onClick={(event) => {
              const menu = event.currentTarget.closest("details");
              if (menu) menu.open = false;
              document
                .getElementById(href.slice(1))
                ?.focus({ preventScroll: true });
            }}
          >
            {title}
          </a>
        ))}
      </div>
    </details>
  );
}
