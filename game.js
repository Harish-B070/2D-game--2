(() => {
  'use strict';

  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const WIDTH = 960;
  const HEIGHT = 540;
  const WORLD_WIDTH = 2180;
  const GRAVITY = 1450;
  const pigments = ['jade', 'rose'];
  const palette = {
    jade: { bright: '#a2edac', mid: '#55bd91', dark: '#205d4b', glow: 'rgba(122, 237, 165, .62)' },
    rose: { bright: '#ffb2d0', mid: '#dc76aa', dark: '#74395f', glow: 'rgba(255, 139, 192, .62)' }
  };
  const platforms = [
    { x: 0, y: 475, w: 360, kind: 'neutral' },
    { x: 315, y: 393, w: 155, kind: 'jade' },
    { x: 514, y: 333, w: 154, kind: 'rose' },
    { x: 714, y: 405, w: 178, kind: 'jade' },
    { x: 934, y: 347, w: 170, kind: 'rose' },
    { x: 1123, y: 475, w: 298, kind: 'neutral' },
    { x: 1407, y: 405, w: 171, kind: 'jade' },
    { x: 1590, y: 346, w: 174, kind: 'rose' },
    { x: 1805, y: 475, w: 375, kind: 'neutral' }
  ];
  const vines = [
    { x: 255, y: 160, length: 193, kind: 'jade', phase: .3 },
    { x: 481, y: 134, length: 175, kind: 'rose', phase: 1.5 },
    { x: 680, y: 150, length: 198, kind: 'jade', phase: 2.4 },
    { x: 896, y: 126, length: 194, kind: 'rose', phase: .9 },
    { x: 1360, y: 152, length: 200, kind: 'jade', phase: 2.1 },
    { x: 1560, y: 129, length: 180, kind: 'rose', phase: .5 }
  ];
  const pollen = [
    { x: 385, y: 347, kind: 'jade', collected: false },
    { x: 590, y: 287, kind: 'rose', collected: false },
    { x: 1008, y: 301, kind: 'rose', collected: false },
    { x: 1472, y: 362, kind: 'jade', collected: false },
    { x: 1674, y: 303, kind: 'rose', collected: false }
  ];
  const relay = { x: 1268, y: 453, period: 4.2, offset: 1.1 };
  const gate = { x: 1884, y: 344, w: 29, h: 131 };

  const ui = {
    score: document.getElementById('score'),
    meter: document.getElementById('score-meter-fill'),
    pollenCount: document.getElementById('pollen-count'),
    pigmentName: document.getElementById('pigment-name'),
    pigmentCaption: document.getElementById('pigment-caption'),
    pigmentOrb: document.getElementById('pigment-orb'),
    pigmentIndex: document.getElementById('pigment-index'),
    message: document.getElementById('game-message'),
    clock: document.getElementById('clock'),
    relayStatus: document.getElementById('relay-status'),
    relayBeat: document.getElementById('relay-beat'),
    relayObjective: document.getElementById('objective-relay'),
    exitObjective: document.getElementById('objective-exit'),
    startOverlay: document.getElementById('start-overlay'),
    completionOverlay: document.getElementById('completion-overlay'),
    finalScore: document.getElementById('final-score')
  };

  const input = { left: false, right: false };
  const player = { x: 82, y: 423, w: 33, h: 48, vx: 0, vy: 0, grounded: false, facing: 1, walk: 0, coyote: 0 };
  const motes = Array.from({ length: 68 }, (_, index) => ({
    x: (index * 197 + 31) % WORLD_WIDTH,
    y: 33 + (index * 83) % 432,
    size: 1 + (index % 4) * .45,
    phase: index * 1.73,
    speed: .18 + (index % 6) * .055
  }));
  const keysDown = new Set();
  let state = 'ready';
  let activePigment = 'jade';
  let score = 0;
  let collected = 0;
  let cameraX = 0;
  let elapsed = 0;
  let relayAwake = false;
  let relayFlash = 0;
  let messageTimer = 0;
  let lastFrame = 0;
  let previousSecond = -1;
  let audioContext;

  function resizeCanvas() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = WIDTH * ratio;
    canvas.height = HEIGHT * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }

  function updateScore(amount) {
    score += amount;
    ui.score.textContent = String(score).padStart(3, '0');
    ui.meter.style.width = `${Math.min(100, (score / 240) * 100)}%`;
    ui.pollenCount.textContent = `${collected} / 3`;
  }

  function setMessage(text, duration = 2.5) {
    ui.message.textContent = text;
    messageTimer = duration;
  }

  function setPigment(pigment) {
    activePigment = pigment;
    const isJade = pigment === 'jade';
    ui.pigmentName.textContent = isJade ? 'Jade' : 'Rose';
    ui.pigmentCaption.textContent = isJade ? 'VINES IN BLOOM' : 'PETALS IN BLOOM';
    ui.pigmentIndex.innerHTML = `${isJade ? '01' : '02'} <i>/ 02</i>`;
    ui.pigmentOrb.className = `pigment-orb ${isJade ? 'jade-orb' : 'rose-orb'}`;
    document.querySelectorAll('.pigment-tab').forEach(button => {
      const selected = button.dataset.pigment === pigment;
      button.classList.toggle('is-active', selected);
      button.setAttribute('aria-pressed', String(selected));
    });
  }

  function togglePigment(pigment) {
    if (state !== 'running' || pigment === activePigment) return;
    setPigment(pigment);
    playTone(pigment === 'jade' ? 510 : 390, .075, 'sine', .025);
  }

  function playTone(frequency, duration, type = 'sine', volume = .035) {
    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      if (audioContext.state === 'suspended') audioContext.resume();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(volume, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, audioContext.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      if (audioContext) throw error;
    }
  }

  function startGame() {
    if (state !== 'ready') return;
    state = 'running';
    ui.startOverlay.hidden = true;
    setMessage('The jade platforms are awake. Follow the floating pollen.');
    lastFrame = performance.now();
    playTone(440, .12, 'sine', .035);
  }

  function restartGame() {
    state = 'ready';
    activePigment = 'jade';
    score = 0;
    collected = 0;
    elapsed = 0;
    relayAwake = false;
    relayFlash = 0;
    cameraX = 0;
    previousSecond = -1;
    player.x = 82;
    player.y = 423;
    player.vx = 0;
    player.vy = 0;
    player.grounded = false;
    player.walk = 0;
    pollen.forEach(item => { item.collected = false; });
    setPigment('jade');
    updateScore(0);
    ui.relayObjective.classList.remove('is-done');
    ui.exitObjective.classList.remove('is-done');
    ui.relayStatus.className = 'relay-status';
    ui.relayStatus.querySelector('span:nth-child(2)').textContent = 'RELAY DORMANT';
    ui.relayBeat.textContent = '—';
    ui.completionOverlay.hidden = true;
    ui.startOverlay.hidden = false;
    setMessage('A quiet glade. Your journey begins here.');
    input.left = false;
    input.right = false;
    draw();
  }

  function beatPhase() {
    return ((elapsed + relay.offset) % relay.period) / relay.period;
  }

  function isBeatWindow() {
    const phase = beatPhase();
    return phase > .39 && phase < .57;
  }

  function interactRelay() {
    if (state !== 'running') return;
    const playerCenter = player.x + player.w / 2;
    if (Math.abs(playerCenter - relay.x) > 85 || Math.abs(player.y + player.h - 475) > 55) {
      setMessage('Come closer to the vine relay to feel its rhythm.');
      return;
    }
    if (relayAwake) {
      setMessage('The relay is already singing. The sunlit arch is open.');
      return;
    }
    if (isBeatWindow()) {
      relayAwake = true;
      relayFlash = 1;
      updateScore(100);
      ui.relayObjective.classList.add('is-done');
      ui.relayStatus.className = 'relay-status is-awake';
      ui.relayStatus.querySelector('span:nth-child(2)').textContent = 'RELAY IN HARMONY';
      ui.relayBeat.textContent = 'OPEN';
      setMessage('Perfect rhythm! The sunlit arch is open. +100 pollen', 4);
      playTone(720, .2, 'sine', .045);
      window.setTimeout(() => playTone(960, .28, 'sine', .035), 115);
    } else {
      setMessage('Not quite. Watch the relay bloom, then press F.', 2.3);
      playTone(175, .1, 'triangle', .025);
    }
  }

  function jump() {
    if (state !== 'running') {
      if (state === 'ready') startGame();
      return;
    }
    if (player.grounded || player.coyote > 0) {
      player.vy = -570;
      player.grounded = false;
      player.coyote = 0;
      playTone(300, .075, 'triangle', .018);
    }
  }

  function completeLevel() {
    state = 'complete';
    input.left = false;
    input.right = false;
    score += 200;
    ui.score.textContent = String(score).padStart(3, '0');
    ui.meter.style.width = '100%';
    ui.finalScore.textContent = String(score).padStart(3, '0');
    ui.exitObjective.classList.add('is-done');
    ui.completionOverlay.hidden = false;
    setMessage('Field note complete. The canopy remembers.');
    playTone(520, .15, 'sine', .04);
    window.setTimeout(() => playTone(660, .18, 'sine', .04), 130);
    window.setTimeout(() => playTone(790, .28, 'sine', .04), 275);
  }

  function update(dt) {
    if (state !== 'running') return;
    elapsed += dt;
    relayFlash = Math.max(0, relayFlash - dt * .7);
    if (messageTimer > 0) {
      messageTimer -= dt;
      if (messageTimer <= 0) ui.message.textContent = relayAwake ? 'The sunlit arch is open. Keep moving.' : 'The relay follows a slow, steady rhythm.';
    }

    const direction = Number(input.right) - Number(input.left);
    const speed = 246;
    player.vx += (direction * speed - player.vx) * Math.min(1, dt * (direction ? 12 : 16));
    if (direction) player.facing = direction;
    if (player.grounded && direction) player.walk += dt * 10;

    const wasGrounded = player.grounded;
    player.coyote = wasGrounded ? .11 : Math.max(0, player.coyote - dt);
    player.vy += GRAVITY * dt;
    const oldY = player.y;
    const oldX = player.x;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.x = Math.max(0, Math.min(WORLD_WIDTH - player.w, player.x));
    player.grounded = false;

    if (!relayAwake && oldX + player.w <= gate.x && player.x + player.w > gate.x && player.y + player.h > gate.y + 3) {
      player.x = gate.x - player.w;
      player.vx = 0;
      if (oldX !== player.x) setMessage('The arch is sealed. Wake the vine relay first.', 2.2);
    }
    if (player.vy >= 0) {
      for (const platform of platforms) {
        const active = platform.kind === 'neutral' || platform.kind === activePigment;
        if (!active) continue;
        const crossedTop = oldY + player.h <= platform.y + 4 && player.y + player.h >= platform.y;
        const overlaps = player.x + player.w > platform.x + 5 && player.x < platform.x + platform.w - 5;
        if (crossedTop && overlaps) {
          player.y = platform.y - player.h;
          player.vy = 0;
          player.grounded = true;
          break;
        }
      }
    }
    if (player.grounded) player.coyote = .11;

    for (const item of pollen) {
      if (item.collected || item.kind !== activePigment) continue;
      const px = player.x + player.w / 2;
      const py = player.y + player.h * .47;
      if (Math.hypot(px - item.x, py - item.y) < 27) {
        item.collected = true;
        collected++;
        updateScore(20);
        setMessage(`Pollen gathered. +20${collected === 3 ? ' Your field note is complete!' : ''}`, 2.2);
        playTone(760 + collected * 70, .12, 'sine', .03);
      }
    }

    if (relayAwake && player.x + player.w > 2002) completeLevel();
    const cameraTarget = Math.max(0, Math.min(WORLD_WIDTH - WIDTH, player.x - WIDTH * .38));
    cameraX += (cameraTarget - cameraX) * Math.min(1, dt * 4);

    const totalSeconds = Math.floor(elapsed);
    if (totalSeconds !== previousSecond) {
      previousSecond = totalSeconds;
      ui.clock.textContent = `${String(Math.floor(totalSeconds / 60)).padStart(2, '0')}:${String(totalSeconds % 60).padStart(2, '0')}`;
    }

    const distance = Math.abs(player.x + player.w / 2 - relay.x);
    if (distance < 135 && !relayAwake) {
      const ready = isBeatWindow();
      ui.relayStatus.className = `relay-status ${ready ? 'is-ready' : 'is-near'}`;
      ui.relayStatus.querySelector('span:nth-child(2)').textContent = ready ? 'RELAY IS BLOOMING' : 'LISTEN FOR THE BEAT';
      const phase = beatPhase();
      const secondsLeft = phase < .39 ? (.39 - phase) * relay.period : (relay.period - phase + .39) * relay.period;
      ui.relayBeat.textContent = ready ? 'NOW' : `${secondsLeft.toFixed(1)}s`;
    } else if (!relayAwake) {
      ui.relayStatus.className = 'relay-status';
      ui.relayStatus.querySelector('span:nth-child(2)').textContent = 'RELAY DORMANT';
      ui.relayBeat.textContent = '—';
    }

    if (player.y > HEIGHT + 140) {
      player.x = Math.max(55, player.x - 90);
      player.y = 340;
      player.vx = 0;
      player.vy = 0;
      setMessage('The grove gave you a gentle nudge. Try another path.', 3);
    }
  }

  function drawBackground(time) {
    const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, '#112823');
    sky.addColorStop(.52, '#1d4037');
    sky.addColorStop(1, '#4e5940');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const glow = ctx.createRadialGradient(690 - cameraX * .08, 134, 5, 690 - cameraX * .08, 134, 310);
    glow.addColorStop(0, 'rgba(229, 220, 150, .24)');
    glow.addColorStop(.4, 'rgba(159, 198, 123, .09)');
    glow.addColorStop(1, 'rgba(140, 190, 126, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    drawHillLayer('#1d4237', 307, 116, .11, .13);
    drawHillLayer('#244638', 362, 73, .2, .17);
    drawHillLayer('#304d3c', 417, 48, .33, .22);

    for (const mote of motes) {
      const x = ((mote.x - cameraX * .3) % (WIDTH + 30) + WIDTH + 30) % (WIDTH + 30);
      const y = mote.y + Math.sin(time * mote.speed + mote.phase) * 8;
      const alpha = .24 + (Math.sin(time * 1.2 + mote.phase) + 1) * .22;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = mote.phase % 3 < 1 ? '#d9e3a0' : '#9ee1c1';
      ctx.beginPath();
      ctx.arc(x, y, mote.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    drawCanopySilhouettes(time);
  }

  function drawHillLayer(color, baseY, amplitude, parallax, frequency) {
    ctx.beginPath();
    ctx.moveTo(0, HEIGHT);
    ctx.lineTo(0, baseY);
    for (let x = 0; x <= WIDTH; x += 16) {
      const worldX = x + cameraX * parallax;
      const y = baseY + Math.sin(worldX * frequency * .008) * amplitude * .48 + Math.sin(worldX * frequency * .021 + 2.2) * amplitude * .24;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(WIDTH, HEIGHT);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  }

  function drawCanopySilhouettes(time) {
    for (let index = 0; index < 12; index++) {
      const x = ((index * 121 - cameraX * .48) % (WIDTH + 130) + WIDTH + 130) % (WIDTH + 130) - 30;
      const top = 3 + Math.sin(index * 2.6) * 35;
      const width = 32 + index % 4 * 13;
      ctx.fillStyle = index % 2 ? 'rgba(7, 28, 22, .45)' : 'rgba(11, 34, 24, .33)';
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.quadraticCurveTo(x + width * .8, top + 50 + Math.sin(time * .35 + index) * 3, x + width, top + 120);
      ctx.quadraticCurveTo(x + width * .5, top + 92, x - 14, top + 151);
      ctx.quadraticCurveTo(x + 5, top + 52, x, 0);
      ctx.fill();
      if (index % 3 === 0) {
        ctx.strokeStyle = 'rgba(125, 190, 128, .18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 7, top + 20);
        ctx.quadraticCurveTo(x + 9, top + 98, x + 17, top + 155);
        ctx.stroke();
      }
    }
  }

  function drawVines(time) {
    for (const vine of vines) {
      const color = palette[vine.kind];
      const active = vine.kind === activePigment;
      const sway = Math.sin(time * .7 + vine.phase) * 8;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = active ? color.glow : 'rgba(191, 210, 178, .11)';
      ctx.lineWidth = active ? 2 : 1;
      if (active) {
        ctx.shadowColor = color.glow;
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      ctx.moveTo(vine.x, -8);
      ctx.bezierCurveTo(vine.x - 15 + sway * .3, 48, vine.x + 11 + sway, 100, vine.x + sway, vine.y + vine.length);
      ctx.stroke();
      ctx.shadowBlur = 0;
      for (let index = 0; index < 3; index++) {
        const leafY = 62 + index * 44;
        const leafX = vine.x + Math.sin(leafY * .025 + vine.phase) * 5 + sway * leafY / vine.length;
        ctx.fillStyle = active ? (index % 2 ? color.mid : color.bright) : 'rgba(157, 184, 153, .2)';
        ctx.beginPath();
        ctx.ellipse(leafX + (index % 2 ? 10 : -10), leafY, 8, 3.5, (index % 2 ? .5 : -.5), 0, Math.PI * 2);
        ctx.fill();
      }
      const bulbY = vine.y + vine.length + Math.sin(time * 2 + vine.phase) * 3;
      ctx.fillStyle = active ? color.bright : 'rgba(153, 183, 155, .27)';
      ctx.beginPath();
      ctx.arc(vine.x + sway, bulbY, active ? 3.3 : 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPlatforms(time) {
    for (const platform of platforms) {
      const active = platform.kind === 'neutral' || platform.kind === activePigment;
      const color = platform.kind === 'neutral' ? null : palette[platform.kind];
      const x = platform.x;
      const y = platform.y;
      ctx.save();
      if (color && active) {
        ctx.shadowColor = color.glow;
        ctx.shadowBlur = 15;
      }
      const fill = color ? (active ? color.dark : 'rgba(37, 54, 45, .44)') : '#354936';
      ctx.fillStyle = fill;
      ctx.beginPath();
      ctx.moveTo(x + 3, y + 7);
      ctx.quadraticCurveTo(x + platform.w * .22, y + 13, x + platform.w * .45, y + 7);
      ctx.quadraticCurveTo(x + platform.w * .72, y + 13, x + platform.w - 2, y + 6);
      ctx.lineTo(x + platform.w - 12, y + 21);
      ctx.quadraticCurveTo(x + platform.w * .55, y + 16, x + 10, y + 25);
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.beginPath();
      ctx.moveTo(x + 2, y + 7);
      ctx.quadraticCurveTo(x + platform.w * .22, y - 2, x + platform.w * .46, y + 5);
      ctx.quadraticCurveTo(x + platform.w * .76, y - 2, x + platform.w - 2, y + 6);
      ctx.quadraticCurveTo(x + platform.w * .76, y + 14, x + platform.w * .49, y + 9);
      ctx.quadraticCurveTo(x + platform.w * .23, y + 15, x + 2, y + 7);
      ctx.fillStyle = color ? (active ? color.mid : 'rgba(128, 154, 127, .19)') : '#72805a';
      ctx.fill();
      ctx.strokeStyle = color ? (active ? color.bright : 'rgba(185, 204, 174, .18)') : '#a9b57a';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 9, y + 6);
      ctx.quadraticCurveTo(x + platform.w * .25, y + 1, x + platform.w * .48, y + 6);
      ctx.quadraticCurveTo(x + platform.w * .76, y, x + platform.w - 9, y + 6);
      ctx.stroke();

      if (color && active) {
        ctx.strokeStyle = `${color.bright}55`;
        ctx.lineWidth = 1;
        for (let leaf = 0; leaf < Math.floor(platform.w / 29); leaf++) {
          const lx = x + 16 + leaf * 27;
          ctx.beginPath();
          ctx.moveTo(lx, y + 8);
          ctx.lineTo(lx + 5, y + 15 + Math.sin(time * 2 + leaf) * 1.5);
          ctx.stroke();
        }
      }
      ctx.restore();
    }
  }

  function drawPollen(time) {
    for (const item of pollen) {
      if (item.collected) continue;
      const active = item.kind === activePigment;
      const color = palette[item.kind];
      const bob = Math.sin(time * 2.2 + item.x) * 4;
      const y = item.y + bob;
      ctx.save();
      ctx.globalAlpha = active ? 1 : .22;
      ctx.shadowColor = color.glow;
      ctx.shadowBlur = active ? 17 : 3;
      ctx.fillStyle = color.bright;
      ctx.beginPath();
      ctx.arc(item.x, y, active ? 4.2 : 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = active ? .75 : .13;
      ctx.strokeStyle = color.bright;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(item.x, y, 9 + Math.sin(time * 2 + item.x) * 1.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawRelay(time) {
    const phase = beatPhase();
    const bloom = relayAwake ? 1 : isBeatWindow() ? 1 : .18 + Math.max(0, Math.sin(phase * Math.PI * 2)) * .2;
    const pulse = 14 + (Math.sin(time * 1.7) + 1) * 3;
    const baseY = relay.y;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.strokeStyle = relayAwake ? 'rgba(168, 234, 162, .85)' : 'rgba(133, 188, 127, .54)';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#b7ea9f';
    ctx.shadowBlur = relayAwake ? 15 : 5 + bloom * 9;
    ctx.beginPath();
    ctx.moveTo(relay.x, baseY + 25);
    ctx.bezierCurveTo(relay.x - 12, baseY + 11, relay.x + 11, baseY - 5, relay.x, baseY - 23);
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.fillStyle = '#527c55';
    ctx.beginPath();
    ctx.ellipse(relay.x - 11, baseY + 7, 10, 4, -.52, 0, Math.PI * 2);
    ctx.ellipse(relay.x + 11, baseY + 14, 9, 3.5, .47, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = .25 + bloom * .36 + relayFlash * .36;
    ctx.strokeStyle = '#d7e99e';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(relay.x, baseY - 14, pulse, -Math.PI * .83, Math.PI * .83);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = relayAwake ? '#e5f4b4' : bloom > .75 ? '#fff1aa' : '#c1e39b';
    ctx.shadowColor = '#e6e89f';
    ctx.shadowBlur = 9 + bloom * 14 + relayFlash * 15;
    ctx.beginPath();
    ctx.arc(relay.x, baseY - 22, 5 + relayFlash * 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawGate(time) {
    const open = relayAwake;
    const x = gate.x;
    const y = gate.y;
    ctx.save();
    if (!open) {
      ctx.shadowColor = '#deb46b';
      ctx.shadowBlur = 12;
      ctx.fillStyle = 'rgba(229, 184, 110, .8)';
    } else {
      ctx.shadowColor = '#d0e9a1';
      ctx.shadowBlur = 11;
      ctx.fillStyle = 'rgba(192, 230, 160, .45)';
    }
    ctx.fillRect(x, y, 3, gate.h);
    ctx.fillRect(x + gate.w - 3, y, 3, gate.h);
    ctx.beginPath();
    ctx.ellipse(x + gate.w / 2, y, gate.w / 2, 8, 0, Math.PI, 0);
    ctx.strokeStyle = open ? '#cbec9a' : '#d6ae6c';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.setLineDash(open ? [3, 9] : [5, 6]);
    ctx.lineDashOffset = -time * 9;
    ctx.strokeStyle = open ? 'rgba(209, 238, 164, .45)' : 'rgba(225, 180, 103, .43)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + gate.w / 2, y + 12);
    ctx.lineTo(x + gate.w / 2, y + gate.h);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = open ? 'rgba(191, 228, 160, .12)' : 'rgba(212, 166, 97, .08)';
    ctx.beginPath();
    ctx.ellipse(x + gate.w / 2, y + gate.h * .45, 24, 50, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = open ? '#e4ecae' : '#ecd099';
    ctx.font = '9px "DM Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText(open ? 'OPEN' : 'SEALED', x + gate.w / 2, y - 15);
    ctx.restore();

    if (player.x > 1710 && !relayAwake) {
      ctx.save();
      ctx.globalAlpha = .62 + Math.sin(time * 3) * .17;
      ctx.fillStyle = '#f2d394';
      ctx.beginPath();
      ctx.arc(1728, 425, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawPlayer(time) {
    const bob = player.grounded ? Math.abs(Math.sin(player.walk)) * 2 : 0;
    const x = player.x + player.w / 2;
    const y = player.y + player.h;
    const bodyColor = activePigment === 'jade' ? '#88d5a1' : '#f298bd';
    const darkColor = activePigment === 'jade' ? '#235847' : '#743954';

    ctx.save();
    ctx.translate(x, y + bob);
    ctx.scale(player.facing, 1);
    ctx.globalAlpha = .28;
    ctx.fillStyle = '#071512';
    ctx.beginPath();
    ctx.ellipse(0, 2, 17, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (player.grounded && Math.abs(player.vx) > 25) {
      ctx.fillStyle = activePigment === 'jade' ? '#71bd84' : '#d879a2';
      ctx.beginPath();
      ctx.moveTo(-9, -23);
      ctx.quadraticCurveTo(-20 - Math.abs(Math.sin(time * 8)) * 4, -26, -19, -17);
      ctx.quadraticCurveTo(-13, -15, -7, -18);
      ctx.fill();
    }

    ctx.fillStyle = darkColor;
    ctx.beginPath();
    ctx.ellipse(-5, -4, 7, 4, -.12, 0, Math.PI * 2);
    ctx.ellipse(7, -4, 7, 4, .12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.ellipse(0, -21, 13, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = darkColor;
    ctx.beginPath();
    ctx.moveTo(-12, -30);
    ctx.quadraticCurveTo(-16, -46, -8, -39);
    ctx.quadraticCurveTo(-3, -33, -2, -30);
    ctx.moveTo(12, -30);
    ctx.quadraticCurveTo(16, -46, 8, -39);
    ctx.quadraticCurveTo(3, -33, 2, -30);
    ctx.fill();
    ctx.fillStyle = '#f5efcf';
    ctx.beginPath();
    ctx.ellipse(-5, -25, 4.2, 5, 0, 0, Math.PI * 2);
    ctx.ellipse(5, -25, 4.2, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#18251e';
    ctx.beginPath();
    ctx.arc(-4, -25, 1.8, 0, Math.PI * 2);
    ctx.arc(6, -25, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = activePigment === 'jade' ? '#d5efbd' : '#ffe0e8';
    ctx.beginPath();
    ctx.ellipse(0, -14, 4, 2, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = activePigment === 'jade' ? '#bbf2b1' : '#ffd0e1';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, -37);
    ctx.quadraticCurveTo(2, -44, 6, -45 + Math.sin(time * 3) * 2);
    ctx.stroke();
    ctx.shadowColor = activePigment === 'jade' ? '#c1ffb7' : '#ffd3e5';
    ctx.shadowBlur = 9;
    ctx.fillStyle = activePigment === 'jade' ? '#dbf7a4' : '#fff1c1';
    ctx.beginPath();
    ctx.arc(6, -45 + Math.sin(time * 3) * 2, 2.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function draw(time = elapsed) {
    if (!ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    drawBackground(time);
    ctx.save();
    ctx.translate(-cameraX, 0);
    drawVines(time);
    drawPlatforms(time);
    drawPollen(time);
    drawRelay(time);
    drawGate(time);
    drawPlayer(time);
    ctx.restore();
    ctx.fillStyle = 'rgba(214, 226, 205, .62)';
    ctx.font = '8px "DM Mono", monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`X ${String(Math.round(player.x)).padStart(4, '0')}`, 18, HEIGHT - 15);
    ctx.textAlign = 'right';
    ctx.fillText('LOWER GLADE  ·  01', WIDTH - 18, HEIGHT - 15);
  }

  function frame(timestamp) {
    const dt = Math.min(.035, (timestamp - lastFrame) / 1000 || 0);
    lastFrame = timestamp;
    update(dt);
    draw(elapsed);
    requestAnimationFrame(frame);
  }

  document.getElementById('start-button').addEventListener('click', startGame);
  document.getElementById('replay-button').addEventListener('click', restartGame);
  document.querySelectorAll('.pigment-tab').forEach(button => {
    button.addEventListener('click', () => togglePigment(button.dataset.pigment));
  });

  document.addEventListener('keydown', event => {
    const key = event.key.toLowerCase();
    if (['arrowleft', 'arrowright', ' ', 'tab'].includes(key)) event.preventDefault();
    if (keysDown.has(key) && key !== ' ') return;
    keysDown.add(key);
    if (key === 'enter' && state === 'ready') startGame();
    else if (key === 'r') restartGame();
    else if (key === 'a' || key === 'arrowleft') input.left = true;
    else if (key === 'd' || key === 'arrowright') input.right = true;
    else if (key === ' ' || key === 'w' || key === 'arrowup') jump();
    else if (key === 'q' || key === 'tab') togglePigment(pigments[(pigments.indexOf(activePigment) + 1) % pigments.length]);
    else if (key === '1') togglePigment('jade');
    else if (key === '2') togglePigment('rose');
    else if (key === 'f') interactRelay();
  });

  document.addEventListener('keyup', event => {
    const key = event.key.toLowerCase();
    keysDown.delete(key);
    if (key === 'a' || key === 'arrowleft') input.left = false;
    if (key === 'd' || key === 'arrowright') input.right = false;
  });

  window.addEventListener('blur', () => {
    input.left = false;
    input.right = false;
    keysDown.clear();
  });

  document.querySelectorAll('[data-touch]').forEach(button => {
    const action = button.dataset.touch;
    const release = event => {
      if (action === 'left') input.left = false;
      if (action === 'right') input.right = false;
      if (button.hasPointerCapture && button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId);
    };
    button.addEventListener('pointerdown', event => {
      event.preventDefault();
      if (action === 'left' || action === 'right') {
        if (state === 'ready') startGame();
        if (action === 'left') input.left = true;
        else input.right = true;
        button.setPointerCapture(event.pointerId);
      } else if (action === 'jump') jump();
      else if (action === 'shift') togglePigment(pigments[(pigments.indexOf(activePigment) + 1) % pigments.length]);
      else if (action === 'relay') interactRelay();
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
  });

  window.addEventListener('resize', resizeCanvas);
  setPigment('jade');
  resizeCanvas();
  requestAnimationFrame(frame);
})();
