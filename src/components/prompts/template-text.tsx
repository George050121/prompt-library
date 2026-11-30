import { parseTemplate } from "@/lib/prompts/variables";
import { cn } from "@/lib/utils";

/**
 * A prompt's text with its {{variables}} highlighted. Put it inside an element
 * that keeps line breaks, such as a <pre>. Works in server and client components.
 */
export function TemplateText({
  text,
  markClassName,
}: {
  text: string;
  markClassName?: string;
}) {
  return (
    <>
      {parseTemplate(text).map((part, index) =>
        part.kind === "text" ? (
          part.text
        ) : (
          <mark
            key={index}
            className={cn(
              "rounded-sm bg-amber-100 text-amber-950 dark:bg-amber-400/20 dark:text-amber-100",
              markClassName,
            )}
            title={
              part.defaultValue
                ? `Filled in when you copy. Default: ${part.defaultValue}`
                : "Filled in when you copy"
            }
          >
            {part.text}
          </mark>
        ),
      )}
    </>
  );
}
