"use client";
import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

/** Route change: a short rise-in so the new page reads as arriving, not blinking. */
export default function Template({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add("(prefers-reduced-motion: no-preference)", () => {
      gsap.from(ref.current, { autoAlpha: 0, y: 10, duration: 0.32, ease: "expo.out", clearProps: "all" });
    });
  }, { scope: ref });
  return <div ref={ref}>{children}</div>;
}
