/**
 * Procedurele Web Audio API geluidsmodule voor LAN-PLAN.
 * Geen externe audiobestanden; zachte, tactiele feedback bij klikken, patchen, pingen en resetten.
 */

export function createLanAudio({ muted = false } = {}) {
  let isMutedState = Boolean(muted);
  let ctx = null;

  function ensureContext() {
    if (isMutedState) return null;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function tone({
    freqStart = 440,
    freqEnd = freqStart,
    duration = 0.08,
    type = 'sine',
    gain = 0.08,
    delay = 0,
  }) {
    const audio = ensureContext();
    if (!audio) return;
    const now = audio.currentTime + delay;
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(audio.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    isMuted: () => isMutedState,
    setMuted: (val) => {
      isMutedState = Boolean(val);
    },
    toggleMute: () => {
      isMutedState = !isMutedState;
      return isMutedState;
    },
    playPlugIn() {
      tone({ freqStart: 190, freqEnd: 430, duration: 0.055, type: 'triangle', gain: 0.09 });
    },
    playUnplug() {
      tone({ freqStart: 350, freqEnd: 170, duration: 0.055, type: 'triangle', gain: 0.07 });
    },
    playLockClick() {
      tone({ freqStart: 520, freqEnd: 660, duration: 0.05, type: 'sine', gain: 0.07 });
      tone({ freqStart: 780, freqEnd: 880, duration: 0.06, type: 'sine', gain: 0.05, delay: 0.04 });
    },
    playPingHop(step = 0) {
      const notes = [440, 523.25, 659.25, 783.99, 880];
      const f = notes[step % notes.length];
      tone({ freqStart: f, freqEnd: f * 1.02, duration: 0.09, type: 'sine', gain: 0.06 });
    },
    playVictory(stars = 3) {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      const count = Math.min(notes.length, 1 + stars);
      for (let i = 0; i < count; i++) {
        tone({
          freqStart: notes[i],
          duration: 0.18,
          type: 'triangle',
          gain: 0.09,
          delay: i * 0.085,
        });
      }
    },
    playMistake() {
      tone({ freqStart: 220, freqEnd: 155, duration: 0.14, type: 'triangle', gain: 0.08 });
    },
    playReset() {
      tone({ freqStart: 320, freqEnd: 240, duration: 0.12, type: 'sawtooth', gain: 0.05, delay: 0 });
      tone({ freqStart: 240, freqEnd: 150, duration: 0.18, type: 'sawtooth', gain: 0.05, delay: 0.12 });
    },
    playMilestone() {
      tone({ freqStart: 587.33, duration: 0.1, type: 'sine', gain: 0.065, delay: 0 });
      tone({ freqStart: 880, duration: 0.14, type: 'triangle', gain: 0.065, delay: 0.07 });
    },
    playUndo() {
      tone({ freqStart: 420, freqEnd: 310, duration: 0.06, type: 'sine', gain: 0.06 });
    },
  };
}
