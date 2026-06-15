/* =========================================================================
   CAZADOR DE BURBUJAS VIRTUAL — LÓGICA DEL JUEGO
   Estructura por secciones:
     1. Referencias DOM y estado global
     2. Utilidades generales
     3. Sistema de sonido (Web Audio API)
     4. Sistema de partículas
     5. Sistema de burbujas
     6. Sistema de niveles
     7. Cámara + MediaPipe Hands
     8. Bucle principal (update / render)
     9. Máquina de estados del juego
    10. Eventos de UI
    11. Inicialización
   ========================================================================= */

(() => {
  'use strict';

  // ======================================================================
  // 1. REFERENCIAS DOM Y ESTADO GLOBAL
  // ======================================================================

  const videoEl = document.getElementById('webcam');
  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');

  const screens = {
    loading: document.getElementById('screen-loading'),
    start: document.getElementById('screen-start'),
    cameraError: document.getElementById('screen-camera-error'),
    pause: document.getElementById('screen-pause'),
    gameOver: document.getElementById('screen-gameover'),
    levelComplete: document.getElementById('screen-level-complete'),
    victory: document.getElementById('screen-victory'),
  };

  const hud = document.getElementById('hud');
  const levelBanner = document.getElementById('level-banner');
  const levelBannerText = document.getElementById('level-banner-text');

  const hudScoreValue = document.getElementById('hud-score-value');
  const hudLivesValue = document.getElementById('hud-lives-value');
  const hudLevelValue = document.getElementById('hud-level-value');
  const hudRecordValue = document.getElementById('hud-record-value');
  const hudHandsValue = document.getElementById('hud-hands-value');
  const hudFpsValue = document.getElementById('hud-fps-value');

  const loadingText = document.getElementById('loading-text');
  const cameraStatus = document.getElementById('camera-status');
  const finalScoreEl = document.getElementById('final-score');
  const newRecordEl = document.getElementById('new-record');

  const levelCompleteNumberEl = document.getElementById('level-complete-number');
  const levelCompleteScoreEl = document.getElementById('level-complete-score');
  const levelCompleteLivesEl = document.getElementById('level-complete-lives');
  const victoryScoreEl = document.getElementById('victory-score');
  const victoryNewRecordEl = document.getElementById('victory-new-record');

  const btnStart = document.getElementById('btn-start');
  const btnRetryCamera = document.getElementById('btn-retry-camera');
  const btnPause = document.getElementById('btn-pause');
  const btnSound = document.getElementById('btn-sound');
  const btnResume = document.getElementById('btn-resume');
  const btnRestartPause = document.getElementById('btn-restart-pause');
  const btnMenuPause = document.getElementById('btn-menu-pause');
  const btnRestartGameOver = document.getElementById('btn-restart-gameover');
  const btnMenuGameOver = document.getElementById('btn-menu-gameover');
  const btnNextLevel = document.getElementById('btn-next-level');
  const btnMenuLevelComplete = document.getElementById('btn-menu-level-complete');
  const btnRestartVictory = document.getElementById('btn-restart-victory');
  const btnMenuVictory = document.getElementById('btn-menu-victory');

  // Estados posibles del juego
  const GAME_STATE = {
    LOADING: 'loading',
    READY: 'ready',
    PLAYING: 'playing',
    PAUSED: 'paused',
    LEVEL_COMPLETE: 'levelComplete',
    VICTORY: 'victory',
    GAME_OVER: 'gameOver',
  };

  // Estado global del juego
  const state = {
    current: GAME_STATE.LOADING,
    score: 0,
    levelScore: 0, // puntos acumulados solo en el nivel actual
    lives: 3,
    level: 1,
    record: 0,
    soundEnabled: true,
    cameraReady: false,
    handsReady: false,
    handsDetectedCount: 0,
  };

  // Configuración de dificultad (modificada por el sistema de niveles)
  const difficulty = {
    spawnIntervalMs: 1400,   // tiempo entre apariciones de burbujas
    minSpeed: 0.6,
    maxSpeed: 1.6,
    minRadius: 28,
    maxRadius: 52,
  };

  // ----------------------------------------------------------------------
  // TABLA DE NIVELES (10 niveles, dificultad progresiva pero jugable)
  // - goal: puntos que el jugador debe ganar DENTRO de este nivel para
  //   completarlo (el contador se reinicia al empezar cada nivel)
  // - spawnIntervalMs: tiempo entre apariciones (menor = más burbujas)
  // - minSpeed/maxSpeed: rango de velocidad de caída
  // - minRadius/maxRadius: tamaño de burbujas (se reduce un poco con el nivel,
  //   pero nunca demasiado, gracias al radio de captura ampliado de los dedos)
  // ----------------------------------------------------------------------
  const LEVELS = [
    { level: 1,  goal: 80,  spawnIntervalMs: 1400, minSpeed: 0.6, maxSpeed: 1.6, minRadius: 30, maxRadius: 54 },
    { level: 2,  goal: 100, spawnIntervalMs: 1300, minSpeed: 0.7, maxSpeed: 1.8, minRadius: 30, maxRadius: 54 },
    { level: 3,  goal: 110, spawnIntervalMs: 1200, minSpeed: 0.8, maxSpeed: 2.0, minRadius: 29, maxRadius: 52 },
    { level: 4,  goal: 120, spawnIntervalMs: 1100, minSpeed: 0.9, maxSpeed: 2.2, minRadius: 29, maxRadius: 52 },
    { level: 5,  goal: 130, spawnIntervalMs: 1000, minSpeed: 1.0, maxSpeed: 2.4, minRadius: 28, maxRadius: 50 },
    { level: 6,  goal: 140, spawnIntervalMs: 920,  minSpeed: 1.1, maxSpeed: 2.6, minRadius: 28, maxRadius: 50 },
    { level: 7,  goal: 150, spawnIntervalMs: 850,  minSpeed: 1.2, maxSpeed: 2.8, minRadius: 27, maxRadius: 48 },
    { level: 8,  goal: 160, spawnIntervalMs: 800,  minSpeed: 1.3, maxSpeed: 3.0, minRadius: 27, maxRadius: 48 },
    { level: 9,  goal: 170, spawnIntervalMs: 760,  minSpeed: 1.4, maxSpeed: 3.2, minRadius: 26, maxRadius: 47 },
    { level: 10, goal: 180, spawnIntervalMs: 720,  minSpeed: 1.5, maxSpeed: 3.4, minRadius: 26, maxRadius: 47 },
  ];

  const MAX_LEVEL = LEVELS.length;

  // Radio extra de captura para los dedos: hace que reventar burbujas
  // sea más fácil y perdona pequeñas imprecisiones de la cámara.
  const FINGER_HIT_RADIUS = 34;

  const LIVES_START = 3;
  const RECORD_KEY = 'cazadorBurbujas_record';

  // Colecciones activas
  let bubbles = [];
  let particles = [];
  let floatingTexts = [];

  // Puntas de dedos detectadas (en coordenadas de canvas)
  let fingerTips = []; // [{x, y, hand}]

  // Temporizadores y control de bucle
  let lastFrameTime = 0;
  let spawnTimer = 0;
  let animationFrameId = null;
  let cameraInstance = null;
  let handsInstance = null;

  // FPS
  let fpsAccumulator = 0;
  let fpsFrameCount = 0;
  let fpsLastUpdate = 0;
  let currentFps = 0;


  // ======================================================================
  // 2. UTILIDADES GENERALES
  // ======================================================================

  /** Devuelve un número aleatorio entre min y max */
  function randomRange(min, max) {
    return Math.random() * (max - min) + min;
  }

  /** Distancia euclidiana entre dos puntos */
  function distance(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    return Math.sqrt(dx * dx + dy * dy);
  }

  /** Ajusta el tamaño del canvas al tamaño de la ventana */
  function resizeCanvas() {
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
  }

  /** Muestra una sola pantalla y oculta el resto */
  function showScreen(name) {
    Object.values(screens).forEach((el) => el.classList.add('hidden'));
    if (name && screens[name]) {
      screens[name].classList.remove('hidden');
    }
  }

  /** Carga el récord guardado en localStorage */
  function loadRecord() {
    try {
      const saved = localStorage.getItem(RECORD_KEY);
      state.record = saved ? parseInt(saved, 10) || 0 : 0;
    } catch (err) {
      // Si localStorage no está disponible, seguimos con récord 0
      state.record = 0;
    }
  }

  /** Guarda el récord en localStorage si corresponde */
  function saveRecordIfNeeded() {
    if (state.score > state.record) {
      state.record = state.score;
      try {
        localStorage.setItem(RECORD_KEY, String(state.record));
      } catch (err) {
        // Ignorar si no se puede guardar
      }
      return true;
    }
    return false;
  }


  // ======================================================================
  // 3. SISTEMA DE SONIDO (Web Audio API, sin archivos externos)
  // ======================================================================

  let audioCtx = null;

  /** Crea (de forma diferida) el contexto de audio */
  function getAudioContext() {
    if (!audioCtx) {
      const AudioCtor = window.AudioContext || window.webkitAudioContext;
      if (AudioCtor) {
        audioCtx = new AudioCtor();
      }
    }
    return audioCtx;
  }

  /**
   * Reproduce un tono simple con envolvente.
   * @param {number} freq - frecuencia en Hz
   * @param {number} duration - duración en segundos
   * @param {string} type - tipo de onda
   * @param {number} volume - volumen (0-1)
   */
  function playTone(freq, duration, type = 'sine', volume = 0.25) {
    if (!state.soundEnabled) return;
    const ac = getAudioContext();
    if (!ac) return;

    const osc = ac.createOscillator();
    const gain = ac.createGain();

    osc.type = type;
    osc.frequency.value = freq;

    const now = ac.currentTime;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ac.destination);

    osc.start(now);
    osc.stop(now + duration);
  }

  const sounds = {
    pop: () => playTone(880, 0.15, 'triangle', 0.22),
    popGold: () => {
      playTone(660, 0.12, 'triangle', 0.22);
      setTimeout(() => playTone(990, 0.15, 'triangle', 0.22), 60);
    },
    heart: () => {
      playTone(523, 0.12, 'sine', 0.2);
      setTimeout(() => playTone(784, 0.18, 'sine', 0.2), 90);
    },
    danger: () => playTone(180, 0.25, 'sawtooth', 0.18),
    loseLife: () => playTone(220, 0.35, 'square', 0.2),
    levelUp: () => {
      playTone(523, 0.12, 'triangle', 0.22);
      setTimeout(() => playTone(659, 0.12, 'triangle', 0.22), 110);
      setTimeout(() => playTone(784, 0.2, 'triangle', 0.22), 220);
    },
    gameOver: () => {
      playTone(330, 0.3, 'sawtooth', 0.2);
      setTimeout(() => playTone(220, 0.4, 'sawtooth', 0.2), 220);
      setTimeout(() => playTone(110, 0.5, 'sawtooth', 0.22), 460);
    },
    click: () => playTone(440, 0.08, 'square', 0.15),
  };


  // ======================================================================
  // 3B. MÚSICA DE FONDO INTERACTIVA (secuenciador generativo con Web Audio)
  // ======================================================================

  /**
   * Música ambiente generada con osciladores: un patrón de arpegio que se
   * reproduce en bucle. El tempo y la escala cambian según el nivel,
   * haciendo que la música se sienta "viva" y reaccione al progreso del
   * jugador (más rápida y brillante en niveles altos).
   */
  const music = (() => {
    let isPlaying = false;
    let nextNoteTime = 0;
    let noteIndex = 0;
    let schedulerId = null;
    let masterGain = null;

    // Escalas musicales (notas en Hz) para cada bloque de niveles.
    // Empiezan en una escala mayor relajada y suben de tono/brillo
    // a medida que avanza el nivel, sin volverse caóticas.
    const SCALES = [
      [261.63, 329.63, 392.00, 523.25],            // Niveles 1-2 — Do mayor relajado
      [293.66, 349.23, 440.00, 587.33],             // Niveles 3-4
      [329.63, 392.00, 493.88, 659.25],             // Niveles 5-6
      [349.23, 440.00, 523.25, 698.46],             // Niveles 7-8
      [392.00, 493.88, 587.33, 783.99, 987.77],     // Niveles 9-10 — más brillante
    ];

    // Patrón rítmico simple (1 = nota, 0 = silencio) que se repite
    const PATTERN = [1, 0, 1, 1, 0, 1, 0, 1];

    function getScaleForLevel(level) {
      const blockIndex = Math.min(SCALES.length - 1, Math.floor((level - 1) / 2));
      return SCALES[blockIndex];
    }

    function getTempoForLevel(level) {
      // Segundos por paso: más corto = más rápido. Limitado para que
      // nunca se vuelva agobiante.
      const base = 0.34;
      const reduction = (level - 1) * 0.015;
      return Math.max(0.2, base - reduction);
    }

    /** Programa la siguiente nota del arpegio */
    function scheduleNote(ac, time) {
      const scale = getScaleForLevel(state.level);
      const step = PATTERN[noteIndex % PATTERN.length];

      if (step === 1) {
        const noteFreq = scale[noteIndex % scale.length];

        const osc = ac.createOscillator();
        const gain = ac.createGain();

        osc.type = 'triangle';
        osc.frequency.value = noteFreq;

        const duration = getTempoForLevel(state.level) * 0.85;
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(0.07, time + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

        osc.connect(gain);
        gain.connect(masterGain);

        osc.start(time);
        osc.stop(time + duration);

        // Una quinta suave de acompañamiento cada 4 pasos para dar
        // sensación de progresión armónica
        if (noteIndex % 4 === 0) {
          const osc2 = ac.createOscillator();
          const gain2 = ac.createGain();
          osc2.type = 'sine';
          osc2.frequency.value = noteFreq * 1.5;

          gain2.gain.setValueAtTime(0.0001, time);
          gain2.gain.exponentialRampToValueAtTime(0.035, time + 0.03);
          gain2.gain.exponentialRampToValueAtTime(0.0001, time + duration);

          osc2.connect(gain2);
          gain2.connect(masterGain);

          osc2.start(time);
          osc2.stop(time + duration);
        }
      }

      noteIndex += 1;
    }

    /** Bucle de planificación: programa notas con un poco de antelación */
    function scheduler() {
      const ac = getAudioContext();
      if (!ac || !isPlaying) return;

      const lookahead = 0.12; // segundos de antelación
      while (nextNoteTime < ac.currentTime + lookahead) {
        scheduleNote(ac, nextNoteTime);
        nextNoteTime += getTempoForLevel(state.level);
      }

      schedulerId = setTimeout(scheduler, 30);
    }

    /** Aplica el volumen actual según si el sonido está activado */
    function applyVolume() {
      if (!masterGain) return;
      const ac = getAudioContext();
      if (!ac) return;
      const target = state.soundEnabled ? 0.5 : 0.0;
      masterGain.gain.setTargetAtTime(target, ac.currentTime, 0.08);
    }

    /** Inicia la música de fondo (si aún no está sonando) */
    function start() {
      const ac = getAudioContext();
      if (!ac) return;

      if (!masterGain) {
        masterGain = ac.createGain();
        masterGain.gain.value = state.soundEnabled ? 0.5 : 0.0;
        masterGain.connect(ac.destination);
      }

      if (isPlaying) return;
      isPlaying = true;
      noteIndex = 0;
      nextNoteTime = ac.currentTime + 0.05;
      scheduler();
    }

    /** Detiene la música de fondo */
    function stop() {
      isPlaying = false;
      if (schedulerId) {
        clearTimeout(schedulerId);
        schedulerId = null;
      }
    }

    /** Llamado cuando cambia el nivel: solo ajusta tempo/escala, sin cortes */
    function onLevelChange() {
      // El tempo y la escala se recalculan dinámicamente en cada nota,
      // así que no es necesario reiniciar el secuenciador.
    }

    return { start, stop, applyVolume, onLevelChange };
  })();


  // ======================================================================
  // 4. SISTEMA DE PARTÍCULAS
  // ======================================================================

  /**
   * Crea una explosión de partículas en un punto.
   * @param {number} x
   * @param {number} y
   * @param {string} color
   */
  function spawnExplosion(x, y, color) {
    const count = 14;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + randomRange(-0.2, 0.2);
      const speed = randomRange(2, 5.5);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: randomRange(2, 5),
        color,
        life: 1,
        decay: randomRange(0.02, 0.04),
      });
    }
  }

  /** Actualiza y elimina partículas expiradas */
  function updateParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.06; // gravedad ligera
      p.life -= p.decay;

      if (p.life <= 0) {
        particles.splice(i, 1);
      }
    }
  }

  /** Dibuja todas las partículas activas */
  function drawParticles() {
    particles.forEach((p) => {
      ctx.save();
      ctx.globalAlpha = Math.max(p.life, 0);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });
  }

  /** Añade un texto flotante (ej. "+10", "Vida +1") */
  function spawnFloatingText(x, y, text, color) {
    floatingTexts.push({
      x,
      y,
      text,
      color,
      life: 1,
      vy: -1.2,
    });
  }

  /** Actualiza y elimina textos flotantes expirados */
  function updateFloatingTexts() {
    for (let i = floatingTexts.length - 1; i >= 0; i--) {
      const t = floatingTexts[i];
      t.y += t.vy;
      t.life -= 0.018;
      if (t.life <= 0) {
        floatingTexts.splice(i, 1);
      }
    }
  }

  /** Dibuja los textos flotantes activos */
  function drawFloatingTexts() {
    floatingTexts.forEach((t) => {
      ctx.save();
      ctx.globalAlpha = Math.max(t.life, 0);
      ctx.fillStyle = t.color;
      ctx.font = '800 22px "Baloo 2", sans-serif';
      ctx.textAlign = 'center';
      ctx.shadowColor = 'rgba(0,0,0,0.4)';
      ctx.shadowBlur = 6;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    });
  }


  // ======================================================================
  // 5. SISTEMA DE BURBUJAS
  // ======================================================================

  // Tipos de burbujas con su configuración
  const BUBBLE_TYPES = {
    normal: { points: 10, color: '#38bdf8', glow: 'rgba(56,189,248,0.55)', weight: 70 },
    gold: { points: 30, color: '#fbbf24', glow: 'rgba(251,191,36,0.65)', weight: 12 },
    red: { points: -15, color: '#f87171', glow: 'rgba(248,113,113,0.6)', weight: 12 },
    heart: { points: 0, color: '#fb7185', glow: 'rgba(251,113,133,0.65)', weight: 6 },
  };

  /** Elige un tipo de burbuja aleatorio respetando los pesos */
  function pickBubbleType() {
    const entries = Object.entries(BUBBLE_TYPES);
    const totalWeight = entries.reduce((sum, [, cfg]) => sum + cfg.weight, 0);
    let roll = Math.random() * totalWeight;

    for (const [type, cfg] of entries) {
      if (roll < cfg.weight) return type;
      roll -= cfg.weight;
    }
    return 'normal';
  }

  /** Genera una nueva burbuja desde la parte superior del canvas */
  function spawnBubble() {
    const type = pickBubbleType();
    const cfg = BUBBLE_TYPES[type];
    const radius = randomRange(difficulty.minRadius, difficulty.maxRadius);

    bubbles.push({
      x: randomRange(radius, canvas.width - radius),
      y: -radius,
      radius,
      speed: randomRange(difficulty.minSpeed, difficulty.maxSpeed),
      color: cfg.color,
      glow: cfg.glow,
      points: cfg.points,
      type,
      active: true,
      phase: randomRange(0, Math.PI * 2), // para animación de brillo
    });
  }

  /** Actualiza la posición de las burbujas y gestiona pérdida de vidas */
  function updateBubbles(deltaMs) {
    const timeScale = deltaMs / 16.67; // normalizado a ~60fps

    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      if (!b.active) {
        bubbles.splice(i, 1);
        continue;
      }

      b.y += b.speed * timeScale;
      b.phase += 0.05 * timeScale;

      // Burbuja llega al fondo sin ser reventada
      if (b.y - b.radius > canvas.height) {
        b.active = false;
        bubbles.splice(i, 1);

        // Solo las burbujas "normal" y "gold" cuestan una vida.
        // Las rojas no penalizan al caer (su peligro es tocarlas).
        if (b.type === 'normal' || b.type === 'gold') {
          loseLife();
        }
      }
    }
  }

  /** Dibuja todas las burbujas activas con estilo glassmorphism */
  function drawBubbles() {
    bubbles.forEach((b) => {
      const glowAmount = 0.5 + Math.sin(b.phase) * 0.2;

      ctx.save();

      // Halo de brillo
      ctx.shadowColor = b.glow;
      ctx.shadowBlur = 22 * glowAmount;

      // Cuerpo translúcido de la burbuja
      const gradient = ctx.createRadialGradient(
        b.x - b.radius * 0.3, b.y - b.radius * 0.3, b.radius * 0.1,
        b.x, b.y, b.radius
      );
      gradient.addColorStop(0, 'rgba(255,255,255,0.65)');
      gradient.addColorStop(0.35, b.color + 'cc');
      gradient.addColorStop(1, b.color + '55');

      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();

      // Borde
      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.stroke();

      // Reflejo de luz (brillo tipo cristal)
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.ellipse(
        b.x - b.radius * 0.35,
        b.y - b.radius * 0.35,
        b.radius * 0.28,
        b.radius * 0.16,
        -0.5,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Ícono según tipo
      ctx.shadowBlur = 0;
      ctx.font = `${b.radius * 0.9}px "Baloo 2", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      let icon = '';
      if (b.type === 'gold') icon = '⭐';
      else if (b.type === 'red') icon = '⚠️';
      else if (b.type === 'heart') icon = '❤️';

      if (icon) {
        ctx.fillText(icon, b.x, b.y + 2);
      }

      ctx.restore();
    });
  }


  // ======================================================================
  // 6. SISTEMA DE NIVELES
  // ======================================================================

  /** Devuelve la configuración de un nivel determinado */
  function getLevelConfig(level) {
    return LEVELS[Math.min(Math.max(level, 1), MAX_LEVEL) - 1];
  }

  /** Comprueba si el jugador alcanzó la meta de puntos del nivel actual */
  function checkLevelGoal() {
    const cfg = getLevelConfig(state.level);
    if (!cfg) return;

    if (state.levelScore >= cfg.goal) {
      if (state.level >= MAX_LEVEL) {
        triggerVictory();
      } else {
        triggerLevelComplete();
      }
    }
  }

  /** Aplica la configuración de dificultad correspondiente a un nivel */
  function applyLevelDifficulty(level) {
    const cfg = getLevelConfig(level);
    if (!cfg) return;

    difficulty.spawnIntervalMs = cfg.spawnIntervalMs;
    difficulty.minSpeed = cfg.minSpeed;
    difficulty.maxSpeed = cfg.maxSpeed;
    difficulty.minRadius = cfg.minRadius;
    difficulty.maxRadius = cfg.maxRadius;
  }

  /** Muestra brevemente el banner de "Nivel X" */
  function showLevelBanner(level) {
    levelBannerText.textContent = `¡Nivel ${level}!`;
    levelBanner.classList.remove('show');
    // Forzar reinicio de animación
    void levelBanner.offsetWidth;
    levelBanner.classList.remove('hidden');
    levelBanner.classList.add('show');

    setTimeout(() => {
      levelBanner.classList.add('hidden');
      levelBanner.classList.remove('show');
    }, 1800);
  }


  // ======================================================================
  // 7. CÁMARA + MEDIAPIPE HANDS
  // ======================================================================

  /**
   * Convierte coordenadas normalizadas de MediaPipe (0-1, sin espejo)
   * a coordenadas de píxeles del canvas, aplicando el efecto espejo
   * para que coincidan con el video mostrado en pantalla.
   */
  function landmarkToCanvas(landmark) {
    const x = (1 - landmark.x) * canvas.width; // espejo horizontal
    const y = landmark.y * canvas.height;
    return { x, y };
  }

  /** Procesa los resultados de MediaPipe Hands en cada frame */
  function onHandsResults(results) {
    fingerTips = [];
    state.handsDetectedCount = 0;

    if (results && results.multiHandLandmarks && results.multiHandLandmarks.length > 0) {
      state.handsDetectedCount = results.multiHandLandmarks.length;

      results.multiHandLandmarks.forEach((landmarks) => {
        // Landmark 8: punta del dedo índice
        // Landmark 12: punta del dedo medio
        const indexTip = landmarks[8];
        const middleTip = landmarks[12];

        if (indexTip) {
          const p = landmarkToCanvas(indexTip);
          fingerTips.push({ x: p.x, y: p.y });
        }
        if (middleTip) {
          const p = landmarkToCanvas(middleTip);
          fingerTips.push({ x: p.x, y: p.y });
        }
      });
    }

    state.handsReady = true;
  }

  /** Dibuja indicadores visuales en las puntas de los dedos detectadas */
  function drawFingerIndicators() {
    fingerTips.forEach((tip) => {
      ctx.save();
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, FINGER_HIT_RADIUS, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.35)';
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 11, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(56,189,248,0.85)';
      ctx.shadowColor = 'rgba(56,189,248,0.9)';
      ctx.shadowBlur = 14;
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = 'rgba(255,255,255,0.85)';
      ctx.shadowBlur = 0;
      ctx.stroke();
      ctx.restore();
    });
  }

  /** Inicializa MediaPipe Hands */
  function setupHands() {
    if (typeof Hands === 'undefined') {
      throw new Error('MediaPipe Hands no se cargó correctamente.');
    }

    handsInstance = new Hands({
      locateFile: (file) =>
        `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });

    handsInstance.setOptions({
      maxNumHands: 2,
      modelComplexity: 1,
      minDetectionConfidence: 0.6,
      minTrackingConfidence: 0.6,
    });

    handsInstance.onResults(onHandsResults);
  }

  /** Inicializa la cámara y la conecta con MediaPipe Hands */
  async function setupCamera() {
    if (typeof Camera === 'undefined') {
      throw new Error('MediaPipe Camera Utils no se cargó correctamente.');
    }

    // Evitar crear varias instancias de cámara
    if (cameraInstance) {
      return;
    }

    cameraInstance = new Camera(videoEl, {
      onFrame: async () => {
        if (handsInstance) {
          try {
            await handsInstance.send({ image: videoEl });
          } catch (err) {
            // Ignorar errores puntuales de un frame; no romper el bucle
            console.warn('Error procesando frame de MediaPipe:', err);
          }
        }
      },
      width: 640,
      height: 480,
    });

    await cameraInstance.start();
    state.cameraReady = true;
  }


  // ======================================================================
  // 8. BUCLE PRINCIPAL (UPDATE / RENDER)
  // ======================================================================

  /** Resta una vida y comprueba si el juego termina */
  function loseLife() {
    if (state.current !== GAME_STATE.PLAYING) return;

    state.lives = Math.max(0, state.lives - 1);
    sounds.loseLife();
    updateHudLives();

    if (state.lives <= 0) {
      triggerGameOver();
    }
  }

  /** Detecta colisiones entre los dedos y las burbujas */
  function checkCollisions() {
    if (fingerTips.length === 0 || bubbles.length === 0) return;

    bubbles.forEach((b) => {
      if (!b.active) return;

      for (const tip of fingerTips) {
        const dist = distance(tip.x, tip.y, b.x, b.y);
        // Radio de captura ampliado: suma el radio de la burbuja con un
        // margen extra de tolerancia para que sea más fácil reventarla.
        if (dist <= b.radius + FINGER_HIT_RADIUS) {
          popBubble(b);
          break;
        }
      }
    });
  }

  /** Suma (o resta) puntos al total y al contador del nivel actual */
  function addScore(delta) {
    state.score = Math.max(0, state.score + delta);
    state.levelScore = Math.max(0, state.levelScore + delta);
  }

  /**
   * Aplica los efectos de reventar una burbuja según su tipo.
   * @param {object} bubble
   */
  function popBubble(bubble) {
    if (!bubble.active) return; // evita sumar puntos varias veces
    bubble.active = false;

    spawnExplosion(bubble.x, bubble.y, bubble.color);

    switch (bubble.type) {
      case 'gold':
        addScore(BUBBLE_TYPES.gold.points);
        spawnFloatingText(bubble.x, bubble.y, '+30', '#fbbf24');
        sounds.popGold();
        break;

      case 'red':
        addScore(BUBBLE_TYPES.red.points);
        spawnFloatingText(bubble.x, bubble.y, '-15', '#f87171');
        sounds.danger();
        break;

      case 'heart':
        if (state.lives < LIVES_START + 2) {
          state.lives += 1;
          spawnFloatingText(bubble.x, bubble.y, 'Vida +1', '#fb7185');
        } else {
          spawnFloatingText(bubble.x, bubble.y, '❤️', '#fb7185');
        }
        sounds.heart();
        updateHudLives();
        break;

      default: // normal
        addScore(BUBBLE_TYPES.normal.points);
        spawnFloatingText(bubble.x, bubble.y, '+10', '#38bdf8');
        sounds.pop();
        break;
    }

    updateHudScore();
    checkLevelGoal();
  }

  /** Bucle principal del juego, llamado vía requestAnimationFrame */
  function gameLoop(timestamp) {
    if (!lastFrameTime) lastFrameTime = timestamp;
    const deltaMs = timestamp - lastFrameTime;
    lastFrameTime = timestamp;

    // Cálculo de FPS aproximado
    fpsAccumulator += deltaMs;
    fpsFrameCount += 1;
    if (timestamp - fpsLastUpdate >= 500) {
      currentFps = Math.round((fpsFrameCount * 1000) / fpsAccumulator);
      fpsAccumulator = 0;
      fpsFrameCount = 0;
      fpsLastUpdate = timestamp;
      updateHudMisc();
    }

    // Limpiar canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (state.current === GAME_STATE.PLAYING) {
      // Generación de burbujas según el temporizador de aparición
      spawnTimer += deltaMs;
      if (spawnTimer >= difficulty.spawnIntervalMs) {
        spawnTimer = 0;
        spawnBubble();
      }

      updateBubbles(deltaMs);
      checkCollisions();
      updateParticles();
      updateFloatingTexts();
    }

    // Dibujar siempre (incluso en pausa, para mostrar el estado congelado)
    drawBubbles();
    drawParticles();
    drawFloatingTexts();
    drawFingerIndicators();

    animationFrameId = requestAnimationFrame(gameLoop);
  }

  /** Inicia el bucle principal si no está corriendo ya */
  function startGameLoop() {
    if (animationFrameId !== null) return; // evitar bucles duplicados
    lastFrameTime = 0;
    animationFrameId = requestAnimationFrame(gameLoop);
  }


  // ======================================================================
  // 9. MÁQUINA DE ESTADOS DEL JUEGO
  // ======================================================================

  /** Restaura todas las variables de una nueva partida */
  function resetGameState() {
    state.score = 0;
    state.levelScore = 0;
    state.lives = LIVES_START;
    state.level = 1;
    bubbles = [];
    particles = [];
    floatingTexts = [];
    spawnTimer = 0;

    applyLevelDifficulty(1);

    updateHudScore();
    updateHudLives();
    updateHudMisc();
  }

  /** Cambia el estado del juego y actualiza la interfaz en consecuencia */
  function setGameState(newState) {
    state.current = newState;

    switch (newState) {
      case GAME_STATE.LOADING:
        showScreen('loading');
        hud.classList.add('hidden');
        break;

      case GAME_STATE.READY:
        showScreen('start');
        hud.classList.add('hidden');
        break;

      case GAME_STATE.PLAYING:
        showScreen(null);
        hud.classList.remove('hidden');
        break;

      case GAME_STATE.PAUSED:
        showScreen('pause');
        break;

      case GAME_STATE.LEVEL_COMPLETE:
        showScreen('levelComplete');
        break;

      case GAME_STATE.VICTORY:
        showScreen('victory');
        break;

      case GAME_STATE.GAME_OVER:
        showScreen('gameOver');
        break;

      default:
        break;
    }
  }

  /** Empieza una nueva partida desde cero */
  function startGame() {
    resetGameState();
    setGameState(GAME_STATE.PLAYING);
    startGameLoop();
    music.start();
  }

  /** Pausa la partida en curso */
  function pauseGame() {
    if (state.current !== GAME_STATE.PLAYING) return;
    setGameState(GAME_STATE.PAUSED);
    sounds.click();
    music.stop();
  }

  /** Reanuda la partida pausada */
  function resumeGame() {
    if (state.current !== GAME_STATE.PAUSED) return;
    lastFrameTime = 0; // evitar salto de tiempo grande tras la pausa
    setGameState(GAME_STATE.PLAYING);
    sounds.click();
    music.start();
  }

  /** Finaliza la partida y muestra la pantalla de Game Over */
  function triggerGameOver() {
    setGameState(GAME_STATE.GAME_OVER);
    sounds.gameOver();
    music.stop();

    const isNewRecord = saveRecordIfNeeded();
    finalScoreEl.textContent = String(state.score);
    newRecordEl.classList.toggle('hidden', !isNewRecord);
    updateHudMisc();
  }

  /** Se llama cuando el jugador alcanza la meta de puntos del nivel actual */
  function triggerLevelComplete() {
    setGameState(GAME_STATE.LEVEL_COMPLETE);
    sounds.levelUp();
    music.stop();

    levelCompleteNumberEl.textContent = String(state.level);
    levelCompleteScoreEl.textContent = String(state.levelScore);
    levelCompleteLivesEl.textContent = String(state.lives);
    updateHudMisc();
  }

  /** Avanza al siguiente nivel y continúa la partida */
  function goToNextLevel() {
    state.level = Math.min(state.level + 1, MAX_LEVEL);
    state.levelScore = 0;
    applyLevelDifficulty(state.level);

    // Limpiar burbujas/partículas restantes del nivel anterior
    bubbles = [];
    particles = [];
    floatingTexts = [];
    spawnTimer = 0;

    updateHudScore();
    updateHudMisc();
    showLevelBanner(state.level);

    setGameState(GAME_STATE.PLAYING);
    sounds.click();
    music.start();
  }

  /** Se llama cuando el jugador completa el nivel 10 (fin del juego) */
  function triggerVictory() {
    setGameState(GAME_STATE.VICTORY);
    sounds.levelUp();
    music.stop();

    const isNewRecord = saveRecordIfNeeded();
    victoryScoreEl.textContent = String(state.score);
    victoryNewRecordEl.classList.toggle('hidden', !isNewRecord);
    updateHudMisc();
  }

  /** Vuelve al menú principal */
  function goToMenu() {
    resetGameState();
    setGameState(GAME_STATE.READY);
    sounds.click();
    music.stop();
  }


  // ======================================================================
  // 10. ACTUALIZACIÓN DEL HUD
  // ======================================================================

  function updateHudScore() {
    hudScoreValue.textContent = String(state.score);
  }

  function updateHudLives() {
    const hearts = hudLivesValue.querySelectorAll('.heart');
    hearts.forEach((heart, index) => {
      heart.classList.toggle('lost', index >= state.lives);
    });

    // Si el jugador tiene más de 3 vidas (por burbuja corazón), añadir corazones extra
    const totalHearts = Math.max(LIVES_START, state.lives);
    while (hudLivesValue.children.length < totalHearts) {
      const span = document.createElement('span');
      span.className = 'heart';
      span.textContent = '❤️';
      hudLivesValue.appendChild(span);
    }

    const updatedHearts = hudLivesValue.querySelectorAll('.heart');
    updatedHearts.forEach((heart, index) => {
      heart.classList.toggle('lost', index >= state.lives);
    });
  }

  function updateHudMisc() {
    hudLevelValue.textContent = String(state.level);
    hudRecordValue.textContent = String(Math.max(state.record, state.score));
    hudHandsValue.textContent = String(state.handsDetectedCount);
    hudFpsValue.textContent = String(currentFps);
  }


  // ======================================================================
  // 11. EVENTOS DE UI
  // ======================================================================

  function setupUIEvents() {
    // Botón iniciar (pantalla de inicio)
    btnStart.addEventListener('click', () => {
      if (btnStart.disabled) return;
      sounds.click();
      startGame();
    });

    // Reintentar acceso a cámara
    btnRetryCamera.addEventListener('click', () => {
      sounds.click();
      initCameraFlow();
    });

    // Pausa / sonido durante el juego
    btnPause.addEventListener('click', pauseGame);

    btnSound.addEventListener('click', () => {
      state.soundEnabled = !state.soundEnabled;
      btnSound.textContent = state.soundEnabled ? '🔊' : '🔇';
      btnSound.title = state.soundEnabled ? 'Sonido activado' : 'Sonido desactivado';
      music.applyVolume();
      if (state.soundEnabled) sounds.click();
    });

    // Pantalla de pausa
    btnResume.addEventListener('click', resumeGame);
    btnRestartPause.addEventListener('click', () => {
      sounds.click();
      startGame();
    });
    btnMenuPause.addEventListener('click', goToMenu);

    // Pantalla de game over
    btnRestartGameOver.addEventListener('click', () => {
      sounds.click();
      startGame();
    });
    btnMenuGameOver.addEventListener('click', goToMenu);

    // Pantalla de nivel completado
    btnNextLevel.addEventListener('click', () => {
      sounds.click();
      goToNextLevel();
    });
    btnMenuLevelComplete.addEventListener('click', goToMenu);

    // Pantalla de victoria (juego completado)
    btnRestartVictory.addEventListener('click', () => {
      sounds.click();
      startGame();
    });
    btnMenuVictory.addEventListener('click', goToMenu);

    // Redimensionado de ventana
    window.addEventListener('resize', resizeCanvas);

    // Tecla Escape para pausar/reanudar (accesibilidad extra, opcional)
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (state.current === GAME_STATE.PLAYING) pauseGame();
        else if (state.current === GAME_STATE.PAUSED) resumeGame();
      }
    });
  }


  // ======================================================================
  // 12. INICIALIZACIÓN
  // ======================================================================

  /** Flujo de configuración de cámara + MediaPipe, con manejo de errores */
  async function initCameraFlow() {
    setGameState(GAME_STATE.LOADING);
    loadingText.textContent = 'Cargando cámara y detector de manos…';

    try {
      // Comprobar soporte básico de getUserMedia
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('getUserMedia no soportado');
      }

      setupHands();
      await setupCamera();

      // Todo listo: mostrar pantalla de inicio
      cameraStatus.textContent = '✅ Cámara y manos listas';
      btnStart.disabled = false;
      setGameState(GAME_STATE.READY);
    } catch (err) {
      console.warn('No se pudo inicializar la cámara/MediaPipe:', err);
      setGameState(GAME_STATE.READY);
      showScreen('cameraError');
      cameraStatus.textContent = '⚠️ No se detectó la cámara';
    }
  }

  /** Punto de entrada principal */
  function init() {
    resizeCanvas();
    loadRecord();
    setupUIEvents();
    updateHudMisc();
    updateHudLives();

    // Botón deshabilitado hasta que la cámara esté lista
    btnStart.disabled = true;

    // Iniciar bucle de renderizado desde el principio para que el canvas
    // (partículas, burbujas) funcione aunque la cámara tarde en cargar
    startGameLoop();

    setGameState(GAME_STATE.LOADING);
    initCameraFlow();
  }

  // Arrancar todo cuando el DOM esté listo
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();