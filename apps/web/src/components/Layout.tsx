import { ChartColumn, Inbox, LayoutGrid, type LucideIcon } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router";
import { Logo } from "./Logo";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Path prefixes that belong to this section. */
  matches: string[];
}

// Groups are separated by a divider: daily work, then configuration and results.
const NAV: NavItem[][] = [
  // Review pages are reached from the inbox, so they keep it highlighted.
  [{ to: "/", label: "Inbox", icon: Inbox, matches: ["/documents"] }],
  [
    { to: "/use-cases", label: "Document types", icon: LayoutGrid, matches: ["/use-cases"] },
    { to: "/quality", label: "Quality", icon: ChartColumn, matches: ["/quality"] },
  ],
];

function isActive(item: NavItem, pathname: string): boolean {
  return pathname === item.to || item.matches.some((prefix) => pathname.startsWith(prefix));
}

export function Layout() {
  const { pathname } = useLocation();

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-line bg-sidebar px-4 py-7">
        <div className="mb-9 px-3">
          <Logo />
        </div>
        <nav className="flex flex-col">
          {NAV.map((group, index) => (
            <div
              key={index}
              className={`flex flex-col gap-1 ${index > 0 ? "mt-3 border-t border-line pt-3" : ""}`}
            >
              {group.map((item) => {
                const { to, label, icon: Icon } = item;
                const active = isActive(item, pathname);
                return (
                  <Link
                    key={to}
                    to={to}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center gap-3 rounded-lg px-3 py-2 text-[15px] transition-colors ${
                      active
                        ? "bg-accent-soft font-medium text-accent-ink before:absolute before:top-2 before:bottom-2 before:-left-1 before:w-[3px] before:rounded-full before:bg-accent"
                        : "text-ink/80 hover:bg-well"
                    }`}
                  >
                    <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
                    {label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
      <main className="min-w-0 flex-1 px-10 py-9">
        <Outlet />
      </main>
    </div>
  );
}
