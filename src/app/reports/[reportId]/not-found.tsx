import Link from "next/link";

export default function NotFound() {
  return (
    <main className="site-shell py-20" aria-labelledby="report-not-found-title">
      <h1 id="report-not-found-title" className="text-3xl font-semibold tracking-tight">Report not found</h1>
      <p className="mt-3 max-w-xl text-muted-foreground">
        This public report is unavailable, expired, or the link is invalid.
      </p>
      <Link className="mt-6 inline-flex min-h-11 items-center underline underline-offset-4" href="/">
        Return to Meterline
      </Link>
    </main>
  );
}
