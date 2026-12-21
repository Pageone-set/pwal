/**
 * pwal Gmail bridge (Google Apps Script). Runs in YOUR Google account, never in the APK.
 *
 *  - Every 15 min `collect()` reads new bank / e-wallet emails, stores a small JSON inbox
 *    (subject + plain-text excerpt) in a Drive file this script created, and labels the
 *    thread `pwal/processed` so it is read once.
 *  - `doGet(e)` serves that inbox to the APK when `?key=` matches the secret.
 *    The APK parses the text itself (same parser as notifications).
 *
 * Setup: see gas-bridge/README.md. Never commit the secret: it lives in Script Properties.
 */

/**
 * Senders, matched by DOMAIN so the exact no-reply address does not matter.
 * `extra` narrows noisy senders (Shopee also sends order / promo mail).
 * Keep in sync with src/services/capture/providers.ts (emailFrom).
 * Not sure what your bank sends from? Run `cekPengirim` and read the log.
 */
var PROVIDERS = [
  { key: 'MANDIRI', from: ['bankmandiri.co.id'], extra: '', hint: '(livin OR mandiri)' },
  { key: 'SEABANK', from: ['seabank.co.id'], extra: '', hint: 'seabank' },
  { key: 'SHOPEEPAY', from: ['shopee.co.id'], extra: '(ShopeePay OR SPayLater)', hint: 'shopeepay' },
  { key: 'DANA', from: ['dana.id'], extra: '', hint: 'DANA' },
];

/** Gmail search for one provider; never promotions or social. */
function queryFor_(p, days) {
  var from = '(' + p.from.map(function (f) { return 'from:' + f; }).join(' OR ') + ')';
  return [from, p.extra, 'newer_than:' + days + 'd', '-category:promotions', '-category:social']
    .filter(Boolean)
    .join(' ');
}

var LABEL = 'pwal/processed';
var INBOX_FILE = 'pwal_transactions_inbox.json';
var KEEP_DAYS = 30;
var MAX_ITEMS = 400;
var BODY_CHARS = 1500;

// ─── Setup (run once from the editor) ──────────────────────────────────────

/** Creates the secret (32 random bytes, hex) and the 15-minute trigger. Logs the secret ONCE. */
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
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'collect') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('collect').timeBased().everyMinutes(15).create();
  Logger.log('Secret (salin ke pwal → Sync → Email bank): ' + secret);
}

/** Rotates the secret; update it in the app afterwards. */
function rotateSecret() {
  PropertiesService.getScriptProperties().deleteProperty('PWAL_SECRET');
  setup();
}

// ─── Collect ───────────────────────────────────────────────────────────────

function collect() {
  var props = PropertiesService.getScriptProperties();
  // First run looks back 7 days, later runs 3 (overlap is harmless: ids are deduped).
  var days = props.getProperty('PWAL_FIRST_RUN_DONE') ? 3 : 7;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return;
  try {
    var label = GmailApp.getUserLabelByName(LABEL) || GmailApp.createLabel(LABEL);
    var inbox = readInbox_();
    var seen = {};
    inbox.items.forEach(function (it) {
      seen[it.id] = true;
    });

    PROVIDERS.forEach(function (p) {
      var query = queryFor_(p, days) + ' -label:' + LABEL.replace('/', '-');
      var threads = GmailApp.search(query, 0, 50);
      threads.forEach(function (thread) {
        thread.getMessages().forEach(function (m) {
          var id = m.getId();
          if (seen[id]) return;
          seen[id] = true;
          inbox.items.push({
            id: id,
            provider: p.key,
            receivedAt: m.getDate().getTime(),
            subject: String(m.getSubject() || '').slice(0, 300),
            body: plainText_(m).slice(0, BODY_CHARS),
          });
        });
        thread.addLabel(label);
      });
    });

    var cutoff = Date.now() - KEEP_DAYS * 24 * 3600 * 1000;
    inbox.items = inbox.items
      .filter(function (it) { return it.receivedAt >= cutoff; })
      .sort(function (a, b) { return a.receivedAt - b.receivedAt; })
      .slice(-MAX_ITEMS);
    inbox.generatedAt = Date.now();
    writeInbox_(inbox);
    props.setProperty('PWAL_FIRST_RUN_DONE', '1');
    Logger.log('Inbox: ' + inbox.items.length + ' email tersimpan.');
  } finally {
    lock.releaseLock();
  }
}

function plainText_(message) {
  var text = message.getPlainBody();
  if (!text) text = String(message.getBody() || '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ');
  return text.replace(/&nbsp;/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
}

// ─── Diagnostics (run from the editor) ─────────────────────────────────────

/**
 * Lists, per provider, the senders and subjects of the last 30 days, without the email body:
 *  - "cocok"   = what collect() will read with the current PROVIDERS,
 *  - "kandidat" = mail that mentions the bank by name, to discover the real sender domain.
 */
function cekPengirim() {
  PROVIDERS.forEach(function (p) {
    Logger.log('── ' + p.key + ' ──');
    var matched = GmailApp.search(queryFor_(p, 30), 0, 5);
    Logger.log('cocok: ' + matched.length + ' thread');
    matched.forEach(function (t) {
      var m = t.getMessages()[t.getMessageCount() - 1];
      Logger.log('  ✓ ' + m.getFrom() + ' | ' + m.getSubject());
    });
    var senders = {};
    GmailApp.search(p.hint + ' newer_than:30d -category:promotions', 0, 30).forEach(function (t) {
      var from = t.getMessages()[0].getFrom();
      senders[from] = (senders[from] || 0) + 1;
    });
    Object.keys(senders).forEach(function (f) {
      Logger.log('  kandidat: ' + f + ' (' + senders[f] + ')');
    });
  });
}

/** Clears the processed label and the inbox file so the last 7 days are read again. */
function bacaUlang() {
  var label = GmailApp.getUserLabelByName(LABEL);
  if (label) {
    label.getThreads(0, 500).forEach(function (t) {
      t.removeLabel(label);
    });
  }
  writeInbox_({ version: 1, items: [] });
  PropertiesService.getScriptProperties().deleteProperty('PWAL_FIRST_RUN_DONE');
  collect();
}

// ─── Storage (a file this script created: drive.file scope only) ───────────

function inboxFile_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('PWAL_INBOX_FILE_ID');
  if (id) {
    try {
      return DriveApp.getFileById(id);
    } catch (e) {
      // Deleted by the user: create again.
    }
  }
  var file = DriveApp.createFile(INBOX_FILE, JSON.stringify({ version: 1, items: [] }), 'application/json');
  props.setProperty('PWAL_INBOX_FILE_ID', file.getId());
  return file;
}

function readInbox_() {
  try {
    var data = JSON.parse(inboxFile_().getBlob().getDataAsString());
    if (data && Array.isArray(data.items)) return data;
  } catch (e) {}
  return { version: 1, items: [] };
}

function writeInbox_(inbox) {
  inboxFile_().setContent(JSON.stringify(inbox));
}

// ─── Web App ───────────────────────────────────────────────────────────────

/** GET ?key=<secret>[&since=<epoch ms>] → { ok, generatedAt, items }. Read-only. */
function doGet(e) {
  var secret = PropertiesService.getScriptProperties().getProperty('PWAL_SECRET');
  var key = (e && e.parameter && e.parameter.key) || '';
  if (!secret || !safeEqual_(key, secret)) return json_({ ok: false, error: 'unauthorized' });

  var since = Number((e.parameter && e.parameter.since) || 0) || 0;
  // Re-send a 1-day overlap so a slow email is not missed; the APK dedups by id.
  var from = since ? since - 24 * 3600 * 1000 : 0;
  var inbox = readInbox_();
  return json_({
    ok: true,
    version: 1,
    generatedAt: inbox.generatedAt || null,
    items: inbox.items.filter(function (it) { return it.receivedAt >= from; }),
  });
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
