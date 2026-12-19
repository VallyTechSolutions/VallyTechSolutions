import { chromium } from 'playwright';
import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';

const forbiddenV4 = [
  /^0\./, /^10\./, /^127\./, /^169\.254\./, /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./, /^192\.0\.0\./, /^192\.0\.2\./, /^198\.(18|19)\./,
  /^198\.51\.100\./, /^203\.0\.113\./, /^224\./, /^23[5-9]\./, /^255\./
];
const forbiddenV6 = /^(::|::1|fc|fd|fe80|ff|2001:db8)/i;

function isPublicAddress(address) {
  const version = isIP(address);
  if (version === 4) return !forbiddenV4.some(pattern => pattern.test(address));
  if (version === 6) return !forbiddenV6.test(address);
  return false;
}

export async function validatePublicUrl(input, allowedDomains = [], resolveHost = lookup) {
  let url;
  try { url = new URL(input); } catch { throw new Error('Enter a valid website URL.'); }
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Only HTTP and HTTPS websites are supported.');
  if (url.username || url.password) throw new Error('URLs containing embedded credentials are blocked.');
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Local and internal network addresses are blocked.');
  }
  if (allowedDomains.length && !allowedDomains.some(domain => host === domain || host.endsWith('.' + domain))) {
    throw new Error('This website is outside the configured domain allowlist.');
  }
  const addresses = isIP(host) ? [{ address: host }] : await resolveHost(host, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(record => !isPublicAddress(record.address))) {
    throw new Error('The website resolves to a non-public network address and was blocked.');
  }
  return url.toString();
}

export function createBrowserAgent({ headless = true, timeoutMs = 30000, maxTextChars = 12000, allowedDomains = [] } = {}) {
  return {
    async research(input) {
      const target = await validatePublicUrl(input, allowedDomains);
      const browser = await chromium.launch({ headless });
      try {
        const context = await browser.newContext({
          javaScriptEnabled: true,
          acceptDownloads: false,
          serviceWorkers: 'block',
          ignoreHTTPSErrors: false
        });
        const page = await context.newPage();
        page.setDefaultNavigationTimeout(timeoutMs);
        await page.route('**/*', async route => {
          try {
            const requestUrl = route.request().url();
            await validatePublicUrl(requestUrl, allowedDomains);
            await route.continue();
          } catch {
            await route.abort('blockedbyclient');
          }
        });
        const response = await page.goto(target, { waitUntil: 'domcontentloaded', timeout: timeoutMs });
        if (!response) throw new Error('The website did not return a readable response.');
        const status = response.status();
        const contentType = response.headers()['content-type'] || '';
        if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
          throw new Error('This first release reads HTML pages only.');
        }
        const title = await page.title().catch(() => '');
        const finalUrl = page.url();
        const text = (await page.locator('body').innerText({ timeout: 10000 }).catch(() => '')).slice(0, maxTextChars);
        const links = await page.locator('a[href]').evaluateAll(nodes => nodes.slice(0, 40).map(node => ({
          text: (node.innerText || node.getAttribute('aria-label') || '').trim().slice(0, 180),
          url: node.href
        })).filter(link => link.text && /^https?:/.test(link.url)));
        return { requestedUrl: target, finalUrl, title, status, contentType, text, links };
      } finally {
        await browser.close();
      }
    }
  };
}
