"use client";

import { useEffect } from "react";

export default function WidgetEmbedResizer() {
  useEffect(() => {
    if (window.parent === window) return;
    const content = document.querySelector(".widget-embed-page > .widget-card");
    if (!content) return;
    const wrapper = content.parentElement!;
    const postSize = () => {
      // The height must exclude the wrapper's viewport-filling minimum.
      const { paddingTop, paddingBottom } = getComputedStyle(wrapper);
      window.parent.postMessage({
        type: "meterline:resize",
        height: Math.ceil(content.getBoundingClientRect().height + parseFloat(paddingTop) + parseFloat(paddingBottom)),
      }, "*");
    };
    const observer = new ResizeObserver(postSize);
    const onMessage = (event: MessageEvent) => {
      if (event.source === window.parent && event.data?.type === "meterline:request-resize") postSize();
    };
    observer.observe(content);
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
