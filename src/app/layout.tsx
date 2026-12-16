import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import ScrollRuntime from "@/components/landing/scroll-runtime";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "MeterLine | LLM Cost Optimizer",
  description: "Compare estimated LLM API spend and calculate savings across your text workloads.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <ScrollRuntime />
        {children}
      </body>
    </html>
  );
}
