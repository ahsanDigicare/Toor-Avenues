"use client";

import { useEffect, useRef } from "react";

/**
 * Keeps the search filter bar pinned to the top of the screen while the results scroll
 * (like the big listing portals). Once pinned it switches to a compact style (.is-stuck).
 *
 * Everything happens synchronously in the scroll handler, in the same frame: toggle the
 * class, measure the compact bar, and give the spacer below it exactly the height the bar
 * gave up, so the page never jumps. (Doing this through React state or observers lands a
 * frame or two late, which shows as a jolt just as the bar pins.)
 * The bar's height is published as --search-bar-h so the sticky map sits just below it.
 */
export function StickyFilter({ children }: { children: React.ReactNode }) {
  const sentinel = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const spacer = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const marker = sentinel.current, element = bar.current, gap = spacer.current;
    if (!marker || !element || !gap) return;
    const root = document.documentElement;
    let stuck = false;
    let fullHeight = element.offsetHeight;

    const publish = () => root.style.setProperty("--search-bar-h", `${element.offsetHeight}px`);
    const update = () => {
      // Pinned once the line just above the bar has scrolled past the top of the screen.
      // (Phones don't pin the bar: their CSS makes it position: static.)
      const shouldStick = marker.getBoundingClientRect().top < 0 && getComputedStyle(element).position === "sticky";
      if (shouldStick === stuck) return;
      if (shouldStick) {
        fullHeight = element.offsetHeight;
        element.classList.add("is-stuck");
        gap.style.height = `${Math.max(0, fullHeight - element.offsetHeight)}px`;
      } else {
        element.classList.remove("is-stuck");
        gap.style.height = "0px";
      }
      stuck = shouldStick;
      publish();
    };

    // Filter chips can change the bar's height; keep the spacer and the map offset right.
    const resize = new ResizeObserver(() => {
      if (stuck) gap.style.height = `${Math.max(0, fullHeight - element.offsetHeight)}px`;
      else fullHeight = element.offsetHeight;
      publish();
    });
    resize.observe(element);
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    update();
    publish();
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
      resize.disconnect();
      element.classList.remove("is-stuck");
      root.style.removeProperty("--search-bar-h");
    };
  }, []);

  return <>
    <div ref={sentinel} aria-hidden="true" />
    <div ref={bar} className="search-sticky">{children}</div>
    <div ref={spacer} aria-hidden="true" style={{ height: 0 }} />
  </>;
}
