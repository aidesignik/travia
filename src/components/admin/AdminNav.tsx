"use client";

import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/i18n/navigation";

const TABS = [
  { href: "/admin/carriers", key: "carriers" },
  { href: "/admin/metrics", key: "metrics" },
] as const;

// Tabs across the admin area: carrier approvals and product metrics.
export function AdminNav() {
  const t = useTranslations("admin.nav");
  const pathname = usePathname();
  return (
    <nav className="mb-8 flex gap-6 border-b border-[var(--border-hairline)]">
      {TABS.map((tab) => {
        const active = pathname.startsWith(tab.href);
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={`-mb-px border-b-2 pb-3 text-[14px] font-medium transition-colors duration-[.12s] ease-out ${
              active
                ? "border-[var(--ink-primary)] text-[var(--ink-primary)]"
                : "border-transparent text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]"
            }`}
          >
            {t(tab.key)}
          </Link>
        );
      })}
    </nav>
  );
}
