import {
  createTranscriptionSession,
  type LiveTranscription,
  openLiveTranscription,
} from '@ismou-workspace/artemis-contracts/client';

/** Hands the microphone's samples over, a tenth of a second or so at a time. */
const CAPTURE_WORKLET = `
registerProcessor('capture', class extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(2048);
    this.length = 0;
  }
  process([input]) {
    const channel = input[0];
    if (!channel) return true;
    this.samples.set(channel, this.length);
    this.length += channel.length;
    if (this.length + channel.length > this.samples.length) {
      this.port.postMessage(this.samples.slice(0, this.length));
      this.length = 0;
    }
    return true;
  }
});
`;

/** The microphone's samples, to the transcription; what stops it is returned. */
function capture(
  microphone: MediaStream,
  live: LiveTranscription,
  onError: (error: unknown) => void,
) {
  const context = new AudioContext();
  const url = URL.createObjectURL(new Blob([CAPTURE_WORKLET], { type: 'text/javascript' }));
  let stopped = false;
  context.audioWorklet
    .addModule(url)
    .then(() => {
      if (stopped) return;
      const node = new AudioWorkletNode(context, 'capture', { numberOfOutputs: 0 });
      node.port.onmessage = ({ data }: MessageEvent<Float32Array>) =>
        live.append(data, context.sampleRate);
      context.createMediaStreamSource(microphone).connect(node);
      void context.resume();
    })
    .catch((error: unknown) => {
      if (!stopped) onError(error);
    })
    .finally(() => URL.revokeObjectURL(url));
  return () => {
    if (stopped) return;
    stopped = true;
    void context.close();
  };
}

/** Dictation written as it is spoken, heard by OpenAI. */
export function listen(
  microphone: MediaStream,
  handlers: { onText: (text: string) => void; onError: (error: unknown) => void },
) {
  const live = openLiveTranscription(async () => (await createTranscriptionSession()).secret, {
    onText: handlers.onText,
    onError: (error) => {
      stop();
      handlers.onError(error);
    },
  });
  const stop = capture(microphone, live, (error) => {
    live.cancel();
    handlers.onError(error);
  });
  return {
    finish: () => {
      stop();
      return live.finish();
    },
    cancel: () => {
      stop();
      live.cancel();
    },
  };
}
