// The microphone and the audio files of the browser, for the melody guesser.

import type { Recording, SoundInput } from "../melody/soundInput.ts";

/** Enough for the pitch of a voice, and four times less work than the usual rate. */
const SAMPLE_RATE = 16000;

/** Make the sound input of this page. It needs no server. */
export function createSoundInput(): SoundInput {
  return {
    // On a page without HTTPS, except on localhost, the browser has no `mediaDevices`.
    canRecord: typeof MediaRecorder !== "undefined" && navigator.mediaDevices !== undefined,
    record,
    read: async (file, seconds) => {
      // This context changes the sample rate, and it plays nothing.
      const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
      const audio = await context.decodeAudioData(await file.arrayBuffer());
      const samples = new Float32Array(Math.min(audio.length, Math.round(seconds * SAMPLE_RATE)));
      for (let channel = 0; channel < audio.numberOfChannels; channel++) {
        const data = audio.getChannelData(channel);
        for (let index = 0; index < samples.length; index++) {
          samples[index]! += data[index]! / audio.numberOfChannels;
        }
      }
      return { samples, sampleRate: SAMPLE_RATE };
    },
  };
}

/** Start to record from the microphone. */
async function record(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    // These are made for speech, and damage long notes.
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const turnOff = () => stream.getTracks().forEach((track) => track.stop());
  try {
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    recorder.addEventListener("dataavailable", ({ data }) => parts.push(data));
    const ended = new Promise<void>((resolve) => recorder.addEventListener("stop", () => resolve()));
    recorder.start();
    return {
      stop: async () => {
        // The browser stops it alone if the user takes the microphone away.
        if (recorder.state !== "inactive") recorder.stop();
        await ended;
        turnOff();
        return new Blob(parts, { type: recorder.mimeType });
      },
      cancel: () => {
        if (recorder.state !== "inactive") recorder.stop();
        turnOff();
      },
    };
  } catch (error) {
    turnOff();
    throw error;
  }
}
