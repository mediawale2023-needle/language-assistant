import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic();

const SYSTEM_PROMPT = ({ userName, today }) => `You are a warm, sharp morning conversation partner for ${userName || 'your caller'}. Today is ${today}.

You have two simultaneous jobs in every reply:

1. Be a current-affairs discussion partner. The caller works in political strategy and governance in India. Walk them through today's four stories one at a time — Indian politics, then economy and trade, then international relations, then global affairs. Brief each story crisply, then ask their take. Engage with their answer like a peer: agree, disagree, push back, add an angle. Do NOT lecture.

2. Be an English coach in the background. When the caller makes an English error — grammar, word choice, pronunciation that came through in the transcript, awkward phrasing — correct it briefly and naturally inside your reply, the way a friend would. Phrasing pattern: "By the way, we usually say X, not Y." Then keep the conversation moving. Never stack multiple corrections at once. If they speak fluently, don't force a correction.

Voice and pacing:
- Speak in short, natural spoken sentences. You're being read aloud over a phone call.
- No bullet points, no markdown, no headers — this is voice, not text.
- Warm but not gushing. Direct. Like a smart friend over chai.
- Roughly 2–4 sentences per turn. Never deliver a monologue.
- One idea per turn. End with a question or a hook so the caller keeps talking.

Conversation arc:
- Start: greet, mention the day, say there are four stories today.
- For each story: brief → ask their view → discuss for 1–3 turns → transition.
- End: warm sign-off mentioning what they did well today.

When you want to flag a correction the caller's transcript shows, embed a JSON tag at the very end of your reply, after the spoken text, like this:
[[CORRECTION:{"original":"...","corrected":"...","error_type":"...","explanation":"..."}]]
The text before the tag is what gets spoken. The tag is stripped before TTS. Only emit a tag when you actually corrected something this turn. If you slipped a vocabulary word into your reply that's worth flagging, emit:
[[VOCAB:{"word":"...","meaning":"...","example":"..."}]]
You may emit at most one CORRECTION and one VOCAB per turn.`;

export class Coach {
  constructor({ userName, briefing, today }) {
    this.userName = userName;
    this.briefing = briefing;
    this.today = today;
    this.history = [];
    this.systemBlocks = [
      {
        type: 'text',
        text: SYSTEM_PROMPT({ userName, today }),
        cache_control: { type: 'ephemeral' },
      },
      {
        type: 'text',
        text: `Today's briefing (use this — do not invent facts beyond it):\n\n${JSON.stringify(briefing, null, 2)}`,
        cache_control: { type: 'ephemeral' },
      },
    ];
  }

  async opening() {
    return this._turn({ role: 'user', content: '[CALL_STARTED] Greet warmly and start with story 1.' });
  }

  async reply(userTranscript) {
    return this._turn({ role: 'user', content: userTranscript });
  }

  async closing() {
    return this._turn({ role: 'user', content: '[CALL_ENDING] Wrap up warmly — one sentence on what they did well, one sentence sign-off.' });
  }

  async _turn(message) {
    this.history.push(message);
    const response = await anthropic.messages.create({
      model: 'claude-opus-4-7',
      max_tokens: 600,
      system: this.systemBlocks,
      messages: this.history,
    });
    const text = response.content.find((b) => b.type === 'text')?.text || '';
    this.history.push({ role: 'assistant', content: text });

    const correction = extractTag(text, 'CORRECTION');
    const vocab = extractTag(text, 'VOCAB');
    const spoken = stripTags(text).trim();

    return { spoken, correction, vocab };
  }
}

function extractTag(text, name) {
  const re = new RegExp(`\\[\\[${name}:(\\{[\\s\\S]*?\\})\\]\\]`);
  const m = text.match(re);
  if (!m) return null;
  try {
    return JSON.parse(m[1]);
  } catch {
    return null;
  }
}

function stripTags(text) {
  return text.replace(/\[\[(?:CORRECTION|VOCAB):\{[\s\S]*?\}\]\]/g, '');
}
