/**
 * Meeting Caller: rings you on Telegram (via CallMeBot) just before a meeting starts.
 *
 * Setup:
 *   1. Fill in CONFIG.TELEGRAM_USER below.
 *   2. Run `testCall` once (grants permissions + checks the call works).
 *   3. Run `setup` once (installs the every-minute trigger).
 * To stop it: run `teardown`.
 */

// ============================== CONFIG ==============================
const CONFIG = {
  // Your Telegram username, with @ (e.g. '@your_username'). You must have sent /start to @CallMeBot_txtbot.
  TELEGRAM_USER: '',

  // Call this many minutes before the meeting starts.
  MINUTES_BEFORE: 1,

  // No calls for meetings that START inside this window (24h "HH:mm", can wrap past midnight).
  QUIET_HOURS: { enabled: true, start: '22:00', end: '10:00' },

  // Which events to skip.
  SKIP_ALL_DAY: true,
  SKIP_DECLINED: true,
  SKIP_FREE_EVENTS: false,          // true = skip events marked "Free" (e.g. reminders)
  SKIP_TITLES_CONTAINING: [],        // e.g. ['💊', 'Focus time']

  // Calendars: empty = every calendar visible in this account (incl. ones shared into it).
  CALENDAR_IDS: [],
  EXCLUDE_CALENDAR_NAMES: [],     // e.g. ['Birthdays', 'Holidays']

  // CallMeBot call options.
  LANG: 'en-US-Standard-B',          // TTS voice
  REPEAT: 2,                         // times the message is spoken
  TEXT_COPY: 'yes',                  // 'yes' | 'no' | 'missed' (text copy only if missed)

  TIME_ZONE: Session.getScriptTimeZone(),   // or an IANA name, e.g. 'Europe/London'
};
// ====================================================================

const STORE_KEY = 'calledEvents';

/** Runs every minute via trigger. */
function checkMeetings() {
  const now = new Date();
  const lead = CONFIG.MINUTES_BEFORE * 60 * 1000;
  // Window covers trigger jitter: anything starting within [now, now + lead + 60s].
  const windowEnd = new Date(now.getTime() + lead + 60 * 1000);

  const called = loadCalled_();
  const due = [];

  getCalendars_().forEach(cal => {
    cal.getEvents(now, windowEnd).forEach(ev => {
      const start = ev.getStartTime();
      if (start < now) return;                                   // already started
      const key = ev.getId() + '|' + start.getTime();            // same meeting on 2 calendars = 1 call
      if (called[key] || due.some(d => d.key === key)) return;
      if (shouldSkip_(ev, cal)) return;
      due.push({ key, title: ev.getTitle() || 'Untitled meeting', start });
    });
  });

  if (!due.length) return;

  const text = buildText_(due);
  if (placeCall_(text)) {
    due.forEach(d => (called[d.key] = d.start.getTime()));
    saveCalled_(called);
  }
}

function shouldSkip_(ev, cal) {
  if (CONFIG.SKIP_ALL_DAY && ev.isAllDayEvent()) return true;

  const title = (ev.getTitle() || '').toLowerCase();
  if (CONFIG.SKIP_TITLES_CONTAINING.some(t => title.includes(String(t).toLowerCase()))) return true;

  if (CONFIG.SKIP_DECLINED && isDeclined_(ev, cal)) return true;

  if (CONFIG.SKIP_FREE_EVENTS) {
    try {
      if (ev.getTransparency() === CalendarApp.EventTransparency.TRANSPARENT) return true;
    } catch (e) { /* getTransparency unavailable: don't skip */ }
  }

  if (CONFIG.QUIET_HOURS.enabled && inQuietHours_(ev.getStartTime())) return true;
  return false;
}

/** Declined by you in this account, or by the owner of a shared-in calendar. */
function isDeclined_(ev, cal) {
  try {
    if (ev.getMyStatus() === CalendarApp.GuestStatus.NO) return true;
    const owner = ev.getGuestByEmail(cal.getId());
    if (owner && owner.getGuestStatus() === CalendarApp.GuestStatus.NO) return true;
  } catch (e) { /* no guest info */ }
  return false;
}

function inQuietHours_(date) {
  const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };
  const hm = Utilities.formatDate(date, CONFIG.TIME_ZONE, 'HH:mm');
  const t = toMin(hm), s = toMin(CONFIG.QUIET_HOURS.start), e = toMin(CONFIG.QUIET_HOURS.end);
  return s <= e ? (t >= s && t < e) : (t >= s || t < e);
}

function getCalendars_() {
  const cals = CONFIG.CALENDAR_IDS.length
    ? CONFIG.CALENDAR_IDS.map(id => CalendarApp.getCalendarById(id)).filter(Boolean)
    : CalendarApp.getAllCalendars();
  return cals.filter(c => !CONFIG.EXCLUDE_CALENDAR_NAMES.includes(c.getName()));
}

function buildText_(due) {
  const mins = CONFIG.MINUTES_BEFORE;
  const when = mins === 1 ? 'in 1 minute' : `in ${mins} minutes`;
  const text = due.length === 1
    ? `Heads up. ${due[0].title} starts ${when}.`
    : `Heads up. ${due.length} meetings start ${when}: ${due.map(d => d.title).join(', ')}.`;
  return text.slice(0, 256); // CallMeBot limit
}

function placeCall_(text) {
  if (!CONFIG.TELEGRAM_USER) {
    console.error('Set CONFIG.TELEGRAM_USER before running.');
    return false;
  }
  const params = {
    user: CONFIG.TELEGRAM_USER,
    text: text,
    lang: CONFIG.LANG,
    rpt: CONFIG.REPEAT,
    cc: CONFIG.TEXT_COPY,
  };
  const qs = Object.keys(params)
    .map(k => `${k}=${encodeURIComponent(params[k])}`).join('&');
  const url = `http://api.callmebot.com/start.php?${qs}`;
  try {
    const res = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    const code = res.getResponseCode();
    console.log(`CallMeBot ${code}: ${res.getContentText().slice(0, 300)}`);
    return code >= 200 && code < 300;
  } catch (e) {
    console.error('Call failed: ' + e);
    return false;
  }
}

// ---------- dedup store (auto-prunes entries older than 1 day) ----------
function loadCalled_() {
  const raw = PropertiesService.getScriptProperties().getProperty(STORE_KEY);
  const map = raw ? JSON.parse(raw) : {};
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  Object.keys(map).forEach(k => { if (map[k] < cutoff) delete map[k]; });
  return map;
}
function saveCalled_(map) {
  PropertiesService.getScriptProperties().setProperty(STORE_KEY, JSON.stringify(map));
}

// ---------------------------- admin -----------------------------------
/** Install the every-minute trigger (safe to re-run). */
function setup() {
  teardown();
  ScriptApp.newTrigger('checkMeetings').timeBased().everyMinutes(1).create();
  console.log('Installed. Checking calendars every minute.');
}

/** Remove the trigger (stops all calls). */
function teardown() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'checkMeetings')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

/** Place a test call right now and list the calendars the script can see. */
function testCall() {
  console.log('Calendars: ' + getCalendars_().map(c => c.getName()).join(', '));
  placeCall_('Test call from your meeting caller. It works.');
}
