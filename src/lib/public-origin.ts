export function publicOrigin() {
  try {
    const configured = process.env.METERLINE_PUBLIC_ORIGIN?.trim();
    const productionHost = process.env.VERCEL_PROJECT_PRODUCTION_URL;
    if (!configured && !productionHost) return null;
    const url = new URL(configured || `https://${productionHost}`);
    const localDevelopment = process.env.NODE_ENV === "development" && url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
    return (url.protocol === "https:" || localDevelopment) && !url.username && !url.password ? url.origin : null;
  } catch {
    return null;
  }
}
