'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

// Cada skin define su paleta (mismos índices que PIECES) y cómo pinta un bloque.
// `glow` es el desenfoque de sombra, relativo al tamaño de celda.
const SKINS = {
  retro: {
    colors: [
      null,
      '#4dd0e1', // I - cyan
      '#ffd54f', // O - yellow
      '#ba68c8', // T - purple
      '#81c784', // S - green
      '#e57373', // Z - red
      '#90caf9', // J - azul pálido
      '#ffb74d', // L - orange
      '#b0bec5', // N - tuerca (gris metálico)
      '#ff1744', // B - bomba (rojo)
      '#7c4dff', // G - gravedad (violeta)
    ],
    block: drawRetroBlock,
  },
  neon: {
    colors: [null, '#00f6ff', '#fff200', '#d400ff', '#39ff14', '#ff073a', '#2979ff', '#ff9100', '#e0f7ff', '#ff0055', '#8c52ff'],
    block: drawNeonBlock,
    glow: 0.5,
  },
  pastel: {
    colors: [null, '#a8e6ef', '#fdeaa7', '#d7b8f3', '#bde8c4', '#f7b7b7', '#b9cdf6', '#fbd0a6', '#cfd8dc', '#f48fb1', '#b39ddb'],
    block: drawPastelBlock,
  },
  pixel: {
    colors: [null, '#29adff', '#ffcc27', '#9c4dcc', '#00b543', '#e8334f', '#3f5fd0', '#f77f00', '#8d99a6', '#d9042b', '#6a3de8'],
    block: drawPixelBlock,
  },
};

let skin = SKINS.retro;
let COLORS = skin.colors;

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // N - tuerca
  [[9]],                                       // B - bomba (power-up)
  [[10]],                                      // G - gravedad (power-up)
];

const NUT = 8; // índice de la tuerca en PIECES / COLORS
const BOMB = 9; // índice de la bomba en PIECES / COLORS
const GRAVITY = 10; // índice de la gravedad en PIECES / COLORS

const BOMB_CHANCE = 0.1;    // probabilidad de bomba una vez pasado el enfriamiento
const BOMB_CELL_SCORE = 10; // puntos por celda destruida (× nivel)
const GRAVITY_CHANCE = 0.06;    // probabilidad de gravedad una vez pasado el enfriamiento
const GRAVITY_CELL_SCORE = 5;   // puntos por hueco rellenado (× nivel)
const POWERUP_COOLDOWN = 5;     // mínimo de piezas normales entre power-ups

const LINE_SCORES = [0, 100, 300, 500, 800];
const MAX_START_LEVEL = 10;

const RECORDS_KEY = 'tetris-records';
const MAX_RECORDS = 5;

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const recordsEl = document.getElementById('records');
const recordsList = document.getElementById('records-list');
const bestComboEl = document.getElementById('best-combo');
const maxLinesEl = document.getElementById('max-lines');
const resetRecordsBtn = document.getElementById('reset-records-btn');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('player-name');
const themeBtn = document.getElementById('theme-toggle');
const resumeBtn = document.getElementById('resume-btn');
const controlsBtn = document.getElementById('controls-btn');
const pauseControls = document.getElementById('pause-controls');
const startLevelSelect = document.getElementById('start-level');
const skinSelect = document.getElementById('skin-select');
const titleLetters = document.querySelectorAll('.title span');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId, piecesSincePowerUp, startLevel;
let ignoreRepeat = false; // descarta teclas mantenidas desde antes de volver al juego
let combo, gameBestCombo; // fijaciones consecutivas que limpian líneas
let records = loadRecords();
let pendingScore = null; // puntuación que entra en el top y aún no tiene nombre
let highlightIndex = -1; // fila recién guardada en el top

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  let type;
  const roll = piecesSincePowerUp >= POWERUP_COOLDOWN ? Math.random() : 1;
  if (roll < BOMB_CHANCE) type = BOMB;
  else if (roll < BOMB_CHANCE + GRAVITY_CHANCE) type = GRAVITY;
  else type = Math.floor(Math.random() * NUT) + 1; // 1..NUT, excluye los power-ups
  piecesSincePowerUp = type > NUT ? 0 : piecesSincePowerUp + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  combo = cleared ? combo + 1 : 0;
  gameBestCombo = Math.max(gameBestCombo, combo);
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = startLevel + Math.floor(lines / 10);
    dropInterval = intervalFor(level);
    updateHUD();
  }
}

function intervalFor(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
}

// Destruye el área 3×3 centrada en (cx, cy) y hace caer lo que quedaba encima
function explode(cx, cy) {
  const top = Math.max(0, cy - 1), bottom = Math.min(ROWS - 1, cy + 1);
  const left = Math.max(0, cx - 1), right = Math.min(COLS - 1, cx + 1);
  const height = bottom - top + 1;
  let destroyed = 0;
  for (let c = left; c <= right; c++) {
    for (let r = top; r <= bottom; r++)
      if (board[r][c]) destroyed++;
    // gravedad por columna: lo de arriba baja la altura de la explosión
    for (let r = bottom; r >= 0; r--)
      board[r][c] = r >= height ? board[r - height][c] : 0;
  }
  score += destroyed * BOMB_CELL_SCORE * level;
  updateHUD();
}

// Compacta cada columna: los bloques caen hasta rellenar los huecos
function compact() {
  let filled = 0;
  for (let c = 0; c < COLS; c++) {
    let write = ROWS - 1;
    let gaps = 0;
    for (let r = ROWS - 1; r >= 0; r--) {
      if (!board[r][c]) continue;
      gaps = Math.max(gaps, write - r); // vacías por debajo de este bloque
      const v = board[r][c];
      board[r][c] = 0;
      board[write--][c] = v;
    }
    filled += gaps;
  }
  score += filled * GRAVITY_CELL_SCORE * level;
  updateHUD();
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  if (current.type === BOMB) explode(current.x, current.y); // no se fusiona al tablero
  else if (current.type === GRAVITY) compact(); // tampoco se fusiona
  else merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.save();
  context.globalAlpha = alpha ?? 1;
  applyGlow(context, color, size);
  if (colorIndex === BOMB) drawBomb(context, x, y, size);
  else if (colorIndex === GRAVITY) drawGravity(context, x, y, size);
  else skin.block(context, x * size, y * size, size, color);
  context.restore();
}

function applyGlow(context, color, size) {
  if (!skin.glow) return;
  context.shadowColor = color;
  context.shadowBlur = size * skin.glow;
}

function drawRetroBlock(context, px, py, size, color) {
  context.fillStyle = color;
  context.fillRect(px + 1, py + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(px + 1, py + 1, size - 2, 4);
}

function drawNeonBlock(context, px, py, size, color) {
  const alpha = context.globalAlpha;
  context.fillStyle = color;
  context.globalAlpha = alpha * 0.25; // interior tenue
  context.fillRect(px + 3, py + 3, size - 6, size - 6);
  context.globalAlpha = alpha;
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.strokeRect(px + 3, py + 3, size - 6, size - 6);
}

function drawPastelBlock(context, px, py, size, color) {
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(px + 1.5, py + 1.5, size - 3, size - 3, size * 0.3);
  context.fill();
  // brillo suave
  context.fillStyle = 'rgba(255,255,255,0.45)';
  context.beginPath();
  context.roundRect(px + size * 0.18, py + size * 0.14, size * 0.64, size * 0.2, size * 0.1);
  context.fill();
}

function drawPixelBlock(context, px, py, size, color) {
  const u = size / 10; // un "píxel" de la textura
  context.fillStyle = color;
  context.fillRect(px, py, size, size);
  // bisel: luz arriba/izquierda, sombra abajo/derecha
  context.fillStyle = 'rgba(255,255,255,0.4)';
  context.fillRect(px, py, size, u);
  context.fillRect(px, py + u, u, size - u);
  context.fillStyle = 'rgba(0,0,0,0.35)';
  context.fillRect(px + u, py + size - u, size - u, u);
  context.fillRect(px + size - u, py + u, u, size - 2 * u);
  // tramado en damero
  context.fillStyle = 'rgba(0,0,0,0.18)';
  for (let r = 2; r < 8; r++)
    for (let c = 2 + (r % 2); c < 8; c += 2)
      context.fillRect(px + c * u, py + r * u, u, u);
  context.fillStyle = 'rgba(255,255,255,0.6)';
  context.fillRect(px + 2 * u, py + 2 * u, u, u);
}

function drawBomb(context, x, y, size) {
  const cx = (x + 0.45) * size, cy = (y + 0.58) * size;
  context.fillStyle = COLORS[BOMB];
  context.beginPath();
  context.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
  context.fill();
  // mecha
  context.strokeStyle = '#ffb300';
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(cx + size * 0.2, cy - size * 0.25);
  context.quadraticCurveTo((x + 0.75) * size, (y + 0.08) * size, (x + 0.92) * size, (y + 0.16) * size);
  context.stroke();
}

function drawGravity(context, x, y, size) {
  const px = x * size, py = y * size;
  context.fillStyle = COLORS[GRAVITY];
  context.beginPath();
  context.roundRect(px + 1, py + 1, size - 2, size - 2, size * 0.25);
  context.fill();
  // flecha hacia abajo
  context.fillStyle = '#fff';
  context.fillRect(px + size * 0.42, py + size * 0.15, size * 0.16, size * 0.3);
  context.beginPath();
  context.moveTo(px + size * 0.25, py + size * 0.43);
  context.lineTo(px + size * 0.75, py + size * 0.43);
  context.lineTo(px + size * 0.5, py + size * 0.68);
  context.fill();
  // suelo
  context.fillRect(px + size * 0.2, py + size * 0.74, size * 0.6, size * 0.1);
}

// Arandela en el centro hueco de la tuerca; x, y = celda central
function drawNutHole(context, x, y, size, alpha) {
  context.save();
  context.globalAlpha = alpha ?? 1;
  applyGlow(context, COLORS[NUT], size);
  context.strokeStyle = COLORS[NUT];
  context.lineWidth = 3;
  context.beginPath();
  context.arc((x + 0.5) * size, (y + 0.5) * size, size / 2 - 3, 0, Math.PI * 2);
  context.stroke();
  context.restore();
}

function drawGrid() {
  ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue('--grid').trim();
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);
  if (current.type === NUT) drawNutHole(ctx, current.x + 1, gy + 1, BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
  if (current.type === NUT) drawNutHole(ctx, current.x + 1, current.y + 1, BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
  if (next.type === NUT) drawNutHole(nextCtx, offX + 1, offY + 1, NB);
}

function loadRecords() {
  const data = { top: [], bestCombo: 0, maxLines: 0 };
  try {
    const saved = JSON.parse(localStorage.getItem(RECORDS_KEY));
    if (Array.isArray(saved?.top)) {
      data.top = saved.top
        .filter(e => typeof e?.name === 'string' && Number.isFinite(e.score))
        .sort((a, b) => b.score - a.score)
        .slice(0, MAX_RECORDS);
    }
    data.bestCombo = Number(saved?.bestCombo) || 0;
    data.maxLines = Number(saved?.maxLines) || 0;
  } catch (e) { /* sin almacenamiento o datos corruptos */ }
  return data;
}

function saveRecords() {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch (e) { /* sin almacenamiento */ }
}

// Posición que ocuparía la puntuación en el top, o -1 si no entra (empates: detrás)
function rankFor(value) {
  if (value <= 0) return -1;
  const i = records.top.findIndex(e => value > e.score);
  const rank = i === -1 ? records.top.length : i;
  return rank < MAX_RECORDS ? rank : -1;
}

function renderRecords() {
  const rows = records.top.map(e => ({ ...e }));
  let marked = highlightIndex;
  if (pendingScore !== null) {
    marked = rankFor(pendingScore);
    rows.splice(marked, 0, { name: '¿Tu nombre?', score: pendingScore });
  }
  recordsList.replaceChildren(...rows.slice(0, MAX_RECORDS).map((entry, i) => {
    const li = document.createElement('li');
    li.classList.toggle('highlight', i === marked);
    for (const text of [`${i + 1}.`, entry.name, entry.score.toLocaleString()]) {
      const span = document.createElement('span');
      span.textContent = text;
      li.append(span);
    }
    return li;
  }));
  if (!rows.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Sin récords todavía';
    recordsList.append(li);
  }
  bestComboEl.textContent = records.bestCombo;
  maxLinesEl.textContent = records.maxLines;
}

function commitPendingScore() {
  if (pendingScore === null) return;
  const rank = rankFor(pendingScore);
  const name = nameInput.value.trim() || 'Anónimo';
  records.top.splice(rank, 0, { name, score: pendingScore });
  records.top.length = Math.min(records.top.length, MAX_RECORDS);
  highlightIndex = rank;
  pendingScore = null;
  saveRecords();
  nameForm.classList.add('hidden');
  renderRecords();
}

function showOverlay(title, text, buttonLabel, withRecords, isPause = false) {
  overlayTitle.textContent = title;
  overlayScore.textContent = text;
  restartBtn.textContent = buttonLabel;
  recordsEl.classList.toggle('hidden', !withRecords);
  nameForm.classList.toggle('hidden', pendingScore === null);
  if (withRecords) renderRecords();
  overlay.classList.toggle('is-pause', isPause);
  overlay.classList.remove('hidden');
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  records.bestCombo = Math.max(records.bestCombo, gameBestCombo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords();
  const rank = rankFor(score);
  pendingScore = rank === -1 ? null : score;
  const notice = rank === -1 ? '' : ` — ¡Entras en el top! (#${rank + 1})`;
  showOverlay('GAME OVER', `Puntuación: ${score.toLocaleString()}${notice}`, 'Reiniciar', true);
  if (pendingScore !== null) nameInput.focus();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    closeMenu();
    lastTime = performance.now();
    animId = requestAnimationFrame(loop);
  } else {
    cancelAnimationFrame(animId);
    showOverlay('PAUSA', '', 'Reiniciar', false, true);
    showControls(false);
    resumeBtn.focus();
  }
}

function closeMenu() {
  overlay.classList.add('hidden');
  document.activeElement?.blur(); // que Espacio/Enter no activen un botón oculto
  ignoreRepeat = true;
}

function showControls(show) {
  pauseControls.hidden = !show;
  controlsBtn.setAttribute('aria-expanded', String(show));
  controlsBtn.textContent = show ? 'Ocultar controles' : 'Ver controles';
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  if (gameOver) return; // endGame() no puede cancelar el frame en curso
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  startLevel = Number(startLevelSelect.value);
  level = startLevel;
  combo = 0;
  gameBestCombo = 0;
  highlightIndex = -1;
  paused = false;
  gameOver = false;
  dropInterval = intervalFor(level);
  dropAccum = 0;
  lastTime = performance.now();
  piecesSincePowerUp = 0;
  next = randomPiece();
  spawn();
  updateHUD();
  closeMenu();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target === skinSelect) return; // las teclas son del selector
  if (gameOver) return; // inicio / game over: dejar escribir el nombre
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (e.ctrlKey || e.metaKey || e.altKey) return; // p. ej. Ctrl+P (imprimir)
    e.preventDefault();
    if (!e.repeat) togglePause();
    return;
  }
  // Con el menú abierto las teclas quedan para sus botones y el selector
  if (paused) return;
  if (e.repeat && ignoreRepeat) { e.preventDefault(); return; }
  ignoreRepeat = false;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', () => {
  commitPendingScore(); // no perder el récord si no se pulsó Guardar
  init();
});

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  commitPendingScore();
});

resetRecordsBtn.addEventListener('click', () => {
  if (!confirm('¿Borrar todos los récords?')) return;
  records = { top: [], bestCombo: 0, maxLines: 0 };
  highlightIndex = -1;
  saveRecords();
  renderRecords();
});

resumeBtn.addEventListener('click', togglePause);
controlsBtn.addEventListener('click', () => showControls(pauseControls.hidden));

for (let i = 1; i <= MAX_START_LEVEL; i++) startLevelSelect.add(new Option(i, i));

function applyTheme(theme, save) {
  document.documentElement.dataset.theme = theme;
  const light = theme === 'light';
  themeBtn.textContent = light ? '☀️' : '🌙';
  themeBtn.setAttribute('aria-pressed', String(light));
  themeBtn.setAttribute('aria-label', light ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
  if (save) {
    try { localStorage.setItem('theme', theme); } catch (e) { /* sin almacenamiento */ }
  }
  redraw();
}

// Redibuja para que el canvas refleje el cambio aunque esté en pausa / game over
function redraw() {
  if (current && next) { draw(); drawNext(); }
}

function applySkin(name, save) {
  if (!Object.hasOwn(SKINS, name)) name = 'retro';
  skin = SKINS[name];
  COLORS = skin.colors;
  document.documentElement.dataset.skin = name;
  skinSelect.value = name;
  // letras del título con la paleta de la skin
  [5, 7, 2, 4, 1, 3].forEach((type, i) => { titleLetters[i].style.color = COLORS[type]; });
  // neon es siempre oscuro: el modo claro/oscuro no aplica
  themeBtn.disabled = name === 'neon';
  if (save) {
    try { localStorage.setItem('skin', name); } catch (e) { /* sin almacenamiento */ }
  }
  redraw();
}

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value, true);
  skinSelect.blur(); // devuelve las flechas al juego
});

themeBtn.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', true);
  themeBtn.blur(); // evita que Espacio/Enter vuelvan a activar el botón
});

applySkin(document.documentElement.dataset.skin, false);
applyTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', false);

// Pantalla de inicio: gameOver bloquea el teclado hasta pulsar Jugar
gameOver = true;
showOverlay('TETRIS', '', 'Jugar', true);
