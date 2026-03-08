export default function LiveMonitorView({ currentJob = null, steps = [], progress = 0 }) {
  if (!currentJob) {
    return (
      <div className="p-7">
        <h1 className="text-[22px] font-bold text-zinc-200 tracking-tight mb-2">Live Monitor</h1>
        <p className="text-sm text-zinc-600">No active application in progress</p>
      </div>
    );
  }

  const completedSteps = steps.filter(s => s.status === "done").length;

  return (
    <div className="p-7">
      {/* Header */}
      <div className="flex justify-between items-center mb-5">
        <div>
          <h1 className="text-[22px] font-bold text-zinc-200 tracking-tight">Live Monitor</h1>
          <p className="text-[13px] text-zinc-500 mt-1">Currently applying to {currentJob.title} at {currentJob.company}</p>
        </div>
        <div className="flex gap-2">
          <button className="px-3.5 py-[7px] rounded-lg border border-red-500/25 bg-red-500/8 text-red-500 text-xs font-semibold cursor-pointer">
            Cancel
          </button>
          <button className="px-3.5 py-[7px] rounded-lg border border-amber-500/25 bg-amber-500/8 text-amber-500 text-xs font-semibold cursor-pointer">
            Pause
          </button>
        </div>
      </div>

      <div className="grid grid-cols-[1fr_360px] gap-4">
        {/* Steps panel */}
        <div className="bg-surface border border-border-custom rounded-xl p-5">
          <div className="text-sm font-bold text-zinc-200 mb-3.5">Application Steps</div>
          <div className="flex flex-col gap-1">
            {steps.map(s => (
              <div
                key={s.step}
                className={`flex items-center gap-2.5 px-2.5 py-2 rounded-lg
                  ${s.status === "active"
                    ? "bg-accent-glow border border-green-500/20"
                    : "border border-transparent"
                  }`}
              >
                <span className={`w-[22px] h-[22px] rounded-md flex items-center justify-center text-[11px] font-bold
                  ${s.status === "done"
                    ? "bg-green-500 text-black"
                    : s.status === "active"
                      ? "bg-accent-glow text-green-500"
                      : "bg-border-custom text-zinc-600"
                  }`}>
                  {s.status === "done" ? "✓" : s.step}
                </span>
                <span className={`flex-1 text-[13px] ${s.status === "pending" ? "text-zinc-600" : "text-zinc-200"} ${s.status === "active" ? "font-semibold" : "font-normal"}`}>
                  {s.action}
                </span>
                <div className="flex items-center gap-1">
                  {s.qa && <span className="text-[9px] px-[5px] py-[2px] rounded-[3px] bg-violet-400/10 text-violet-400 font-semibold">Q&A</span>}
                  {s.ai && <span className="text-[9px] px-[5px] py-[2px] rounded-[3px] bg-accent-glow text-green-500 font-semibold">AI ✦</span>}
                  {s.status !== "pending" && s.time && <span className="text-[10px] text-zinc-600 tabular-nums">{s.time}</span>}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Right sidebar */}
        <div className="flex flex-col gap-3">
          {/* Current job */}
          <div className="bg-surface border border-border-custom rounded-xl p-4">
            <div className="text-xs font-bold text-zinc-200 mb-2">Current Job</div>
            <div className="text-[15px] font-bold text-zinc-200">{currentJob.title}</div>
            <div className="text-[13px] text-zinc-500">{currentJob.company}{currentJob.location ? ` · ${currentJob.location}` : ""}</div>
            {currentJob.salary && <div className="text-xs text-green-500 mt-1">{currentJob.salary}</div>}
          </div>

          {/* Progress */}
          <div className="bg-surface border border-border-custom rounded-xl p-4">
            <div className="text-xs font-bold text-zinc-200 mb-2">Progress</div>
            <div className="flex justify-between text-xs text-zinc-500 mb-1">
              <span>Step {completedSteps} of {steps.length}</span>
              <span className="text-green-500 font-semibold">{progress}%</span>
            </div>
            <div className="w-full h-1.5 bg-border-custom rounded-sm overflow-hidden">
              <div className="h-full bg-gradient-to-r from-green-500 to-emerald-500 rounded-sm transition-[width] duration-500 ease-out" style={{ width: `${progress}%` }} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
