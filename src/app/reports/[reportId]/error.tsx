"use client";

import { Button } from "@/components/ui/button";

export default function ReportError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-24">
      <h1 className="text-2xl font-semibold">Report temporarily unavailable</h1>
      <p role="alert" className="my-4">The report could not be loaded. Please try again later.</p>
      <Button onClick={retry}>Try again</Button>
    </main>
  );
}
