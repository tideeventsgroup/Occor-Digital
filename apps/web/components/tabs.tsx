"use client";
import { usePathname } from "next/navigation";

export function Tabs({ items, label }: { items: { href: string; label: string; exact?: boolean }[]; label: string }) {
  const p = usePathname();
  return (
    <nav className="tabs" aria-label={label}>
      {items.map((t) => {
        const on = t.exact ? p === t.href : p === t.href || p.startsWith(t.href + "/");
        return <a key={t.href} href={t.href} aria-current={on ? "page" : undefined}>{t.label}</a>;
      })}
    </nav>
  );
}
