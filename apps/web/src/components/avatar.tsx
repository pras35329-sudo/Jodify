import { Lock } from "lucide-react";

import { cn, initials } from "@/lib/utils";

export function Avatar({
  name,
  url,
  blurred = false,
  size = 44,
  className,
}: {
  name: string | null | undefined;
  url?: string | null;
  blurred?: boolean;
  size?: number;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-primary/25 to-accent font-semibold text-primary",
        className,
      )}
      style={{ width: size, height: size, fontSize: size * 0.36 }}
      aria-hidden
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="h-full w-full object-cover" />
      ) : blurred ? (
        <Lock className="text-primary/70" style={{ width: size * 0.4, height: size * 0.4 }} />
      ) : (
        initials(name)
      )}
    </div>
  );
}
