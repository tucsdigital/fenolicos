import { NativaLogo, NativaIsotipo } from "@/components/nativa-logo";
import { useSidebar } from "@/store";
import Link from "next/link";
import React from "react";
import { useAuth } from "@/provider/auth.provider";
import { canViewDashboard } from "@/lib/access-control";

const SidebarLogo = ({ hovered }) => {
  const { sidebarType, setCollapsed, collapsed } = useSidebar();
  const { user } = useAuth();

  const isPopoverExpanded = sidebarType === "popover" && !collapsed;
  const homeHref = canViewDashboard(user) ? "/dashboard" : "/ventas";

  return (
    <div className="px-4 py-4 ">
      <div className=" flex items-center">
        <div className=" flex-1">
          <Link href={homeHref} className="flex items-center gap-x-3">
            {isPopoverExpanded ? (
              <NativaLogo width={120} height={40} showTagline={false} className="shrink-0 h-10 w-auto" />
            ) : (
              <NativaIsotipo size={40} className="shrink-0" />
            )}
          </Link>
        </div>
        {sidebarType === "classic" && (!collapsed || hovered) && (
          <div className="flex-none lg:block hidden">
            <div
              onClick={() => setCollapsed(!collapsed)}
              className={`h-4 w-4 border-[1.5px] border-default-900 dark:border-border rounded-full transition-all duration-150
          ${
            collapsed
              ? ""
              : "ring-2 ring-inset ring-offset-4 ring-default-900  bg-default-900  dark:ring-offset-default-300"
          }
          `}
            ></div>
          </div>
        )}
      </div>
    </div>
  );
};

export default SidebarLogo;
