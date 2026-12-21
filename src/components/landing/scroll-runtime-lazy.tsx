"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";

const ScrollRuntime = dynamic(() => import("./scroll-runtime"), { ssr: false });

export default function ScrollRuntimeLazy() {
  const [active, setActive] = useState(false);

  useEffect(() => {
    const start = () => setActive(true);
    if (window.scrollY > 0) {
      const frame = requestAnimationFrame(start);
      return () => cancelAnimationFrame(frame);
    }
    window.addEventListener("scroll", start, { once: true, passive: true });
    return () => window.removeEventListener("scroll", start);
  }, []);

  return active ? <ScrollRuntime /> : null;
}
