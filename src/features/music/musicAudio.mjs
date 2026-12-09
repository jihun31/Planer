export function createMusicPlayer() {
  let stopCurrent;

  function play(events, onEnd, onError) {
    stopCurrent?.();
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Audio) throw new Error('이 브라우저는 소리 예시 재생을 지원하지 않아요.');
    const context = new Audio();
    const stop = () => {
      if (stopCurrent !== stop) return;
      stopCurrent = undefined;
      void context.close().catch(() => {});
      onEnd();
    };
    stopCurrent = stop;
    context.resume().then(() => {
      if (stopCurrent !== stop) return;
      const start = context.currentTime + .045;
      const output = context.createGain();
      output.gain.value = .7;
      output.connect(context.destination);
      let last;
      let lastEnd = 0;
      for (const { beat, notes, length, sound } of events) {
        const at = start + beat * .8;
        const end = at + length * .8;
        for (const midi of notes) {
          const voice = context.createOscillator();
          const envelope = context.createGain();
          voice.type = sound === 'beat' ? 'sine' : 'triangle';
          const hz = 440 * 2 ** ((midi - 69) / 12);
          voice.frequency.setValueAtTime(hz, at);
          if (sound === 'beat') voice.frequency.exponentialRampToValueAtTime(hz / 2, end);
          envelope.gain.setValueAtTime(.001, at);
          envelope.gain.linearRampToValueAtTime(.15 / Math.sqrt(notes.length), at + .018);
          envelope.gain.exponentialRampToValueAtTime(.001, end);
          voice.connect(envelope);
          envelope.connect(output);
          voice.start(at);
          voice.stop(end + .015);
          if (end >= lastEnd) { last = voice; lastEnd = end; }
        }
      }
      if (last) last.onended = stop;
      else stop();
    }).catch(error => {
      if (stopCurrent !== stop) return;
      stop();
      onError(error);
    });
    return stop;
  }

  return { play, stop: () => stopCurrent?.() };
}
