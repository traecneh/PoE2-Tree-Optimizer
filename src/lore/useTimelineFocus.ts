import { useEffect, useRef, useState } from "react";

export function useTimelineFocus() {
  const timelineRef = useRef<HTMLElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const [activeSection, setActiveSection] = useState("timeline-history");

  useEffect(() => {
    const timeline = timelineRef.current;
    const rail = railRef.current;
    if (!timeline || !rail) return;

    const scroller = timeline.closest(".atlas-main-column");
    if (!scroller) return;

    const sections = Array.from(timeline.querySelectorAll<HTMLElement>("[data-timeline-section]"), section => ({
      node: section,
      id: section.dataset.timelineSection!,
      events: Array.from(section.querySelectorAll<HTMLElement>(".lore-timeline-event")),
    }));
    let currentSection = "";
    let currentEvent: HTMLElement | undefined;
    let frame = 0;

    const updateFocus = () => {
      frame = 0;
      const viewport = scroller.getBoundingClientRect();
      const navigation = rail.getBoundingClientRect();
      const top = navigation.top <= viewport.top + 10 ? Math.max(viewport.top, navigation.bottom) : viewport.top;
      const guide = top + (viewport.bottom - top) * 0.46;
      let section = sections[0];
      for (const candidate of sections) {
        if (candidate.node.getBoundingClientRect().top > guide) break;
        section = candidate;
      }
      if (scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 2) {
        section = sections[sections.length - 1];
      }

      let nearest: HTMLElement | undefined;
      let distance = Infinity;
      for (const event of section.events) {
        const bounds = event.getBoundingClientRect();
        if (bounds.bottom <= top || bounds.top >= viewport.bottom) continue;
        const gap = Math.max(bounds.top - guide, guide - bounds.bottom, 0);
        if (gap < distance) {
          nearest = event;
          distance = gap;
        }
      }

      if (nearest !== currentEvent) {
        currentEvent?.removeAttribute("data-active");
        nearest?.setAttribute("data-active", "true");
        currentEvent = nearest;
      }
      if (section.id !== currentSection) {
        setActiveSection(section.id);
        currentSection = section.id;
      }
    };

    function scheduleFocus() {
      if (frame === 0) frame = window.requestAnimationFrame(updateFocus);
    }

    scroller.addEventListener("scroll", scheduleFocus, { passive: true });
    window.addEventListener("resize", scheduleFocus);
    const resize = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(scheduleFocus);
    resize?.observe(scroller);
    resize?.observe(timeline);
    resize?.observe(rail);
    scheduleFocus();
    return () => {
      scroller.removeEventListener("scroll", scheduleFocus);
      window.removeEventListener("resize", scheduleFocus);
      resize?.disconnect();
      window.cancelAnimationFrame(frame);
      currentEvent?.removeAttribute("data-active");
    };
  }, []);

  return { timelineRef, railRef, activeSection };
}
