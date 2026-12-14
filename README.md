# 📞 Meeting Caller

**Your calendar calls you before your meeting starts.**

Calendar notifications are easy to miss. They get buried under Slack pings, silenced by Focus mode, or arrive while you're deep in code or out on a run. A phone call is much harder to ignore.

Meeting Caller watches your Google Calendars and **rings you on Telegram a minute before each meeting**. It reads the meeting name out loud, so you know what's starting without opening anything.

It runs entirely on Google Apps Script: no server, no hosting bill, no app to install.

```
┌──────────────────┐  every 1 min   ┌────────────────────┐   HTTP   ┌────────────┐   voice call   ┌─────────┐
│ Google Calendars │ ─────────────▶ │ Apps Script trigger│ ───────▶ │ CallMeBot  │ ─────────────▶ │ 📱 You  │
│ (work + personal)│                │  filter · dedupe   │          │ (TTS call) │                │         │
└──────────────────┘                └────────────────────┘          └────────────┘                └─────────┘
```

## Why I built this

Honestly? I'm bad at getting onto meetings on time.

I'd see the calendar popup, think *"yep, two minutes"*, go back to whatever I was debugging, and look up ten minutes later to a "you joining?" message. Notifications didn't work on me: they were too easy to swipe away, too quiet, and too often lost under twenty other pings.

What *did* work was someone calling me. A ringing phone is hard to ignore.

So I built this as a fun weekend side project: a tiny script that makes my calendar call me a minute before every meeting. I wanted it to cost nothing, need no servers, and work across all my calendars (work, personal and side projects) in one place. Google Apps Script plus a Telegram voice call fit that perfectly.

It's a scrappy v1 that solves a real, slightly embarrassing problem. I'll keep improving it as I go (see the roadmap below).

## Features

- **Multi-calendar:** reads every calendar visible to your account, including work calendars shared into your personal one.
- **One call per meeting:** a meeting on two of your calendars (e.g. work and personal) triggers a single call, de-duplicated by event ID and start time.
- **Meetings that start together:** two meetings at the same time become one call: *"2 meetings start in 1 minute: Standup, Design review."*
- **Quiet hours:** no calls for meetings in a window you choose (it can wrap past midnight, e.g. 22:00 → 10:00).
- **Smart skipping:** all-day events, declined invites, "free" events and title keywords can all be skipped. Declines are detected even on calendars shared in from other accounts.
- **Fully configurable:** every setting lives in one `CONFIG` block at the top of the file.
- **Zero infrastructure:** Google runs the trigger. Free, always on, even when your laptop is off.
- **Self-cleaning state:** the de-dup store prunes itself after 24 hours, so it never grows.

## Configuration

```js
const CONFIG = {
  TELEGRAM_USER: '',                      // your Telegram @username
  MINUTES_BEFORE: 1,
  QUIET_HOURS: { enabled: true, start: '22:00', end: '10:00' },
  SKIP_ALL_DAY: true,
  SKIP_DECLINED: true,
  SKIP_FREE_EVENTS: false,
  SKIP_TITLES_CONTAINING: [],
  CALENDAR_IDS: [],                       // empty = all calendars
  EXCLUDE_CALENDAR_NAMES: [],
  LANG: 'en-US-Standard-B',
  REPEAT: 2,
  TEXT_COPY: 'yes',
  TIME_ZONE: Session.getScriptTimeZone(),
};
```

## Setup (about 5 minutes)

1. **Authorize CallMeBot:** in Telegram, send `/start` to [@CallMeBot_txtbot](https://t.me/CallMeBot_txtbot). Also make sure *Settings → Privacy and Security → Calls* allows calls from everybody.
2. **Create the script:** go to [script.google.com](https://script.google.com), create a new project, and paste in [`Code.gs`](Code.gs). Optionally replace the manifest with [`appsscript.json`](appsscript.json) (enable *Project Settings → Show "appsscript.json"*) and set `timeZone` to yours.
3. **Set your username:** put your Telegram username into `CONFIG.TELEGRAM_USER`.
4. **Test it:** run `testCall` and grant the permissions. The log lists the calendars the script can see, and your phone should ring.
5. **Go live:** run `setup` once. It installs a trigger that runs every minute.

To stop it, run `teardown`.

**Seeing other accounts' meetings:** share each other calendar (work, side project) with your main account using *"See all event details"*. The script picks them up automatically.

## How it works

Each minute, `checkMeetings()`:

1. Fetches events starting in the next `MINUTES_BEFORE + 1` minutes from every included calendar. The extra minute absorbs trigger jitter.
2. Drops events that are all-day, declined, free, keyword-matched, or inside quiet hours.
3. Skips anything already called about, using a key of `eventId|startTime` kept in Script Properties.
4. Builds one spoken message for everything that's due and places a single call.
5. Records the call only if the request succeeds, so a failed call is retried on the next run.

Quiet hours are checked against the **meeting's start time**, not the call time. A 10:00 meeting still rings you at 09:59, even with quiet hours ending at 10:00.

## Known limitations and roadmap

- **CallMeBot's free tier is best-effort.** At busy times it rejects calls (`FLOOD`), and Telegram on iOS has a known issue where the call audio may not play. Treat it as a prototype channel.
- [ ] Pluggable call providers: **Twilio** for real phone calls, Exotel/Plivo.
- [ ] Fallback chain: call → Telegram message → email.
- [ ] Parse the CallMeBot response body to detect `FLOOD` or `busy`, and retry.
- [ ] "Press 1 to get the meeting link" via Twilio IVR.
- [ ] Only call for events that have a video link (Meet or Zoom).

## Tech

Google Apps Script (V8) · CalendarApp · UrlFetchApp · PropertiesService · time-driven triggers · CallMeBot Telegram Call API

## License

MIT
