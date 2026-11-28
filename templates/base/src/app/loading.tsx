export default function Loading() {
  return (
    <div role="status" className="flex min-h-dvh items-center justify-center">
      <span
        aria-hidden="true"
        className="size-6 animate-spin rounded-full border-2 border-foreground/20 border-t-foreground motion-reduce:animate-none"
      />
      <span className="sr-only">Loading…</span>
    </div>
  );
}
