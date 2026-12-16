"use client";

import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

const scrollMotion = { scrub: 0.55, stagger: 0.12, distance: 36 };

export default function ScrollRuntime() {
  useGSAP(() => {
    const media = gsap.matchMedia();
    media.add("(prefers-reduced-motion: no-preference)", () => {
      document.documentElement.classList.add("scroll-choreography");
      const lenis = new Lenis({
        lerp: 0.09,
        smoothWheel: true,
        syncTouch: false,
        anchors: true,
        allowNestedScroll: true,
        respectReducedMotion: true,
      });
      const tick = (time: number) => lenis.raf(time * 1000);
      lenis.on("scroll", ScrollTrigger.update);
      gsap.ticker.add(tick);

      function reveal(trigger: string, targets: string, from: gsap.TweenVars = {}) {
        return gsap.fromTo(targets,
          { y: scrollMotion.distance, opacity: 0.15, ...from },
          { y: 0, x: 0, opacity: 1, scale: 1, filter: "blur(0px)",
            stagger: scrollMotion.stagger, ease: "none",
            scrollTrigger: { trigger, start: "top 92%", end: trigger === ".site-footer" ? "bottom bottom" : "top 48%",
              scrub: scrollMotion.scrub, invalidateOnRefresh: true } });
      }

      gsap.timeline({ scrollTrigger: {
        trigger: ".hero-surface", start: "top top", end: "bottom top", scrub: 0.6,
      } })
        .to(".hero-copy", { y: -65, opacity: 0.35, ease: "none" }, 0)
        .to(".scroll-parallax", { y: -32, scale: 0.95, ease: "none" }, 0)
        .to(".ledger-header", { y: -8, ease: "none" }, 0)
        .to(".ledger-footer", { y: 10, ease: "none" }, 0);

      reveal(".provider-strip", ".provider-layout > p, .provider-layout li", { y: 20 });
      reveal("#method", ".section-intro > *", { filter: "blur(2px)" });
      reveal(".method-steps", ".method-steps > li", { y: 52, scale: 0.97 });
      reveal("#analyzer", ".workspace-intro > *", { x: -16, y: 28 });
      reveal("#faq", ".faq-layout > h2", { y: 42, filter: "blur(2px)" });
      reveal(".faq-list", ".faq-list > details", { y: 24 });
      reveal(".site-footer", ".footer-layout > *, .footer-end > *", { y: 30 });

      gsap.fromTo(".site-header", { boxShadow: "0 0 0 transparent" }, {
        boxShadow: "0 4px 16px #142b221a", ease: "none",
        scrollTrigger: { start: 0, end: 100, scrub: true },
      });

      // A visual counter with a stable, exact accessible value.
      const metric = document.querySelector<HTMLElement>(".ledger-total");
      const original = metric?.textContent ?? "";
      if (metric) {
        const amount = Number(original.replace(/[^0-9.-]/g, ""));
        const counter = { value: 0 };
        metric.setAttribute("aria-label", original);
        gsap.to(counter, { value: amount, duration: 0.8, ease: "power2.out",
          scrollTrigger: { trigger: metric, start: "top 95%", once: true },
          onUpdate: () => { metric.textContent = new Intl.NumberFormat("en-US", {
            style: "currency", currency: "USD", maximumFractionDigits: 0,
          }).format(counter.value); },
          onComplete: () => { metric.textContent = original; },
        });
      }

      const refresh = () => ScrollTrigger.refresh();
      const resize = new ResizeObserver(refresh);
      resize.observe(document.body);
      const reset = () => lenis.reset();
      document.addEventListener("focusin", reset);
      document.addEventListener("keydown", reset);
      ScrollTrigger.refresh();
      return () => {
        resize.disconnect();
        document.removeEventListener("focusin", reset);
        document.removeEventListener("keydown", reset);
        gsap.ticker.remove(tick);
        lenis.off("scroll", ScrollTrigger.update);
        lenis.destroy();
        document.documentElement.classList.remove("scroll-choreography");
        if (metric) { metric.textContent = original; metric.removeAttribute("aria-label"); }
      };
    });
    return () => media.revert();
  });
  return null;
}
