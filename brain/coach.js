// Conversation-level corrections are emitted inline by the Coach in brain/claude.js
// (via [[CORRECTION:{...}]] and [[VOCAB:{...}]] tags). This module is the offline
// pass — after the call ends, sweep the full transcript once more in case the
// realtime turns missed anything (Claude is generous about not interrupting flow,
// so a few errors slip through).

import Anthropic from '@anthropic-ai/sdk';

const anthropic = new Anthropic();

export async function postCallSweep(transcript) {
  const userTurns = transcript.filter((t) => t.role === 'user').map((t) => t.content).join('\n---\n');
  if (!userTurns.trim()) return { corrections: [], vocabulary: [] };

  const response = await anthropic.messages.create({
    model: 'claude-opus-4-7',
    max_tokens: 2000,
    system: 'You are an English teacher reviewing a transcript from a spoken conversation. Be generous — only flag clear, repeatable errors a learner would benefit from seeing. Ignore fillers, false starts, and ASR artifacts.',
    messages: [
      {
        role: 'user',
        content: `Here are the user turns from the call:\n\n${userTurns}\n\nReturn JSON:
{
  "corrections": [
    { "original": "...", "corrected": "...", "error_type": "grammar|word_choice|preposition|article|tense", "explanation": "one short sentence" }
  ],
  "vocabulary": [
    { "word": "...", "meaning": "...", "example": "how it could be used in conversation" }
  ]
}
Cap at 5 corrections and 5 vocabulary words. Pick the most useful ones, not all of them.`,
      },
    ],
  });

  const text = response.content.find((b) => b.type === 'text')?.text || '';
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return { corrections: [], vocabulary: [] };
  try {
    return JSON.parse(jsonMatch[0]);
  } catch {
    return { corrections: [], vocabulary: [] };
  }
}
