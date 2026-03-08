import { useState, useEffect, useRef } from "react";
import StatusBadge from "./StatusBadge";

function formatCountdown(seconds) {
  if (seconds <= 0) return "now";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

const INTERVAL_LABELS = {
  "15": "15 min",
  "30": "30 min",
  "60": "1 hr",
  "360": "6 hrs",
  "720": "12 hrs",
  "1440": "24 hrs",
};

export default function DashboardView({ jobs = [], profiles = [], stats = {}, scanning = false, scanMessage = "", onScanNow, onStopScan, onTogglePause, scanPaused = false, autoScan = {} }) {
  const { enabled = false, intervalMinutes = 0, lastScanTime = null } = autoScan;

  // Countdown timer
  const [secondsLeft, setSecondsLeft] = useState(null);
  const timerRef = useRef(null);
  const baseTimeRef = useRef(null);

  useEffect(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    if (!enabled || intervalMinutes <= 0 || scanning || scanPaused) {
      setSecondsLeft(null);
      baseTimeRef.current = null;
      return;
    }

    // Capture base time once so countdown actually decreases
    baseTimeRef.current = lastScanTime || Date.now();

    const calcRemaining = () => {
      const nextScan = baseTimeRef.current + intervalMinutes * 60 * 1000;
      return Math.max(0, Math.round((nextScan - Date.now()) / 1000));
    };

    setSecondsLeft(calcRemaining());
    timerRef.current = setInterval(() => {
      setSecondsLeft(calcRemaining());
    }, 1000);

    return () => clearInterval(timerRef.current);
  }, [enabled, intervalMinutes, lastScanTime, scanning, scanPaused]);

  const {
    jobsFound = 0,
    applicationsSent = 0,
    qaLearned = 0,
    responseRate = 0,
  } = stats;

  const appliedJobs = jobs.filter(j => j.status === "applied");
  const hasScannableProfiles = profiles.some(p => p.active && p.name.trim().length > 0);

  const cards = [
    { label: "Jobs Found", value: jobsFound, color: "text-blue-400" },
    { label: "Applications Sent", value: applicationsSent, color: "text-green-500" },
    { label: "Q&A Pairs Learned", value: qaLearned, color: "text-violet-400" },
    { label: "Response Rate", value: `${responseRate}%`, color: "text-amber-500" },
  ];

  return (
    <div className="p-7">
      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-[22px] font-bold text-zinc-200 tracking-tight">Dashboard</h1>
          <p className="text-[13px] text-zinc-500 mt-1">
            {scanning ? scanMessage || "Scanning..." : scanPaused ? "Scanner paused" : "Scanner idle"}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {/* Auto-scan indicator */}
          {enabled && !scanning && !scanPaused && (
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-blue-500/10 border border-blue-500/20">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse" />
              <span className="text-[11px] font-semibold text-blue-400">
                Auto-scan: {INTERVAL_LABELS[String(intervalMinutes)] || `${intervalMinutes}m`}
              </span>
              {secondsLeft !== null && (
                <span className="text-[11px] text-blue-400/60 font-mono">
                  {formatCountdown(secondsLeft)}
                </span>
              )}
            </div>
          )}
          {scanning || (enabled && !scanPaused) ? (
            <>
              <button
                onClick={onTogglePause}
                className="px-3.5 py-[7px] rounded-lg border border-amber-500/30 bg-transparent text-amber-400 text-xs font-bold cursor-pointer hover:bg-amber-500/10 transition-colors"
              >
                {scanning ? (
                  <span className="flex items-center gap-2">
                    <span className="w-3 h-3 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                    Pause
                  </span>
                ) : "Pause"}
              </button>
              <button
                onClick={onStopScan}
                className="px-3.5 py-[7px] rounded-lg border border-red-500/30 bg-transparent text-red-400 text-xs font-bold cursor-pointer hover:bg-red-500/10 transition-colors"
              >
                Stop
              </button>
            </>
          ) : scanPaused ? (
            <button
              onClick={onTogglePause}
              className="px-3.5 py-[7px] rounded-lg border border-amber-500/30 bg-transparent text-amber-400 text-xs font-bold cursor-pointer hover:bg-amber-500/10 transition-colors"
            >
              Resume Scan
            </button>
          ) : (
            <button
              onClick={onScanNow}
              disabled={!hasScannableProfiles}
              className={`px-3.5 py-[7px] rounded-lg border-none text-xs font-bold transition-colors ${
                hasScannableProfiles
                  ? "bg-green-500 text-black cursor-pointer hover:bg-green-400"
                  : "bg-zinc-700 text-zinc-500 cursor-not-allowed"
              }`}
            >
              Scan Now
            </button>
          )}
        </div>
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-4 gap-3 mb-6">
        {cards.map((s, i) => (
          <div key={i} className="bg-surface border border-border-custom rounded-xl p-4">
            <div className="text-[11px] text-zinc-500 font-semibold tracking-wide uppercase mb-2">{s.label}</div>
            <div className={`text-[28px] font-extrabold tracking-tight tabular-nums ${s.color}`}>{s.value}</div>
          </div>
        ))}
      </div>

      {/* Two-column layout */}
      <div className="grid grid-cols-2 gap-4">
        {/* Recent Applications */}
        <div className="bg-surface border border-border-custom rounded-xl p-4">
          <div className="text-sm font-bold text-zinc-200 mb-3">Recent Applications</div>
          {appliedJobs.length === 0 ? (
            <div className="text-xs text-zinc-600 py-4 text-center">No applications yet</div>
          ) : (
            appliedJobs.map(job => (
              <div key={job.id} className="flex justify-between items-center py-2 border-b border-border-custom">
                <div>
                  <div className="text-[13px] font-semibold text-zinc-200">{job.title}</div>
                  <div className="text-[11px] text-zinc-500">{job.company}</div>
                </div>
                <StatusBadge status="applied" />
              </div>
            ))
          )}
        </div>

        {/* Profiles */}
        <div className="bg-surface border border-border-custom rounded-xl p-4">
          <div className="flex justify-between items-center mb-3">
            <div className="text-sm font-bold text-zinc-200">Profiles</div>
          </div>
          {profiles.length === 0 ? (
            <div className="text-xs text-zinc-600 py-4 text-center">No profiles configured</div>
          ) : (
            profiles.map(p => (
              <div key={p.id} className="py-2.5 border-b border-border-custom">
                <div className="flex justify-between items-center mb-1.5">
                  <span className="text-[13px] font-semibold text-zinc-200">{p.name}</span>
                  <span className={`text-[10px] font-semibold px-2 py-[2px] rounded-full ${p.active ? "text-green-500 bg-accent-glow" : "text-zinc-500 bg-zinc-500/10"}`}>
                    {p.active ? "Active" : "Inactive"}
                  </span>
                </div>
                <div className="flex gap-3 text-[11px] text-zinc-500">
                  <span>{p.jobsFound} found</span>
                  <span>{p.applied} applied</span>
                </div>
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {p.keywords.slice(0, 4).map((k, i) => (
                    <span key={i} className="text-[10px] px-1.5 py-[2px] rounded bg-border-custom text-zinc-500">{k}</span>
                  ))}
                  {p.keywords.length > 4 && <span className="text-[10px] text-zinc-600">+{p.keywords.length - 4}</span>}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
