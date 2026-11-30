"use client";
import { usePathname } from "next/navigation";
import { Icon } from "@/lib/icon";

export function RailLink({ href, icon, label, exact }: { href: string; icon: string; label: string; exact?: boolean }) {
  const p = usePathname();
  const on = exact ? p === href : p === href || p.startsWith(href + "/");
  return (
    <a href={href} aria-current={on ? "page" : undefined}>
      <Icon name={icon} size={22} />
      <span>{label}</span>
    </a>
  );
}
