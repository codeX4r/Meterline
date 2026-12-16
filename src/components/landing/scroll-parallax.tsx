import type { ReactNode } from "react";

export default function ScrollParallax({ children }: { children: ReactNode }) {
  return <div className="scroll-parallax min-w-0">{children}</div>;
}
