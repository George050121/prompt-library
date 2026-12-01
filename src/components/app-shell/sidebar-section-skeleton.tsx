import { Plus } from "lucide-react";

import {
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
} from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";

/** A sidebar section (Folders, Categories…) while its items load. */
export function SidebarSectionSkeleton({
  title,
  addLabel,
}: {
  title: string;
  /** The add button's label, such as "New folder". */
  addLabel: string;
}) {
  return (
    <SidebarGroup
      className="group-data-[collapsible=icon]:hidden"
      aria-busy="true"
      role="status"
      aria-label={`Loading ${title.toLowerCase()}`}
    >
      <SidebarGroupLabel>{title}</SidebarGroupLabel>
      <SidebarGroupAction title={addLabel} disabled>
        <Plus />
        <span className="sr-only">{addLabel}</span>
      </SidebarGroupAction>
      <SidebarGroupContent>
        {/* Fixed widths: shadcn's SidebarMenuSkeleton picks a random one, which
            Next.js won't put in the prerendered page. */}
        {["w-3/5", "w-4/5", "w-1/2"].map((width) => (
          <div key={width} className="flex h-8 items-center gap-2 px-2">
            <Skeleton className="size-4 rounded-md" />
            <Skeleton className={`h-4 ${width}`} />
          </div>
        ))}
      </SidebarGroupContent>
    </SidebarGroup>
  );
}
