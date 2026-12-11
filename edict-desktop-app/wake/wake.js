// Local activation by voice: Vosk limited to the activation phrases. Receives the model and the phrases from the main
// process, listens to the microphone and reports only "heard" (with the last seconds of audio) or an error code.
"use strict";
(() => {
  const host = window.edictWake;
  const SAMPLE_RATE = 16000,
    RECENT_SECONDS = 3;
  let listening = null;

  async function start({ model: bytes, grammar }) {
    const url = URL.createObjectURL(
      new Blob([bytes], { type: "application/gzip" }),
    );
    const model = new Vosk.Model(url, -2);
    await new Promise((resolve, reject) => {
      model.on("load", (message) =>
        message.result ? resolve() : reject(new Error("model_failed")),
      );
      model.on("error", () => reject(new Error("model_failed")));
    }).finally(() => URL.revokeObjectURL(url));
    const recognizer = new model.KaldiRecognizer(
      SAMPLE_RATE,
      JSON.stringify(grammar),
    );
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    }).catch((error) => {
      model.terminate();
      throw error;
    });
    const context = new AudioContext({ sampleRate: SAMPLE_RATE });
    const source = context.createMediaStreamSource(stream),
      processor = context.createScriptProcessor(4096, 1, 1),
      silent = context.createGain();
    silent.gain.value = 0;
    const recent = [];
    let recentSamples = 0,
      done = false;
    const stop = () => {
      if (done) return;
      done = true;
      processor.onaudioprocess = null;
      source.disconnect();
      processor.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
      recognizer.remove();
      model.terminate();
    };
    // An activation is the name said with confidence at the start of what was said: alone, after an activation word
    // ("ei", "oi", "olá"...) or after a very short noise. "Filosofia", "o sofá" or a sentence that mentions Sofia in
    // the middle are not (checked with synthetic speech: 5 activations heard, 5 look-alike sentences ignored).
    const prefixes = new Set(
      grammar
        .flatMap((phrase) => phrase.split(" "))
        .filter((word) => word !== "sofia" && word !== "[unk]"),
    );
    const isActivation = (words) => {
      if (!Array.isArray(words)) return false;
      const index = words.findIndex(
        (word) => word.word === "sofia" && word.conf >= 0.9,
      );
      if (index < 0) return false;
      const before = words[index - 1];
      // "Ei" is not in the model's vocabulary and comes as a short [unk]; "filosofia" or a sentence before the name is longer.
      return (
        !before ||
        prefixes.has(before.word) ||
        (before.word === "[unk]" && before.end - before.start <= 0.35)
      );
    };
    const heard = (words) => {
      // Development only: what the recognizer heard (activation words or [unk], never free text), to tune the rule.
      if (Array.isArray(words) && words.some((word) => word.word === "sofia"))
        host.debug(
          words.map((word) => ({
            word: word.word,
            conf: word.conf,
            start: word.start,
            end: word.end,
          })),
        );
      if (done || !isActivation(words)) return;
      const audio = recent.map((chunk) => chunk.slice().buffer);
      stop();
      listening = null;
      host.heard(audio);
    };
    recognizer.setWords(true);
    // Only final results: partial ones guess too early and turn ordinary sentences into "sofia".
    recognizer.on("result", (message) =>
      heard(message.result && message.result.result),
    );
    processor.onaudioprocess = (event) => {
      const input = event.inputBuffer.getChannelData(0);
      recognizer.acceptWaveformFloat(input.slice(), SAMPLE_RATE);
      const pcm = new Int16Array(input.length);
      for (let index = 0; index < input.length; index++) {
        const sample = Math.max(-1, Math.min(1, input[index]));
        pcm[index] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      }
      recent.push(pcm);
      recentSamples += pcm.length;
      while (recentSamples - recent[0].length >= RECENT_SECONDS * SAMPLE_RATE)
        recentSamples -= recent.shift().length;
    };
    source.connect(processor);
    processor.connect(silent);
    silent.connect(context.destination);
    listening = { stop };
  }

  host.onStart((input) => {
    if (listening) return;
    start(input).catch((error) => {
      const name = error?.name;
      if (name === "NotAllowedError" || name === "NotFoundError") {
        host.failed(name);
        return;
      }
      host.failed(error?.message === "model_failed" ? "model_failed" : "unavailable");
    });
  });
  host.onStop(() => {
    listening?.stop();
    listening = null;
  });
  host.ready();
})();
