import type { PreviewPlayerSnapshot, RankedSong } from '../types';

export interface PreviewPlayerController {
  subscribe: (listener: (snapshot: PreviewPlayerSnapshot) => void) => () => void;
  toggle: (song: RankedSong, options?: { allowSynth?: boolean }) => Promise<void>;
  toggleSound: (song: RankedSong) => Promise<void>;
  follow: (song?: RankedSong) => Promise<void>;
  stop: () => void;
  seek: (seconds: number) => void;
  destroy: () => void;
}

export const PREVIEW_SECONDS = 30;
export const IDLE_PREVIEW: PreviewPlayerSnapshot = {
  activeSongId: null,
  isPlaying: false,
  muted: true,
  currentTime: 0,
  duration: PREVIEW_SECONDS,
  mode: 'idle',
  amplitude: 0,
};

export function isPlaybackEngaged(snapshot: PreviewPlayerSnapshot): boolean {
  return snapshot.isPlaying || (snapshot.mode === 'idle' && snapshot.activeSongId !== null);
}

type AudioContextConstructor = new () => AudioContext;

interface SynthSession {
  kind: 'synth';
  context: AudioContext;
  master: GainNode;
  origin: number;
  offset: number;
}

interface AudioChannel {
  element: HTMLAudioElement;
  context?: AudioContext;
  meter?: ReturnType<typeof connectMeter>;
}

interface AudioSession {
  kind: 'audio';
  channel: AudioChannel;
  offset: number;
  live: boolean;
}

type Session = (SynthSession | AudioSession) & { meter?: ReturnType<typeof connectMeter> };

interface Voicing {
  rootMidi: number;
  chords: number[][];
  scale: number[];
  tempo: number;
}

const PROGRESSIONS: Array<{ scale: number[]; chords: number[][] }> = [
  {
    scale: [0, 2, 4, 7, 9],
    chords: [
      [0, 4, 7, 11, 14],
      [9, 12, 16, 19, 23],
      [5, 9, 12, 16, 19],
      [7, 11, 14, 17, 21],
    ],
  },
  {
    scale: [0, 2, 3, 5, 7, 9, 10],
    chords: [
      [0, 3, 7, 10, 14],
      [5, 9, 12, 15, 19],
      [10, 14, 17, 21, 24],
      [3, 7, 10, 14, 17],
    ],
  },
  {
    scale: [0, 2, 4, 7, 9],
    chords: [
      [0, 4, 7, 11, 14],
      [5, 9, 12, 16, 19],
      [2, 5, 9, 12, 16],
      [7, 11, 14, 17, 21],
    ],
  },
  {
    scale: [0, 2, 3, 5, 7, 9, 10],
    chords: [
      [0, 3, 7, 10, 14],
      [8, 12, 15, 19, 22],
      [5, 8, 12, 15, 19],
      [7, 10, 14, 17, 21],
    ],
  },
];

function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

function voicingFor(seed: number): Voicing {
  const rand = seededRandom(seed);
  const progression = PROGRESSIONS[Math.floor(rand() * PROGRESSIONS.length)];
  const rotation = Math.floor(rand() * progression.chords.length);
  return {
    rootMidi: 45 + Math.floor(rand() * 8),
    chords: progression.chords.map((_, index) => progression.chords[(index + rotation) % progression.chords.length]),
    scale: progression.scale,
    tempo: 62 + Math.floor(rand() * 16),
  };
}

function audioContextConstructor(): AudioContextConstructor | null {
  if (typeof window === 'undefined') return null;
  const scope = window as unknown as { AudioContext?: AudioContextConstructor; webkitAudioContext?: AudioContextConstructor };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

function canPlayAudioElement(): boolean {
  return typeof window !== 'undefined' && typeof window.Audio === 'function';
}

function envelope(gain: AudioParam, start: number, attack: number, peak: number, hold: number, release: number): void {
  gain.setValueAtTime(0, start);
  gain.linearRampToValueAtTime(peak, start + attack);
  gain.setValueAtTime(peak, start + attack + hold);
  gain.exponentialRampToValueAtTime(0.0001, start + attack + hold + release);
}

function scheduleSynth(context: AudioContext, destination: AudioNode, seed: number, offset: number): void {
  const voicing = voicingFor(seed);
  const rand = seededRandom(seed ^ 0x5bd1e995);
  const beat = 60 / voicing.tempo;
  const chordLength = beat * 4;
  const now = context.currentTime + 0.05;

  const padFilter = context.createBiquadFilter();
  padFilter.type = 'lowpass';
  padFilter.frequency.value = 1400;
  padFilter.Q.value = 0.4;
  padFilter.connect(destination);

  const delay = context.createDelay(2);
  delay.delayTime.value = beat * 0.75;
  const feedback = context.createGain();
  feedback.gain.value = 0.32;
  const delayFilter = context.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 2200;
  delay.connect(delayFilter);
  delayFilter.connect(feedback);
  feedback.connect(delay);
  delayFilter.connect(destination);

  const pluckBus = context.createGain();
  pluckBus.gain.value = 1;
  pluckBus.connect(padFilter);
  pluckBus.connect(delay);

  const playTone = (
    frequency: number,
    at: number,
    duration: number,
    options: { type: OscillatorType; peak: number; attack: number; release: number; detune?: number; bus: AudioNode },
  ) => {
    const sustainEnd = at + options.attack + duration;
    if (sustainEnd <= offset || at >= PREVIEW_SECONDS) return;
    const joinedLate = offset > at;
    const attack = joinedLate ? 0.15 : options.attack;
    const hold = joinedLate ? Math.max(0, sustainEnd - offset - attack) : duration;
    const start = now + Math.max(0, at - offset);
    const oscillator = context.createOscillator();
    oscillator.type = options.type;
    oscillator.frequency.value = frequency;
    oscillator.detune.value = options.detune ?? 0;
    const gain = context.createGain();
    envelope(gain.gain, start, attack, options.peak, hold, options.release);
    oscillator.connect(gain);
    gain.connect(options.bus);
    oscillator.start(start);
    oscillator.stop(start + attack + hold + options.release + 0.05);
  };

  for (let chordIndex = 0; chordIndex * chordLength < PREVIEW_SECONDS; chordIndex += 1) {
    const chord = voicing.chords[chordIndex % voicing.chords.length];
    const at = chordIndex * chordLength;
    chord.slice(0, 4).forEach((interval, voice) => {
      const frequency = midiToFrequency(voicing.rootMidi + 12 + interval);
      playTone(frequency, at, chordLength * 0.7, { type: 'sine', peak: 0.05, attack: 1.4, release: 1.8, bus: padFilter });
      playTone(frequency, at, chordLength * 0.7, {
        type: 'triangle',
        peak: 0.022,
        attack: 1.6,
        release: 1.8,
        detune: voice % 2 === 0 ? 7 : -7,
        bus: padFilter,
      });
    });
    playTone(midiToFrequency(voicing.rootMidi + chord[0]), at, chordLength * 0.8, {
      type: 'sine',
      peak: 0.07,
      attack: 0.6,
      release: 1.2,
      bus: padFilter,
    });

    for (let step = 0; step < 8; step += 1) {
      if (rand() < 0.28) continue;
      const degree = voicing.scale[Math.floor(rand() * voicing.scale.length)];
      const octave = rand() < 0.35 ? 36 : 24;
      const nearest = chord.reduce((best, interval) =>
        Math.abs((interval % 12) - degree) < Math.abs((best % 12) - degree) ? interval : best,
      );
      const pitch = voicing.rootMidi + octave + (rand() < 0.6 ? nearest % 12 : degree);
      playTone(midiToFrequency(pitch), at + step * (beat / 2), 0.05, {
        type: 'triangle',
        peak: 0.03 + rand() * 0.015,
        attack: 0.012,
        release: 1.1,
        bus: pluckBus,
      });
    }
  }
}

function connectMeter(context: AudioContext, source: AudioNode) {
  const meter = context.createAnalyser();
  const output = context.createGain();
  output.gain.value = 0;
  meter.fftSize = 256;
  source.connect(meter);
  meter.connect(output);
  output.connect(context.destination);
  const samples = new Float32Array(meter.fftSize);
  const sample = () => {
    meter.getFloatTimeDomainData(samples);
    let power = 0;
    for (const value of samples) power += value * value;
    return Math.min(1, Math.sqrt(power / samples.length));
  };
  return { output, sample };
}

export function createPreviewPlayer(): PreviewPlayerController {
  const listeners = new Set<(snapshot: PreviewPlayerSnapshot) => void>();
  let snapshot = IDLE_PREVIEW;
  let session: Session | null = null;
  let metered: AudioChannel | null = null;
  let plain: AudioChannel | null = null;
  let activeSong: RankedSong | null = null;
  let pausedAt = 0;
  let interval: ReturnType<typeof setInterval> | null = null;
  let generation = 0;
  let destroyed = false;

  const emit = (patch: Partial<PreviewPlayerSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener(snapshot));
  };

  const applyMute = (muted: boolean) => {
    if (session?.kind === 'audio') session.channel.element.muted = muted;
    if (session?.meter) session.meter.output.gain.value = muted ? 0 : 1;
  };

  const elapsed = (): number => {
    if (!session) return pausedAt;
    if (session.kind === 'audio') return session.channel.element.currentTime;
    return session.offset + Math.max(0, session.context.currentTime - session.origin);
  };

  const stopClock = () => {
    if (interval !== null) clearInterval(interval);
    interval = null;
  };

  const releaseSession = () => {
    const current = session;
    session = null;
    if (!current) return;
    if (current.kind === 'audio') {
      const { element } = current.channel;
      element.pause();
      element.removeAttribute('src');
      element.load();
      return;
    }
    const { context, master } = current;
    try {
      master.gain.cancelScheduledValues(context.currentTime);
      master.gain.setValueAtTime(master.gain.value, context.currentTime);
      master.gain.linearRampToValueAtTime(0, context.currentTime + 0.08);
    } catch {
      master.gain.value = 0;
    }
    setTimeout(() => {
      context.close().catch(() => undefined);
    }, 120);
  };

  const clear = (muted = snapshot.muted) => {
    generation += 1;
    stopClock();
    releaseSession();
    activeSong = null;
    pausedAt = 0;
    emit({ ...IDLE_PREVIEW, muted });
  };

  const stop = () => clear(true);

  const tick = () => {
    if (!session) return;
    const time = Math.min(snapshot.duration, elapsed());
    if (time >= snapshot.duration - 0.02) {
      clear();
      return;
    }
    const rms = session.meter?.sample() ?? 0;
    emit({ currentTime: time, amplitude: snapshot.amplitude * 0.65 + rms * 0.35 });
  };

  const startClock = () => {
    stopClock();
    interval = setInterval(tick, 50);
  };

  const pause = () => {
    pausedAt = Math.min(snapshot.duration, elapsed());
    generation += 1;
    stopClock();
    releaseSession();
    emit({ isPlaying: false, currentTime: pausedAt, amplitude: 0 });
  };

  const startSynth = async (song: RankedSong, offset: number, token: number): Promise<boolean> => {
    const Context = audioContextConstructor();
    if (!Context) return false;
    const context = new Context();
    const master = context.createGain();
    master.gain.value = 0;
    session = { kind: 'synth', context, master, origin: context.currentTime, offset, meter: connectMeter(context, master) };
    applyMute(snapshot.muted);
    if (context.state === 'suspended') await context.resume();
    if (token !== generation) return true;
    const start = context.currentTime;
    master.gain.setValueAtTime(0, start);
    master.gain.linearRampToValueAtTime(0.55, start + (offset > 0 ? 0.25 : 0.9));
    const fadeAt = Math.max(start + 0.3, start + (PREVIEW_SECONDS - offset) - 1.5);
    master.gain.setValueAtTime(0.55, fadeAt);
    master.gain.linearRampToValueAtTime(0, start + (PREVIEW_SECONDS - offset));
    scheduleSynth(context, master, song.audioSeed, offset);
    session.origin = start;
    emit({ activeSongId: song.id, isPlaying: true, currentTime: offset, duration: PREVIEW_SECONDS, mode: 'synth' });
    startClock();
    return true;
  };

  const openChannel = (analyze: boolean): AudioChannel => {
    const existing = analyze ? metered : plain;
    if (existing) return existing;
    const element = new window.Audio();
    element.preload = 'auto';
    const channel: AudioChannel = { element };
    const Context = analyze && audioContextConstructor();
    if (Context) {
      element.crossOrigin = 'anonymous';
      const context = new Context();
      channel.context = context;
      channel.meter = connectMeter(context, context.createMediaElementSource(element));
    }
    const owner = () => (session?.kind === 'audio' && session.channel === channel ? session : null);
    element.addEventListener('loadedmetadata', () => {
      const current = owner();
      if (!current) return;
      if (current.offset > 0) element.currentTime = current.offset;
      if (Number.isFinite(element.duration)) emit({ duration: Math.min(PREVIEW_SECONDS, element.duration) });
    });
    element.addEventListener('ended', () => {
      if (owner() && element.ended) clear();
    });
    element.addEventListener('pause', () => {
      if (owner()?.live && element.paused && !element.ended) pause();
    });
    element.addEventListener('error', () => {
      if (owner()?.live && element.error) clear();
    });
    if (analyze) metered = channel;
    else plain = channel;
    return channel;
  };

  const startAudio = async (song: RankedSong, url: string, offset: number, token: number, analyze: boolean): Promise<void> => {
    const channel = openChannel(analyze);
    const current: Session = { kind: 'audio', channel, offset, live: false, meter: channel.meter };
    session = current;
    applyMute(snapshot.muted);
    channel.element.src = url;
    emit({ activeSongId: song.id, isPlaying: true, currentTime: offset, duration: PREVIEW_SECONDS, mode: 'audio' });
    const resume = channel.context?.state === 'suspended' ? channel.context.resume() : undefined;
    await Promise.all([channel.element.play(), resume]);
    if (token !== generation || session !== current) return;
    current.live = true;
    startClock();
  };

  const play = async (song: RankedSong, options: { offset?: number; allowSynth?: boolean; muted?: boolean } = {}) => {
    const resume = activeSong?.id === song.id && pausedAt < PREVIEW_SECONDS - 0.05;
    const { offset = resume ? pausedAt : 0, allowSynth = song.source === 'demo', muted = snapshot.muted } = options;
    const token = ++generation;
    stopClock();
    releaseSession();
    activeSong = song;
    pausedAt = offset;
    emit({ ...IDLE_PREVIEW, muted, activeSongId: song.id, currentTime: offset });
    try {
      if (song.previewUrl && canPlayAudioElement()) {
        if (audioContextConstructor()) {
          try {
            await startAudio(song, song.previewUrl, offset, token, true);
            return;
          } catch {
            if (token !== generation) return;
            releaseSession();
          }
        }
        await startAudio(song, song.previewUrl, offset, token, false);
        return;
      }
      if (!song.previewUrl && song.source !== 'apple-music' && allowSynth && await startSynth(song, offset, token)) return;
      if (token === generation) clear();
    } catch {
      if (token === generation) clear();
    }
  };

  return {
    subscribe(listener) {
      listeners.add(listener);
      listener(snapshot);
      return () => {
        listeners.delete(listener);
      };
    },
    async toggle(song, options) {
      if (destroyed) return;
      if (activeSong?.id === song.id && snapshot.isPlaying) {
        pause();
        return;
      }
      await play(song, options);
    },
    async toggleSound(song) {
      if (destroyed || !song.previewUrl) return;
      if (activeSong?.id === song.id && isPlaybackEngaged(snapshot)) {
        const muted = !snapshot.muted;
        applyMute(muted);
        emit({ muted });
        return;
      }
      await play(song, { muted: false });
    },
    async follow(song) {
      if (destroyed || activeSong?.id === song?.id) return;
      const betweenPreviews = !snapshot.muted && !activeSong;
      if (!isPlaybackEngaged(snapshot) && !betweenPreviews) return;
      if (!song || (!song.previewUrl && song.source !== 'demo')) {
        clear();
        return;
      }
      await play(song);
    },
    stop,
    seek(seconds) {
      if (destroyed || !activeSong) return;
      const target = Math.min(Math.max(0, seconds), snapshot.duration - 0.05);
      if (!snapshot.isPlaying || !session) {
        pausedAt = target;
        emit({ currentTime: target });
        return;
      }
      if (session.kind === 'audio') {
        session.channel.element.currentTime = target;
        emit({ currentTime: target });
        return;
      }
      void play(activeSong, { offset: target, allowSynth: true });
    },
    destroy() {
      if (destroyed) return;
      stop();
      destroyed = true;
      listeners.clear();
      for (const channel of [metered, plain]) channel?.context?.close().catch(() => undefined);
      metered = plain = null;
    },
  };
}
