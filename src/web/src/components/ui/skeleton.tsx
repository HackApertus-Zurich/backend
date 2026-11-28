import { cn } from "@/lib/utils";

/** A shimmering placeholder block. Size it with className or style. */
function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div aria-hidden="true" className={cn("shimmer h-4", className)} {...props} />;
}

const WIDTHS = ["92%", "100%", "84%", "96%", "70%", "88%", "60%"];

/** A few lines of text-shaped shimmer, with a screen-reader label. */
function SkeletonText({
  lines = 3,
  label = "Loading…",
  title = false,
  className,
}: {
  lines?: number;
  label?: string;
  title?: boolean;
  className?: string;
}) {
  return (
    <div role="status" aria-busy="true" className={cn("skeleton-stack", className)}>
      <span className="sr-only">{label}</span>
      {title && <Skeleton className="h-6" style={{ width: "45%" }} />}
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} style={{ width: i === lines - 1 ? "55%" : WIDTHS[i % WIDTHS.length] }} />
      ))}
    </div>
  );
}

/** Table-shaped shimmer for the ruling list. */
function SkeletonTable({
  rows = 8,
  label = "Loading rulings…",
}: {
  rows?: number;
  label?: string;
}) {
  return (
    <div role="status" aria-busy="true" className="skeleton-table">
      <span className="sr-only">{label}</span>
      {Array.from({ length: rows }, (_, i) => (
        <div className="skeleton-row" key={i}>
          <Skeleton />
          <Skeleton style={{ width: WIDTHS[i % WIDTHS.length] }} />
          <Skeleton />
          <Skeleton />
          <Skeleton />
          <Skeleton className="h-5 rounded-full" />
          <Skeleton style={{ width: WIDTHS[(i + 3) % WIDTHS.length] }} />
        </div>
      ))}
    </div>
  );
}

export { Skeleton, SkeletonText, SkeletonTable };
