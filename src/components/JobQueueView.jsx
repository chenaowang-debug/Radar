import { useState, useEffect } from "react";
import PlatformIcon from "./PlatformIcon";
import ScoreBar from "./ScoreBar";
import StatusBadge from "./StatusBadge";

const filters = [
  ["all", "All"],
  ["review", "Review"],
  ["queued", "Queued"],
  ["applying", "Active"],
  ["applied", "Applied"],
  ["skipped", "Skipped"],
  ["history", "Scan History"],
];

function formatScanTime(dateStr) {
  if (!dateStr) return "";
  const d = new Date(dateStr + "Z");
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return "Just now";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}h ago`;
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

export default function JobQueueView({ jobs = [], onUpdateStatus, onClearAll }) {
  const [filter, setFilter] = useState("all");
  const [selectedJob, setSelectedJob] = useState(null);
  const [descExpanded, setDescExpanded] = useState(false);
  const [skippedJobs, setSkippedJobs] = useState([]);
  const [scans, setScans] = useState([]);
  const [expandedScanId, setExpandedScanId] = useState(null);
  const [scanJobs, setScanJobs] = useState([]);

  // Load skipped jobs when switching to that tab
  useEffect(() => {
    if (filter === "skipped") {
      loadSkippedJobs();
    } else if (filter === "history") {
      loadScans();
    }
  }, [filter]);

  const loadSkippedJobs = async () => {
    if (!window.api?.getSkippedJobs) return;
    const data = await window.api.getSkippedJobs();
    setSkippedJobs(data);
  };

  const loadScans = async () => {
    if (!window.api?.getScans) return;
    const data = await window.api.getScans();
    setScans(data);
  };

  const loadScanJobs = async (scanId) => {
    if (!window.api?.getScanJobs) return;
    if (expandedScanId === scanId) {
      setExpandedScanId(null);
      setScanJobs([]);
      return;
    }
    const data = await window.api.getScanJobs(scanId);
    setScanJobs(data);
    setExpandedScanId(scanId);
    setSelectedJob(null);
  };

  // Reset description expanded state when selecting a different job
  const handleSelectJob = (job) => {
    setSelectedJob(job);
    setDescExpanded(false);
  };

  const filtered = filter === "skipped"
    ? skippedJobs
    : filter === "all"
      ? jobs
      : filter === "history"
        ? []
        : jobs.filter(j => j.status === filter);

  const DESC_PREVIEW_LENGTH = 300;

  const renderJobCard = (job) => (
    <div
      key={job.id}
      onClick={() => handleSelectJob(job)}
      className={`p-3 rounded-[10px] mb-1.5 cursor-pointer transition-all duration-150
        ${selectedJob?.id === job.id
          ? "border border-green-500/25 bg-accent-glow"
          : "border border-border-custom bg-surface"
        }`}
    >
      <div className="flex justify-between items-start mb-1.5">
        <div className="flex-1">
          <div className="text-sm font-semibold text-zinc-200 mb-[3px]">{job.title}</div>
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <span className="font-semibold">{job.company}</span>
            <span>·</span>
            <span>{job.location}</span>
            {job.salary && <>
              <span>·</span>
              <span className="text-green-500">{job.salary}</span>
            </>}
          </div>
        </div>
        <StatusBadge status={job.status} />
      </div>
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-2.5">
          <PlatformIcon platform={job.platform} />
          {job.profile && (
            <span className={`text-[10px] px-1.5 py-[2px] rounded ${job.profile === "Full Stack" ? "bg-blue-400/10 text-blue-400" : "bg-violet-400/10 text-violet-400"}`}>
              {job.profile}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5">
          {job.score != null && <ScoreBar score={job.score} />}
          {job.time && <span className="text-[10px] text-zinc-600">{job.time}</span>}
        </div>
      </div>
    </div>
  );

  return (
    <div className="p-7 flex gap-4 h-full">
      {/* Job list */}
      <div className="flex-1 flex flex-col">
        <div className="flex justify-between items-center mb-4">
          <h1 className="text-[22px] font-bold text-zinc-200 tracking-tight">Job Queue</h1>
          <div className="flex items-center gap-3">
            {filter !== "history" && <span className="text-xs text-zinc-500">{filtered.length} jobs</span>}
            {onClearAll && (
              <button
                onClick={onClearAll}
                className="px-2.5 py-[4px] rounded-md text-[10px] font-semibold cursor-pointer border border-red-500/30 bg-transparent text-red-400 hover:bg-red-500/10 transition-colors"
              >
                Clear All
              </button>
            )}
          </div>
        </div>

        <div className="flex gap-1 mb-4 flex-wrap">
          {filters.map(([val, label]) => (
            <button
              key={val}
              onClick={() => { setFilter(val); setSelectedJob(null); setExpandedScanId(null); setScanJobs([]); }}
              className={`px-3 py-[5px] rounded-md text-xs font-semibold cursor-pointer transition-all duration-150
                ${filter === val
                  ? "border border-green-500 bg-accent-glow text-green-500"
                  : "border border-border-custom bg-transparent text-zinc-500"
                }`}
            >
              {label}
              {val === "skipped" && skippedJobs.length > 0 && (
                <span className="ml-1 text-[10px] text-zinc-600">({skippedJobs.length})</span>
              )}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          {filter === "history" ? (
            scans.length === 0 ? (
              <div className="text-sm text-zinc-600 py-12 text-center">No scan history yet</div>
            ) : (
              scans.map(scan => (
                <div key={scan.id} className="mb-2">
                  <div
                    onClick={() => loadScanJobs(scan.id)}
                    className={`p-3 rounded-[10px] cursor-pointer transition-all duration-150
                      ${expandedScanId === scan.id
                        ? "border border-green-500/25 bg-accent-glow"
                        : "border border-border-custom bg-surface hover:border-zinc-600"
                      }`}
                  >
                    <div className="flex justify-between items-center mb-1">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-200">{scan.profileName}</span>
                        <span className={`text-[10px] px-1.5 py-[2px] rounded-full font-semibold ${
                          scan.status === "running"
                            ? "bg-blue-500/15 text-blue-400"
                            : "bg-zinc-500/10 text-zinc-500"
                        }`}>
                          {scan.status === "running" ? "Running" : "Completed"}
                        </span>
                      </div>
                      <span className="text-[11px] text-zinc-600">{formatScanTime(scan.startedAt)}</span>
                    </div>
                    <div className="flex items-center gap-3 text-[11px] text-zinc-500">
                      <span className="text-green-500 font-semibold">{scan.jobsFound} new</span>
                      {scan.duplicatesSkipped > 0 && (
                        <span>{scan.duplicatesSkipped} duplicates skipped</span>
                      )}
                    </div>
                  </div>
                  {expandedScanId === scan.id && (
                    <div className="ml-4 mt-1">
                      {scanJobs.length === 0 ? (
                        <div className="text-xs text-zinc-600 py-3 text-center">No jobs in this scan</div>
                      ) : (
                        scanJobs.filter(j => j.status !== "skipped").map(job => renderJobCard(job))
                      )}
                    </div>
                  )}
                </div>
              ))
            )
          ) : filtered.length === 0 ? (
            <div className="text-sm text-zinc-600 py-12 text-center">
              {filter === "skipped" ? "No cached/skipped jobs" : "No jobs in queue"}
            </div>
          ) : (
            filtered.map(job => renderJobCard(job))
          )}
        </div>
      </div>

      {/* Job detail panel */}
      {selectedJob && (
        <div className="w-[320px] bg-surface border border-border-custom rounded-xl p-5 flex flex-col">
          <div className="mb-4">
            <div className="text-base font-bold text-zinc-200 mb-1">{selectedJob.title}</div>
            <div className="text-[13px] text-zinc-500 mb-0.5">{selectedJob.company}</div>
            <div className="text-xs text-zinc-600">{selectedJob.location}{selectedJob.salary ? ` · ${selectedJob.salary}` : ""}</div>
          </div>
          {selectedJob.description && (
            <div className="mb-4 flex-1 overflow-y-auto">
              <div className="text-xs text-zinc-500 leading-relaxed whitespace-pre-wrap">
                {descExpanded || selectedJob.description.length <= DESC_PREVIEW_LENGTH
                  ? selectedJob.description
                  : selectedJob.description.slice(0, DESC_PREVIEW_LENGTH) + "..."}
              </div>
              {selectedJob.description.length > DESC_PREVIEW_LENGTH && (
                <button
                  onClick={() => setDescExpanded(!descExpanded)}
                  className="text-[11px] text-green-500 hover:text-green-400 mt-1.5 cursor-pointer bg-transparent border-none p-0 font-semibold"
                >
                  {descExpanded ? "Show less" : "Show more"}
                </button>
              )}
            </div>
          )}
          {selectedJob.score != null && (
            <div className="mb-4 p-2.5 bg-accent-glow rounded-lg">
              <div className="text-[11px] font-semibold text-green-500 mb-1">Match Analysis</div>
              <div className="text-[11px] text-zinc-500 leading-relaxed">
                Match score: {Math.round(selectedJob.score * 100)}%
                {selectedJob.scoreReason && (
                  <div className="mt-1">{selectedJob.scoreReason}</div>
                )}
              </div>
            </div>
          )}
          {selectedJob.url && (
            <a
              href={selectedJob.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-blue-400 hover:underline mb-4 block"
            >
              View on LinkedIn
            </a>
          )}
          {selectedJob.status !== "skipped" ? (
            <div className="flex gap-2">
              <button
                onClick={() => onUpdateStatus?.(selectedJob.id, "skipped")}
                className="flex-1 py-[9px] rounded-lg border border-border-custom bg-transparent text-zinc-500 text-xs font-semibold cursor-pointer hover:bg-zinc-800 transition-colors"
              >
                Skip
              </button>
              <button
                onClick={() => onUpdateStatus?.(selectedJob.id, "queued")}
                className="flex-1 py-[9px] rounded-lg border-none bg-green-500 text-black text-xs font-bold cursor-pointer hover:bg-green-400 transition-colors"
              >
                Apply Now
              </button>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                onClick={() => {
                  onUpdateStatus?.(selectedJob.id, "review");
                  setSelectedJob(null);
                  loadSkippedJobs();
                }}
                className="flex-1 py-[9px] rounded-lg border-none bg-green-500 text-black text-xs font-bold cursor-pointer hover:bg-green-400 transition-colors"
              >
                Move to Review
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
