/**
 * LinkedIn job scanner using Playwright.
 * Searches for jobs matching profile keywords, scrapes listings,
 * scores them with AI, and inserts into the database.
 */
const { chromium } = require('playwright-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
chromium.use(StealthPlugin());
const path = require('path');
const fs = require('fs');
const db = require('./db');
const ai = require('./ai');

function randomDelay(min = 1000, max = 3000) {
  // Add occasional longer pauses to appear more human
  const extra = Math.random() < 0.15 ? Math.random() * 2000 : 0;
  return min + Math.random() * (max - min) + extra;
}

const USER_AGENTS = [
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15',
];

function getRandomUserAgent() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

function getBrowserDataDir() {
  const dir = path.join(require('os').homedir(), '.radar', 'browser-data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/**
 * Build a LinkedIn job search URL from profile data.
 * @param {Object} settings - App settings (optional, for time filter)
 */
function buildSearchUrl(profile, settings = {}) {
  const params = new URLSearchParams();
  // Use profile name as the search term (broad job title search)
  if (profile.name) {
    params.set('keywords', profile.name);
  }
  if (profile.location) {
    params.set('location', profile.location);
  }
  // Distance/radius in miles
  if (profile.locationRadius) {
    params.set('distance', String(profile.locationRadius));
  }
  // Job type filter: f_JT values: F=Full-time, P=Part-time, C=Contract, T=Temporary, I=Internship
  if (profile.jobTypes && profile.jobTypes.length > 0) {
    const jtMap = {
      'Full-time': 'F',
      'Part-time': 'P',
      'Contract': 'C',
      'Temporary': 'T',
      'Internship': 'I',
    };
    const jtCodes = profile.jobTypes.map((t) => jtMap[t]).filter(Boolean);
    if (jtCodes.length > 0) {
      params.set('f_JT', jtCodes.join(','));
    }
  }
  // Remote filter: f_WT: 1=On-site, 2=Remote, 3=Hybrid
  if (profile.jobTypes && profile.jobTypes.length > 0) {
    const wtMap = { 'On-site': '1', 'Remote': '2', 'Hybrid': '3' };
    const wtCodes = profile.jobTypes.map((t) => wtMap[t]).filter(Boolean);
    if (wtCodes.length > 0) {
      params.set('f_WT', wtCodes.join(','));
    }
  }
  // Time filter: map user setting to closest LinkedIn-supported f_TPR value
  // LinkedIn supports: r3600 (1hr), r86400 (24hr), r604800 (week)
  // Finer filtering (e.g. 30min) is done client-side after scraping
  const postedWithin = Number(settings.job_posted_within || '30');
  if (postedWithin <= 60) {
    params.set('f_TPR', 'r3600'); // past hour
  } else if (postedWithin <= 1440) {
    params.set('f_TPR', 'r86400'); // past 24 hours
  } else {
    params.set('f_TPR', 'r604800'); // past week
  }
  params.set('sortBy', 'DD'); // sort by date
  return `https://www.linkedin.com/jobs/search/?${params.toString()}`;
}

/**
 * Scroll the job list to load more results.
 */
async function autoScroll(page) {
  try {
    // Try multiple possible selectors for the scrollable job list container
    const selectors = [
      '.jobs-search-results-list',
      '.scaffold-layout__list',
      '.jobs-search-results',
      '[class*="jobs-search-results"]',
    ];
    let scrolled = false;
    for (const sel of selectors) {
      const el = page.locator(sel).first();
      const count = await el.count();
      if (count > 0) {
        console.log('[Scanner] Scrolling with selector:', sel);
        for (let i = 0; i < 3; i++) {
          // Scroll incrementally instead of jumping to bottom
          await el.evaluate((node) => {
            const step = 200 + Math.random() * 400;
            node.scrollTop += step;
          });
          await page.waitForTimeout(randomDelay(1000, 2500));
        }
        scrolled = true;
        break;
      }
    }
    if (!scrolled) {
      console.log(
        '[Scanner] No scrollable container found, scrolling page body instead',
      );
      for (let i = 0; i < 3; i++) {
        const scrollAmount = 300 + Math.floor(Math.random() * 500);
        await page.evaluate((amt) => window.scrollBy(0, amt), scrollAmount);
        await page.waitForTimeout(randomDelay(1000, 2500));
      }
    }
  } catch (err) {
    console.log('[Scanner] autoScroll error (non-fatal):', err.message);
  }
}

/**
 * Extract basic info from a job card element.
 */
async function extractJobCard(card) {
  try {
    const title = await card
      .locator('.job-card-list__title--link span, .job-card-list__title span')
      .first()
      .textContent({ timeout: 2000 })
      .catch(() => null);
    const company = await card
      .locator(
        '.artdeco-entity-lockup__subtitle span, .job-card-container__primary-description',
      )
      .first()
      .textContent({ timeout: 2000 })
      .catch(() => null);
    const location = await card
      .locator(
        '.artdeco-entity-lockup__caption span, .job-card-container__metadata-wrapper li',
      )
      .first()
      .textContent({ timeout: 2000 })
      .catch(() => null);
    const href = await card
      .locator('a[href*="/jobs/view/"]')
      .first()
      .getAttribute('href', { timeout: 2000 })
      .catch(() => null);

    // Extract LinkedIn job ID from URL
    let linkedinJobId = null;
    if (href) {
      const match = href.match(/\/jobs\/view\/(\d+)/);
      if (match) linkedinJobId = match[1];
    }

    // Extract "posted X ago" time text
    let postedTime = null;
    const timeEl = card.locator('time').first();
    const timeCount = await timeEl.count();
    if (timeCount > 0) {
      postedTime = await timeEl.textContent({ timeout: 1000 }).catch(() => null);
      if (!postedTime) {
        postedTime = await timeEl.getAttribute('datetime', { timeout: 1000 }).catch(() => null);
      }
    }
    if (!postedTime) {
      postedTime = await card
        .locator('.job-card-container__listed-time, .artdeco-entity-lockup__metadata-item')
        .first()
        .textContent({ timeout: 1000 })
        .catch(() => null);
    }

    return {
      title: title?.trim() || null,
      company: company?.trim() || null,
      location: location?.trim() || null,
      linkedinJobId,
      postedTime: postedTime?.trim() || null,
      url: href ? `https://www.linkedin.com${href.split('?')[0]}` : null,
    };
  } catch {
    return null;
  }
}

/**
 * Extract the full job description from the detail panel.
 * Waits briefly for the detail panel to load, then tries multiple strategies.
 */
async function extractDescription(page) {
  // Wait for the detail panel to load after clicking a card
  try {
    await page.waitForSelector(
      '.jobs-description__content, .jobs-box__html-content, #job-details, [class*="jobs-description"], .jobs-search__job-details',
      { timeout: 3000 }
    );
  } catch {
    // If no known selector appears, wait a moment for any content
    await page.waitForTimeout(1000);
  }

  // Strategy 1: Try known selectors
  const selectors = [
    '.jobs-description__content',
    '.jobs-box__html-content',
    '.jobs-description-content__text',
    '#job-details',
    '[class*="jobs-description"]',
    '.jobs-unified-description__content',
    '.jobs-search__job-details',
    'article[class*="jobs"]',
  ];
  for (const sel of selectors) {
    try {
      const el = page.locator(sel).first();
      const count = await el.count();
      if (count > 0) {
        const desc = await el.innerText({ timeout: 3000 });
        if (desc && desc.trim().length > 50) {
          console.log(`[Scanner] Got description (${desc.trim().length} chars) via ${sel}`);
          return desc.trim();
        }
      }
    } catch {
      // try next selector
    }
  }

  // Strategy 2: Find the largest text block in the detail/right panel area
  try {
    const result = await page.evaluate(() => {
      // Look for the right-side detail panel
      const panels = document.querySelectorAll(
        '.scaffold-layout__detail, .jobs-search__right-rail, [class*="job-details"], [class*="detail"]'
      );
      let bestText = '';
      for (const panel of panels) {
        const text = (panel.innerText || '').trim();
        if (text.length > bestText.length) bestText = text;
      }
      // If no panel found, look for any large div that likely contains description
      if (bestText.length < 100) {
        const allDivs = document.querySelectorAll('div, section, article');
        for (const div of allDivs) {
          const text = (div.innerText || '').trim();
          // Want a sizable block but not the whole page
          if (text.length > 200 && text.length < 10000 && text.length > bestText.length) {
            // Skip nav/header/sidebar areas
            const cls = (div.className || '').toLowerCase();
            if (cls.includes('nav') || cls.includes('header') || cls.includes('sidebar') || cls.includes('footer')) continue;
            bestText = text;
          }
        }
      }
      return bestText.length > 50 ? bestText : null;
    });
    if (result) {
      console.log(`[Scanner] Got description (${result.length} chars) via largest-block fallback`);
      return result;
    }
  } catch {}

  console.log('[Scanner] Could not extract description from any selector');
  return null;
}

/**
 * Extract posted time from the detail panel (fallback when card doesn't have it).
 */
async function extractPostedTime(page) {
  try {
    // Try the detail panel's "posted X ago" text
    const selectors = [
      '.jobs-unified-top-card__posted-date',
      '.job-details-jobs-unified-top-card__primary-description-container span:has-text("ago")',
      '.tvm__text:has-text("ago")',
      'span:has-text("ago"):near(.jobs-unified-top-card)',
    ];
    for (const sel of selectors) {
      const el = page.locator(sel).first();
      const count = await el.count();
      if (count > 0) {
        const text = await el.textContent({ timeout: 1000 }).catch(() => null);
        if (text && /ago/i.test(text)) return text.trim();
      }
    }
    // Broader search: find any span/div in the top card that contains "ago"
    const topCardText = await page
      .locator(
        '.jobs-unified-top-card, .job-details-jobs-unified-top-card__primary-description-container',
      )
      .first()
      .textContent({ timeout: 2000 })
      .catch(() => '');
    const agoMatch = topCardText.match(
      /(\d+\s+(?:minute|hour|day|week|month)s?\s+ago)/i,
    );
    if (agoMatch) return agoMatch[1];
    return null;
  } catch {
    return null;
  }
}

/**
 * Extract salary info if visible.
 */
async function extractSalary(page) {
  try {
    const salary = await page
      .locator(
        '.job-details-jobs-unified-top-card__job-insight--highlight, .salary-main-rail__data-amount',
      )
      .first()
      .textContent({ timeout: 2000 });
    return salary?.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Parse a "posted time" string like "25 minutes ago", "2 hours ago", "1 day ago"
 * into total minutes. Returns null if unparseable.
 */
function parsePostedTimeToMinutes(timeStr) {
  if (!timeStr) return null;
  const cleaned = timeStr.toLowerCase().trim();

  // Extract "X unit(s) ago" from potentially longer strings like "New York, NY · 38 minutes ago · ..."
  const agoMatch = cleaned.match(/(\d+)\s+(minute|hour|day|week|month)s?\s+ago/);
  if (agoMatch) {
    const num = parseInt(agoMatch[1]);
    const unit = agoMatch[2];
    if (unit === 'minute') return num;
    if (unit === 'hour') return num * 60;
    if (unit === 'day') return num * 1440;
    if (unit === 'week') return num * 10080;
    if (unit === 'month') return num * 43200;
  }

  // "Just now" or "moments ago"
  if (cleaned.includes('just now') || cleaned.includes('moment')) return 0;

  return null;
}

/**
 * Check if a job was posted within the allowed time window.
 * @param {string} postedTime - e.g. "2 hours ago"
 * @param {string} maxMinutes - max age in minutes from settings
 * @returns {boolean}
 */
function isWithinTimeWindow(postedTime, maxMinutes) {
  if (!maxMinutes) return true; // no filter set
  const ageMinutes = parsePostedTimeToMinutes(postedTime);
  if (ageMinutes === null) {
    console.log(
      `[Scanner] No posted time available, allowing job through`,
    );
    return true; // can't parse, allow it
  }
  return ageMinutes <= Number(maxMinutes);
}

/**
 * Check if a job description contains keywords indicating sponsorship is not available.
 * Returns true if the job should be filtered out (i.e. no sponsorship offered).
 */
function requiresNoSponsorship(description) {
  if (!description) return false;
  const text = description.toLowerCase();
  const patterns = [
    /\bno\s+(visa\s+)?sponsorship\b/,
    /\bnot\s+(be\s+)?able\s+to\s+sponsor\b/,
    /\bunable\s+to\s+sponsor\b/,
    /\bcannot\s+sponsor\b/,
    /\bwill\s+not\s+sponsor\b/,
    /\bwon'?t\s+sponsor\b/,
    /\bdoes\s+not\s+sponsor\b/,
    /\bwithout\s+(visa\s+)?sponsorship\b/,
    /\bcitizenship\s+required\b/,
    /\bu\.?s\.?\s+citizen(ship)?\s+required\b/,
    /\bmust\s+be\s+(a\s+)?u\.?s\.?\s+citizen\b/,
    /\bpermanent\s+resident\s+required\b/,
    /\bgreen\s+card\s+required\b/,
    /\bauthorized\s+to\s+work.*without\s+sponsorship\b/,
    /\bwork\s+authorization.*without\s+sponsorship\b/,
    /\bno\s+immigration\s+sponsorship\b/,
    /\bnot\s+offer.*sponsorship\b/,
    /\bdo\s+not\s+offer.*sponsorship\b/,
  ];
  return patterns.some(p => p.test(text));
}

/**
 * Check if a job description requires a security clearance.
 * Returns true if the job should be filtered out.
 */
function requiresSecurityClearance(description) {
  if (!description) return false;
  const text = description.toLowerCase();
  const patterns = [
    /\bsecurity\s+clearance\s+required\b/,
    /\brequires?\s+(a\s+)?(active\s+)?security\s+clearance\b/,
    /\bmust\s+(have|hold|possess|maintain)\s+(a\s+)?(active\s+)?(top\s+secret|ts\/sci|secret|confidential)\s*(\/\s*sci)?\s+clearance\b/,
    /\bactive\s+(top\s+secret|ts\/sci|secret|confidential)\s*(\/\s*sci)?\s+clearance\s+required\b/,
    /\bclearance\s+level[:\s]*(top\s+secret|ts\/sci|secret|confidential)/,
    /\bmust\s+be\s+clearable\b/,
    /\bactive\s+clearance\s+required\b/,
    /\bcurrent\s+(top\s+secret|ts\/sci|secret)\s+clearance\b/,
  ];
  return patterns.some(p => p.test(text));
}

/**
 * Parse a salary string like "$120,000/yr", "$50/hr", "$80K - $120K" into a numeric annual value.
 */
function parseSalaryToAnnual(salaryStr) {
  if (!salaryStr) return null;
  const cleaned = salaryStr.replace(/,/g, '').toLowerCase();

  // Hourly: "$50/hr" or "$50 per hour"
  const hourlyMatch = cleaned.match(/\$\s*([\d.]+)\s*(?:\/\s*hr|per\s*hour)/);
  if (hourlyMatch) return parseFloat(hourlyMatch[1]) * 2080; // 40hr * 52 weeks

  // Range like "$80K - $120K" or "$80,000 - $120,000"
  const rangeMatch = cleaned.match(
    /\$\s*([\d.]+)\s*k?\s*[-–—to]+\s*\$?\s*([\d.]+)\s*k?/,
  );
  if (rangeMatch) {
    let low = parseFloat(rangeMatch[1]);
    let high = parseFloat(rangeMatch[2]);
    if (low < 1000) low *= 1000; // "80" → 80000
    if (high < 1000) high *= 1000;
    return (low + high) / 2; // use midpoint
  }

  // Single value like "$120K" or "$120,000"
  const singleMatch = cleaned.match(/\$\s*([\d.]+)\s*k?/);
  if (singleMatch) {
    let val = parseFloat(singleMatch[1]);
    if (val < 1000) val *= 1000;
    return val;
  }

  return null;
}

/**
 * Extract salary from job description text as a fallback.
 * Looks for patterns like "Pay Range: $75,000 - $95,000", "Salary: $50/hr", etc.
 */
function extractSalaryFromDescription(description) {
  if (!description) return null;
  // Look for salary patterns in the description
  const patterns = [
    /(?:salary|pay|compensation|pay range)[:\s]*\$[\d,]+(?:\s*[-–—to]+\s*\$?[\d,]+)?(?:\s*\/?\s*(?:yr|year|hr|hour|annually|per\s+hour))?/i,
    /\$[\d,]+(?:k)?\s*[-–—to]+\s*\$?[\d,]+(?:k)?(?:\s*\/?\s*(?:yr|year|hr|hour|annually|per\s+hour))?/i,
  ];
  for (const pat of patterns) {
    const match = description.match(pat);
    if (match) return match[0].trim();
  }
  return null;
}

/**
 * Score a job locally by keyword match in title + description and salary fit.
 * Returns 0.0 - 1.0
 *
 * Weights are read from settings (score_weight_title, score_weight_description, score_weight_salary).
 * Defaults: title=50, description=20, salary=30.
 */
function scoreJobLocally(cardData, salaryStr, description, profile, settings = {}) {
  const rawTitle = Number(settings.score_weight_title ?? 50);
  const rawDesc = Number(settings.score_weight_description ?? 50);
  const rawSalary = Number(settings.score_weight_salary ?? 50);
  const rawTotal = rawTitle + rawDesc + rawSalary || 1;
  const wTitle = rawTitle / rawTotal;
  const wDesc = rawDesc / rawTotal;
  const wSalary = rawSalary / rawTotal;

  let score = 0;
  const titleLower = (cardData.title || '').toLowerCase();
  const descLower = (description || '').toLowerCase();

  const keywords = profile.keywords || [];
  if (keywords.length > 0) {
    // Match keyword against text: either exact substring or all words present
    const kwMatchesText = (kw, text) => {
      const kwLower = kw.toLowerCase();
      if (text.includes(kwLower)) return true;
      const words = kwLower.split(/\s+/).filter(w => w.length > 0);
      return words.length > 1 && words.every(w => text.includes(w));
    };

    const titleMatches = keywords.filter((kw) => kwMatchesText(kw, titleLower));
    const descMatches = keywords.filter((kw) => kwMatchesText(kw, descLower));
    // Any keyword in title = full title weight
    if (titleMatches.length > 0) {
      score += wTitle;
    }
    // Description matches: proportional up to full desc weight
    if (descMatches.length > 0) {
      score += Math.min((descMatches.length / keywords.length) * wDesc, wDesc);
    }
  } else {
    score += (wTitle + wDesc) * 0.5; // no keywords defined, give neutral score
  }

  // Salary matching: up to full salary weight
  let salarySource = salaryStr;
  if (!salarySource) {
    salarySource = extractSalaryFromDescription(description);
  }
  const jobSalary = parseSalaryToAnnual(salarySource);
  if (jobSalary !== null) {
    if (profile.salaryType === 'hourly' && profile.hourlyMin) {
      const jobHourly = jobSalary / 2080;
      if (jobHourly >= profile.hourlyMin * 0.8) {
        score += wSalary;
      }
    } else if (profile.salaryMin || profile.salaryMax) {
      const min = profile.salaryMin || 0;
      const max = profile.salaryMax || Infinity;
      if (jobSalary >= min * 0.8 && jobSalary <= max * 1.2) {
        score += wSalary;
      }
    } else {
      score += wSalary * 0.5; // salary found but no profile preference set
    }
  }

  return Math.min(score, 1.0);
}

// Abort control — set to true to stop the current scan between cards
let abortRequested = false;

// Persistent browser instance — stays open between scans
let persistentContext = null;
let persistentPage = null;

function requestAbort() {
  abortRequested = true;
  // Force-close the page to interrupt any pending Playwright operations
  // but keep the persistent context alive for reuse
  if (persistentPage) {
    persistentPage.close().catch(() => {});
    persistentPage = null;
  }
}

/**
 * Close the persistent browser entirely.
 * Called on explicit Stop or app quit.
 */
async function closeBrowser() {
  persistentPage = null;
  if (persistentContext) {
    await persistentContext.close().catch(() => {});
    persistentContext = null;
  }
}

/**
 * Get or launch the persistent browser context.
 * Uses launchPersistentContext so all session data (cookies, localStorage,
 * sessionStorage, IndexedDB) is saved to disk automatically.
 */
async function getOrLaunchBrowser() {
  if (persistentContext) {
    // Verify the browser is still alive
    try {
      const pages = persistentContext.pages();
      if (pages) return persistentContext;
    } catch {
      // Browser crashed or was closed externally
      persistentContext = null;
      persistentPage = null;
    }
  }

  const ua = getRandomUserAgent();
  persistentContext = await chromium.launchPersistentContext(getBrowserDataDir(), {
    headless: false,
    args: [
      '--disable-blink-features=AutomationControlled',
      '--no-first-run',
      '--no-default-browser-check',
    ],
    userAgent: ua,
    viewport: { width: 1280 + Math.floor(Math.random() * 100), height: 800 + Math.floor(Math.random() * 50) },
    locale: 'en-US',
    timezoneId: 'America/New_York',
  });

  return persistentContext;
}

function isAborted() {
  return abortRequested;
}

/**
 * Scan LinkedIn for jobs matching a single profile.
 * @param {Object} profile - The user profile
 * @param {Object} settings - Decrypted app settings
 * @param {Function} onProgress - Callback for progress events
 */
async function scanForProfile(profile, settings, onProgress, scanId = null) {
  abortRequested = false;

  let context;
  try {
    context = await getOrLaunchBrowser();
  } catch (err) {
    onProgress({ type: 'error', message: `Failed to launch browser: ${err.message}` });
    return;
  }

  try {
    // Reuse existing page or create a new one
    const pages = context.pages();
    const page = pages.length > 0 ? pages[0] : await context.newPage();
    persistentPage = page;

    // Remove webdriver flag
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
    });
    const searchUrl = buildSearchUrl(profile, settings);

    console.log('[Scanner] Search URL:', searchUrl);
    onProgress({
      type: 'status',
      message: `Searching LinkedIn for "${profile.name}"...`,
    });
    await page.goto(searchUrl, {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    });
    await page.waitForTimeout(randomDelay(1500, 2500));

    console.log('[Scanner] Page loaded. URL:', page.url());

    // Check if session expired
    const currentUrl = page.url();
    const isLoginPage = currentUrl.includes('/login') || currentUrl.includes('/authwall') || currentUrl.includes('/checkpoint');

    // Also check for logged-out indicators (sign-in buttons only appear when not authenticated)
    const loggedOutIndicators = await page
      .locator('a[href*="login"], a[href*="signup"], .nav__button-secondary, .sign-in-form, .authwall-join-form')
      .count()
      .catch(() => 0);

    if (isLoginPage || loggedOutIndicators > 0) {
      console.log(`[Scanner] Session expired — attempting re-login...`);
      onProgress({ type: 'status', message: 'Session expired. Logging back in...' });

      const email = settings.linkedin_email;
      const password = settings.linkedin_password;
      if (!email || !password) {
        onProgress({ type: 'error', message: 'LinkedIn session expired and no credentials saved. Please re-verify in Settings.' });
        return { authError: true };
      }

      try {
        // Navigate to login page
        await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForTimeout(1000 + Math.random() * 1000);

        // Handle "Welcome Back" account picker page — click the saved profile button
        let pickerLoginDone = false;
        const profileCard = page.locator('button.member-profile__details').first();
        if (await profileCard.count() > 0) {
          console.log('[Scanner] Account picker detected — clicking saved profile');
          await profileCard.click();
          await page.waitForTimeout(3000);

          const postPickerUrl = page.url();
          const isLoggedIn = postPickerUrl.includes('/feed') || postPickerUrl.includes('/mynetwork') || postPickerUrl.includes('/in/') || postPickerUrl.includes('/jobs');
          if (isLoggedIn) {
            console.log('[Scanner] Re-login successful via account picker');
            onProgress({ type: 'status', message: 'Logged back in. Resuming scan...' });
            await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
            await page.waitForTimeout(randomDelay(1500, 2500));
            pickerLoginDone = true;
          }
          // If not logged in (e.g. needs password), fall through to standard login below
        }

        if (!pickerLoginDone) {
          // Standard login form — only fill if #username exists
          const usernameField = page.locator('#username');
          if (await usernameField.count() === 0) {
            onProgress({ type: 'error', message: 'Unexpected LinkedIn login page. Please re-verify in Settings.' });
            return { authError: true };
          }

          await page.fill('#username', email);
          await page.waitForTimeout(300 + Math.random() * 500);
          await page.fill('#password', password);
          await page.waitForTimeout(300 + Math.random() * 500);
          await page.click('button[type="submit"]');
          await page.waitForTimeout(3000);

          const postLoginUrl = page.url();

          // Check for wrong credentials
          const loginError = await page.locator('#error-for-password, #error-for-username, .form__label--error').count().catch(() => 0);
          if (loginError > 0) {
            onProgress({ type: 'error', message: 'LinkedIn login failed — invalid credentials. Please update in Settings.' });
            return { authError: true };
          }

          // Check for security challenge
          const isBack = postLoginUrl.includes('/feed') || postLoginUrl.includes('/mynetwork') || postLoginUrl.includes('/in/');
          if (!isBack && !postLoginUrl.includes('/login')) {
            // Security challenge — wait up to 90s for user to complete it
            onProgress({ type: 'status', message: 'LinkedIn security challenge detected. Please complete it in the browser...' });
            try {
              await page.waitForURL(url => {
                const u = url.toString();
                return u.includes('/feed') || u.includes('/mynetwork') || u.includes('/in/');
              }, { timeout: 90000 });
            } catch {
              onProgress({ type: 'error', message: 'Security challenge timed out. Please re-verify in Settings.' });
              return { authError: true };
            }
          }

          console.log('[Scanner] Re-login successful (persistent context saves session automatically)');
          onProgress({ type: 'status', message: 'Logged back in. Resuming scan...' });

          // Navigate back to the search URL
          await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await page.waitForTimeout(randomDelay(1500, 2500));
        }
      } catch (err) {
        console.error('[Scanner] Re-login failed:', err.message);
        onProgress({ type: 'error', message: 'Failed to re-login to LinkedIn. Please re-verify in Settings.' });
        return { authError: true };
      }
    }

    // Check if LinkedIn says "no matching jobs found"
    const noResultsText = await page
      .locator(
        '.jobs-search-no-results-banner, .jobs-search-results-list__subtitle, h1:has-text("No matching jobs"), p:has-text("No matching jobs")',
      )
      .first()
      .textContent({ timeout: 3000 })
      .catch(() => null);
    if (
      noResultsText &&
      /no matching|no results|couldn't find/i.test(noResultsText)
    ) {
      console.log(
        '[Scanner] LinkedIn reports no matching results:',
        noResultsText.trim(),
      );
      onProgress({
        type: 'status',
        message: 'No jobs found matching your keywords on LinkedIn.',
      });
      return;
    }

    // Also check via a broader page text check (LinkedIn sometimes uses different elements)
    const pageBodyText = await page
      .locator('.scaffold-layout__list')
      .first()
      .textContent({ timeout: 3000 })
      .catch(() => '');
    if (/no matching jobs|no results found/i.test(pageBodyText)) {
      console.log('[Scanner] No matching jobs detected in page body');
      onProgress({
        type: 'status',
        message: 'No jobs found matching your keywords on LinkedIn.',
      });
      return;
    }

    // Scroll to load more results
    await autoScroll(page);

    // Get all job cards — try multiple selectors
    let jobCards = await page
      .locator('.job-card-container, .jobs-search-results__list-item')
      .all();
    if (jobCards.length === 0) {
      jobCards = await page
        .locator(
          '[data-job-id], .scaffold-layout__list-item, li.ember-view.occludable-update',
        )
        .all();
    }
    if (jobCards.length === 0) {
      // Last resort: any list item with a job link
      jobCards = await page.locator('li:has(a[href*="/jobs/view/"])').all();
    }
    const totalCards = jobCards.length;
    console.log('[Scanner] Found', totalCards, 'job cards on page');
    onProgress({
      type: 'status',
      message: `Found ${totalCards} job listings. Analyzing...`,
    });

    if (totalCards === 0) {
      onProgress({
        type: 'status',
        message: 'No jobs found matching your keywords.',
      });
      return;
    }

    const aiEnabled = settings.ai_enabled !== 'false';
    let jobsFound = 0;
    let duplicatesSkipped = 0;

    if (aiEnabled) {
      // AI mode: process every new job, score with AI
      let scored = 0;
      for (let i = 0; i < totalCards; i++) {
        if (abortRequested) {
          console.log('[Scanner] Scan stopped by user');
          onProgress({ type: 'status', message: 'Scan stopped.' });
          break;
        }
        try {
          const card = jobCards[i];
          const cardData = await extractJobCard(card);
          if (!cardData || !cardData.title || !cardData.linkedinJobId) continue;

          console.log(
            `[Scanner] Card ${i}: ${cardData.title} @ ${cardData.company} (ID: ${cardData.linkedinJobId}) | posted: ${cardData.postedTime || 'unknown'}`,
          );

          // Check time window filter (only if card has posted time; otherwise wait for detail panel)
          const maxMinutes = settings.job_posted_within;
          if (cardData.postedTime && !isWithinTimeWindow(cardData.postedTime, maxMinutes)) {
            console.log(
              `[Scanner] Skipping — posted too long ago: ${cardData.postedTime}`,
            );
            continue;
          }

          const existing = db.getJobByLinkedinId(cardData.linkedinJobId);
          if (existing) {
            console.log(
              '[Scanner] Skipping duplicate:',
              cardData.linkedinJobId,
            );
            duplicatesSkipped++;
            continue;
          }

          await card.click();
          await page.waitForTimeout(randomDelay(800, 1500));

          // If card didn't have posted time, try the detail panel
          if (!cardData.postedTime) {
            cardData.postedTime = await extractPostedTime(page);
            if (cardData.postedTime)
              console.log(
                `[Scanner] Got posted time from detail panel: ${cardData.postedTime}`,
              );
            if (!isWithinTimeWindow(cardData.postedTime, maxMinutes)) {
              console.log(
                `[Scanner] Skipping — posted too long ago: ${cardData.postedTime}`,
              );
              continue;
            }
          }

          const description = await extractDescription(page);
          const salary = await extractSalary(page);

          // Sponsorship filter
          if (settings.require_sponsorship === 'true' && requiresNoSponsorship(description)) {
            console.log('[Scanner] Skipping — no sponsorship offered:', cardData.title);
            continue;
          }

          // Security clearance filter
          if (settings.skip_clearance === 'true' && requiresSecurityClearance(description)) {
            console.log('[Scanner] Skipping — security clearance required:', cardData.title);
            continue;
          }

          const jobData = {
            ...cardData,
            salary,
            description,
            profileId: profile.id,
            platform: 'linkedin',
          };

          scored++;
          onProgress({
            type: 'scoring',
            message: `Scoring: ${cardData.title} at ${cardData.company}`,
            current: scored,
            total: totalCards,
          });

          let score = 0.5;
          let scoreReason = 'AI scoring unavailable.';
          try {
            const result = await ai.scoreJob(jobData, profile, settings);
            score = result.score;
            scoreReason = result.reason;
          } catch (err) {
            scoreReason = `AI error: ${err.message}`;
          }

          const inserted = db.insertJob({
            ...jobData,
            score,
            scoreReason,
            status: 'review',
            scanId,
          });
          if (inserted) {
            jobsFound++;
            onProgress({ type: 'job', job: inserted });
          }

          await page.waitForTimeout(randomDelay(800, 2000));
        } catch (err) {
          onProgress({
            type: 'error',
            message: `Error processing job ${i + 1}: ${err.message}`,
          });
        }
      }
    } else {
      // No-AI mode: quick-scan all cards, rank by keyword + salary match, take top 3
      onProgress({
        type: 'status',
        message:
          'AI disabled — scanning titles and salary to find best matches...',
      });

      const candidates = [];
      for (let i = 0; i < totalCards; i++) {
        if (abortRequested) {
          console.log('[Scanner] Scan stopped by user');
          onProgress({ type: 'status', message: 'Scan stopped.' });
          break;
        }
        try {
          const card = jobCards[i];
          const cardData = await extractJobCard(card);
          if (!cardData || !cardData.title || !cardData.linkedinJobId) continue;

          console.log(
            `[Scanner] Card ${i}: ${cardData.title} @ ${cardData.company} (ID: ${cardData.linkedinJobId}) | posted: ${cardData.postedTime || 'unknown'}`,
          );

          // Check time window filter (only if card has posted time; otherwise wait for detail panel)
          const maxMinutes = settings.job_posted_within;
          if (cardData.postedTime && !isWithinTimeWindow(cardData.postedTime, maxMinutes)) {
            console.log(
              `[Scanner] Skipping — posted too long ago: ${cardData.postedTime}`,
            );
            continue;
          }

          const existing = db.getJobByLinkedinId(cardData.linkedinJobId);
          if (existing) {
            console.log(
              '[Scanner] Skipping duplicate:',
              cardData.linkedinJobId,
            );
            duplicatesSkipped++;
            continue;
          }

          // Click to grab description, salary, and posted time from detail panel
          await card.click();
          await page.waitForTimeout(800);
          const salary = await extractSalary(page);
          const description = await extractDescription(page);

          // If card didn't have posted time, try getting it from the detail panel
          if (!cardData.postedTime) {
            cardData.postedTime = await extractPostedTime(page);
            if (cardData.postedTime) {
              console.log(
                `[Scanner] Got posted time from detail panel: ${cardData.postedTime}`,
              );
            }
            // Now check time window with the detail panel time
            if (!isWithinTimeWindow(cardData.postedTime, maxMinutes)) {
              console.log(
                `[Scanner] Skipping — posted too long ago: ${cardData.postedTime}`,
              );
              continue;
            }
          }

          // Sponsorship filter
          if (settings.require_sponsorship === 'true' && requiresNoSponsorship(description)) {
            console.log('[Scanner] Skipping — no sponsorship offered:', cardData.title);
            continue;
          }

          // Security clearance filter
          if (settings.skip_clearance === 'true' && requiresSecurityClearance(description)) {
            console.log('[Scanner] Skipping — security clearance required:', cardData.title);
            continue;
          }

          const localScore = scoreJobLocally(cardData, salary, description, profile, settings);
          console.log(
            `[Scanner] Local score: ${Math.round(localScore * 100)}% | salary: ${salary || 'none'}`,
          );
          candidates.push({ index: i, card, cardData, salary, description, localScore });
        } catch (err) {
          onProgress({
            type: 'error',
            message: `Error scanning job ${i + 1}: ${err.message}`,
          });
        }
      }

      // Filter by threshold, sort descending, take top 3
      const threshold = Number(settings.score_threshold ?? 80) / 100;
      const qualified = candidates.filter((c) => c.localScore >= threshold);
      const unqualified = candidates.filter((c) => c.localScore < threshold);
      qualified.sort((a, b) => b.localScore - a.localScore);
      const top = qualified.slice(0, 3);

      // Remember low-scoring jobs so we skip them on future scans
      for (const { cardData, salary, localScore } of unqualified) {
        db.insertJob({
          ...cardData,
          salary,
          description: null,
          profileId: profile.id,
          platform: 'linkedin',
          score: localScore,
          scoreReason: `Below threshold (${Math.round(localScore * 100)}%)`,
          status: 'skipped',
          scanId,
        });
      }

      console.log(
        `[Scanner] ${candidates.length} candidates, ${qualified.length} scored 80%+, picking top ${top.length}, skipped ${unqualified.length}`,
      );
      onProgress({
        type: 'status',
        message: `Found ${candidates.length} new jobs. ${qualified.length} scored 80%+, picking top ${top.length}...`,
      });

      for (let j = 0; j < top.length; j++) {
        try {
          const { cardData, salary, description, localScore } = top[j];

          const jobData = {
            ...cardData,
            salary,
            description,
            profileId: profile.id,
            platform: 'linkedin',
          };

          // Build a reason from keyword + salary analysis
          const titleLower = (cardData.title || '').toLowerCase();
          const descLower = (description || '').toLowerCase();
          const kwMatchesText = (kw, text) => {
            const kwLower = kw.toLowerCase();
            if (text.includes(kwLower)) return true;
            const words = kwLower.split(/\s+/).filter(w => w.length > 0);
            return words.length > 1 && words.every(w => text.includes(w));
          };
          const titleKws = (profile.keywords || []).filter((kw) =>
            kwMatchesText(kw, titleLower),
          );
          const descKws = (profile.keywords || []).filter((kw) =>
            kwMatchesText(kw, descLower),
          );
          const reasonParts = [];
          if (titleKws.length > 0) {
            reasonParts.push(`Title matches: ${titleKws.join(', ')}`);
          }
          if (descKws.length > 0) {
            reasonParts.push(`Description matches: ${descKws.join(', ')}`);
          }
          if (titleKws.length === 0 && descKws.length === 0) {
            reasonParts.push('No keyword matches');
          }
          if (salary) {
            reasonParts.push(`Salary: ${salary}`);
          }
          const scoreReason =
            reasonParts.join('. ') +
            `. (Local score: ${Math.round(localScore * 100)}%)`;

          onProgress({
            type: 'scoring',
            message: `Matched: ${cardData.title} at ${cardData.company}`,
            current: j + 1,
            total: top.length,
          });

          const inserted = db.insertJob({
            ...jobData,
            score: localScore,
            scoreReason,
            status: 'review',
            scanId,
          });
          if (inserted) {
            jobsFound++;
            onProgress({ type: 'job', job: inserted });
          }
        } catch (err) {
          onProgress({
            type: 'error',
            message: `Error processing matched job: ${err.message}`,
          });
        }
      }
    }

    // Browser stays open for next scan — persistent context saves state automatically
    return { jobsFound, duplicatesSkipped };
  } catch (err) {
    console.error('[Scanner] Fatal error:', err);
    if (abortRequested) return { jobsFound, duplicatesSkipped };
    // If the browser crashed, reset references so next scan relaunches
    try { persistentContext?.pages(); } catch {
      persistentContext = null;
      persistentPage = null;
    }
    onProgress({ type: 'error', message: `Scanner error: ${err.message}` });
    return { jobsFound, duplicatesSkipped };
  }
}

module.exports = { scanForProfile, requestAbort, closeBrowser };
