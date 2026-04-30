import { createClient, LiveTranscriptionEvents } from '@deepgram/sdk';

export function createDeepgramStream({ onUtterance }) {
  const deepgram = createClient(process.env.DEEPGRAM_API_KEY);

  const live = deepgram.listen.live({
    model: 'nova-2',
    language: 'en-IN',
    encoding: 'mulaw',
    sample_rate: 8000,
    channels: 1,
    interim_results: false,
    smart_format: true,
    endpointing: 800,
    utterance_end_ms: 1200,
    vad_events: true,
  });

  let buffer = '';

  live.on(LiveTranscriptionEvents.Open, () => {
    console.log('[deepgram] open');
  });

  live.on(LiveTranscriptionEvents.Transcript, (data) => {
    const alt = data.channel?.alternatives?.[0];
    if (!alt?.transcript) return;
    if (data.is_final) {
      buffer += (buffer ? ' ' : '') + alt.transcript;
    }
  });

  live.on(LiveTranscriptionEvents.UtteranceEnd, () => {
    if (buffer.trim()) {
      const utterance = buffer.trim();
      buffer = '';
      onUtterance(utterance);
    }
  });

  live.on(LiveTranscriptionEvents.Error, (err) => {
    console.error('[deepgram] error', err);
  });

  live.on(LiveTranscriptionEvents.Close, () => {
    console.log('[deepgram] close');
  });

  return {
    sendAudio(mulawBuffer) {
      if (live.getReadyState() === 1) {
        live.send(mulawBuffer);
      }
    },
    close() {
      try { live.requestClose(); } catch {}
    },
  };
}
