import { useState, useEffect, useCallback } from "react";
import Sidebar from "./components/Sidebar";
import DashboardView from "./components/DashboardView";
import JobQueueView from "./components/JobQueueView";
import ProfilesView from "./components/ProfilesView";
import QABrainView from "./components/QABrainView";
import LiveMonitorView from "./components/LiveMonitorView";
import SettingsView from "./components/SettingsView";

export default function RadarApp() {
  const [activePage, setActivePage] = useState("dashboard");
  const [jobs, setJobs] = useState([]);
  const [profiles, setProfiles] = useState([]);
  const [scanning, setScanning] = useState(false);
  const [scanMessage, setScanMessage] = useState("");
  const [todayStats, setTodayStats] = useState({ scanned: 0, applied: 0 });
  const [jobCounts, setJobCounts] = useState({});
  const [autoScan, setAutoScan] = useState({ enabled: false, intervalMinutes: 0, lastScanTime: null });
  const [scanPaused, setScanPaused] = useState(false);

  const loadJobs = useCallback(async () => {
    if (!window.api) return;
    const data = await window.api.getJobs();
    setJobs(data);
  }, []);

  const loadProfiles = useCallback(async () => {
    if (!window.api) return;
    const data = await window.api.getProfiles();
    setProfiles(data);
  }, []);

  const loadTodayStats = useCallback(async () => {
    if (!window.api) return;
    const stats = await window.api.getTodayStats();
    setTodayStats(stats);
  }, []);

  const loadJobCounts = useCallback(async () => {
    if (!window.api) return;
    const counts = await window.api.getJobCounts();
    setJobCounts(counts);
  }, []);

  const loadAutoScanStatus = useCallback(async () => {
    if (!window.api?.getAutoScanStatus) return;
    const status = await window.api.getAutoScanStatus();
    setAutoScan(prev => ({ ...prev, enabled: status.enabled, intervalMinutes: status.intervalMinutes }));
    setScanPaused(status.paused || false);
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadJobs(), loadProfiles(), loadTodayStats(), loadJobCounts(), loadAutoScanStatus()]);
  }, [loadJobs, loadProfiles, loadTodayStats, loadJobCounts, loadAutoScanStatus]);

  useEffect(() => { refreshAll(); }, [refreshAll]);

  // Listen for scan progress events
  useEffect(() => {
    if (!window.api?.onScanProgress) return;
    const unsubscribe = window.api.onScanProgress((data) => {
      if (data.type === 'job') {
        setJobs(prev => [data.job, ...prev]);
        loadJobCounts();
        loadTodayStats();
      } else if (data.type === 'done') {
        setScanning(false);
        setScanMessage("");
        setAutoScan(prev => ({ ...prev, lastScanTime: Date.now() }));
        refreshAll();
      } else if (data.type === 'error') {
        setScanMessage(data.message);
      } else if (data.type === 'scan_complete') {
        // Scan history updated — no action needed, will refresh on tab switch
      } else if (data.type === 'status' || data.type === 'scoring' || data.type === 'profile') {
        setScanning(true); // also handles auto-scan triggering UI update
        setScanMessage(data.message);
      }
    });
    return unsubscribe;
  }, [refreshAll, loadJobCounts, loadTodayStats]);

  const handleScanNow = async () => {
    if (!window.api || scanning) return;
    setScanning(true);
    setScanMessage("Starting scan...");
    setAutoScan(prev => ({ ...prev, lastScanTime: Date.now() }));
    const result = await window.api.startScan();
    if (result && !result.success) {
      setScanning(false);
    }
  };

  const handleStopScan = async () => {
    if (!window.api) return;
    await window.api.stopScan();
    setScanning(false);
    setScanMessage("");
    setScanPaused(false);
    await loadAutoScanStatus();
  };

  const handleTogglePause = async () => {
    if (!window.api) return;
    if (scanPaused) {
      await window.api.resumeScanner();
      setScanPaused(false);
      // Sync countdown: backend starts a fresh full-interval timer from now
      setAutoScan(prev => ({ ...prev, lastScanTime: Date.now() }));
    } else {
      await window.api.pauseScanner();
      setScanPaused(true);
    }
    await loadAutoScanStatus();
  };

  const handleUpdateJobStatus = async (id, status) => {
    if (!window.api) return;
    await window.api.updateJobStatus(id, status);
    await loadJobs();
    await loadJobCounts();
    await loadTodayStats();
  };

  const handleClearAllJobs = async () => {
    if (!window.api) return;
    await window.api.clearAllJobs();
    await refreshAll();
  };

  const reviewCount = jobCounts.review || 0;

  const views = {
    dashboard: (
      <DashboardView
        jobs={jobs}
        profiles={profiles}
        scanning={scanning}
        scanMessage={scanMessage}
        onScanNow={handleScanNow}
        onStopScan={handleStopScan}
        onTogglePause={handleTogglePause}
        scanPaused={scanPaused}
        autoScan={autoScan}
        stats={{
          jobsFound: jobCounts.total || 0,
          applicationsSent: jobCounts.applied || 0,
        }}
      />
    ),
    jobs: (
      <JobQueueView
        jobs={jobs}
        onUpdateStatus={handleUpdateJobStatus}
        onClearAll={handleClearAllJobs}
      />
    ),
    profiles: <ProfilesView onProfilesChanged={loadProfiles} />,
    qa: <QABrainView />,
    monitor: <LiveMonitorView />,
    settings: <SettingsView onSettingsChanged={loadAutoScanStatus} />,
  };

  return (
    <div className="flex h-screen bg-app-bg font-[SF_Pro_Display,-apple-system,BlinkMacSystemFont,sans-serif] text-zinc-200">
      <Sidebar
        active={activePage}
        onNav={setActivePage}
        jobsPending={reviewCount}
        activity={{ scanned: todayStats.scanned, applied: todayStats.applied, learned: 0 }}
      />
      <div className="flex-1 overflow-y-auto">
        {views[activePage]}
      </div>
    </div>
  );
}
