import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PublicReport from "@/components/reports/public-report";
import { readReportSnapshot } from "@/lib/report-service";
import { publicOrigin } from "@/lib/public-origin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ reportId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { reportId } = await params;
  let snapshot;
  try {
    snapshot = await readReportSnapshot(reportId);
  } catch {
    return { title: "Report unavailable | Meterline" };
  }
  if (!snapshot) return { title: "Report not found | Meterline" };
  const image = `/reports/${encodeURIComponent(reportId)}/opengraph-image`;
  const origin = publicOrigin();
  return {
    ...(origin ? { metadataBase: new URL(origin) } : {}),
    title: "LLM savings report | Meterline",
    description: "A read-only Meterline LLM savings report.",
    openGraph: {
      title: "LLM savings report | Meterline",
      description: "A read-only Meterline LLM savings report.",
      images: [image],
    },
    twitter: { card: "summary_large_image", images: [image] },
  };
}

export default async function ReportPage({ params }: Props) {
  const { reportId } = await params;
  const snapshot = await readReportSnapshot(reportId);
  if (!snapshot) notFound();
  return <PublicReport snapshot={snapshot} />;
}
