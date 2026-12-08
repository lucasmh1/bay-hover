/**
 * Bay Hover — Procedural California Synthwave-Funk Web Audio Engine
 * Pure Web Audio API synthesis, zero external audio assets.
 */

const BPM = 118;
const SIXTEENTH_SEC = 60 / BPM / 4; // ~0.1271s
const SWING_OFFSET = SIXTEENTH_SEC * 0.12; // subtle funky 16th swing
const MASTER_VOLUME = 0.72;

// Frequency helper (MIDI note -> Hz)
function midiToFreq(midi) {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

// 4-bar sunny California coastal progression: Fmaj7 -> G6 -> Em7 -> Am9
const CHORD_PROGRESSION = [
  {
    name: 'Fmaj7',
    pad: [53, 57, 60, 64], // F3, A3, C4, E4
    bass: [41, 41, 53, 41, 45, 48, 53, 48], // F2 funky octave groove
    arp: [65, 69, 72, 76, 79, 81, 84, 76], // F4..C6 sunlit notes
  },
  {
    name: 'G6',
    pad: [55, 59, 62, 64], // G3, B3, D4, E4
    bass: [43, 43, 55, 43, 47, 50, 55, 50], // G2 bounce
    arp: [67, 71, 74, 76, 79, 83, 86, 79],
  },
  {
    name: 'Em7',
    pad: [52, 55, 59, 62], // E3, G3, B3, D4
    bass: [40, 40, 52, 40, 43, 47, 52, 47], // E2 groove
    arp: [64, 67, 71, 74, 76, 79, 83, 76],
  },
  {
    name: 'Am9',
    pad: [57, 60, 64, 67, 71], // A3, C4, E4, G4, B4
    bass: [45, 45, 57, 45, 48, 52, 43, 45], // A2 with G2 turnaround
    arp: [69, 72, 76, 79, 81, 84, 88, 79],
  },
];

// Syncopated 16-step funk bass triggers (indices into bar.bass, -1 = rest)
const BASS_PATTERN = [0, -1, 1, 2, -1, 3, 4, -1, 0, -1, 5, -1, 6, -1, 7, -1];

// Arpeggio step activity (0 = rest, 1 = base layer, 2 = medium energy, 3 = high energy sparkle)
const ARP_PATTERN = [1, 3, 2, 3, 1, 3, 2, 3, 1, 3, 2, 3, 2, 3, 1, 3];

// C major pentatonic chime scale for tricks (C5 -> C7)
const TRICK_SCALE_HZ = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0,  // A5
  1046.5, // C6
  1174.66, // D6
  1318.51, // E6
  1567.98, // G6
  1760.0, // A6
  2093.0, // C7
];

export function createAudioEngine() {
  let ctx = null;
  let initialized = false;
  let enabled = true;

  // Buses & master nodes
  let masterGain = null;
  let compressor = null;
  let musicBus = null;
  let drumBus = null;
  let padFilter = null;
  let arpBus = null;
  let sfxBus = null;
  let delayInput = null;

  // Shared noise buffers
  let whiteNoiseBuffer = null;
  let pinkNoiseBuffer = null;

  // Continuous procedural FX nodes
  let hoverOsc1 = null;
  let hoverOsc2 = null;
  let hoverFilter = null;
  let hoverGain = null;

  let grindFilter = null;
  let grindGain = null;
  let grindRingOsc = null;
  let grindRingGain = null;

  let wallFilter = null;
  let wallGain = null;

  // Music scheduler state
  let schedulerId = null;
  let nextStepTime = 0;
  let currentStep = 0; // 0..63 (4 bars of 16th notes)

  // Live dynamic game parameters
  let targetEnergy = 0; // 0..1 combined speed + combo excitement
  let currentSpeedNorm = 0;
  let currentComboMult = 1;

  function clamp(v, min, max) {
    if (!Number.isFinite(v)) return min;
    return v < min ? min : v > max ? max : v;
  }

  function createNoiseBuffers(audioCtx) {
    const sampleRate = audioCtx.sampleRate;
    const length = sampleRate * 2; // 2-second seamless buffer

    const white = audioCtx.createBuffer(1, length, sampleRate);
    const whiteData = white.getChannelData(0);
    for (let i = 0; i < length; i++) {
      whiteData[i] = Math.random() * 2 - 1;
    }

    const pink = audioCtx.createBuffer(1, length, sampleRate);
    const pinkData = pink.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      pinkData[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    }

    whiteNoiseBuffer = white;
    pinkNoiseBuffer = pink;
  }

  function setupContinuousFX(audioCtx) {
    // 1. Smooth hoverboard hum (warm detuned sine + triangle + gentle lowpass)
    hoverOsc1 = audioCtx.createOscillator();
    hoverOsc2 = audioCtx.createOscillator();
    hoverOsc1.type = 'sine';
    hoverOsc2.type = 'triangle';
    hoverOsc1.frequency.value = 78;
    hoverOsc2.frequency.value = 156.5;

    const hoverSubMix = audioCtx.createGain();
    hoverSubMix.gain.value = 0.38;

    hoverFilter = audioCtx.createBiquadFilter();
    hoverFilter.type = 'lowpass';
    hoverFilter.frequency.value = 260;
    hoverFilter.Q.value = 1.4;

    hoverGain = audioCtx.createGain();
    hoverGain.gain.value = 0.0001;

    hoverOsc1.connect(hoverFilter);
    hoverOsc2.connect(hoverSubMix);
    hoverSubMix.connect(hoverFilter);
    hoverFilter.connect(hoverGain);
    hoverGain.connect(sfxBus);

    hoverOsc1.start();
    hoverOsc2.start();

    // 2. Rail grind metallic sizzling spark loop
    const grindNoise = audioCtx.createBufferSource();
    grindNoise.buffer = whiteNoiseBuffer;
    grindNoise.loop = true;

    const grindHP = audioCtx.createBiquadFilter();
    grindHP.type = 'highpass';
    grindHP.frequency.value = 1750;

    grindFilter = audioCtx.createBiquadFilter();
    grindFilter.type = 'bandpass';
    grindFilter.frequency.value = 2900;
    grindFilter.Q.value = 3.8;

    // Subtle rapid metallic modulation for sizzling sparks
    const grindLfo = audioCtx.createOscillator();
    const grindLfoDepth = audioCtx.createGain();
    grindLfo.type = 'sawtooth';
    grindLfo.frequency.value = 34;
    grindLfoDepth.gain.value = 550;
    grindLfo.connect(grindLfoDepth);
    grindLfoDepth.connect(grindFilter.frequency);

    // Metallic rail resonance tone
    grindRingOsc = audioCtx.createOscillator();
    grindRingOsc.type = 'triangle';
    grindRingOsc.frequency.value = 1180;
    grindRingGain = audioCtx.createGain();
    grindRingGain.gain.value = 0.06;

    grindGain = audioCtx.createGain();
    grindGain.gain.value = 0.0001;

    grindNoise.connect(grindHP);
    grindHP.connect(grindFilter);
    grindFilter.connect(grindGain);
    grindRingOsc.connect(grindRingGain);
    grindRingGain.connect(grindGain);
    grindGain.connect(sfxBus);

    grindNoise.start();
    grindLfo.start();
    grindRingOsc.start();

    // 3. Wall-ride airy whoosh loop
    const wallNoise = audioCtx.createBufferSource();
    wallNoise.buffer = pinkNoiseBuffer;
    wallNoise.loop = true;

    wallFilter = audioCtx.createBiquadFilter();
    wallFilter.type = 'bandpass';
    wallFilter.frequency.value = 820;
    wallFilter.Q.value = 1.6;

    wallGain = audioCtx.createGain();
    wallGain.gain.value = 0.0001;

    wallNoise.connect(wallFilter);
    wallFilter.connect(wallGain);
    wallGain.connect(sfxBus);

    wallNoise.start();
  }

  // --- Music Synthesis Voices ---

  function schedulePadChord(notes, time, duration) {
    const chordGain = ctx.createGain();
    const voiceLevel = 0.068 / Math.sqrt(notes.length / 4);
    chordGain.gain.setValueAtTime(0.0001, time);
    chordGain.gain.linearRampToValueAtTime(voiceLevel, time + 0.16);
    chordGain.gain.setValueAtTime(voiceLevel * 0.9, time + duration - 0.35);
    chordGain.gain.exponentialRampToValueAtTime(0.0001, time + duration + 0.22);
    chordGain.connect(padFilter);

    for (let i = 0; i < notes.length; i++) {
      const freq = midiToFreq(notes[i]);

      const oscA = ctx.createOscillator();
      oscA.type = 'triangle';
      oscA.frequency.setValueAtTime(freq, time);
      oscA.detune.setValueAtTime(-6, time);

      const oscB = ctx.createOscillator();
      oscB.type = 'sawtooth';
      oscB.frequency.setValueAtTime(freq, time);
      oscB.detune.setValueAtTime(6, time);

      const sawTrim = ctx.createGain();
      sawTrim.gain.value = 0.32;

      oscA.connect(chordGain);
      oscB.connect(sawTrim);
      sawTrim.connect(chordGain);

      oscA.start(time);
      oscB.start(time);
      oscA.stop(time + duration + 0.25);
      oscB.stop(time + duration + 0.25);
    }
  }

  function scheduleBassNote(midi, time, accent) {
    const freq = midiToFreq(midi);
    const dur = SIXTEENTH_SEC * (accent ? 1.7 : 1.2);

    const oscSaw = ctx.createOscillator();
    oscSaw.type = 'sawtooth';
    oscSaw.frequency.setValueAtTime(freq, time);

    const oscSub = ctx.createOscillator();
    oscSub.type = 'sine';
    oscSub.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    const peakCutoff = (accent ? 1550 : 1100) + targetEnergy * 600;
    filter.frequency.setValueAtTime(peakCutoff, time);
    filter.frequency.exponentialRampToValueAtTime(240, time + 0.13);
    filter.Q.value = 2.6;

    const env = ctx.createGain();
    const peakGain = accent ? 0.21 : 0.16;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peakGain, time + 0.008);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    const subGain = ctx.createGain();
    subGain.gain.value = 0.65;

    oscSaw.connect(filter);
    filter.connect(env);
    oscSub.connect(subGain);
    subGain.connect(env);
    env.connect(musicBus);

    oscSaw.start(time);
    oscSub.start(time);
    oscSaw.stop(time + dur + 0.03);
    oscSub.stop(time + dur + 0.03);
  }

  function scheduleArpNote(midi, time, tier) {
    // Dynamically gate/scale higher-tier sparkle notes by energy
    let tierGain = 1.0;
    if (tier === 2) {
      if (targetEnergy < 0.12) return;
      tierGain = clamp((targetEnergy - 0.12) / 0.35, 0.2, 1.0);
    } else if (tier === 3) {
      if (targetEnergy < 0.38) return;
      tierGain = clamp((targetEnergy - 0.38) / 0.45, 0.15, 1.0);
    }

    const octaveLift = tier === 3 && targetEnergy > 0.72 ? 12 : 0;
    const freq = midiToFreq(midi + octaveLift);
    const dur = SIXTEENTH_SEC * 1.9;

    const osc = ctx.createOscillator();
    osc.type = tier === 3 ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const env = ctx.createGain();
    const peak = (0.045 + targetEnergy * 0.055) * tierGain;
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(peak, time + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    osc.connect(env);
    env.connect(arpBus);
    env.connect(delayInput);

    osc.start(time);
    osc.stop(time + dur + 0.03);
  }

  function scheduleKick(time, punch = 1.0) {
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(142, time);
    osc.frequency.exponentialRampToValueAtTime(46, time + 0.085);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.46 * punch, time + 0.004);
    env.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);

    osc.connect(env);
    env.connect(drumBus);

    osc.start(time);
    osc.stop(time + 0.24);
  }

  function scheduleSnare(time) {
    // Crisp filtered noise snap
    const noise = ctx.createBufferSource();
    noise.buffer = whiteNoiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 1400;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2400;
    bp.Q.value = 0.9;

    const noiseEnv = ctx.createGain();
    noiseEnv.gain.setValueAtTime(0.0001, time);
    noiseEnv.gain.linearRampToValueAtTime(0.22, time + 0.003);
    noiseEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.14);

    noise.connect(hp);
    hp.connect(bp);
    bp.connect(noiseEnv);
    noiseEnv.connect(drumBus);

    noise.start(time);
    noise.stop(time + 0.16);

    // Warm tonal snare body
    const body = ctx.createOscillator();
    body.type = 'triangle';
    body.frequency.setValueAtTime(215, time);
    body.frequency.exponentialRampToValueAtTime(125, time + 0.07);

    const bodyEnv = ctx.createGain();
    bodyEnv.gain.setValueAtTime(0.0001, time);
    bodyEnv.gain.linearRampToValueAtTime(0.18, time + 0.003);
    bodyEnv.gain.exponentialRampToValueAtTime(0.0001, time + 0.09);

    body.connect(bodyEnv);
    bodyEnv.connect(drumBus);

    body.start(time);
    body.stop(time + 0.11);
  }

  function scheduleHiHat(time, open = false, velocity = 1.0) {
    const noise = ctx.createBufferSource();
    noise.buffer = whiteNoiseBuffer;

    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = open ? 6500 : 7800;

    const dur = open ? 0.15 : 0.042;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime((open ? 0.11 : 0.085) * velocity, time + 0.002);
    env.gain.exponentialRampToValueAtTime(0.0001, time + dur);

    noise.connect(hp);
    hp.connect(env);
    env.connect(drumBus);

    noise.start(time);
    noise.stop(time + dur + 0.02);
  }

  function scheduleStep(stepIndex, stepTime) {
    const barIndex = Math.floor(stepIndex / 16) % CHORD_PROGRESSION.length;
    const stepInBar = stepIndex % 16;
    const chord = CHORD_PROGRESSION[barIndex];

    // Apply subtle funk swing to odd 16th-note subdivisions
    const swungTime = stepInBar % 2 === 1 ? stepTime + SWING_OFFSET : stepTime;

    // 1. Warm sunny pad on bar downbeat
    if (stepInBar === 0) {
      schedulePadChord(chord.pad, stepTime, SIXTEENTH_SEC * 16);
    }

    // 2. Bouncy funky bassline
    const bassIdx = BASS_PATTERN[stepInBar];
    if (bassIdx >= 0) {
      const midi = chord.bass[bassIdx % chord.bass.length];
      scheduleBassNote(midi, swungTime, stepInBar === 0 || stepInBar === 8);
    }

    // 3. Sparkling sunlit pentatonic arpeggio
    const arpTier = ARP_PATTERN[stepInBar];
    if (arpTier > 0) {
      const arpNote = chord.arp[(stepInBar + barIndex * 2) % chord.arp.length];
      scheduleArpNote(arpNote, swungTime, arpTier);
    }

    // 4. Crisp drums
    // Four-on-the-floor disco-funk kick + syncopated pickup on bars 1 & 3
    if (stepInBar === 0 || stepInBar === 4 || stepInBar === 8 || stepInBar === 12) {
      scheduleKick(stepTime, 1.0);
    } else if ((barIndex === 1 || barIndex === 3) && stepInBar === 14) {
      scheduleKick(stepTime, 0.72);
    }

    // Snappy snare on beats 2 & 4
    if (stepInBar === 4 || stepInBar === 12) {
      scheduleSnare(stepTime);
    }

    // Rhythmic hi-hat with upbeat accents and occasional open hat
    if (stepInBar === 14 && barIndex === 3) {
      scheduleHiHat(stepTime, true, 0.95);
    } else if (stepInBar % 2 === 0) {
      const upbeat = stepInBar % 4 === 2;
      scheduleHiHat(stepTime, false, upbeat ? 1.0 : 0.55);
    } else if (targetEnergy > 0.25) {
      // Extra swung 16th ghost hats when cruising fast or comboing
      scheduleHiHat(swungTime, false, 0.35 + targetEnergy * 0.25);
    }
  }

  function runScheduler() {
    if (!ctx || ctx.state !== 'running') return;
    const lookAhead = 0.12; // 120ms lookahead

    // Recover gracefully if tab was backgrounded
    if (nextStepTime < ctx.currentTime - 0.25) {
      nextStepTime = ctx.currentTime + 0.04;
    }

    while (nextStepTime < ctx.currentTime + lookAhead) {
      scheduleStep(currentStep, nextStepTime);
      nextStepTime += SIXTEENTH_SEC;
      currentStep = (currentStep + 1) % 64;
    }
  }

  function ensureResumed() {
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function canPlaySfx() {
    if (!initialized || !enabled || !ctx) return false;
    if (ctx.state === 'suspended') {
      ensureResumed();
    }
    return ctx.state === 'running';
  }

  // --- Public API ---

  function init() {
    if (initialized) {
      ensureResumed();
      return;
    }

    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return;

    try {
      ctx = new AudioCtx();
    } catch {
      return;
    }

    // Master chain: masterGain -> dynamics compressor -> destination
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.008;
    compressor.release.value = 0.18;

    masterGain = ctx.createGain();
    masterGain.gain.value = enabled ? MASTER_VOLUME : 0.0001;

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    // Music & drum buses
    musicBus = ctx.createGain();
    musicBus.gain.value = 0.54;
    musicBus.connect(masterGain);

    drumBus = ctx.createGain();
    drumBus.gain.value = 0.85;
    drumBus.connect(musicBus);

    // Dynamic pad filter (opens with speed & combo energy)
    padFilter = ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 1150;
    padFilter.Q.value = 0.9;
    padFilter.connect(musicBus);

    // Dynamic sparkling arpeggio bus
    arpBus = ctx.createGain();
    arpBus.gain.value = 0.72;
    arpBus.connect(musicBus);

    // Dotted-8th sunlit slapback echo for arps & pickup/trick chimes
    delayInput = ctx.createGain();
    delayInput.gain.value = 0.28;

    const delayNode = ctx.createDelay(1.0);
    delayNode.delayTime.value = SIXTEENTH_SEC * 3; // dotted 8th (~0.38s)

    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 3400;

    const delayFeedback = ctx.createGain();
    delayFeedback.gain.value = 0.28;

    delayInput.connect(delayNode);
    delayNode.connect(delayFilter);
    delayFilter.connect(delayFeedback);
    delayFeedback.connect(delayNode);
    delayFilter.connect(masterGain);

    // SFX bus
    sfxBus = ctx.createGain();
    sfxBus.gain.value = 0.72;
    sfxBus.connect(masterGain);

    createNoiseBuffers(ctx);
    setupContinuousFX(ctx);

    nextStepTime = ctx.currentTime + 0.05;
    currentStep = 0;
    schedulerId = globalThis.setInterval(runScheduler, 25);

    initialized = true;
    ensureResumed();

    // Auto-resume cleanly on next gesture if browser started AudioContext suspended
    if (ctx.state === 'suspended' && typeof window !== 'undefined') {
      const unlock = () => {
        ensureResumed();
        if (ctx && ctx.state === 'running') {
          window.removeEventListener('pointerdown', unlock);
          window.removeEventListener('keydown', unlock);
        }
      };
      window.addEventListener('pointerdown', unlock, { passive: true });
      window.addEventListener('keydown', unlock, { passive: true });
    }
  }

  function toggleMute() {
    enabled = !enabled;
    if (enabled && !initialized) {
      init();
    }
    if (initialized && ctx && masterGain) {
      const now = ctx.currentTime;
      if (enabled) {
        ensureResumed();
      }
      masterGain.gain.cancelScheduledValues(now);
      masterGain.gain.setTargetAtTime(enabled ? MASTER_VOLUME : 0.0001, now, 0.035);
    }
    return enabled;
  }

  function isEnabled() {
    return enabled;
  }

  function update(speedNorm = 0, comboMultiplier = 1, isGrinding = false, isWallRiding = false, isAirborne = false) {
    currentSpeedNorm = clamp(speedNorm, 0, 1.35);
    currentComboMult = Math.max(1, Number.isFinite(comboMultiplier) ? comboMultiplier : 1);

    const speedFactor = clamp(currentSpeedNorm, 0, 1);
    const comboFactor = clamp((currentComboMult - 1) / 6, 0, 1);
    targetEnergy = clamp(speedFactor * 0.55 + comboFactor * 0.65, 0, 1);

    if (!initialized || !ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime;

    // Dynamic musical energy: open pad lowpass filter & brighten arpeggio layer
    if (padFilter) {
      const cutoff = 1050 + targetEnergy * 2900;
      padFilter.frequency.setTargetAtTime(cutoff, now, 0.18);
    }
    if (arpBus) {
      const arpVol = 0.55 + targetEnergy * 0.6;
      arpBus.gain.setTargetAtTime(arpVol, now, 0.16);
    }

    // Continuous hover hum tracking speedNorm (softens slightly when airborne)
    if (hoverOsc1 && hoverOsc2 && hoverFilter && hoverGain) {
      const baseFreq = 74 + speedFactor * 78 + (isAirborne ? 12 : 0);
      hoverOsc1.frequency.setTargetAtTime(baseFreq, now, 0.07);
      hoverOsc2.frequency.setTargetAtTime(baseFreq * 2.01, now, 0.07);

      const humCutoff = 220 + speedFactor * 640 + (isAirborne ? 140 : 0);
      hoverFilter.frequency.setTargetAtTime(humCutoff, now, 0.08);

      const airScale = isAirborne ? 0.58 : 1.0;
      const humVol = (0.032 + speedFactor * 0.068) * airScale;
      hoverGain.gain.setTargetAtTime(humVol, now, 0.08);
    }

    // Rail grind metallic sizzling spark loop
    if (grindGain && grindFilter && grindRingOsc) {
      const targetGrind = isGrinding ? 0.14 + speedFactor * 0.09 : 0.0001;
      grindGain.gain.setTargetAtTime(targetGrind, now, 0.03);
      grindFilter.frequency.setTargetAtTime(2400 + speedFactor * 1800, now, 0.05);
      grindRingOsc.frequency.setTargetAtTime(980 + speedFactor * 520, now, 0.06);
    }

    // Wall-ride airy whoosh loop
    if (wallGain && wallFilter) {
      const targetWall = isWallRiding ? 0.15 + speedFactor * 0.1 : 0.0001;
      wallGain.gain.setTargetAtTime(targetWall, now, 0.04);
      wallFilter.frequency.setTargetAtTime(620 + speedFactor * 1150, now, 0.06);
    }
  }

  function playJump(isSuper = false) {
    if (!canPlaySfx()) return;
    const now = ctx.currentTime;
    const dur = isSuper ? 0.28 : 0.19;

    // Uplifting rising synth glide
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isSuper ? 250 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isSuper ? 780 : 520, now + dur);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(isSuper ? 0.2 : 0.15, now + 0.015);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(env);
    env.connect(sfxBus);
    osc.start(now);
    osc.stop(now + dur + 0.02);

    // Airy upward whoosh
    const noise = ctx.createBufferSource();
    noise.buffer = pinkNoiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(480, now);
    filter.frequency.exponentialRampToValueAtTime(isSuper ? 2800 : 1900, now + dur);
    filter.Q.value = 1.6;

    const nEnv = ctx.createGain();
    nEnv.gain.setValueAtTime(0.0001, now);
    nEnv.gain.linearRampToValueAtTime(isSuper ? 0.16 : 0.11, now + 0.02);
    nEnv.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noise.connect(filter);
    filter.connect(nEnv);
    nEnv.connect(sfxBus);
    noise.start(now);
    noise.stop(now + dur + 0.03);

    // Super ollie / vert launch harmonic sparkle pop
    if (isSuper) {
      const popNotes = [523.25, 783.99, 1046.5];
      popNotes.forEach((freq, idx) => {
        const t = now + idx * 0.025;
        const chime = ctx.createOscillator();
        chime.type = 'sine';
        chime.frequency.setValueAtTime(freq, t);

        const cEnv = ctx.createGain();
        cEnv.gain.setValueAtTime(0.0001, t);
        cEnv.gain.linearRampToValueAtTime(0.1, t + 0.008);
        cEnv.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);

        chime.connect(cEnv);
        cEnv.connect(sfxBus);
        cEnv.connect(delayInput);
        chime.start(t);
        chime.stop(t + 0.24);
      });
    }
  }

  function playLand(clean = true) {
    if (!canPlaySfx()) return;
    const now = ctx.currentTime;

    if (clean) {
      // Soft cushiony anti-gravity hover-thump
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(128, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.24, now + 0.008);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

      osc.connect(env);
      env.connect(sfxBus);
      osc.start(now);
      osc.stop(now + 0.16);

      // Gentle air cushion puff
      const noise = ctx.createBufferSource();
      noise.buffer = pinkNoiseBuffer;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(520, now);
      lp.frequency.exponentialRampToValueAtTime(160, now + 0.09);

      const nEnv = ctx.createGain();
      nEnv.gain.setValueAtTime(0.0001, now);
      nEnv.gain.linearRampToValueAtTime(0.09, now + 0.006);
      nEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);

      noise.connect(lp);
      lp.connect(nEnv);
      nEnv.connect(sfxBus);
      noise.start(now);
      noise.stop(now + 0.12);
    } else {
      // Gentle muted wobble for sketchy landing
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(175, now);
      osc.frequency.exponentialRampToValueAtTime(108, now + 0.24);

      const wobLfo = ctx.createOscillator();
      const wobDepth = ctx.createGain();
      wobLfo.type = 'sine';
      wobLfo.frequency.value = 16;
      wobDepth.gain.value = 18;
      wobLfo.connect(wobDepth);
      wobDepth.connect(osc.frequency);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 460;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.18, now + 0.015);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);

      osc.connect(lp);
      lp.connect(env);
      env.connect(sfxBus);

      osc.start(now);
      wobLfo.start(now);
      osc.stop(now + 0.28);
      wobLfo.stop(now + 0.28);
    }
  }

  function playTrick(multiplier = 1) {
    if (!canPlaySfx()) return;
    const now = ctx.currentTime;
    const mult = Math.max(1, Math.floor(Number.isFinite(multiplier) ? multiplier : 1));
    const idx = Math.min(TRICK_SCALE_HZ.length - 1, mult - 1);
    const freq = TRICK_SCALE_HZ[idx];

    // Bright sunlit pentatonic chime
    const osc1 = ctx.createOscillator();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, now);

    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.setValueAtTime(freq * 2, now);

    const env1 = ctx.createGain();
    env1.gain.setValueAtTime(0.0001, now);
    env1.gain.linearRampToValueAtTime(0.17, now + 0.006);
    env1.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

    const env2 = ctx.createGain();
    env2.gain.setValueAtTime(0.0001, now);
    env2.gain.linearRampToValueAtTime(0.06, now + 0.005);
    env2.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc1.connect(env1);
    osc2.connect(env2);
    env1.connect(sfxBus);
    env2.connect(sfxBus);
    env1.connect(delayInput);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 0.3);
    osc2.stop(now + 0.16);

    // Extra sunlit fifth shimmer on higher combo multipliers
    if (mult >= 4) {
      const shimmer = ctx.createOscillator();
      shimmer.type = 'sine';
      shimmer.frequency.setValueAtTime(freq * 1.498, now + 0.03);

      const sEnv = ctx.createGain();
      sEnv.gain.setValueAtTime(0.0001, now + 0.03);
      sEnv.gain.linearRampToValueAtTime(0.085, now + 0.04);
      sEnv.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);

      shimmer.connect(sEnv);
      sEnv.connect(sfxBus);
      sEnv.connect(delayInput);
      shimmer.start(now + 0.03);
      shimmer.stop(now + 0.3);
    }
  }

  function playComboBank(multiplier = 1) {
    if (!canPlaySfx()) return;
    const now = ctx.currentTime;
    const mult = Math.max(1, Number.isFinite(multiplier) ? multiplier : 1);

    // Celebratory sunny Cmaj9 arpeggio chord swell (extra high sparkle for big multipliers)
    const notes =
      mult >= 5
        ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51, 1567.98, 2093.0]
        : mult >= 3
          ? [523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98]
          : [523.25, 659.25, 783.99, 1046.5];

    const spacing = mult >= 5 ? 0.042 : 0.05;

    notes.forEach((freq, i) => {
      const t = now + i * spacing;
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.11, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);

      osc.connect(env);
      env.connect(sfxBus);
      env.connect(delayInput);

      osc.start(t);
      osc.stop(t + 0.45);
    });

    // Warm underlying chord swell for big banks
    if (mult >= 3) {
      const swellNotes = [261.63, 329.63, 392.0, 493.88];
      const swellFilter = ctx.createBiquadFilter();
      swellFilter.type = 'lowpass';
      swellFilter.frequency.setValueAtTime(600, now);
      swellFilter.frequency.exponentialRampToValueAtTime(2400, now + 0.25);
      swellFilter.connect(sfxBus);

      swellNotes.forEach((freq) => {
        const osc = ctx.createOscillator();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);

        const env = ctx.createGain();
        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.055, now + 0.14);
        env.gain.exponentialRampToValueAtTime(0.0001, now + 0.65);

        osc.connect(env);
        env.connect(swellFilter);
        osc.start(now);
        osc.stop(now + 0.68);
      });
    }
  }

  function playComboDrop() {
    if (!canPlaySfx()) return;
    const now = ctx.currentTime;

    // Gentle, non-harsh downward soft synth sigh
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(349.23, now); // F4
    osc.frequency.exponentialRampToValueAtTime(293.66, now + 0.14); // D4
    osc.frequency.exponentialRampToValueAtTime(246.94, now + 0.34); // B3

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(950, now);
    lp.frequency.exponentialRampToValueAtTime(380, now + 0.34);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.11, now + 0.025);
    env.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);

    osc.connect(lp);
    lp.connect(env);
    env.connect(sfxBus);

    osc.start(now);
    osc.stop(now + 0.4);
  }

  function playOrbCollect() {
    if (!canPlaySfx()) return;
    const now = ctx.currentTime;

    // Shimmering golden pickup chime (G5 -> B5 -> D6 -> G6)
    const sparkle = [783.99, 987.77, 1174.66, 1567.98];
    sparkle.forEach((freq, i) => {
      const t = now + i * 0.034;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(0.11 - i * 0.012, t + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);

      osc.connect(env);
      env.connect(sfxBus);
      env.connect(delayInput);

      osc.start(t);
      osc.stop(t + 0.26);
    });
  }

  return {
    init,
    toggleMute,
    isEnabled,
    update,
    playJump,
    playLand,
    playTrick,
    playComboBank,
    playComboDrop,
    playOrbCollect,
  };
}
