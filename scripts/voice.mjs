// ElevenLabs voiceover plus the moment each word is spoken (for the caption sign).
const VOICE_ID = process.env.VOICE_ID || '93nuHbke4dTER9x2pDwE'; // Adam, warm and friendly (Québec French)
export const VOICE_LEAD = 0.4; // seconds of quiet before the voice

// -> { mp3: Buffer, words: [{ text, start, end }] } with times counted from the start of the video
export async function speak(text, key) {
  const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${VOICE_ID}/with-timestamps?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      voice_settings: { stability: 0.45, similarity_boost: 0.8, style: 0.3, use_speaker_boost: true },
    }),
  });
  if (!r.ok) throw new Error(`ElevenLabs ${r.status} ${(await r.text()).slice(0, 200)}`);
  const d = await r.json();
  return { mp3: Buffer.from(d.audio_base64, 'base64'), words: d.alignment ? wordsOf(d.alignment) : [] };
}

function wordsOf({ characters, character_start_times_seconds: s, character_end_times_seconds: e }) {
  const words = [];
  let w = null;
  characters.forEach((ch, i) => {
    if (/\s/.test(ch)) { w = null; return; }
    if (!w) words.push(w = { text: '', start: s[i] + VOICE_LEAD });
    w.text += ch;
    w.end = e[i] + VOICE_LEAD;
  });
  return words;
}

// Rough timings for trying out the look without using voice credits.
export function guessWords(text) {
  let t = VOICE_LEAD;
  return text.split(/\s+/).map((w) => {
    const start = t, end = t + 0.12 + w.length * 0.05;
    t = end + (/[.?!:]$/.test(w) ? 0.5 : /,$/.test(w) ? 0.2 : 0.03);
    return { text: w, start, end };
  });
}
