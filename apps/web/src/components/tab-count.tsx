export function TabCount({ count }: { count: number }) {
  return (
    <span className="rounded-full bg-muted px-1 text-sm text-muted-foreground tabular-nums sm:px-1.5">{count}</span>
  );
}
