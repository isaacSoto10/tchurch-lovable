import { Link, useLocation } from "react-router-dom";
import { SECONDARY_NAVIGATION, isSecondaryNavigationItemActive, type SecondaryNavigationSection } from "@/lib/appNavigation";
import { preloadAppRoute } from "@/lib/appRoutePreloaders";

interface SectionNavProps {
  section: SecondaryNavigationSection;
  label: string;
  isAdmin?: boolean;
}

export function SectionNav({ section, label, isAdmin = false }: SectionNavProps) {
  const location = useLocation();
  const community = section === "community";
  const items = SECONDARY_NAVIGATION[section].filter((item) => !item.adminOnly || isAdmin);

  return (
    <nav aria-label={label} className="-mx-1 overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <div className={community
        ? "grid grid-cols-4 gap-0.5 rounded-xl border border-border bg-card p-1 sm:inline-flex sm:gap-1"
        : "inline-flex min-w-full gap-1 rounded-xl border border-border bg-card p-1 sm:min-w-0"}>
        {items.map((item) => {
          const active = isSecondaryNavigationItemActive(location.pathname, item);
          return (
            <Link
              key={item.href}
              to={item.href}
              aria-current={active ? "page" : undefined}
              onFocus={() => preloadAppRoute(item.href)}
              onPointerEnter={() => preloadAppRoute(item.href)}
              onTouchStart={() => preloadAppRoute(item.href)}
              className={[
                "flex flex-1 items-center justify-center rounded-[10px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                community ? "min-h-[44px] min-w-0 px-1 text-xs sm:min-w-[7.25rem] sm:px-3 sm:text-sm" :
                  "min-h-11 min-w-[7.25rem] px-3 text-sm",
                active ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
              ].join(" ")}
            >
              {item.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
