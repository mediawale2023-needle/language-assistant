import twilio from 'twilio';
import { createDeepgramStream } from '../stt/deepgram.js';
import { speak } from '../tts/elevenlabs.js';
import { Coach } from '../brain/claude.js';
import { buildBriefing } from '../brain/briefing.js';
import { postCallSweep } from '../brain/coach.js';
import { sendCallSummary } from '../whatsapp/summary.js';
import {
  createCall,
  endCall,
  logCorrection,
  logVocabulary,
  logTopic,
} from '../db/queries.js';

const VoiceResponse = twilio.twiml.VoiceResponse;

// Twilio webhook: returns TwiML pointing at our /stream WebSocket.
export function buildTwiml(publicUrl) {
  const wsUrl = publicUrl.replace(/^http/, 'ws') + '/stream';
  const response = new VoiceResponse();
  const start = response.connect();
  start.stream({ url: wsUrl });
  return response.toString();
}

export async function handleStream(ws) {
  const session = new CallSession(ws);
  await session.run();
}

class CallSession {
  constructor(ws) {
    this.ws = ws;
    this.streamSid = null;
    this.callSid = null;
    this.fromNumber = null;
    this.callId = null;
    this.startedAt = null;
    this.coach = null;
    this.deepgram = null;
    this.transcript = [];
    this.briefing = null;
    this.speaking = false;
    this.speakAbort = null;
    this.closed = false;
  }

  async run() {
    this.ws.on('message', (raw) => this.onTwilioMessage(raw).catch((e) => console.error(e)));
    this.ws.on('close', () => this.cleanup().catch((e) => console.error(e)));
    this.ws.on('error', (e) => console.error('[ws] error', e));
  }

  async onTwilioMessage(raw) {
    const msg = JSON.parse(raw.toString());
    switch (msg.event) {
      case 'connected':
        return;
      case 'start':
        await this.onStart(msg.start);
        return;
      case 'media':
        this.onMedia(msg.media);
        return;
      case 'stop':
        await this.cleanup();
        return;
    }
  }

  async onStart(start) {
    this.streamSid = start.streamSid;
    this.callSid = start.callSid;
    this.fromNumber = start.customParameters?.from || start.from || null;
    this.startedAt = Date.now();

    // Briefing first — Claude needs the news context loaded before the first turn.
    this.briefing = await buildBriefing();
    this.callId = await createCall({
      callSid: this.callSid,
      fromNumber: this.fromNumber,
      briefing: this.briefing,
    });

    for (const story of this.briefing.stories || []) {
      await logTopic(this.callId, {
        category: story.category,
        headline: story.headline,
        summary: story.summary,
        sourceUrl: story.source_url,
      });
    }

    this.coach = new Coach({
      userName: process.env.USER_NAME,
      briefing: this.briefing,
      today: new Date().toLocaleDateString('en-IN', { weekday: 'long', month: 'long', day: 'numeric' }),
    });

    this.deepgram = createDeepgramStream({
      onUtterance: (text) => this.onUserSpoke(text).catch((e) => console.error(e)),
    });

    const opening = await this.coach.opening();
    await this.speakAndLog(opening, 'opening');
  }

  onMedia(media) {
    if (!this.deepgram) return;
    const audio = Buffer.from(media.payload, 'base64');
    this.deepgram.sendAudio(audio);
  }

  async onUserSpoke(text) {
    if (this.closed) return;
    console.log('[user]', text);
    this.transcript.push({ role: 'user', content: text, at: Date.now() });

    // If the model is mid-utterance, the caller barged in. Cancel and listen.
    if (this.speaking && this.speakAbort) {
      this.speakAbort.abort();
      this.sendClear();
    }

    const reply = await this.coach.reply(text);
    await this.speakAndLog(reply, 'reply');
  }

  async speakAndLog(turn, kind) {
    if (this.closed || !turn.spoken) return;
    console.log(`[bot:${kind}]`, turn.spoken);
    this.transcript.push({ role: 'assistant', content: turn.spoken, at: Date.now() });

    if (turn.correction) {
      await logCorrection(this.callId, {
        original: turn.correction.original,
        corrected: turn.correction.corrected,
        errorType: turn.correction.error_type,
        explanation: turn.correction.explanation,
      }).catch((e) => console.error('[db] correction', e));
    }
    if (turn.vocab) {
      await logVocabulary(this.callId, {
        word: turn.vocab.word,
        meaning: turn.vocab.meaning,
        example: turn.vocab.example,
      }).catch((e) => console.error('[db] vocab', e));
    }

    await this.streamSpeech(turn.spoken);
  }

  async streamSpeech(text) {
    this.speaking = true;
    this.speakAbort = new AbortController();
    try {
      await speak(text, {
        signal: this.speakAbort.signal,
        onChunk: (frame) => this.sendMedia(frame),
      });
      // Give Twilio a mark so we know when audio drained, useful for barge-in.
      this.sendMark('end-of-turn');
    } catch (err) {
      if (err.name !== 'AbortError') console.error('[tts] error', err);
    } finally {
      this.speaking = false;
      this.speakAbort = null;
    }
  }

  sendMedia(frame) {
    if (this.ws.readyState !== this.ws.OPEN) return;
    this.ws.send(JSON.stringify({
      event: 'media',
      streamSid: this.streamSid,
      media: { payload: frame.toString('base64') },
    }));
  }

  sendMark(name) {
    if (this.ws.readyState !== this.ws.OPEN) return;
    this.ws.send(JSON.stringify({ event: 'mark', streamSid: this.streamSid, mark: { name } }));
  }

  sendClear() {
    if (this.ws.readyState !== this.ws.OPEN) return;
    this.ws.send(JSON.stringify({ event: 'clear', streamSid: this.streamSid }));
  }

  async cleanup() {
    if (this.closed) return;
    this.closed = true;

    if (this.speakAbort) this.speakAbort.abort();
    if (this.deepgram) this.deepgram.close();

    if (!this.callId) return;

    try {
      const closing = await this.coach?.closing();
      if (closing?.spoken) {
        this.transcript.push({ role: 'assistant', content: closing.spoken, at: Date.now() });
      }
    } catch (e) {
      console.error('[closing]', e);
    }

    const durationSeconds = this.startedAt ? Math.round((Date.now() - this.startedAt) / 1000) : 0;
    await endCall(this.callId, { transcript: this.transcript, durationSeconds }).catch((e) => console.error(e));

    try {
      const sweep = await postCallSweep(this.transcript);
      for (const c of sweep.corrections || []) {
        await logCorrection(this.callId, c).catch(() => {});
      }
      for (const v of sweep.vocabulary || []) {
        await logVocabulary(this.callId, v).catch(() => {});
      }
    } catch (e) {
      console.error('[sweep]', e);
    }

    try {
      await sendCallSummary(this.callId, this.fromNumber);
    } catch (e) {
      console.error('[whatsapp]', e);
    }
  }
}
