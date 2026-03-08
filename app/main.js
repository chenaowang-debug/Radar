const { app, BrowserWindow, ipcMain, dialog, shell, safeStorage } = require('electron');
const path = require('path');
const db = require('./db');
const linkedin = require('./linkedin');
const scanner = require('./scanner');

const createWindow = () => {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadURL('http://localhost:5173');
};

// --- IPC Handlers ---

function registerIpcHandlers() {
  ipcMain.handle('db:getProfiles', () => db.getProfiles());
  ipcMain.handle('db:createProfile', (_event, data) => {
    console.log('[Profile] Creating:', JSON.stringify({ keywords: data.keywords, name: data.name }));
    return db.createProfile(data);
  });
  ipcMain.handle('db:updateProfile', (_event, id, data) => {
    console.log('[Profile] Updating id:', id, 'keywords:', JSON.stringify(data.keywords));
    return db.updateProfile(id, data);
  });
  ipcMain.handle('db:deleteProfile', (_event, id) => db.deleteProfile(id));
  ipcMain.handle('db:saveResume', (_event, filePath) => db.saveResume(filePath));

  ipcMain.handle('dialog:pickResume', async () => {
    const result = await dialog.showOpenDialog({
      title: 'Select Resume',
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
      properties: ['openFile'],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return db.saveResume(result.filePaths[0]);
  });

  ipcMain.handle('shell:openFile', (_event, filePath) => {
    return shell.openPath(filePath);
  });

  // --- Settings ---
  const SENSITIVE_KEYS = ['linkedin_password', 'ai_claude_key', 'ai_openai_key', 'ai_gemini_key'];

  ipcMain.handle('settings:getAll', () => getDecryptedSettings());

  ipcMain.handle('settings:set', (_event, key, value) => {
    if (SENSITIVE_KEYS.includes(key) && value) {
      const encrypted = safeStorage.encryptString(value);
      db.setSetting(key, encrypted.toString('base64'));
    } else {
      db.setSetting(key, value);
    }
  });

  ipcMain.handle('settings:delete', (_event, key) => {
    db.deleteSetting(key);
  });

  // --- AI Key Test ---
  ipcMain.handle('ai:testKey', async (_event, provider, apiKey) => {
    try {
      if (provider === 'claude') {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            model: 'claude-sonnet-4-20250514',
            max_tokens: 1,
            messages: [{ role: 'user', content: 'hi' }],
          }),
        });
        if (res.ok) return { success: true, message: 'Claude API key is valid.' };
        const err = await res.json().catch(() => ({}));
        if (res.status === 401) return { success: false, message: 'Invalid API key.' };
        return { success: false, message: err.error?.message || `API error (${res.status})` };
      }

      if (provider === 'openai') {
        const res = await fetch('https://api.openai.com/v1/models', {
          headers: { 'Authorization': `Bearer ${apiKey}` },
        });
        if (res.ok) return { success: true, message: 'OpenAI API key is valid.' };
        if (res.status === 401) return { success: false, message: 'Invalid API key.' };
        return { success: false, message: `API error (${res.status})` };
      }

      if (provider === 'gemini') {
        const res = await fetch(`https://generativelanguage.googleapis.com/v1/models?key=${apiKey}`);
        if (res.ok) return { success: true, message: 'Gemini API key is valid.' };
        if (res.status === 400 || res.status === 403) return { success: false, message: 'Invalid API key.' };
        return { success: false, message: `API error (${res.status})` };
      }

      return { success: false, message: 'Unknown provider.' };
    } catch (err) {
      return { success: false, message: `Connection failed: ${err.message}` };
    }
  });

  // --- Jobs ---
  ipcMain.handle('jobs:getAll', (_event, filters) => db.getJobs(filters));
  ipcMain.handle('jobs:get', (_event, id) => db.getJob(id));
  ipcMain.handle('jobs:updateStatus', (_event, id, status) => db.updateJobStatus(id, status));
  ipcMain.handle('jobs:getCounts', () => db.getJobCounts());
  ipcMain.handle('jobs:getTodayStats', () => db.getTodayStats());
  ipcMain.handle('jobs:getSkipped', () => db.getSkippedJobs());
  ipcMain.handle('jobs:clearAll', () => db.clearAllJobs());

  // --- Scans ---
  ipcMain.handle('scans:getAll', () => db.getScans());
  ipcMain.handle('scans:getJobs', (_event, scanId) => db.getJobsByScanId(scanId));

  // --- Shared helpers ---

  function getDecryptedSettings() {
    const rawSettings = db.getSettings();
    const settings = {};
    for (const [key, value] of Object.entries(rawSettings)) {
      if (SENSITIVE_KEYS.includes(key) && value) {
        try {
          const buf = Buffer.from(value, 'base64');
          settings[key] = safeStorage.decryptString(buf);
        } catch {
          settings[key] = '';
        }
      } else {
        settings[key] = value;
      }
    }
    return settings;
  }

  function getScannableProfiles() {
    const allProfiles = db.getProfiles();
    return allProfiles.filter(p => p.active && p.name.trim().length > 0);
  }

  // --- Scanner ---
  let activeScan = false;
  let autoScanTimer = null;
  let autoScanIntervalMs = 0;
  let scannerPaused = false;
  let scannerStopped = false;

  ipcMain.handle('scanner:isRunning', () => activeScan);

  ipcMain.handle('scanner:stop', async () => {
    scannerStopped = true;
    if (activeScan) scanner.requestAbort();
    stopAutoScanTimer();
    scannerPaused = false;
    // Close the persistent browser on full stop
    await scanner.closeBrowser();
    return { success: true };
  });

  ipcMain.handle('scanner:pause', () => {
    scannerPaused = true;
    console.log('[Scanner] Paused');
    // Stop current scan if running
    if (activeScan) scanner.requestAbort();
    // Stop auto-scan timer
    stopAutoScanTimer();
    return { success: true, paused: true };
  });

  ipcMain.handle('scanner:resume', () => {
    scannerPaused = false;
    scannerStopped = false;
    console.log('[Scanner] Resumed');
    // Restart auto-scan timer
    startAutoScanTimer();
    return { success: true, paused: false };
  });

  ipcMain.handle('scanner:start', async (event) => {
    if (activeScan) return { success: false, message: 'Scan already in progress.' };
    scannerStopped = false;

    activeScan = true;
    const win = BrowserWindow.fromWebContents(event.sender);
    const sendProgress = (data) => {
      if (win && !win.isDestroyed()) {
        win.webContents.send('scanner:progress', data);
      }
    };

    try {
      const settings = getDecryptedSettings();
      const profiles = getScannableProfiles();

      if (profiles.length === 0) {
        sendProgress({ type: 'error', message: 'No active profiles with keywords found. Add keywords to a profile first.' });
        sendProgress({ type: 'done' });
        activeScan = false;
        return { success: false, message: 'No scannable profiles.' };
      }

      for (const profile of profiles) {
        const scanId = db.createScan(profile.id, profile.name);
        sendProgress({ type: 'profile', message: `Scanning for profile: ${profile.name}`, profileId: profile.id });
        const result = await scanner.scanForProfile(profile, settings, sendProgress, scanId);
        if (result?.authError) {
          db.completeScan(scanId, 0, 0);
          scannerStopped = true;
          stopAutoScanTimer();
          break;
        }
        db.completeScan(scanId, result?.jobsFound || 0, result?.duplicatesSkipped || 0);
        sendProgress({ type: 'scan_complete', scan: { id: scanId, profileName: profile.name, jobsFound: result?.jobsFound || 0, duplicatesSkipped: result?.duplicatesSkipped || 0 } });
      }

      sendProgress({ type: 'done' });
      return { success: true };
    } catch (err) {
      sendProgress({ type: 'error', message: `Scan failed: ${err.message}` });
      return { success: false, message: err.message };
    } finally {
      activeScan = false;
      // Start auto-scan timer from settings so next scan fires after the configured interval
      // But not if scanner was explicitly stopped or paused
      if (!scannerPaused && !scannerStopped) startAutoScanTimer();
    }
  });

  function startAutoScanTimer() {
    stopAutoScanTimer();
    const settings = getDecryptedSettings();
    const intervalMinutes = Number(settings.scan_interval || '0');
    if (intervalMinutes <= 0) {
      console.log('[AutoScan] Disabled (interval: off)');
      autoScanIntervalMs = 0;
      return;
    }
    autoScanIntervalMs = intervalMinutes * 60 * 1000;
    console.log(`[AutoScan] Starting timer: every ${intervalMinutes} minutes (${autoScanIntervalMs}ms)`);
    scheduleNextAutoScan();
  }

  function scheduleNextAutoScan() {
    stopAutoScanTimer();
    if (autoScanIntervalMs <= 0 || scannerPaused) return;
    console.log(`[AutoScan] Next scan in ${autoScanIntervalMs / 1000}s`);
    autoScanTimer = setTimeout(async () => {
      await runAutoScan();
      // Schedule the next one after this scan completes
      scheduleNextAutoScan();
    }, autoScanIntervalMs);
  }

  function stopAutoScanTimer() {
    if (autoScanTimer) {
      clearTimeout(autoScanTimer);
      autoScanTimer = null;
    }
  }

  function isWithinScanTimeWindow() {
    const settings = getDecryptedSettings();
    if (settings.scan_time_enabled !== 'true') return true; // no window set, always allow
    const start = settings.scan_time_start || '08:00';
    const end = settings.scan_time_end || '16:00';
    const now = new Date();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const [startH, startM] = start.split(':').map(Number);
    const [endH, endM] = end.split(':').map(Number);
    const startMinutes = startH * 60 + startM;
    const endMinutes = endH * 60 + endM;
    if (startMinutes <= endMinutes) {
      return currentMinutes >= startMinutes && currentMinutes < endMinutes;
    }
    // Overnight window (e.g. 22:00 to 06:00)
    return currentMinutes >= startMinutes || currentMinutes < endMinutes;
  }

  async function runAutoScan() {
    if (scannerPaused) {
      console.log('[AutoScan] Skipping — scanner is paused');
      return;
    }
    if (activeScan) {
      console.log('[AutoScan] Skipping — scan already in progress');
      return;
    }
    if (!isWithinScanTimeWindow()) {
      console.log('[AutoScan] Skipping — outside scan time window');
      return;
    }
    console.log('[AutoScan] Running scheduled scan...');
    const allWindows = BrowserWindow.getAllWindows();
    const win = allWindows[0];
    if (!win || win.isDestroyed()) return;

    activeScan = true;
    const sendProgress = (data) => {
      if (win && !win.isDestroyed()) {
        win.webContents.send('scanner:progress', data);
      }
    };

    try {
      const settings = getDecryptedSettings();
      const profiles = getScannableProfiles();
      if (profiles.length === 0) {
        console.log('[AutoScan] No scannable profiles — disabling auto-scan');
        stopAutoScanTimer();
        sendProgress({ type: 'done' });
        return;
      }
      sendProgress({ type: 'status', message: 'Auto-scan starting...' });
      for (const profile of profiles) {
        const scanId = db.createScan(profile.id, profile.name);
        sendProgress({ type: 'profile', message: `Auto-scan: ${profile.name}`, profileId: profile.id });
        const result = await scanner.scanForProfile(profile, settings, sendProgress, scanId);
        db.completeScan(scanId, result?.jobsFound || 0, result?.duplicatesSkipped || 0);
        sendProgress({ type: 'scan_complete', scan: { id: scanId, profileName: profile.name, jobsFound: result?.jobsFound || 0, duplicatesSkipped: result?.duplicatesSkipped || 0 } });
      }
      sendProgress({ type: 'done' });
    } catch (err) {
      console.error('[AutoScan] Error:', err);
      sendProgress({ type: 'error', message: `Auto-scan failed: ${err.message}` });
      sendProgress({ type: 'done' });
    } finally {
      activeScan = false;
    }
  }

  ipcMain.handle('scanner:getAutoScanStatus', () => {
    const settings = getDecryptedSettings();
    const interval = Number(settings.scan_interval || '0');
    return { enabled: interval > 0 && !scannerStopped, intervalMinutes: interval, timerRunning: autoScanTimer !== null, paused: scannerPaused };
  });

  ipcMain.handle('scanner:restartAutoScan', () => {
    startAutoScanTimer();
    const settings = getDecryptedSettings();
    const interval = Number(settings.scan_interval || '0');
    return { enabled: interval > 0, intervalMinutes: interval };
  });

  // Don't auto-start scanning on launch — user must click "Scan Now" first
  scannerStopped = true;

  // --- LinkedIn ---
  ipcMain.handle('linkedin:verify', async (_event, email, password) => {
    return linkedin.verifyCredentials(email, password);
  });

  ipcMain.handle('linkedin:checkSession', async () => {
    return linkedin.checkSession();
  });
}

app.whenReady().then(() => {
  db.init();
  db.purgeOldSkippedJobs();
  registerIpcHandlers();
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', async () => {
  await scanner.closeBrowser();
});
