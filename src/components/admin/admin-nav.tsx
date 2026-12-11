"use client";

import { useId, useState } from "react";

import Link from "next/link";
import { usePathname } from "next/navigation";

type AdminNavIconName =
  | "dashboard"
  | "submissions"
  | "churches"
  | "events"
  | "reports"
  | "categories"
  | "ops"
  | "updates"
  | "claims";

export const adminNavigationItems = [
  {
    href: "/admin",
    label: "Dashboard",
    icon: "dashboard",
    exact: true,
  },
  {
    href: "/admin/submissions",
    label: "Submissions",
    icon: "submissions",
  },
  {
    href: "/admin/churches",
    label: "Churches",
    icon: "churches",
  },
  {
    href: "/admin/events",
    label: "Events",
    icon: "events",
  },
  {
    href: "/admin/event-reports",
    label: "Reports",
    icon: "reports",
  },
  {
    href: "/admin/event-categories",
    label: "Categories",
    icon: "categories",
  },
  {
    href: "/admin/ops",
    label: "Ops",
    icon: "ops",
  },
  {
    href: "/admin/updates",
    label: "Updates",
    icon: "updates",
  },
  {
    href: "/admin/claims",
    label: "Claims",
    icon: "claims",
  },
] as const;

function AdminNavIcon({ name }: { name: AdminNavIconName }) {
  const paths: Record<AdminNavIconName, React.ReactNode> = {
    dashboard: (
      <>
        <rect x="4" y="4" width="6" height="6" rx="1" />
        <rect x="14" y="4" width="6" height="6" rx="1" />
        <rect x="4" y="14" width="6" height="6" rx="1" />
        <rect x="14" y="14" width="6" height="6" rx="1" />
      </>
    ),
    submissions: (
      <>
        <path d="M5 4h14v16H5z" />
        <path d="M8.5 9.5 11 12l4.5-4.5" />
        <path d="M8.5 15.5h7" />
      </>
    ),
    churches: (
      <>
        <path d="M4 20h16" />
        <path d="M6 20V9l6-4 6 4v11" />
        <path d="M10 20v-5h4v5" />
        <path d="M12 5V2" />
        <path d="M10 3h4" />
      </>
    ),
    events: (
      <>
        <rect x="4" y="5" width="16" height="15" rx="2" />
        <path d="M8 3v4M16 3v4M4 10h16" />
        <path d="M8 14h3M8 17h5" />
      </>
    ),
    reports: (
      <>
        <path d="M5 5h14v14H5z" />
        <path d="M9 15v-4M12 15V9M15 15v-2" />
      </>
    ),
    categories: (
      <>
        <path d="M4 7h10M4 12h16M4 17h12" />
        <circle cx="18" cy="7" r="2" />
      </>
    ),
    ops: (
      <>
        <path d="M4 7h10M18 7h2M14 5v4" />
        <path d="M4 12h4M12 12h8M8 10v4" />
        <path d="M4 17h11M19 17h1M15 15v4" />
      </>
    ),
    updates: (
      <>
        <path d="M5 5h14v14H5z" />
        <path d="M8 9h8M8 12h8M8 15h5" />
      </>
    ),
    claims: (
      <>
        <path d="M12 3 19 6v5.5c0 4.4-2.9 7.6-7 9.5-4.1-1.9-7-5.1-7-9.5V6l7-3Z" />
        <path d="m9.5 12 1.8 1.8 3.4-3.6" />
      </>
    ),
  };

  return (
    <svg className="admin-nav__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {paths[name]}
    </svg>
  );
}

function isActivePath(pathname: string | null, href: string, exact?: boolean) {
  const normalizedPathname = (pathname ?? "").replace(/\/+$/, "") || "/";

  return exact
    ? normalizedPathname === href
    : normalizedPathname === href || normalizedPathname.startsWith(`${href}/`);
}

export function AdminNav() {
  const pathname = usePathname();
  const normalizedPathname = (pathname ?? "").replace(/\/+$/, "") || "/";
  const [openAtPathname, setOpenAtPathname] = useState<string | null>(null);
  const linksId = useId();
  const isMobileMenuOpen = openAtPathname === normalizedPathname;

  const activeItem =
    adminNavigationItems.find((navigationItem) =>
      isActivePath(
        normalizedPathname,
        navigationItem.href,
        "exact" in navigationItem && navigationItem.exact,
      ),
    ) ?? null;

  return (
    <aside className="admin-nav" aria-label="Admin sidebar">
      <div className="admin-nav__bar">
        <div className="admin-nav__heading">
          <p className="admin-nav__eyebrow">Platform administration</p>
          <p className="admin-nav__current-label">{activeItem ? activeItem.label : "Menu"}</p>
        </div>

        <button
          type="button"
          className="admin-nav__toggle"
          aria-expanded={isMobileMenuOpen}
          aria-controls={linksId}
          onClick={() =>
            setOpenAtPathname((currentPathname) =>
              currentPathname === normalizedPathname ? null : normalizedPathname,
            )
          }
        >
          <span>{isMobileMenuOpen ? "Close" : "Sections"}</span>
          <svg
            className="admin-nav__toggle-icon"
            viewBox="0 0 20 20"
            aria-hidden="true"
            focusable="false"
          >
            <path d="m5.5 7.5 4.5 5 4.5-5" />
          </svg>
        </button>
      </div>

      <nav
        id={linksId}
        className="admin-nav__links"
        aria-label="Admin"
        data-open={isMobileMenuOpen ? "true" : "false"}
      >
        {adminNavigationItems.map((navigationItem) => {
          const isActive = isActivePath(
            normalizedPathname,
            navigationItem.href,
            "exact" in navigationItem && navigationItem.exact,
          );

          return (
            <Link
              key={navigationItem.href}
              href={navigationItem.href}
              className="admin-nav__link"
              aria-current={isActive ? "page" : undefined}
              onClick={() => setOpenAtPathname(null)}
            >
              <AdminNavIcon name={navigationItem.icon} />
              <span>{navigationItem.label}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
