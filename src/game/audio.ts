import { getTruckAudioProfile, TruckAudioProfile } from '../data/audioProfiles';
import { GameSettings } from '../types/game';

/**
 * Heavy Diesel Truck Audio Engine for ManikganjSimulator.
 *
 * Key architecture:
 * - Layered procedural 6-cylinder diesel synthesis (combustion firing pulse envelope,
 *   low-end cylinder sawtooth + sub rumble, filtered exhaust bark noise, injector/valve
 *   clatter, turbo spool + throttle-lift wastegate flutter, deceleration engine-brake
 *   rumble, starter crank & ignition catch, shutdown sputter, air-brake hiss, reverse beep,
 *   and iconic Bangladeshi dual-tone air horn).
 * - Optional loader for user-supplied recorded audio files in public/assets/audio/
 *   (engine_idle.mp3, engine_start.mp3, horn.mp3) with SPA HTML fallback guard.
 * - Strict lifecycle silence: suspendAll() immediately zeroes gains, cancels active
 *   oscillators & timeouts, and suspends the AudioContext when exiting gameplay,
 *   pausing, switching tabs, backgrounding, or navigating away.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;

  // Procedural 6-cylinder diesel synth nodes
  private engineGain: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private engineOsc1: OscillatorNode | null = null; // primary firing harmonic
  private engineOsc2: OscillatorNode | null = null; // upper exhaust harmonic
  private engineSub: OscillatorNode | null = null; // deep crank rumble
  private engineFilter: BiquadFilterNode | null = null;
  private chugLfo: OscillatorNode | null = null;
  private chugFilterGain: GainNode | null = null;
  private pulseGain: GainNode | null = null;
  private pulseLfo: OscillatorNode | null = null;
  private pulseDepth: GainNode | null = null;

  // Exhaust bark & mechanical injector clatter noise layers
  private exhaustSrc: AudioBufferSourceNode | null = null;
  private exhaustFilter: BiquadFilterNode | null = null;
  private exhaustGain: GainNode | null = null;
  private clatterSrc: AudioBufferSourceNode | null = null;
  private clatterFilter: BiquadFilterNode | null = null;
  private clatterGain: GainNode | null = null;

  // Turbo whistle & wastegate flutter
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  // Real uploaded engine recordings (cached by URL) & active truck profile
  private audioBufferCache: Map<string, AudioBuffer> = new Map();
  private activeProfile: TruckAudioProfile = getTruckAudioProfile('manikganj_express');
  private idleSource: AudioBufferSourceNode | null = null;
  private idleGain: GainNode | null = null;
  private cruiseSource: AudioBufferSourceNode | null = null;
  private cruiseGain: GainNode | null = null;
  private activeOneShotSources: Set<AudioBufferSourceNode> = new Set();
  private lastLaunchTimeMs = 0;
  private lastRevTimeMs = 0;
  private usingRealRecordings = false;
  private synthStopped = false;
  private customHornBuffer: AudioBuffer | null = null;
  private customHornSource: AudioBufferSourceNode | null = null;
  private customAssetsChecked = false;
  private customAssetsLoading = false;
  public customAssetsStatus: {
    engineIdle: boolean;
    engineCruise: boolean;
    engineStart: boolean;
    engineRev: boolean;
    horn: boolean;
  } = {
    engineIdle: false,
    engineCruise: false,
    engineStart: false,
    engineRev: false,
    horn: false,
  };

  // Ambient / road / rain loops
  private roadSrc: AudioBufferSourceNode | null = null;
  private roadGain: GainNode | null = null;
  private roadFilter: BiquadFilterNode | null = null;
  private rainSrc: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private ambSrc: AudioBufferSourceNode | null = null;
  private ambientGain: GainNode | null = null;

  // Horn state
  private hornActive = false;
  private hornOscs: OscillatorNode[] = [];
  private hornGain: GainNode | null = null;
  private hornCleanupTimer: number | null = null;

  // Active one-shot timers so suspendAll() cancels everything cleanly
  private pendingTimers: Set<number> = new Set();

  // Engine state tracking
  private engineRunning = false;
  private gameplayAllowed = false;
  private prevThrottleActive = false;
  private turboBoost = 0;
  private reverseBeepAccum = 0;
  private brakeHissPlayed = false;
  private shutdownInProgress = false;
  private startSequenceActive = false;
  private startGainBoost = 1;

  private muted = false;
  private settings: Pick<
    GameSettings,
    'masterVolume' | 'engineVolume' | 'hornVolume' | 'ambientVolume' | 'sfxVolume' | 'muted'
  > = {
    masterVolume: 0.85,
    engineVolume: 0.85,
    hornVolume: 0.92,
    ambientVolume: 0.45,
    sfxVolume: 0.85,
    muted: false,
  };

  private initialized = false;
  private noiseBuffer: AudioBuffer | null = null;
  private whiteNoiseBuffer: AudioBuffer | null = null;

  public isEngineRunning(): boolean {
    return this.engineRunning;
  }

  public unlock() {
    this.gameplayAllowed = true;
    if (this.initialized) {
      if (this.ctx && this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {});
      }
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.masterGain.gain.setValueAtTime(
          this.settings.muted ? 0 : this.settings.masterVolume,
          this.ctx.currentTime
        );
      }
      return;
    }

    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      this.ctx = new AudioCtx();
      if (this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {});
      }

      // Dynamics compressor for punchy, distortion-free diesel + horn on phone speakers
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16;
      this.compressor.knee.value = 16;
      this.compressor.ratio.value = 6.5;
      this.compressor.attack.value = 0.004;
      this.compressor.release.value = 0.12;
      this.compressor.connect(this.ctx.destination);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.settings.muted ? 0 : this.settings.masterVolume;
      this.masterGain.connect(this.compressor);

      // Pink-ish noise buffer (road roll, rain, exhaust bark, air brake)
      const bufSize = this.ctx.sampleRate * 2;
      this.noiseBuffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const pink = this.noiseBuffer.getChannelData(0);
      let lastOut = 0;
      for (let i = 0; i < bufSize; i++) {
        const white = Math.random() * 2 - 1;
        pink[i] = (lastOut + 0.06 * white) / 1.06;
        lastOut = pink[i];
      }

      // Crisp white noise buffer (exhaust grit, injector clatter, air hiss)
      this.whiteNoiseBuffer = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const wn = this.whiteNoiseBuffer.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        wn[i] = Math.random() * 2 - 1;
      }

      // --- 1. Heavy 6-cylinder Diesel Engine Bus ---
      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0;
      this.engineGain.connect(this.masterGain);

      // Amplitude-chopper pulse node creates unmistakable diesel firing thump!
      this.pulseGain = this.ctx.createGain();
      this.pulseGain.gain.value = 0.78;
      this.pulseGain.connect(this.engineGain);

      this.pulseLfo = this.ctx.createOscillator();
      this.pulseLfo.type = 'triangle';
      this.pulseLfo.frequency.value = 16; // ~640 RPM idle firing cadence
      this.pulseDepth = this.ctx.createGain();
      this.pulseDepth.gain.value = 0.28;
      this.pulseLfo.connect(this.pulseDepth);
      this.pulseDepth.connect(this.pulseGain.gain);

      // Engine harmonic filter
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 280;
      this.engineFilter.Q.value = 2.6;
      this.engineFilter.connect(this.pulseGain);

      this.engineBus = this.ctx.createGain();
      this.engineBus.gain.value = 1;
      this.engineBus.connect(this.engineFilter);

      // Primary cylinder sawtooth
      this.engineOsc1 = this.ctx.createOscillator();
      this.engineOsc1.type = 'sawtooth';
      this.engineOsc1.frequency.value = 46;
      const g1 = this.ctx.createGain();
      g1.gain.value = 0.62;
      this.engineOsc1.connect(g1);
      g1.connect(this.engineBus);

      // Exhaust harmonic (detuned triangle/saw blend)
      this.engineOsc2 = this.ctx.createOscillator();
      this.engineOsc2.type = 'triangle';
      this.engineOsc2.frequency.value = 92;
      const g2 = this.ctx.createGain();
      g2.gain.value = 0.45;
      this.engineOsc2.connect(g2);
      g2.connect(this.engineBus);

      // Deep diesel sub-crank rumble
      this.engineSub = this.ctx.createOscillator();
      this.engineSub.type = 'square';
      this.engineSub.frequency.value = 23;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.5;
      this.engineSub.connect(subGain);
      subGain.connect(this.engineBus);

      // Secondary chug LFO modulating filter cutoff for warm growl
      this.chugLfo = this.ctx.createOscillator();
      this.chugLfo.type = 'sine';
      this.chugLfo.frequency.value = 8;
      this.chugFilterGain = this.ctx.createGain();
      this.chugFilterGain.gain.value = 75;
      this.chugLfo.connect(this.chugFilterGain);
      this.chugFilterGain.connect(this.engineFilter.frequency);

      // Filtered exhaust bark noise layer
      this.exhaustSrc = this.ctx.createBufferSource();
      this.exhaustSrc.buffer = this.noiseBuffer;
      this.exhaustSrc.loop = true;
      this.exhaustFilter = this.ctx.createBiquadFilter();
      this.exhaustFilter.type = 'bandpass';
      this.exhaustFilter.frequency.value = 180;
      this.exhaustFilter.Q.value = 1.6;
      this.exhaustGain = this.ctx.createGain();
      this.exhaustGain.gain.value = 0.16;
      this.exhaustSrc.connect(this.exhaustFilter);
      this.exhaustFilter.connect(this.exhaustGain);
      this.exhaustGain.connect(this.pulseGain);

      // Injector / valve mechanical diesel clatter (subtle crisp knock)
      this.clatterSrc = this.ctx.createBufferSource();
      this.clatterSrc.buffer = this.whiteNoiseBuffer;
      this.clatterSrc.loop = true;
      this.clatterFilter = this.ctx.createBiquadFilter();
      this.clatterFilter.type = 'bandpass';
      this.clatterFilter.frequency.value = 920;
      this.clatterFilter.Q.value = 2.1;
      this.clatterGain = this.ctx.createGain();
      this.clatterGain.gain.value = 0.04;
      this.clatterSrc.connect(this.clatterFilter);
      this.clatterFilter.connect(this.clatterGain);
      this.clatterGain.connect(this.pulseGain);

      // Turbo spool whistle
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 620;
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);

      this.engineOsc1.start();
      this.engineOsc2.start();
      this.engineSub.start();
      this.chugLfo.start();
      this.pulseLfo.start();
      this.exhaustSrc.start();
      this.clatterSrc.start();
      this.turboOsc.start();

      // --- 2. Road / Tire Rolling Noise ---
      this.roadSrc = this.ctx.createBufferSource();
      this.roadSrc.buffer = this.noiseBuffer;
      this.roadSrc.loop = true;
      this.roadFilter = this.ctx.createBiquadFilter();
      this.roadFilter.type = 'bandpass';
      this.roadFilter.frequency.value = 320;
      this.roadFilter.Q.value = 0.85;
      this.roadGain = this.ctx.createGain();
      this.roadGain.gain.value = 0;
      this.roadSrc.connect(this.roadFilter);
      this.roadFilter.connect(this.roadGain);
      this.roadGain.connect(this.masterGain);
      this.roadSrc.start();

      // --- 3. Rain Ambient Loop ---
      this.rainSrc = this.ctx.createBufferSource();
      this.rainSrc.buffer = this.noiseBuffer;
      this.rainSrc.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 1280;
      rainFilter.Q.value = 0.65;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      this.rainSrc.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      this.rainSrc.start();

      // --- 4. Outdoor Breeze Bed ---
      this.ambSrc = this.ctx.createBufferSource();
      this.ambSrc.buffer = this.noiseBuffer;
      this.ambSrc.loop = true;
      const ambFilter = this.ctx.createBiquadFilter();
      ambFilter.type = 'lowpass';
      ambFilter.frequency.value = 260;
      this.ambientGain = this.ctx.createGain();
      this.ambientGain.gain.value = 0;
      this.ambSrc.connect(ambFilter);
      ambFilter.connect(this.ambientGain);
      this.ambientGain.connect(this.masterGain);
      this.ambSrc.start();

      this.initialized = true;
      void this.tryLoadCustomAudioSamples();
    } catch {
      // Fail gracefully on restricted browsers
    }
  }

  /** Switch active truck audio profile cleanly without duplicate loops */
  public setVehicleProfile(vehicleId: string) {
    this.activeProfile = getTruckAudioProfile(vehicleId);
    if (!this.initialized || !this.ctx || !this.engineGain) return;
    this.startRecordedLoopsForProfile();
  }

  /** Loader for the real uploaded engine MP3 recordings in public/assets/audio/ */
  private async tryLoadCustomAudioSamples() {
    if (this.customAssetsChecked || this.customAssetsLoading || !this.ctx || !this.engineGain) return;
    this.customAssetsLoading = true;

    const loadBuf = async (url: string): Promise<AudioBuffer | null> => {
      const cached = this.audioBufferCache.get(url);
      if (cached) return cached;
      try {
        const res = await fetch(url);
        if (!res.ok) return null;
        const ct = res.headers.get('content-type') ?? '';
        if (ct.includes('text/html')) return null; // Avoid SPA fallback HTML
        const ab = await res.arrayBuffer();
        if (!this.ctx) return null;
        const decoded = await this.ctx.decodeAudioData(ab);
        this.audioBufferCache.set(url, decoded);
        return decoded;
      } catch {
        return null;
      }
    };

    const profile = this.activeProfile;
    const uniqueUrls = Array.from(
      new Set([
        profile.idleUrl,
        profile.cruiseUrl,
        profile.launchUrl,
        profile.revUrl,
        './assets/audio/diesel_heavy_idle.mp3',
        './assets/audio/engine_cruise.mp3',
        './assets/audio/truck_start_moving.mp3',
        './assets/audio/vintage_truck_rev.mp3',
      ])
    );
    await Promise.all(uniqueUrls.map((u) => loadBuf(u)));

    this.customAssetsLoading = false;
    this.customAssetsChecked = true;
    this.customAssetsStatus.engineIdle = this.audioBufferCache.has('./assets/audio/diesel_heavy_idle.mp3');
    this.customAssetsStatus.engineCruise = this.audioBufferCache.has('./assets/audio/engine_cruise.mp3');
    this.customAssetsStatus.engineStart = this.audioBufferCache.has('./assets/audio/truck_start_moving.mp3');
    this.customAssetsStatus.engineRev = this.audioBufferCache.has('./assets/audio/vintage_truck_rev.mp3');

    this.startRecordedLoopsForProfile();
  }

  private stopRecordedLoops() {
    for (const s of [this.idleSource, this.cruiseSource]) {
      if (!s) continue;
      try {
        s.stop();
        s.disconnect();
      } catch {
        // noop
      }
    }
    this.idleSource = null;
    this.cruiseSource = null;
    if (this.idleGain) {
      try {
        this.idleGain.disconnect();
      } catch {
        // noop
      }
      this.idleGain = null;
    }
    if (this.cruiseGain) {
      try {
        this.cruiseGain.disconnect();
      } catch {
        // noop
      }
      this.cruiseGain = null;
    }
  }

  private stopAllOneShots() {
    this.activeOneShotSources.forEach((s) => {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // noop
      }
    });
    this.activeOneShotSources.clear();
  }

  private startRecordedLoopsForProfile() {
    if (!this.ctx || !this.engineGain) return;
    const idleBuf = this.audioBufferCache.get(this.activeProfile.idleUrl);
    if (!idleBuf) return;

    // Stop any previous loops cleanly before starting new truck's loops
    this.stopRecordedLoops();

    // Silence procedural synth layers once real uploaded recordings are active
    if (!this.synthStopped) {
      this.synthStopped = true;
      for (const node of [
        this.engineOsc1,
        this.engineOsc2,
        this.engineSub,
        this.chugLfo,
        this.pulseLfo,
        this.exhaustSrc,
        this.clatterSrc,
      ]) {
        try {
          node?.stop();
        } catch {
          // noop
        }
      }
      if (this.turboGain) {
        try {
          this.turboGain.gain.setValueAtTime(0, this.ctx.currentTime);
        } catch {
          // noop
        }
      }
    }

    const idleGain = this.ctx.createGain();
    idleGain.gain.setValueAtTime(this.engineRunning && this.gameplayAllowed ? 0.85 : 0, this.ctx.currentTime);
    const idleSrc = this.ctx.createBufferSource();
    idleSrc.buffer = idleBuf;
    idleSrc.loop = true;
    idleSrc.playbackRate.value = this.activeProfile.basePitch;
    idleSrc.connect(idleGain);
    idleGain.connect(this.engineGain);
    idleSrc.start();
    this.idleSource = idleSrc;
    this.idleGain = idleGain;

    const cruiseBuf = this.audioBufferCache.get(this.activeProfile.cruiseUrl);
    if (cruiseBuf) {
      const cruiseGain = this.ctx.createGain();
      cruiseGain.gain.setValueAtTime(0, this.ctx.currentTime);
      const cruiseSrc = this.ctx.createBufferSource();
      cruiseSrc.buffer = cruiseBuf;
      cruiseSrc.loop = true;
      cruiseSrc.playbackRate.value = this.activeProfile.cruiseBasePitch;
      cruiseSrc.connect(cruiseGain);
      cruiseGain.connect(this.engineGain);
      cruiseSrc.start();
      this.cruiseSource = cruiseSrc;
      this.cruiseGain = cruiseGain;
    }

    this.usingRealRecordings = true;
  }

  private playOneShotBuffer(url: string, volume: number, playbackRate = 1.0, maxDurationSec = 4.2) {
    if (!this.ctx || !this.masterGain || this.muted || !this.gameplayAllowed) return;
    const buf = this.audioBufferCache.get(url);
    if (!buf) return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = playbackRate;
    const g = this.ctx.createGain();
    const now = this.ctx.currentTime;
    const dur = Math.min(buf.duration / Math.max(0.5, playbackRate), maxDurationSec);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(Math.max(0.001, volume), now + 0.06);
    g.gain.setValueAtTime(Math.max(0.001, volume), now + Math.max(0.12, dur - 0.35));
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(g);
    g.connect(this.masterGain);
    this.activeOneShotSources.add(src);
    src.onended = () => {
      this.activeOneShotSources.delete(src);
      try {
        src.disconnect();
        g.disconnect();
      } catch {
        // noop
      }
    };
    src.start(now);
    src.stop(now + dur + 0.05);
  }

  public applySettings(
    s: Pick<
      GameSettings,
      'masterVolume' | 'engineVolume' | 'hornVolume' | 'ambientVolume' | 'sfxVolume' | 'muted'
    >
  ) {
    this.settings = { ...s };
    this.muted = s.muted;
    if (this.masterGain && this.ctx) {
      const target = s.muted || !this.gameplayAllowed ? 0 : s.masterVolume;
      this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.03);
    }
  }

  /** Start the diesel engine with realistic starter-crank & ignition catch flare */
  public startEngine(withCrankSound = true) {
    this.engineRunning = true;
    this.shutdownInProgress = false;
    this.unlock();
    if (!this.ctx || !this.masterGain || this.muted) return;
    if (withCrankSound && !this.startSequenceActive) {
      this.playIgnition();
    }
  }

  /** Shut down the diesel engine with subtle sputter tail */
  public stopEngine(withShutdownSound = true) {
    if (!this.engineRunning) return;
    this.engineRunning = false;
    this.setHorn(false);
    if (withShutdownSound && this.initialized && this.ctx && this.masterGain && !this.muted && this.gameplayAllowed) {
      this.playShutdownSputter();
    } else if (this.engineGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.engineGain.gain.cancelScheduledValues(now);
      this.engineGain.gain.setValueAtTime(0, now);
    }
    if (this.turboGain && this.ctx) {
      this.turboGain.gain.setValueAtTime(0, this.ctx.currentTime);
    }
  }

  /** Reset audio state cleanly when re-entering active gameplay */
  public resetForGameplay(engineOn: boolean) {
    this.gameplayAllowed = true;
    this.brakeHissPlayed = false;
    this.reverseBeepAccum = 0.6;
    this.prevThrottleActive = false;
    this.turboBoost = 0;
    this.unlock();
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.settings.masterVolume, now);
    }
    if (engineOn) {
      this.startEngine(true);
    } else {
      this.engineRunning = false;
      this.silenceAllGainsImmediate();
    }
  }

  /**
   * CRITICAL: Immediate total silence when exiting gameplay, pausing, switching apps,
   * tab hiding, pagehide, beforeunload, or back navigation.
   */
  public suspendAll() {
    this.gameplayAllowed = false;
    this.hornActive = false;
    this.startSequenceActive = false;
    this.shutdownInProgress = false;
    this.startGainBoost = 1;
    this.brakeHissPlayed = false;

    // Cancel all queued timers
    if (this.hornCleanupTimer !== null) {
      window.clearTimeout(this.hornCleanupTimer);
      this.hornCleanupTimer = null;
    }
    this.pendingTimers.forEach((tid) => window.clearTimeout(tid));
    this.pendingTimers.clear();

    // Immediately stop horn oscillators & any active recorded one-shots
    this.forceStopHornNodes();
    this.stopAllOneShots();

    // Zero all gain nodes immediately with NO tail
    this.silenceAllGainsImmediate();

    // Suspend Web Audio clock so zero sound or CPU burn occurs off-screen
    if (this.ctx && this.ctx.state === 'running') {
      void this.ctx.suspend().catch(() => {});
    }
  }

  /** Resume audio context when returning to active gameplay screen */
  public resumeIfAllowed(isPlaying: boolean) {
    if (!isPlaying) return;
    this.gameplayAllowed = true;
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : this.settings.masterVolume, now);
    }
  }

  private silenceAllGainsImmediate() {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const gains = [
      this.masterGain,
      this.engineGain,
      this.idleGain,
      this.cruiseGain,
      this.turboGain,
      this.roadGain,
      this.rainGain,
      this.ambientGain,
      this.hornGain,
    ];
    for (const g of gains) {
      if (!g) continue;
      try {
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(0, now);
      } catch {
        // noop
      }
    }
  }

  private scheduleTimer(fn: () => void, ms: number) {
    const id = window.setTimeout(() => {
      this.pendingTimers.delete(id);
      fn();
    }, ms);
    this.pendingTimers.add(id);
  }

  /** Realistic heavy truck starter-motor crank + diesel catch flare */
  private playIgnition() {
    if (!this.ctx || !this.masterGain || this.muted || !this.gameplayAllowed) return;
    this.startSequenceActive = true;
    this.startGainBoost = 0.25;

    const launchBuf = this.audioBufferCache.get(this.activeProfile.launchUrl);
    if (launchBuf) {
      this.playOneShotBuffer(
        this.activeProfile.launchUrl,
        this.settings.engineVolume * 0.72 * this.activeProfile.launchGainScale,
        0.95,
        3.2
      );
      this.scheduleTimer(() => {
        this.startSequenceActive = false;
        this.startGainBoost = 1;
      }, 1500);
      return;
    }

    const now = this.ctx.currentTime;
    // Starter crank pulses (chuh-chuh-chuh-VROOM)
    for (let i = 0; i < 4; i++) {
      const t0 = now + i * 0.135;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(72 + i * 5, t0);
      osc.frequency.exponentialRampToValueAtTime(42, t0 + 0.095);

      const filt = this.ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.value = 260;
      filt.Q.value = 2.0;

      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(this.settings.engineVolume * 0.24, t0 + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);

      osc.connect(filt);
      filt.connect(g);
      g.connect(this.masterGain);
      osc.start(t0);
      osc.stop(t0 + 0.12);
    }

    // Ignition catch low roar burst
    const catchTime = now + 0.54;
    if (this.noiseBuffer) {
      const ns = this.ctx.createBufferSource();
      ns.buffer = this.noiseBuffer;
      const nf = this.ctx.createBiquadFilter();
      nf.type = 'lowpass';
      nf.frequency.setValueAtTime(480, catchTime);
      nf.frequency.exponentialRampToValueAtTime(190, catchTime + 0.42);
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.001, catchTime);
      ng.gain.linearRampToValueAtTime(this.settings.engineVolume * 0.34, catchTime + 0.04);
      ng.gain.exponentialRampToValueAtTime(0.001, catchTime + 0.46);
      ns.connect(nf);
      nf.connect(ng);
      ng.connect(this.masterGain);
      ns.start(catchTime);
      ns.stop(catchTime + 0.48);
    }

    this.scheduleTimer(() => {
      this.startGainBoost = 1.28;
      this.scheduleTimer(() => {
        this.startGainBoost = 1.0;
        this.startSequenceActive = false;
      }, 360);
    }, 520);
  }

  /** Diesel engine shutdown cough & wind-down */
  private playShutdownSputter() {
    if (!this.ctx || !this.engineGain || !this.masterGain) return;
    this.shutdownInProgress = true;
    const now = this.ctx.currentTime;
    this.engineGain.gain.cancelScheduledValues(now);
    this.engineGain.gain.setTargetAtTime(0, now, 0.11);

    if (this.engineOsc1 && this.engineOsc2 && this.engineSub) {
      this.engineOsc1.frequency.setTargetAtTime(24, now, 0.12);
      this.engineOsc2.frequency.setTargetAtTime(48, now, 0.12);
      this.engineSub.frequency.setTargetAtTime(12, now, 0.12);
    }
    this.scheduleTimer(() => {
      this.shutdownInProgress = false;
    }, 450);
  }

  /** Subtle turbo wastegate blow-off flutter on throttle lift */
  private playWastegateBlowoff(boost: number) {
    if (!this.ctx || !this.masterGain || !this.whiteNoiseBuffer || this.muted || !this.gameplayAllowed) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1750, now);
    filt.frequency.exponentialRampToValueAtTime(900, now + 0.24);
    filt.Q.value = 3.2;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(this.settings.engineVolume * 0.12 * boost, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.28);
  }

  public update(
    dt: number,
    rpmRatio: number,
    speedKmh: number,
    throttleActive: boolean,
    isBraking: boolean,
    isReversing: boolean,
    isPlaying: boolean,
    isRaining: boolean,
    engineOn = this.engineRunning
  ) {
    this.engineRunning = engineOn;

    if (!this.initialized || !this.ctx || !this.engineGain) {
      return;
    }

    // Never emit audio outside active gameplay
    if (!isPlaying || !this.gameplayAllowed) {
      if (this.hornActive) this.forceStopHornNodes();
      this.silenceAllGainsImmediate();
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
      return;
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }

    const now = this.ctx.currentTime;
    const clampedRpm = Math.max(0, Math.min(1.3, rpmRatio));
    const speedFactor = Math.min(1, speedKmh / 85);
    const activeDecel = !throttleActive && speedKmh > 14 && engineOn;

    const wasThrottleActive = this.prevThrottleActive;
    // Track turbo boost & trigger flutter on lift
    if (engineOn && throttleActive && clampedRpm > 0.32) {
      this.turboBoost = Math.min(1, this.turboBoost + dt * 1.4);
    } else {
      if (wasThrottleActive && this.turboBoost > 0.45 && engineOn && !this.usingRealRecordings) {
        this.playWastegateBlowoff(this.turboBoost);
      }
      this.turboBoost = Math.max(0, this.turboBoost - dt * 2.1);
    }
    this.prevThrottleActive = throttleActive;

    // Real uploaded MP3 engine recordings (primary!) or procedural fallback before load completes
    if (this.usingRealRecordings && this.idleSource && this.idleGain) {
      const prof = this.activeProfile;
      const rpmClamped01 = Math.max(0, Math.min(1, clampedRpm));
      const idleRate =
        prof.basePitch +
        (prof.maxPitch - prof.basePitch) * rpmClamped01 +
        (throttleActive ? 0.08 : 0) -
        (activeDecel ? 0.04 : 0);
      this.idleSource.playbackRate.setTargetAtTime(idleRate, now, 0.07);

      const cruiseMix = Math.max(0, Math.min(1, (rpmClamped01 - 0.18) / 0.65));
      const idleMix = Math.max(0.28, 1.0 - cruiseMix * 0.55);
      this.idleGain.gain.setTargetAtTime(
        engineOn ? idleMix * prof.idleGainScale * (throttleActive ? 1.08 : 0.92) : 0,
        now,
        0.08
      );

      if (this.cruiseSource && this.cruiseGain) {
        const cRate =
          prof.cruiseBasePitch +
          (prof.cruiseMaxPitch - prof.cruiseBasePitch) * rpmClamped01 +
          (throttleActive ? 0.09 : 0);
        this.cruiseSource.playbackRate.setTargetAtTime(cRate, now, 0.07);
        this.cruiseGain.gain.setTargetAtTime(
          engineOn ? cruiseMix * prof.cruiseGainScale * (throttleActive ? 1.15 : 0.72) : 0,
          now,
          0.09
        );
      }

      // Trigger real uploaded start-moving & vintage truck rev recordings at natural moments
      const nowMs = performance.now();
      if (
        engineOn &&
        throttleActive &&
        !wasThrottleActive &&
        speedKmh < 12 &&
        nowMs - this.lastLaunchTimeMs > 6500
      ) {
        this.lastLaunchTimeMs = nowMs;
        this.playOneShotBuffer(
          prof.launchUrl,
          this.settings.engineVolume * 0.52 * prof.launchGainScale,
          0.95 + (1 - rpmClamped01) * 0.05,
          3.4
        );
      } else if (
        engineOn &&
        throttleActive &&
        rpmClamped01 > 0.58 &&
        nowMs - this.lastRevTimeMs > 4800
      ) {
        this.lastRevTimeMs = nowMs;
        this.playOneShotBuffer(
          prof.revUrl,
          this.settings.engineVolume * 0.42 * prof.revGainScale,
          0.92 + rpmClamped01 * 0.16,
          2.6
        );
      }
    } else if (this.engineOsc1 && this.engineOsc2 && this.engineSub && this.engineFilter) {
      // Heavy 6-cyl diesel pitch curve (clear low-mid harmonics for phone speakers)
      const baseFreq = engineOn
        ? 40 + clampedRpm * 76 + (throttleActive ? 11 : 0) + (activeDecel ? 4 : 0)
        : 24;
      this.engineOsc1.frequency.setTargetAtTime(baseFreq, now, 0.055);
      this.engineOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.055);
      this.engineSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.055);

      // Rhythmic diesel combustion pulse (13–36 Hz firing beat)
      if (this.pulseLfo && this.pulseDepth) {
        this.pulseLfo.frequency.setTargetAtTime(11 + clampedRpm * 24, now, 0.06);
        this.pulseDepth.gain.setTargetAtTime(
          throttleActive ? 0.32 : activeDecel ? 0.22 : 0.26,
          now,
          0.08
        );
      }
      if (this.chugLfo && this.chugFilterGain) {
        this.chugLfo.frequency.setTargetAtTime(7.5 + clampedRpm * 14, now, 0.06);
        this.chugFilterGain.gain.setTargetAtTime(throttleActive ? 110 : 58, now, 0.08);
      }

      // Filter opens strongly under acceleration load and slightly during engine braking
      const cutoff =
        215 + clampedRpm * 560 + (throttleActive ? 290 : 0) + (activeDecel ? 120 : 0);
      this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.065);

      // Exhaust bark noise scales with load
      if (this.exhaustFilter && this.exhaustGain) {
        this.exhaustFilter.frequency.setTargetAtTime(
          155 + clampedRpm * 260 + (throttleActive ? 95 : 0),
          now,
          0.07
        );
        this.exhaustGain.gain.setTargetAtTime(
          engineOn ? (throttleActive ? 0.34 : activeDecel ? 0.24 : 0.14) : 0,
          now,
          0.07
        );
      }

      // Mechanical diesel knock / injector clatter strongest at idle & low-RPM lug
      if (this.clatterGain && this.clatterFilter) {
        this.clatterFilter.frequency.setTargetAtTime(860 + clampedRpm * 420, now, 0.08);
        const lugBoost = throttleActive && clampedRpm < 0.45 ? 0.04 : 0;
        this.clatterGain.gain.setTargetAtTime(
          engineOn ? 0.045 + (1 - Math.min(1, clampedRpm)) * 0.04 + lugBoost : 0,
          now,
          0.08
        );
      }

      // Turbo spool whistle
      if (this.turboOsc && this.turboGain) {
        this.turboOsc.frequency.setTargetAtTime(590 + clampedRpm * 980 + this.turboBoost * 240, now, 0.08);
        const turboVol =
          engineOn && !this.muted ? this.settings.engineVolume * this.turboBoost * 0.055 : 0;
        this.turboGain.gain.setTargetAtTime(turboVol, now, 0.08);
      }
    }

    // Main engine volume envelope
    if (!this.shutdownInProgress) {
      const engTargetVol =
        engineOn && !this.muted
          ? this.settings.engineVolume *
            (0.24 + clampedRpm * 0.22 + (throttleActive ? 0.18 : 0) + (activeDecel ? 0.08 : 0)) *
            this.startGainBoost
          : 0;
      this.engineGain.gain.setTargetAtTime(engTargetVol, now, 0.06);
    }

    // Master gain safeguard
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.settings.masterVolume,
        now,
        0.04
      );
    }

    // Road / tire rolling noise
    if (this.roadGain && this.roadFilter) {
      this.roadFilter.frequency.setTargetAtTime(220 + speedFactor * 480, now, 0.1);
      const roadVol = !this.muted ? this.settings.ambientVolume * speedFactor * 0.2 : 0;
      this.roadGain.gain.setTargetAtTime(roadVol, now, 0.1);
    }

    // Rain loop
    if (this.rainGain) {
      const rainVol = isRaining && !this.muted ? this.settings.ambientVolume * 0.36 : 0;
      this.rainGain.gain.setTargetAtTime(rainVol, now, 0.22);
    }

    // Rural breeze bed
    if (this.ambientGain) {
      const ambVol = !this.muted ? this.settings.ambientVolume * 0.08 : 0;
      this.ambientGain.gain.setTargetAtTime(ambVol, now, 0.28);
    }

    // Air-brake hiss on firm braking
    if (isBraking && speedKmh > 12) {
      if (!this.brakeHissPlayed) {
        this.brakeHissPlayed = true;
        this.playAirBrake();
      }
    } else if (!isBraking) {
      this.brakeHissPlayed = false;
    }

    // Reverse warning beep while backing up
    if (engineOn && isReversing && speedKmh > 1 && !this.muted) {
      this.reverseBeepAccum += dt;
      if (this.reverseBeepAccum >= 0.72) {
        this.reverseBeepAccum = 0;
        this.playReverseBeep();
      }
    } else {
      this.reverseBeepAccum = 0.6;
    }
  }

  public setHorn(active: boolean) {
    if (active && !this.gameplayAllowed) return;
    if (active) this.unlock();
    if (!this.ctx || !this.masterGain || this.muted || !this.gameplayAllowed) {
      if (!active && this.hornActive) this.stopHornOscs();
      return;
    }
    if (active && !this.hornActive) {
      this.hornActive = true;
      if (this.hornCleanupTimer !== null) {
        window.clearTimeout(this.hornCleanupTimer);
        this.hornCleanupTimer = null;
      }
      const now = this.ctx.currentTime;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(
        Math.max(0.1, this.settings.hornVolume * 0.5),
        now + 0.024
      );
      g.connect(this.masterGain);
      this.hornGain = g;

      if (this.customHornBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.customHornBuffer;
        src.loop = true;
        src.connect(g);
        src.start(now);
        this.customHornSource = src;
      } else {
        // Bold Bangladeshi truck dual-tone air horn (D4 + F#4 + octave harmonic bite)
        const freqs = [293.66, 369.99, 587.33];
        this.hornOscs = freqs.map((f, idx) => {
          const osc = this.ctx!.createOscillator();
          osc.type = idx === 2 ? 'triangle' : 'sawtooth';
          osc.frequency.value = f;
          const filt = this.ctx!.createBiquadFilter();
          filt.type = 'bandpass';
          filt.frequency.value = idx === 2 ? 1240 : 900;
          filt.Q.value = 1.45;
          const partialGain = this.ctx!.createGain();
          partialGain.gain.value = idx === 2 ? 0.38 : 0.78;
          osc.connect(filt);
          filt.connect(partialGain);
          partialGain.connect(g);
          osc.start(now);
          return osc;
        });
      }
    } else if (!active && this.hornActive) {
      this.stopHornOscs();
    }
  }

  private stopHornOscs() {
    this.hornActive = false;
    if (this.hornGain && this.ctx) {
      this.hornGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.hornGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.022);
    }
    if (this.hornCleanupTimer !== null) {
      window.clearTimeout(this.hornCleanupTimer);
    }
    this.hornCleanupTimer = window.setTimeout(() => {
      this.hornCleanupTimer = null;
      this.forceStopHornNodes();
    }, 100);
  }

  private forceStopHornNodes() {
    const oldOscs = this.hornOscs;
    const oldSrc = this.customHornSource;
    this.hornOscs = [];
    this.customHornSource = null;
    try {
      oldSrc?.stop();
      oldSrc?.disconnect();
    } catch {
      // noop
    }
    oldOscs.forEach((o) => {
      try {
        o.stop();
        o.disconnect();
      } catch {
        // noop
      }
    });
    if (this.hornGain) {
      try {
        this.hornGain.disconnect();
      } catch {
        // noop
      }
      this.hornGain = null;
    }
  }

  public playGearShift() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || !this.gameplayAllowed) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.08);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.settings.sfxVolume * 0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  private playAirBrake() {
    if (
      !this.initialized ||
      !this.ctx ||
      !this.masterGain ||
      !this.whiteNoiseBuffer ||
      this.muted ||
      !this.gameplayAllowed
    ) {
      return;
    }
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.whiteNoiseBuffer;
    const filt = this.ctx.createBiquadFilter();
    filt.type = 'highpass';
    filt.frequency.value = 1950;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(this.settings.sfxVolume * 0.18, now + 0.018);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    src.connect(filt);
    filt.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.3);
  }

  private playReverseBeep() {
    if (!this.initialized || !this.ctx || !this.masterGain || this.muted || !this.gameplayAllowed) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 1040;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(this.settings.sfxVolume * 0.1, now + 0.012);
    g.gain.setValueAtTime(this.settings.sfxVolume * 0.1, now + 0.19);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.23);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.25);
  }

  public playCollision(intensity01: number) {
    if (!this.gameplayAllowed || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(118 + intensity01 * 48, now);
    osc.frequency.exponentialRampToValueAtTime(26, now + 0.22);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.06, intensity01 * this.settings.sfxVolume * 0.45), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playSuccess() {
    if (!this.ctx || !this.masterGain || this.muted) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, idx) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      const t0 = now + idx * 0.09;
      osc.frequency.setValueAtTime(f, t0);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(this.settings.sfxVolume * 0.2, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.34);
      osc.connect(g);
      g.connect(this.masterGain!);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });
  }

  public playRefuel() {
    if (!this.gameplayAllowed || !this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.linearRampToValueAtTime(640, now + 0.24);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(this.settings.sfxVolume * 0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public dispose() {
    this.suspendAll();
    this.stopRecordedLoops();
    this.stopAllOneShots();
    const sources: Array<{ stop: () => void; disconnect: () => void } | null> = [
      this.engineOsc1,
      this.engineOsc2,
      this.engineSub,
      this.chugLfo,
      this.pulseLfo,
      this.exhaustSrc,
      this.clatterSrc,
      this.turboOsc,
      this.roadSrc,
      this.rainSrc,
      this.ambSrc,
    ];
    for (const s of sources) {
      if (!s) continue;
      try {
        s.stop();
        s.disconnect();
      } catch {
        // noop
      }
    }
    try {
      this.ctx?.close();
    } catch {
      // noop
    }
    this.ctx = null;
    this.initialized = false;
  }
}
