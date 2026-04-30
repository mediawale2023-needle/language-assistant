// Stream TTS audio from ElevenLabs as Twilio-compatible mulaw 8kHz frames.
// We request output_format=ulaw_8000 so ElevenLabs gives us raw mulaw bytes
// we can repackage straight into Twilio media frames (no transcoding).

const VOICE_ID = process.env.ELEVENLABS_VOICE_ID;
const MODEL_ID = process.env.ELEVENLABS_MODEL_ID || 'eleven_turbo_v2_5';

export async function speak(text, { onChunk, signal }) {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}/stream?output_format=ulaw_8000`;
  const res = await fetch(url, {
    method: 'POST',
    signal,
    headers: {
      'xi-api-key': process.env.ELEVENLABS_API_KEY,
      'Content-Type': 'application/json',
      'Accept': 'audio/basic',
    },
    body: JSON.stringify({
      text,
      model_id: MODEL_ID,
      voice_settings: { stability: 0.5, similarity_boost: 0.75, style: 0.3, use_speaker_boost: true },
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`ElevenLabs ${res.status}: ${err}`);
  }

  const reader = res.body.getReader();
  let leftover = Buffer.alloc(0);
  // Twilio media frames are typically 20ms of mulaw 8kHz = 160 bytes.
  const FRAME_SIZE = 160;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    leftover = Buffer.concat([leftover, Buffer.from(value)]);
    while (leftover.length >= FRAME_SIZE) {
      const frame = leftover.subarray(0, FRAME_SIZE);
      leftover = leftover.subarray(FRAME_SIZE);
      onChunk(frame);
    }
  }
  if (leftover.length > 0) onChunk(leftover);
}
