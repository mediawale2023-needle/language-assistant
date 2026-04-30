# daily-dial

A phone number you call every morning. An AI voice coach answers, briefs you on today's top news (Indian politics, economy, international relations, global affairs), and has a real conversation. While you talk it tracks your English errors and corrects them naturally. When you hang up, a WhatsApp message lands with corrections, vocabulary, and source links.

```
You ──📞──▶ Twilio ──ws──▶ Node server ──▶ Deepgram (STT)
                                       ──▶ Claude Opus 4.7 (brain)
                                       ──▶ ElevenLabs (TTS)
                                       ──▶ Postgres
                          On hangup    ──▶ WhatsApp summary (Twilio)
```

## What's in the box

```
server.js                  Express + WebSocket entry
twilio/handler.js          Per-call session: audio in/out, lifecycle, barge-in
stt/deepgram.js            Live mulaw 8kHz transcription, utterance detection
brain/claude.js            Coach — opening, replies, closing, inline corrections
brain/briefing.js          Pre-call: fetch news → structure 4 stories
brain/coach.js             Post-call sweep — final pass over transcript
tts/elevenlabs.js          Stream ulaw_8000 frames straight to Twilio (no transcoding)
db/schema.sql              5 tables: calls / corrections / vocab / topics / progress
db/queries.js              All DB operations + streak logic
whatsapp/summary.js        Format and send the post-call WhatsApp message
```

## Setup

### 1. Accounts you need

- [Anthropic](https://console.anthropic.com) — Claude API key
- [Deepgram](https://console.deepgram.com) — STT (free credit gets you started)
- [ElevenLabs](https://elevenlabs.io) — TTS, pick a voice ID
- [Twilio](https://console.twilio.com) — buy a phone number with Voice + activate WhatsApp Sandbox
- [NewsAPI](https://newsapi.org) — free dev tier is fine
- [Railway](https://railway.app) — host the server + Postgres

### 2. Local config

```bash
git clone <your-repo>
cd daily-dial
npm install
cp .env.example .env
# fill in the keys
```

### 3. Database

Provision Postgres on Railway (it sets `DATABASE_URL` automatically). Then:

```bash
npm run db:init
```

### 4. Deploy to Railway

```bash
railway up
```

Set every env var from `.env.example` in Railway's dashboard. Take note of the public URL — set it as `PUBLIC_URL` (e.g. `https://daily-dial.up.railway.app`).

### 5. Wire Twilio

In the Twilio console for your phone number:

- **Voice & Fax → A call comes in** → Webhook → `https://<PUBLIC_URL>/voice` → HTTP POST

Activate the WhatsApp Sandbox and join it from your phone (you'll text a code to the sandbox number). Set `TWILIO_WHATSAPP_FROM` to the sandbox number (e.g. `whatsapp:+14155238886`) and `USER_WHATSAPP_TO` to your own number.

### 6. Call the number

That's it. Call your Twilio number every morning.

## Tuning

- **Voice**: try voices in the ElevenLabs library, paste the voice ID in `ELEVENLABS_VOICE_ID`
- **Region/accent**: STT is set to `en-IN` in `stt/deepgram.js` — change for other accents
- **Story categories**: edit `NEWS_CATEGORIES` in `brain/briefing.js`
- **Coach persona**: the system prompt is in `brain/claude.js` — `SYSTEM_PROMPT`
- **Streak grace**: edit the streak math in `db/queries.js` `bumpStreak`

## How the realtime loop works

Twilio sends ~50 frames per second of mulaw 8kHz audio over a WebSocket (`event: media`). Each frame becomes:

1. Base64-decoded → forwarded byte-for-byte to Deepgram's live socket
2. Deepgram returns finalized transcripts + utterance-end events
3. On utterance end, the transcript goes to Claude with the briefing in cached context
4. Claude returns a short spoken reply (plus optional `[[CORRECTION:{...}]]` / `[[VOCAB:{...}]]` tags)
5. The spoken portion streams through ElevenLabs as `ulaw_8000` — no transcoding, the bytes go straight back to Twilio in 160-byte (20 ms) frames
6. If the user starts talking again mid-reply, we abort the TTS stream and send Twilio a `clear` to flush its outbound buffer (barge-in)

## Why this collapses three habits into one

A 15–20 minute morning phone call you'd be making anyway becomes:

- Spoken English practice (corrections in flow, no separate session)
- Daily current-affairs briefing (4 stories, structured, peer-level)
- A discussion partner who pushes back on your takes

All artifacts land in WhatsApp, which is where you already live.
