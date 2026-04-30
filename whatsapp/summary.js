import twilio from 'twilio';
import { getCallSummary, bumpStreak } from '../db/queries.js';

const client = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);

export async function sendCallSummary(callId, userPhone) {
  const { corrections, vocabulary, topics, call } = await getCallSummary(callId);
  const streak = userPhone ? await bumpStreak(userPhone) : null;

  const lines = [];
  lines.push(`*Daily Dial — ${new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}*`);
  if (streak) lines.push(`Streak: ${streak.streak_days} day${streak.streak_days === 1 ? '' : 's'} · Total calls: ${streak.total_calls}`);
  if (call?.duration_seconds) lines.push(`Call length: ${Math.round(call.duration_seconds / 60)} min`);
  lines.push('');

  if (corrections.length) {
    lines.push('*✏️ Corrections*');
    corrections.forEach((c, i) => {
      lines.push(`${i + 1}. _${c.original}_ → *${c.corrected}*`);
      if (c.explanation) lines.push(`   ${c.explanation}`);
    });
    lines.push('');
  }

  if (vocabulary.length) {
    lines.push('*📚 New words*');
    vocabulary.forEach((v) => {
      lines.push(`• *${v.word}* — ${v.meaning}`);
      if (v.example) lines.push(`   _e.g._ ${v.example}`);
    });
    lines.push('');
  }

  if (topics.length) {
    lines.push('*📰 Today\'s stories*');
    topics.forEach((t) => {
      lines.push(`• ${t.headline}`);
      if (t.source_url) lines.push(`  ${t.source_url}`);
    });
  }

  const body = lines.join('\n').slice(0, 1500);

  await client.messages.create({
    from: process.env.TWILIO_WHATSAPP_FROM,
    to: process.env.USER_WHATSAPP_TO,
    body,
  });
}
