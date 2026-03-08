const config = {
  review: { label: "Review", classes: "bg-amber-500/12 text-amber-500", dotClass: "bg-amber-500" },
  pending: { label: "Review", classes: "bg-amber-500/12 text-amber-500", dotClass: "bg-amber-500" },
  queued: { label: "Queued", classes: "bg-blue-400/12 text-blue-400", dotClass: "bg-blue-400" },
  applying: { label: "Applying...", classes: "bg-green-500/15 text-green-500", dotClass: "bg-green-500", pulse: true },
  applied: { label: "Applied \u2713", classes: "bg-green-500/8 text-green-600", dotClass: "bg-green-600" },
  skipped: { label: "Skipped", classes: "bg-zinc-500/10 text-zinc-500", dotClass: "bg-zinc-500" },
  failed: { label: "Failed", classes: "bg-red-500/12 text-red-500", dotClass: "bg-red-500" },
};

export default function StatusBadge({ status }) {
  const c = config[status] || config.pending;
  return (
    <span className={`inline-flex items-center gap-[5px] px-2 py-[3px] rounded-md text-[11px] font-semibold ${c.classes}`}>
      <span
        className={`w-[5px] h-[5px] rounded-full ${c.dotClass}`}
        style={c.pulse ? { animation: "pulse 1.5s infinite" } : undefined}
      />
      {c.label}
    </span>
  );
}
