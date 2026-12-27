"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  {
    href: "/admin",
    label: "Today",
    icon: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  },
  {
    href: "/admin/bookings",
    label: "Bookings",
    icon: "M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z M7 3v4 M17 3v4 M3 11h18 M8 15h2 M14 15h2",
  },
  {
    href: "/admin/calendar",
    label: "Calendar",
    icon: "M4 5h16v16H4z M8 3v4 M16 3v4 M4 10h16 M8 14h2 M14 14h2 M8 18h2",
  },
  {
    href: "/admin/availability",
    label: "Working hours",
    icon: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18 M12 7v5l3 2",
  },
  {
    href: "/admin/privacy",
    label: "Privacy & access",
    icon: "M12 3l8 4v5c0 5-8 9-8 9s-8-4-8-9V7z M8 12l3 3 5-6",
  },
  {
    href: "/admin/profile",
    label: "My profile",
    icon: "M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z M4 21v-2a8 8 0 0 1 16 0v2",
  },
  {
    href: "/admin/people",
    label: "People",
    icon: "M9 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z M2 21v-2a7 7 0 0 1 14 0v2 M17 4a4 4 0 0 1 0 8 M18 15a6 6 0 0 1 4 6",
  },
  {
    href: "/admin/messages",
    label: "Messages",
    icon: "M4 4h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H8l-5 3V5a1 1 0 0 1 1-1z M7 9h10 M7 13h6",
  },
  {
    href: "/admin/account",
    label: "Account",
    icon: "M12 3a4 4 0 1 1 0 8 4 4 0 0 1 0-8z M4 21v-2a8 8 0 0 1 16 0v2",
  },
];

export function AdminNav({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();

  return (
    <nav className="admin-nav" aria-label="Admin">
      {ITEMS.filter((item) =>
        isAdmin
          ? !["/admin/profile", "/admin/availability"].includes(item.href)
          : [
              "/admin",
              "/admin/bookings",
              "/admin/calendar",
              "/admin/availability",
              "/admin/profile",
              "/admin/account",
            ].includes(item.href),
      ).map((item) => {
        const active =
          item.href === "/admin"
            ? pathname === "/admin"
            : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={active ? "active" : ""}
            aria-current={active ? "page" : undefined}
          >
            <svg
              className="admin-nav-icon"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path d={item.icon} />
            </svg>
            <span>{item.label}</span>
            {active && <span className="admin-nav-dot" aria-hidden="true" />}
          </Link>
        );
      })}
    </nav>
  );
}
