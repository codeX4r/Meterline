import type { Provider } from "@/lib/model-registry";
import type { ReactNode } from "react";

type Props = { provider: Provider; size?: number; className?: string };

function Mark({ children, color, size = 18, className }: Props & { children: ReactNode; color: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} style={{ color }} aria-hidden="true">{children}</svg>;
}

export function ProviderMark({ provider, size, className }: Props) {
  if (provider === "openai") return <Mark provider={provider} size={size} className={className} color="#111111">
    <path d="M12 3.25a4.35 4.35 0 0 1 4.06 2.78 4.35 4.35 0 0 1 3.83 4.98 4.35 4.35 0 0 1-1.83 7.09 4.35 4.35 0 0 1-6.68 3.2 4.35 4.35 0 0 1-4.06-2.78 4.35 4.35 0 0 1-3.83-4.98 4.35 4.35 0 0 1 1.83-7.09 4.35 4.35 0 0 1 6.68-3.2Z" stroke="currentColor" strokeWidth="1.45" strokeLinejoin="round" />
    <path d="m8.1 8.1 7.8 4.5m-7.8 3.3 7.8-4.5m-3.9-6.2v9m-3.9 2.2 7.8-4.5" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" />
  </Mark>;
  if (provider === "anthropic") return <Mark provider={provider} size={size} className={className} color="#d97757"><path d="M12 2.6v18.8M2.6 12h18.8M5.35 5.35l13.3 13.3M18.65 5.35 5.35 18.65" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" /></Mark>;
  if (provider === "google") return <Mark provider={provider} size={size} className={className} color="#4285f4"><path d="M12 2.5 14.25 9.75 21.5 12l-7.25 2.25L12 21.5l-2.25-7.25L2.5 12l7.25-2.25L12 2.5Z" fill="currentColor" /></Mark>;
  if (provider === "mistral") return <Mark provider={provider} size={size} className={className} color="#ef4444"><path d="M4 4h5v4h6V4h5v16h-5v-4H9v4H4V4Z" fill="currentColor" /><path d="M9 8h6v8H9z" fill="#ffb347" /></Mark>;
  if (provider === "deepseek") return <Mark provider={provider} size={size} className={className} color="#2563eb"><path d="M3.2 15.2c2.1-1.1 3.6-2.8 4.5-5.1 1.1 1.3 2.6 2.1 4.5 2.2 2.3.1 4.1-.8 5.4-2.7.6 1.5 1.7 2.5 3.2 3.1-.3 3.8-3.3 6.3-7.6 6.3H9.5c-2.7 0-4.9-1.5-6.3-3.8Z" fill="currentColor" /><circle cx="17.1" cy="13.5" r=".8" fill="white" /></Mark>;
  return <Mark provider={provider} size={size} className={className} color="#f97316"><path d="M19.2 5.2A8.5 8.5 0 1 0 20.5 15h-3.2a5.5 5.5 0 1 1-1.4-6.3l2.2-3.5Z" fill="currentColor" /><path d="M20.4 10.2h-6.1v3h3.2v1.2h2.9v-4.2Z" fill="currentColor" /></Mark>;
}
