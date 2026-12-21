/**
 * pwal Gmail bridge (Google Apps Script). Runs in YOUR Google account, never in the APK.
 *
 *  - `doGet(e)` searches Gmail live for bank / e-wallet emails received since `?since=` and
 *    returns subject + plain-text excerpt as JSON, only when `?key=` matches the secret.
 *    The APK parses the text itself (same parser as notifications) and dedups by message id.
 *  - No storage, no trigger, read-only Gmail: nothing is written to your Gmail or Drive.
 *
 * Setup: see gas-bridge/README.md. Never commit the secret: it lives in Script Properties.
 */

/**
 * Senders, matched by DOMAIN so the exact no-reply address does not matter.
 * `extra` narrows noisy senders (Shopee also sends order / promo mail).
 * `hint` finds candidate senders when nothing matches (see cekPengirim).
 * Keep in sync with src/services/capture/providers.ts (emailFrom).
 */
var PROVIDERS = [
  { key: 'MANDIRI', from: ['bankmandiri.co.id'], extra: '', hint: '(from:mandiri OR from:livin)' },
  { key: 'SEABANK', from: ['seabank.co.id'], extra: '', hint: 'from:seabank' },
  { key: 'SHOPEEPAY', from: ['shopee.co.id'], extra: '(ShopeePay OR SPayLater)', hint: 'from:shopee' },
  { key: 'DANA', from: ['dana.id'], extra: '', hint: 'from:dana' },
];

var DAY_MS = 24 * 3600 * 1000;
var FIRST_SYNC_DAYS = 7;
var MAX_DAYS = 30;
var MAX_THREADS = 40;
var BODY_CHARS = 1500;

// ─── Setup (run once from the editor) ──────────────────────────────────────

/** Creates the secret (32 random bytes, hex) and removes old triggers. Logs the secret ONCE. */
function setup() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('PWAL_SECRET');
  if (!secret) {
    var bytes = [];
    for (var i = 0; i < 4; i++) bytes = bytes.concat(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, Utilities.getUuid()));
    secret = bytes
      .slice(0, 32)
      .map(function (b) {
        return ('0' + (b & 0xff).toString(16)).slice(-2);
      })
      .join('');
    props.setProperty('PWAL_SECRET', secret);
  }
  // Older versions polled every 15 min; this one reads Gmail on request.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    ScriptApp.deleteTrigger(t);
  });
  Logger.log('Secret (salin ke pwal → Sync → Email bank): ' + secret);
}

/** Rotates the secret; update it in the app afterwards. */
function rotateSecret() {
  PropertiesService.getScriptProperties().deleteProperty('PWAL_SECRET');
  setup();
}

// ─── Gmail ─────────────────────────────────────────────────────────────────

/** Gmail search for one provider; never promotions or social. */
function queryFor_(p, days) {
  var from = '(' + p.from.map(function (f) { return 'from:' + f; }).join(' OR ') + ')';
  return [from, p.extra, 'newer_than:' + days + 'd', '-category:promotions', '-category:social']
    .filter(Boolean)
    .join(' ');
}

/** Emails received at or after `fromMs`, oldest first. */
function emailsSince_(fromMs) {
  var days = Math.min(MAX_DAYS, Math.max(1, Math.ceil((Date.now() - fromMs) / DAY_MS) + 1));
  var items = [];
  PROVIDERS.forEach(function (p) {
    GmailApp.search(queryFor_(p, days), 0, MAX_THREADS).forEach(function (thread) {
      thread.getMessages().forEach(function (m) {
        var at = m.getDate().getTime();
        if (at < fromMs) return;
        items.push({
          id: m.getId(),
          provider: p.key,
          receivedAt: at,
          subject: String(m.getSubject() || '').slice(0, 300),
          body: plainText_(m).slice(0, BODY_CHARS),
        });
      });
    });
  });
  return items.sort(function (a, b) { return a.receivedAt - b.receivedAt; });
}

function plainText_(message) {
  var text = message.getPlainBody();
  if (!text) text = String(message.getBody() || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return text.replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
}

// ─── Diagnostics (run from the editor; logs sender + subject only, never the body) ──

/**
 *  - "cocok"    = what pwal will receive with the current PROVIDERS (last 30 days),
 *  - "kandidat" = mail whose sender NAME looks like the bank, to discover the real domain.
 */
function cekPengirim() {
  PROVIDERS.forEach(function (p) {
    Logger.log('── ' + p.key + ' ──');
    var matched = GmailApp.search(queryFor_(p, MAX_DAYS), 0, 5);
    Logger.log('cocok: ' + matched.length + ' thread');
    matched.forEach(function (t) {
      var m = t.getMessages()[t.getMessageCount() - 1];
      Logger.log('  ✓ ' + m.getFrom() + ' | ' + m.getSubject());
    });
    var senders = {};
    GmailApp.search(p.hint + ' newer_than:90d', 0, 30).forEach(function (t) {
      var from = t.getMessages()[0].getFrom();
      senders[from] = (senders[from] || 0) + 1;
    });
    var names = Object.keys(senders);
    if (!names.length) Logger.log('  (tidak ada email dari pengirim bernama ' + p.key + ' dalam 90 hari)');
    names.forEach(function (f) {
      Logger.log('  kandidat: ' + f + ' (' + senders[f] + ')');
    });
  });
}

/** What the app would receive on its first sync: counts per provider + subjects. */
function tes() {
  var items = emailsSince_(Date.now() - FIRST_SYNC_DAYS * DAY_MS);
  Logger.log(items.length + ' email dalam ' + FIRST_SYNC_DAYS + ' hari terakhir');
  items.forEach(function (it) {
    Logger.log('  ' + it.provider + ' | ' + new Date(it.receivedAt).toLocaleString() + ' | ' + it.subject);
  });
}

// ─── Web App ───────────────────────────────────────────────────────────────

/** GET ?key=<secret>[&since=<epoch ms>] → { ok, generatedAt, items }. Read-only. */
function doGet(e) {
  var secret = PropertiesService.getScriptProperties().getProperty('PWAL_SECRET');
  var key = (e && e.parameter && e.parameter.key) || '';
  if (!secret || !safeEqual_(key, secret)) return json_({ ok: false, error: 'unauthorized' });

  var since = Number((e.parameter && e.parameter.since) || 0) || 0;
  // Re-send a 1-day overlap so a slow email is not missed; the APK dedups by id.
  var from = since ? since - DAY_MS : Date.now() - FIRST_SYNC_DAYS * DAY_MS;
  from = Math.max(from, Date.now() - MAX_DAYS * DAY_MS);
  return json_({ ok: true, version: 1, generatedAt: Date.now(), items: emailsSince_(from) });
}

function safeEqual_(a, b) {
  if (a.length !== b.length) return false;
  var diff = 0;
  for (var i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
