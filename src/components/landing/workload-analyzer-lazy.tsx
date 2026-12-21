"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

const WorkloadAnalyzer = dynamic(() => import("./workload-analyzer"), { ssr: false });

function Placeholder() {
  return <div className="workbench-panel workspace-placeholder" role="status">
    <p>Loading workload editor…</p>
    <div aria-hidden="true"><i /><i /><i /></div>
  </div>;
}

export default function WorkloadAnalyzerLazy() {
  const container = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!container.current || !('IntersectionObserver' in window)) {
      setReady(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setReady(true);
        observer.disconnect();
      }
    }, { rootMargin: "400px" });
    observer.observe(container.current);
    return () => observer.disconnect();
  }, []);

  return <div ref={container}>{ready ? <WorkloadAnalyzer /> : <Placeholder />}</div>;
}
