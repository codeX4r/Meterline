"use client";

import { useEffect } from "react";

export default function WidgetEmbedResizer() {
  useEffect(() => {
    const postSize = () => {
      // The message contains only a bounded height; the parent loader validates its origin and source.
      window.parent.postMessage({
        type: "meterline:resize",
        height: Math.ceil(document.documentElement.getBoundingClientRect().height),
      }, "*");
    };
    const observer = new ResizeObserver(postSize);
    const onMessage = (event: MessageEvent) => {
      if (event.source === window.parent && event.data?.type === "meterline:request-resize") postSize();
    };
    observer.observe(document.documentElement);
    window.addEventListener("resize", postSize);
    window.addEventListener("message", onMessage);
    postSize();
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", postSize);
      window.removeEventListener("message", onMessage);
    };
  }, []);

  return null;
}
