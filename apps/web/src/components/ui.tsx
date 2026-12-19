export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white ${className}`}
      aria-label="loading"
    />
  );
}

export function StatusBanner({
  kind,
  children,
}: {
  kind: "idle" | "loading" | "error" | "success";
  children: React.ReactNode;
}) {
  if (kind === "idle") return null;
  const styles = {
    loading: "border-white/10 bg-white/5 text-slate-300",
    error: "border-red-500/30 bg-red-500/10 text-red-300",
    success: "border-emerald/30 bg-emerald/10 text-emerald",
  }[kind];
  const icon = { loading: "◌", error: "✕", success: "✓", idle: "" }[kind];
  return (
    <div
      className={`animate-fade-in rounded-xl border px-4 py-3 text-sm flex items-start gap-2 ${styles}`}
    >
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function FadeIn({ children, delay = 0 }: { children: React.ReactNode; delay?: number }) {
  return (
    <div style={{ animationDelay: `${delay}ms` }} className="animate-fade-in-up">
      {children}
    </div>
  );
}

export function EmptyState({ title, hint }: { title: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-white/10 px-6 py-10 text-center">
      <p className="text-sm text-slate-400">{title}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
