const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  // Profiles
  getProfiles: () => ipcRenderer.invoke('db:getProfiles'),
  createProfile: (data) => ipcRenderer.invoke('db:createProfile', data),
  updateProfile: (id, data) => ipcRenderer.invoke('db:updateProfile', id, data),
  deleteProfile: (id) => ipcRenderer.invoke('db:deleteProfile', id),

  // Resume file
  saveResume: (filePath) => ipcRenderer.invoke('db:saveResume', filePath),
  pickResume: () => ipcRenderer.invoke('dialog:pickResume'),
  openFile: (filePath) => ipcRenderer.invoke('shell:openFile', filePath),

  // Settings
  getSettings: () => ipcRenderer.invoke('settings:getAll'),
  setSetting: (key, value) => ipcRenderer.invoke('settings:set', key, value),
  deleteSetting: (key) => ipcRenderer.invoke('settings:delete', key),

  // AI
  testAiKey: (provider, apiKey) => ipcRenderer.invoke('ai:testKey', provider, apiKey),

  // Jobs
  getJobs: (filters) => ipcRenderer.invoke('jobs:getAll', filters),
  getJob: (id) => ipcRenderer.invoke('jobs:get', id),
  updateJobStatus: (id, status) => ipcRenderer.invoke('jobs:updateStatus', id, status),
  getJobCounts: () => ipcRenderer.invoke('jobs:getCounts'),
  getTodayStats: () => ipcRenderer.invoke('jobs:getTodayStats'),
  getSkippedJobs: () => ipcRenderer.invoke('jobs:getSkipped'),
  clearAllJobs: () => ipcRenderer.invoke('jobs:clearAll'),

  // Scans
  getScans: () => ipcRenderer.invoke('scans:getAll'),
  getScanJobs: (scanId) => ipcRenderer.invoke('scans:getJobs', scanId),

  // Scanner
  startScan: () => ipcRenderer.invoke('scanner:start'),
  stopScan: () => ipcRenderer.invoke('scanner:stop'),
  pauseScanner: () => ipcRenderer.invoke('scanner:pause'),
  resumeScanner: () => ipcRenderer.invoke('scanner:resume'),
  isScanRunning: () => ipcRenderer.invoke('scanner:isRunning'),
  getAutoScanStatus: () => ipcRenderer.invoke('scanner:getAutoScanStatus'),
  restartAutoScan: () => ipcRenderer.invoke('scanner:restartAutoScan'),
  onScanProgress: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('scanner:progress', handler);
    return () => ipcRenderer.removeListener('scanner:progress', handler);
  },

  // LinkedIn
  verifyLinkedin: (email, password) => ipcRenderer.invoke('linkedin:verify', email, password),
  checkLinkedinSession: () => ipcRenderer.invoke('linkedin:checkSession'),
});
