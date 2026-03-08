const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

let db;

function getDataDir() {
  const dir = path.join(require('os').homedir(), '.radar');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getResumesDir() {
  const dir = path.join(getDataDir(), 'resumes');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function init() {
  const dbPath = path.join(getDataDir(), 'radar.db');
  db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  ensureTables();
  return db;
}

function ensureTables() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS profiles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      resume_path TEXT,
      keywords TEXT DEFAULT '[]',
      location TEXT,
      location_radius INTEGER,
      job_types TEXT DEFAULT '[]',
      salary_type TEXT DEFAULT 'annual',
      salary_min INTEGER,
      salary_max INTEGER,
      hourly_min INTEGER,
      remote_ok INTEGER DEFAULT 0,
      active INTEGER DEFAULT 1,
      auto_apply INTEGER DEFAULT 0,
      platforms TEXT DEFAULT '[]',
      jobs_found INTEGER DEFAULT 0,
      applied INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT
    );

    CREATE TABLE IF NOT EXISTS jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id INTEGER NOT NULL,
      scan_id INTEGER,
      platform TEXT DEFAULT 'linkedin',
      linkedin_job_id TEXT,
      title TEXT NOT NULL,
      company TEXT,
      location TEXT,
      salary TEXT,
      description TEXT,
      url TEXT,
      score REAL,
      score_reason TEXT,
      status TEXT DEFAULT 'review',
      scanned_at TEXT DEFAULT (datetime('now')),
      updated_at TEXT DEFAULT (datetime('now')),
      UNIQUE(platform, linkedin_job_id)
    );

    CREATE TABLE IF NOT EXISTS scans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      profile_id INTEGER,
      profile_name TEXT,
      started_at TEXT DEFAULT (datetime('now')),
      completed_at TEXT,
      jobs_found INTEGER DEFAULT 0,
      duplicates_skipped INTEGER DEFAULT 0,
      status TEXT DEFAULT 'running'
    );
  `);

  // Migration: add scan_id column if missing
  const jobCols = db.prepare("PRAGMA table_info(jobs)").all();
  if (!jobCols.find(c => c.name === 'scan_id')) {
    db.exec("ALTER TABLE jobs ADD COLUMN scan_id INTEGER");
  }
}

// --- Settings CRUD ---

function getSettings() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const result = {};
  for (const row of rows) {
    result[row.key] = row.value;
  }
  return result;
}

function getSetting(key) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : null;
}

function setSetting(key, value) {
  db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value);
}

function deleteSetting(key) {
  db.prepare('DELETE FROM settings WHERE key = ?').run(key);
}

// --- Profiles CRUD ---

function getProfiles() {
  const rows = db.prepare('SELECT * FROM profiles ORDER BY created_at DESC').all();
  return rows.map(deserializeProfile);
}

function getProfile(id) {
  const row = db.prepare('SELECT * FROM profiles WHERE id = ?').get(id);
  return row ? deserializeProfile(row) : null;
}

function createProfile(data) {
  const stmt = db.prepare(`
    INSERT INTO profiles (name, resume_path, keywords, location, location_radius, job_types, salary_type, salary_min, salary_max, hourly_min, remote_ok, active, auto_apply, platforms)
    VALUES (@name, @resumePath, @keywords, @location, @locationRadius, @jobTypes, @salaryType, @salaryMin, @salaryMax, @hourlyMin, @remoteOk, @active, @autoApply, @platforms)
  `);
  const result = stmt.run({
    name: data.name,
    resumePath: data.resumePath || null,
    keywords: JSON.stringify(data.keywords || []),
    location: data.location || null,
    locationRadius: data.locationRadius || null,
    jobTypes: JSON.stringify(data.jobTypes || []),
    salaryType: data.salaryType || 'annual',
    salaryMin: data.salaryMin || null,
    salaryMax: data.salaryMax || null,
    hourlyMin: data.hourlyMin || null,
    remoteOk: data.remoteOk ? 1 : 0,
    active: data.active !== false ? 1 : 0,
    autoApply: data.autoApply ? 1 : 0,
    platforms: JSON.stringify(data.platforms || []),
  });
  return getProfile(result.lastInsertRowid);
}

function updateProfile(id, data) {
  const fields = [];
  const params = { id };

  if (data.name !== undefined) { fields.push('name = @name'); params.name = data.name; }
  if (data.resumePath !== undefined) { fields.push('resume_path = @resumePath'); params.resumePath = data.resumePath; }
  if (data.keywords !== undefined) { fields.push('keywords = @keywords'); params.keywords = JSON.stringify(data.keywords); }
  if (data.location !== undefined) { fields.push('location = @location'); params.location = data.location; }
  if (data.locationRadius !== undefined) { fields.push('location_radius = @locationRadius'); params.locationRadius = data.locationRadius; }
  if (data.jobTypes !== undefined) { fields.push('job_types = @jobTypes'); params.jobTypes = JSON.stringify(data.jobTypes); }
  if (data.salaryType !== undefined) { fields.push('salary_type = @salaryType'); params.salaryType = data.salaryType; }
  if (data.salaryMin !== undefined) { fields.push('salary_min = @salaryMin'); params.salaryMin = data.salaryMin; }
  if (data.salaryMax !== undefined) { fields.push('salary_max = @salaryMax'); params.salaryMax = data.salaryMax; }
  if (data.hourlyMin !== undefined) { fields.push('hourly_min = @hourlyMin'); params.hourlyMin = data.hourlyMin; }
  if (data.remoteOk !== undefined) { fields.push('remote_ok = @remoteOk'); params.remoteOk = data.remoteOk ? 1 : 0; }
  if (data.active !== undefined) { fields.push('active = @active'); params.active = data.active ? 1 : 0; }
  if (data.autoApply !== undefined) { fields.push('auto_apply = @autoApply'); params.autoApply = data.autoApply ? 1 : 0; }
  if (data.platforms !== undefined) { fields.push('platforms = @platforms'); params.platforms = JSON.stringify(data.platforms); }

  if (fields.length === 0) return getProfile(id);

  db.prepare(`UPDATE profiles SET ${fields.join(', ')} WHERE id = @id`).run(params);
  return getProfile(id);
}

function deleteProfile(id) {
  db.prepare('DELETE FROM profiles WHERE id = ?').run(id);
}

function saveResume(sourcePath) {
  const filename = `${Date.now()}_${path.basename(sourcePath)}`;
  const destPath = path.join(getResumesDir(), filename);
  fs.copyFileSync(sourcePath, destPath);
  return destPath;
}

// --- Jobs CRUD ---

function getJobs(filters = {}) {
  let sql = 'SELECT * FROM jobs';
  const conditions = [];
  const params = {};

  if (filters.profileId) {
    conditions.push('profile_id = @profileId');
    params.profileId = filters.profileId;
  }
  if (filters.status) {
    conditions.push('status = @status');
    params.status = filters.status;
  }
  if (filters.platform) {
    conditions.push('platform = @platform');
    params.platform = filters.platform;
  }

  // Hide skipped jobs unless explicitly requested
  if (!filters.status) {
    conditions.push("status != 'skipped'");
  }

  if (conditions.length > 0) {
    sql += ' WHERE ' + conditions.join(' AND ');
  }
  sql += ' ORDER BY scanned_at DESC';

  return db.prepare(sql).all(params).map(deserializeJob);
}

function getJob(id) {
  const row = db.prepare('SELECT * FROM jobs WHERE id = ?').get(id);
  return row ? deserializeJob(row) : null;
}

function getJobByLinkedinId(linkedinJobId) {
  const row = db.prepare('SELECT * FROM jobs WHERE platform = ? AND linkedin_job_id = ?').get('linkedin', linkedinJobId);
  return row ? deserializeJob(row) : null;
}

function insertJob(data) {
  const stmt = db.prepare(`
    INSERT OR IGNORE INTO jobs (profile_id, scan_id, platform, linkedin_job_id, title, company, location, salary, description, url, score, score_reason, status)
    VALUES (@profileId, @scanId, @platform, @linkedinJobId, @title, @company, @location, @salary, @description, @url, @score, @scoreReason, @status)
  `);
  const result = stmt.run({
    profileId: data.profileId,
    scanId: data.scanId || null,
    platform: data.platform || 'linkedin',
    linkedinJobId: data.linkedinJobId || null,
    title: data.title,
    company: data.company || null,
    location: data.location || null,
    salary: data.salary || null,
    description: data.description || null,
    url: data.url || null,
    score: data.score ?? null,
    scoreReason: data.scoreReason || null,
    status: data.status || 'review',
  });
  if (result.changes === 0) return null; // duplicate
  return getJob(result.lastInsertRowid);
}

function updateJobStatus(id, status) {
  db.prepare("UPDATE jobs SET status = @status, updated_at = datetime('now') WHERE id = @id").run({ id, status });
  return getJob(id);
}

function getJobCounts() {
  const rows = db.prepare("SELECT status, COUNT(*) as count FROM jobs WHERE status != 'skipped' GROUP BY status").all();
  const counts = { review: 0, queued: 0, applying: 0, applied: 0, failed: 0 };
  for (const row of rows) {
    counts[row.status] = row.count;
  }
  counts.total = Object.values(counts).reduce((a, b) => a + b, 0);
  return counts;
}

function purgeOldSkippedJobs() {
  const result = db.prepare("DELETE FROM jobs WHERE status = 'skipped' AND scanned_at < datetime('now', '-7 days')").run();
  if (result.changes > 0) {
    console.log(`[DB] Purged ${result.changes} skipped jobs older than 7 days`);
  }
}

function getSkippedJobs() {
  return db.prepare("SELECT * FROM jobs WHERE status = 'skipped' ORDER BY scanned_at DESC").all().map(deserializeJob);
}

function clearAllJobs() {
  const result = db.prepare('DELETE FROM jobs').run();
  console.log(`[DB] Cleared all ${result.changes} jobs`);
  return result.changes;
}

function getTodayStats() {
  const today = new Date().toISOString().split('T')[0];
  const scanned = db.prepare("SELECT COUNT(*) as count FROM jobs WHERE status != 'skipped' AND scanned_at >= ?").get(today + ' 00:00:00');
  const applied = db.prepare("SELECT COUNT(*) as count FROM jobs WHERE status = 'applied' AND updated_at >= ?").get(today + ' 00:00:00');
  return {
    scanned: scanned.count,
    applied: applied.count,
  };
}

// --- Scans CRUD ---

function createScan(profileId, profileName) {
  const result = db.prepare(
    "INSERT INTO scans (profile_id, profile_name) VALUES (?, ?)"
  ).run(profileId, profileName);
  return result.lastInsertRowid;
}

function completeScan(scanId, jobsFound, duplicatesSkipped) {
  db.prepare(
    "UPDATE scans SET completed_at = datetime('now'), jobs_found = ?, duplicates_skipped = ?, status = 'completed' WHERE id = ?"
  ).run(jobsFound, duplicatesSkipped, scanId);
}

function getScans(limit = 50) {
  return db.prepare(
    "SELECT * FROM scans ORDER BY started_at DESC LIMIT ?"
  ).all(limit).map(row => ({
    id: row.id,
    profileId: row.profile_id,
    profileName: row.profile_name,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    jobsFound: row.jobs_found,
    duplicatesSkipped: row.duplicates_skipped,
    status: row.status,
  }));
}

function getJobsByScanId(scanId) {
  return db.prepare(
    "SELECT * FROM jobs WHERE scan_id = ? ORDER BY score DESC"
  ).all(scanId).map(deserializeJob);
}

function deserializeJob(row) {
  return {
    id: row.id,
    profileId: row.profile_id,
    platform: row.platform,
    linkedinJobId: row.linkedin_job_id,
    title: row.title,
    company: row.company,
    location: row.location,
    salary: row.salary,
    description: row.description,
    url: row.url,
    score: row.score,
    scoreReason: row.score_reason,
    status: row.status,
    scannedAt: row.scanned_at,
    updatedAt: row.updated_at,
  };
}

// --- Helpers ---

function deserializeProfile(row) {
  return {
    id: row.id,
    name: row.name,
    resumePath: row.resume_path,
    resume: row.resume_path ? path.basename(row.resume_path).replace(/^\d+_/, '') : null,
    keywords: JSON.parse(row.keywords || '[]'),
    location: row.location,
    locationRadius: row.location_radius,
    jobTypes: JSON.parse(row.job_types || '[]'),
    salaryType: row.salary_type || 'annual',
    salaryMin: row.salary_min,
    salaryMax: row.salary_max,
    hourlyMin: row.hourly_min,
    remoteOk: Boolean(row.remote_ok),
    active: Boolean(row.active),
    autoApply: Boolean(row.auto_apply),
    platforms: JSON.parse(row.platforms || '[]'),
    jobsFound: row.jobs_found,
    applied: row.applied,
    createdAt: row.created_at,
  };
}

module.exports = {
  init,
  getProfiles,
  getProfile,
  createProfile,
  updateProfile,
  deleteProfile,
  saveResume,
  getSettings,
  getSetting,
  setSetting,
  deleteSetting,
  getJobs,
  getJob,
  getJobByLinkedinId,
  insertJob,
  updateJobStatus,
  getJobCounts,
  getTodayStats,
  purgeOldSkippedJobs,
  getSkippedJobs,
  clearAllJobs,
  createScan,
  completeScan,
  getScans,
  getJobsByScanId,
};
