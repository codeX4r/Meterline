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
    return {
      title: "Report unavailable | Meterline",
    };
  }

  if (!snapshot) {
    return {
      title: "Report not found | Meterline",
    };
  }

  const origin =
    publicOrigin() ??
    "https://meterline.parthranjanpandey.dev";

  const encodedId = encodeURIComponent(reportId);

  const reportUrl =
    `${origin}/reports/${encodedId}`;

  const imageUrl =
    `${origin}/reports/${encodedId}/opengraph-image`;

  const title = "LLM savings report | Meterline";
  const description =
    "A read-only Meterline LLM savings report.";

  return {
    metadataBase: new URL(origin),

    title,
    description,

    alternates: {
      canonical: reportUrl,
    },

    openGraph: {
      title,
      description,
      url: reportUrl,
      siteName: "Meterline",
      type: "website",

      images: [
        {
          url: imageUrl,
          secureUrl: imageUrl,
          width: 1200,
          height: 630,
          type: "image/png",
          alt: "Meterline LLM savings report",
        },
      ],
    },

    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: "Meterline LLM savings report",
        },
      ],
    },
  };
}

export default async function ReportPage({ params }: Props) {
  const { reportId } = await params;
  const snapshot = await readReportSnapshot(reportId);
  if (!snapshot) notFound();
  return <PublicReport snapshot={snapshot} />;
}
