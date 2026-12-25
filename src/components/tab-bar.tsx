"use client";
import { useEffect, useRef, type ComponentProps } from "react";

/** A row of links that can run off a phone's screen. It opens with the current one in view. */
export function TabBar({ current, ...p }: ComponentProps<"nav"> & { current: string }) {
  const nav = useRef<HTMLElement>(null);
  useEffect(() => {
    const on = nav.current?.querySelector<HTMLElement>("[aria-current]");
    if (!nav.current || !on) return;
    const a = nav.current.getBoundingClientRect(), b = on.getBoundingClientRect();
    if (b.right > a.right || b.left < a.left) nav.current.scrollLeft += b.left - a.left - 40;
  }, [current]);
  return <nav ref={nav} {...p} />;
}
