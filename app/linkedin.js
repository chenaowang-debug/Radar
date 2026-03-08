const { chromium } = require('playwright-extra');
const StealthPlugin = require('puppeteer-extra-plugin-stealth');
chromium.use(StealthPlugin());
const path = require('path');
const fs = require('fs');

function getBrowserDataDir() {
  const dir = path.join(require('os').homedir(), '.radar', 'browser-data');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function isLoggedIn(url) {
  return url.includes('/feed') || url.includes('/mynetwork') || url.includes('/in/');
}

function needsChallenge(url) {
  return !isLoggedIn(url) && !url.includes('/login');
}

/**
 * Verify LinkedIn credentials using a persistent browser context.
 * Session data (cookies, localStorage, etc.) is saved to disk automatically.
 */
async function verifyCredentials(email, password) {
  let context = null;
  try {
    context = await chromium.launchPersistentContext(getBrowserDataDir(), {
      headless: false,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-first-run',
        '--no-default-browser-check',
      ],
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      viewport: { width: 1280, height: 800 },
    });

    const page = context.pages()[0] || await context.newPage();

    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => false });
    });

    await page.goto('https://www.linkedin.com/login', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000 + Math.random() * 1000);

    await page.fill('#username', email);
    await page.waitForTimeout(300 + Math.random() * 500);
    await page.fill('#password', password);
    await page.waitForTimeout(300 + Math.random() * 500);

    await page.click('button[type="submit"]');
    await page.waitForTimeout(3000);

    let currentUrl = page.url();

    // Check for wrong password
    const errorVisible = await page.locator('#error-for-password, #error-for-username, .form__label--error').count();
    if (errorVisible > 0) {
      await context.close();
      return { success: false, message: 'Invalid email or password.' };
    }

    // Login succeeded
    if (isLoggedIn(currentUrl)) {
      await context.close();
      return { success: true, message: 'LinkedIn credentials verified successfully.' };
    }

    // Security challenge — wait for user to complete it
    if (needsChallenge(currentUrl)) {
      try {
        await page.waitForURL(url => isLoggedIn(url.toString()), { timeout: 90000 });
      } catch {
        await context.close();
        return {
          success: false,
          needsVerification: true,
          message: 'Security verification timed out. Please try again.',
        };
      }
      await context.close();
      return { success: true, message: 'LinkedIn credentials verified successfully.' };
    }

    await context.close();
    return { success: false, message: 'Could not verify login. LinkedIn may have changed their page.' };
  } catch (err) {
    if (context) await context.close().catch(() => {});
    return { success: false, message: `Verification failed: ${err.message}` };
  }
}

/**
 * Check if the persistent browser session is still valid.
 */
async function checkSession() {
  let context = null;
  try {
    context = await chromium.launchPersistentContext(getBrowserDataDir(), {
      headless: true,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-first-run',
        '--no-default-browser-check',
      ],
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    });

    const page = context.pages()[0] || await context.newPage();
    await page.goto('https://www.linkedin.com/feed/', { waitUntil: 'domcontentloaded', timeout: 15000 });

    const finalUrl = page.url();
    await context.close();

    if (finalUrl.includes('/feed')) {
      return { valid: true, message: 'Session is active.' };
    }
    return { valid: false, message: 'Session expired.' };
  } catch (err) {
    if (context) await context.close().catch(() => {});
    return { valid: false, message: `Session check failed: ${err.message}` };
  }
}

module.exports = { verifyCredentials, checkSession };
