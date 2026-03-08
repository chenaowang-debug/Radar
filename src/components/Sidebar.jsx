const items = [
  { id: "dashboard", icon: "◎", label: "Dashboard" },
  { id: "jobs", icon: "⊞", label: "Job Queue" },
  { id: "profiles", icon: "◈", label: "Profiles" },
  { id: "qa", icon: "◉", label: "Q&A Brain" },
  { id: "monitor", icon: "▶", label: "Live Monitor" },
  { id: "settings", icon: "⚙", label: "Settings" },
];

export default function Sidebar({ active, onNav, jobsPending = 0, qaPending = 0, activity = {} }) {
  const { scanned = 0, applied = 0, learned = 0 } = activity;

  return (
    <div className="w-[200px] bg-surface border-r border-border-custom flex flex-col pt-3">
      {/* Nav items */}
      <div className="flex-1 flex flex-col gap-[1px] px-2">
        {items.map(item => (
          <button
            key={item.id}
            onClick={() => onNav(item.id)}
            className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg border-none cursor-pointer text-[13px] text-left transition-all duration-150
              ${active === item.id
                ? "bg-accent-glow text-green-500 font-semibold"
                : "bg-transparent text-zinc-500 font-medium"
              }`}
          >
            <span className={`text-[15px] ${active === item.id ? "opacity-100" : "opacity-60"}`}>{item.icon}</span>
            {item.label}
            {item.id === "jobs" && jobsPending > 0 && (
              <span className="ml-auto text-[10px] font-bold bg-amber-500/15 text-amber-500 px-1.5 py-[1px] rounded-full">{jobsPending}</span>
            )}
            {item.id === "qa" && qaPending > 0 && (
              <span className="ml-auto text-[10px] font-bold bg-red-500/12 text-red-500 px-1.5 py-[1px] rounded-full">{qaPending}</span>
            )}
          </button>
        ))}
      </div>

      {/* Activity footer */}
      <div className="p-3 border-t border-border-custom mx-2">
        <div className="text-[10px] text-zinc-600 mb-1">Today's Activity</div>
        <div className="flex justify-between text-[11px]">
          <span className="text-zinc-500">Scanned</span>
          <span className="text-zinc-200 font-semibold">{scanned}</span>
        </div>
        <div className="flex justify-between text-[11px] mt-0.5">
          <span className="text-zinc-500">Applied</span>
          <span className="text-green-500 font-semibold">{applied}</span>
        </div>
        <div className="flex justify-between text-[11px] mt-0.5">
          <span className="text-zinc-500">Learned</span>
          <span className="text-violet-400 font-semibold">{learned} Q&As</span>
        </div>
      </div>
    </div>
  );
}
