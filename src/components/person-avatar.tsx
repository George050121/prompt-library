import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

/** What to call someone who has no name on their GitHub account. */
export const UNNAMED = "Unnamed member";

/** Someone's name to show, or "Unnamed member". */
export function personName(name: string | null): string {
  return name?.trim() || UNNAMED;
}

/** Up to two initials from a name, or "?" for no name. */
export function initials(name: string | null): string {
  if (!name?.trim()) return "?";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]!.toUpperCase())
    .join("");
}

const SIZES = {
  // Beside a line of small text.
  xs: { avatar: "size-4", fallback: "text-[0.5rem]" },
  sm: { avatar: "size-5", fallback: "text-[0.5625rem]" },
  default: { avatar: "", fallback: "" },
};

/**
 * Someone's GitHub picture, or their initials if they have none. Decorative:
 * show their name beside it.
 */
export function PersonAvatar({
  person,
  size = "default",
  className,
}: {
  person: { name: string | null; image: string | null };
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <Avatar className={cn(SIZES[size].avatar, className)} aria-hidden>
      {person.image ? <AvatarImage src={person.image} alt="" /> : null}
      <AvatarFallback className={SIZES[size].fallback}>
        {initials(person.name)}
      </AvatarFallback>
    </Avatar>
  );
}
