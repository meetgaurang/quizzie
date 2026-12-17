type Props = { count: number; of?: number; ofLabel?: string };

export function TabCount({ count, of, ofLabel }: Props) {
  return (
    <span className="rounded-full bg-muted px-1 text-sm text-muted-foreground tabular-nums sm:px-1.5">
      {of === undefined ? (
        count
      ) : (
        <>
          <span aria-hidden>
            {count}/{of}
          </span>
          <span className="sr-only">
            {count} of {of} {ofLabel}
          </span>
        </>
      )}
    </span>
  );
}
