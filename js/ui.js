const STORAGE_KEYS = {
  highScore: 'bayHover_highScore_v1',
  highestCombo: 'bayHover_highestCombo_v1',
};

const CAMERA_LABELS = ['Flow Cam', 'Close Cam', 'Vista Cam'];
const COMBO_MAX_TIME = 1.95;

function safeGetNumber(key) {
  try {
    const raw = window.localStorage.getItem(key);
    const num = Number(raw);
    return Number.isFinite(num) && num > 0 ? Math.floor(num) : 0;
  } catch {
    return 0;
  }
}

function safeSetNumber(key, value) {
  try {
    window.localStorage.setItem(key, String(Math.floor(value)));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

function formatNum(n) {
  return Math.round(n).toLocaleString('en-US');
}

function triggerReflowAnim(el, className) {
  if (!el) return;
  el.classList.remove(className);
  // Force reflow so keyframe restarts cleanly
  void el.offsetWidth;
  el.classList.add(className);
}

export function createUI(handlers = {}) {
  const elScore = document.getElementById('score-value');
  const elBestScore = document.getElementById('best-score-value');
  const elBestCombo = document.getElementById('best-combo-value');

  const elBtnAudio = document.getElementById('btn-audio');
  const elBtnAudioLabel = document.getElementById('btn-audio-label');
  const elBtnCamera = document.getElementById('btn-camera');
  const elBtnCameraLabel = document.getElementById('btn-camera-label');
  const elBtnReset = document.getElementById('btn-reset');

  const elComboHud = document.getElementById('combo-hud');
  const elComboTrickName = document.getElementById('combo-trick-name');
  const elComboPoints = document.getElementById('combo-points');
  const elComboMult = document.getElementById('combo-multiplier');
  const elComboBadges = document.getElementById('combo-badges');
  const elComboTimerFill = document.getElementById('combo-timer-fill');

  const elCelebrationToast = document.getElementById('celebration-toast');
  const elCelebrationTitle = document.getElementById('celebration-title');
  const elCelebrationSub = document.getElementById('celebration-sub');

  const elStateBadge = document.getElementById('state-badge');
  const elSpeedValue = document.getElementById('speed-value');
  const elSpeedBarFill = document.getElementById('speed-bar-fill');
  const elChargeWrap = document.getElementById('charge-bar-wrap');
  const elChargeFill = document.getElementById('charge-bar-fill');

  const elSpeedFx = document.getElementById('speed-fx');
  const elControlsTip = document.getElementById('controls-tip');
  const elStartOverlay = document.getElementById('start-overlay');
  const elBtnStart = document.getElementById('btn-start');

  // Core score & combo state
  let totalScore = 0;
  let highScore = safeGetNumber(STORAGE_KEYS.highScore);
  let highestCombo = safeGetNumber(STORAGE_KEYS.highestCombo);

  let currentComboPoints = 0;
  let multiplier = 0;
  let comboTricks = [];
  let comboTimer = 0;
  let comboActive = false;

  let started = false;
  let rideElapsed = 0;
  let tipFaded = false;
  let lastStateLabel = 'CRUISING';

  // Initialize scoreboard display
  elScore.textContent = formatNum(totalScore);
  elBestScore.textContent = formatNum(highScore);
  elBestCombo.textContent = formatNum(highestCombo);

  // Wire button clicks
  if (elBtnStart) {
    elBtnStart.addEventListener('click', () => {
      handlers.onStart?.();
    });
  }
  if (elBtnAudio) {
    elBtnAudio.addEventListener('click', () => {
      handlers.onToggleAudio?.();
      elBtnAudio.blur();
    });
  }
  if (elBtnCamera) {
    elBtnCamera.addEventListener('click', () => {
      handlers.onCycleCamera?.();
      elBtnCamera.blur();
    });
  }
  if (elBtnReset) {
    elBtnReset.addEventListener('click', () => {
      handlers.onReset?.();
      elBtnReset.blur();
    });
  }

  function renderComboHUD(animateTrick = false, animateMult = false) {
    if (!comboActive || currentComboPoints <= 0) {
      elComboHud.classList.remove('is-visible');
      elComboHud.setAttribute('aria-hidden', 'true');
      return;
    }

    elComboHud.classList.add('is-visible');
    elComboHud.setAttribute('aria-hidden', 'false');

    elComboPoints.textContent = formatNum(currentComboPoints);
    elComboMult.textContent = String(Math.max(1, multiplier));

    const ratio = Math.max(0, Math.min(1, comboTimer / COMBO_MAX_TIME));
    elComboTimerFill.style.width = `${(ratio * 100).toFixed(1)}%`;

    if (animateTrick) {
      triggerReflowAnim(elComboTrickName, 'pop');
    }
    if (animateMult) {
      triggerReflowAnim(elComboMult, 'pop');
    }
  }

  function renderBadges() {
    if (!elComboBadges) return;
    const recent = comboTricks.slice(-4);
    elComboBadges.innerHTML = '';
    for (const trick of recent) {
      const span = document.createElement('span');
      span.className = 'trick-badge';
      span.textContent = trick;
      elComboBadges.appendChild(span);
    }
  }

  function showCelebration(text, subtext = '', isSketchy = false) {
    if (!elCelebrationToast) return;
    elCelebrationTitle.textContent = text;
    elCelebrationSub.textContent = subtext || '';
    elCelebrationToast.classList.toggle('is-sketchy', Boolean(isSketchy));
    triggerReflowAnim(elCelebrationToast, 'is-showing');
  }

  function pickCelebrationTitle(banked, mult) {
    if (banked >= 15000 || mult >= 10) return 'Bay Legend!';
    if (banked >= 7000 || mult >= 6) return 'Flow State!';
    if (banked >= 3000 || mult >= 4) return 'Huge!';
    if (banked >= 1200 || mult >= 2) return 'Nice line!';
    return 'Clean!';
  }

  function bankCombo() {
    if (!comboActive || currentComboPoints <= 0) return;

    const finalMult = Math.max(1, multiplier);
    const banked = Math.round(currentComboPoints) * finalMult;

    totalScore += banked;
    elScore.textContent = formatNum(totalScore);
    triggerReflowAnim(elScore, 'pop');

    let isNewRecord = false;
    if (totalScore > highScore) {
      highScore = totalScore;
      elBestScore.textContent = formatNum(highScore);
      safeSetNumber(STORAGE_KEYS.highScore, highScore);
    }
    if (banked > highestCombo) {
      highestCombo = banked;
      elBestCombo.textContent = formatNum(highestCombo);
      safeSetNumber(STORAGE_KEYS.highestCombo, highestCombo);
      if (banked >= 2000) isNewRecord = true;
    }

    const title = isNewRecord ? 'New Best Combo!' : pickCelebrationTitle(banked, finalMult);
    showCelebration(title, `+${formatNum(banked)}`, false);

    handlers.onComboBank?.(banked, finalMult);

    currentComboPoints = 0;
    multiplier = 0;
    comboTricks = [];
    comboTimer = 0;
    comboActive = false;
    renderBadges();
    renderComboHUD(false, false);
  }

  function addTrick(name, points) {
    const pts = Math.max(0, Number(points) || 0);
    const label = String(name || 'TRICK').toUpperCase();

    currentComboPoints += pts;
    multiplier = Math.max(1, multiplier + 1);
    comboActive = true;
    comboTimer = COMBO_MAX_TIME;

    if (comboTricks[comboTricks.length - 1] !== label || comboTricks.length === 0) {
      comboTricks.push(label);
    } else {
      comboTricks.push(label);
    }

    elComboTrickName.textContent = label;
    renderBadges();
    renderComboHUD(true, true);

    return multiplier;
  }

  function addContinuousPoints(points) {
    const pts = Math.max(0, Number(points) || 0);
    if (pts <= 0) return;

    if (!comboActive) {
      comboActive = true;
      multiplier = Math.max(1, multiplier);
      if (!elComboTrickName.textContent) {
        elComboTrickName.textContent = 'FLOW';
      }
    }
    currentComboPoints += pts;
    comboTimer = COMBO_MAX_TIME;
    renderComboHUD(false, false);
  }

  function keepComboAlive() {
    if (comboActive) {
      comboTimer = COMBO_MAX_TIME;
    }
  }

  function resetCombo(silent = false) {
    const hadCombo = comboActive && currentComboPoints > 0;

    currentComboPoints = 0;
    multiplier = 0;
    comboTricks = [];
    comboTimer = 0;
    comboActive = false;

    if (hadCombo && !silent) {
      triggerReflowAnim(elComboHud, 'is-sketchy');
      showCelebration('Sketchy!', 'Combo lost', true);
      handlers.onComboDrop?.();
    }

    renderBadges();
    renderComboHUD(false, false);
  }

  function onLand(clean) {
    if (!comboActive || currentComboPoints <= 0) return;
    if (clean) {
      // Give a smooth grace window to chain a manual/jump, otherwise bank cleanly
      comboTimer = Math.min(comboTimer, 1.35);
      if (comboTimer < 0.85) comboTimer = 1.15;
    } else {
      resetCombo(false);
    }
  }

  function updateStateBadge(label) {
    const normalized = String(label || 'CRUISING').toUpperCase();
    if (normalized === lastStateLabel) return;
    lastStateLabel = normalized;

    elStateBadge.textContent = normalized;
    elStateBadge.className = 'state-badge';

    if (normalized.includes('GRIND')) {
      elStateBadge.classList.add('state-grind');
    } else if (normalized.includes('WALL')) {
      elStateBadge.classList.add('state-wall');
    } else if (normalized.includes('MANUAL')) {
      elStateBadge.classList.add('state-manual');
    } else if (normalized.includes('AIR') || normalized.includes('VERT')) {
      elStateBadge.classList.add('state-air');
    } else {
      elStateBadge.classList.add('state-cruising');
    }
  }

  function update(dt, physicsState) {
    const safeDt = Math.min(Math.max(dt || 0, 0), 0.1);

    if (started && !tipFaded) {
      rideElapsed += safeDt;
      if (rideElapsed > 7.5 && elControlsTip) {
        tipFaded = true;
        elControlsTip.classList.add('is-faded');
      }
    }

    if (physicsState) {
      const speed = Math.max(0, Number(physicsState.speed) || 0);
      const maxSpeed = Math.max(1, Number(physicsState.maxSpeed) || 45);
      const speedNorm = Math.min(1, speed / maxSpeed);

      // Display fun arcade MPH readout
      const mph = Math.round(speed * 1.45);
      elSpeedValue.textContent = String(mph);
      elSpeedBarFill.style.width = `${(speedNorm * 100).toFixed(1)}%`;

      // High-speed vignette & speed lines
      if (elSpeedFx) {
        const fxOpacity = speedNorm > 0.62 ? Math.min(1, (speedNorm - 0.62) / 0.34) : 0;
        elSpeedFx.style.opacity = fxOpacity.toFixed(3);
      }

      // Ollie charge bar
      const isCharging = Boolean(physicsState.isChargingJump);
      if (elChargeWrap && elChargeFill) {
        elChargeWrap.classList.toggle('is-charging', isCharging);
        const charge = Math.max(0, Math.min(1, Number(physicsState.jumpCharge) || 0));
        elChargeFill.style.width = `${(charge * 100).toFixed(1)}%`;
      }

      // Derive or use physicsState.stateLabel
      let stateLabel = physicsState.stateLabel;
      if (!stateLabel) {
        if (physicsState.isGrinding) stateLabel = 'RAIL GRIND';
        else if (physicsState.isWallRiding) stateLabel = 'WALL RIDE';
        else if (!physicsState.grounded) stateLabel = 'BIG AIR';
        else if (physicsState.isManualing) stateLabel = 'MANUAL';
        else stateLabel = 'CRUISING';
      }
      updateStateBadge(stateLabel);

      // Combo timer tick / auto-bank
      if (comboActive && currentComboPoints > 0) {
        const chaining =
          !physicsState.grounded ||
          Boolean(physicsState.isGrinding) ||
          Boolean(physicsState.isWallRiding) ||
          Boolean(physicsState.isManualing);

        if (chaining) {
          comboTimer = COMBO_MAX_TIME;
        } else {
          comboTimer -= safeDt;
          if (comboTimer <= 0) {
            bankCombo();
          }
        }
        renderComboHUD(false, false);
      }
    }
  }

  function setAudioEnabled(enabled) {
    if (!elBtnAudio || !elBtnAudioLabel) return;
    elBtnAudio.classList.toggle('is-active', Boolean(enabled));
    elBtnAudio.classList.toggle('is-muted', !enabled);
    elBtnAudioLabel.textContent = enabled ? 'Music On' : 'Muted';
  }

  function setCameraMode(modeIndex) {
    if (!elBtnCameraLabel) return;
    const idx = ((Number(modeIndex) || 0) % CAMERA_LABELS.length + CAMERA_LABELS.length) % CAMERA_LABELS.length;
    elBtnCameraLabel.textContent = CAMERA_LABELS[idx];
  }

  function hideStartModal() {
    started = true;
    if (elStartOverlay) {
      elStartOverlay.classList.add('is-hidden');
    }
  }

  function getMultiplier() {
    return Math.max(1, multiplier);
  }

  function getState() {
    return {
      totalScore,
      highScore,
      highestCombo,
      currentComboPoints,
      multiplier,
      comboTricks: [...comboTricks],
      comboTimer,
      comboActive,
      started,
    };
  }

  return {
    addTrick,
    addContinuousPoints,
    keepComboAlive,
    onLand,
    resetCombo,
    showCelebration,
    update,
    setAudioEnabled,
    setCameraMode,
    hideStartModal,
    getMultiplier,
    getState,
  };
}
