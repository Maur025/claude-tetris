'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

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
const DEFAULT_NAME = 'Anónimo';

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
const themeBtn = document.getElementById('theme-toggle');
const resumeBtn = document.getElementById('resume-btn');
const pauseOptions = document.getElementById('pause-options');
const controlsBtn = document.getElementById('controls-btn');
const menuControls = document.getElementById('menu-controls');
const startLevelSelect = document.getElementById('start-level');
const nameForm = document.getElementById('name-form');
const nameInput = document.getElementById('player-name');
const recordsBox = document.getElementById('records');
const recordsList = document.getElementById('records-list');
const bestComboEl = document.getElementById('best-combo');
const bestLinesEl = document.getElementById('best-lines');
const resetRecordsBtn = document.getElementById('reset-records-btn');
const skinSelect = document.getElementById('skin-select');
const titleLetters = document.querySelectorAll('.title span');

// ---- Skins ----
// Cada skin define su paleta (mismos índices que PIECES) y sus funciones de dibujo.
// px, py = esquina superior izquierda de la celda en píxeles.

function setGlow(context, color, blur) {
  context.shadowColor = color;
  context.shadowBlur = blur;
}

function drawRetroCell(context, px, py, size, color) {
  context.fillStyle = color;
  context.fillRect(px + 1, py + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(px + 1, py + 1, size - 2, 4);
}

function drawNeonCell(context, px, py, size, color) {
  const alpha = context.globalAlpha;
  setGlow(context, color, size * 0.5);
  context.strokeStyle = color;
  context.lineWidth = 2;
  context.strokeRect(px + 3, py + 3, size - 6, size - 6);
  context.shadowBlur = 0;
  context.fillStyle = color;
  context.globalAlpha = alpha * 0.3;
  context.fillRect(px + 4, py + 4, size - 8, size - 8);
}

function drawPastelCell(context, px, py, size, color) {
  context.fillStyle = color;
  context.beginPath();
  context.roundRect(px + 1.5, py + 1.5, size - 3, size - 3, size * 0.3);
  context.fill();
  // brillo suave
  context.fillStyle = 'rgba(255,255,255,0.4)';
  context.beginPath();
  context.roundRect(px + size * 0.2, py + size * 0.14, size * 0.6, size * 0.18, size * 0.09);
  context.fill();
}

// Sprites 7×7: cada carácter es un "píxel" cuyo color sale de la paleta ('.' = vacío)
function drawSprite(context, px, py, size, rows, palette) {
  const unit = (size - 2) / rows.length;
  rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (!palette[ch]) return;
      context.fillStyle = palette[ch];
      context.fillRect(px + 1 + c * unit, py + 1 + r * unit, unit, unit);
    });
  });
}

const PIXEL_TEXTURE = [
  'LLLLLLD',
  'LW....D',
  'L..D..D',
  'L.....D',
  'L...L.D',
  'L.D...D',
  'DDDDDDD',
];

const PIXEL_SHADES = {
  L: 'rgba(255,255,255,0.35)',
  W: 'rgba(255,255,255,0.7)',
  D: 'rgba(0,0,0,0.3)',
};

function drawPixelCell(context, px, py, size, color) {
  context.fillStyle = color;
  context.fillRect(px + 1, py + 1, size - 2, size - 2);
  drawSprite(context, px, py, size, PIXEL_TEXTURE, PIXEL_SHADES);
}

function drawBomb(context, px, py, size, fuseColor) {
  const cx = px + size * 0.45, cy = py + size * 0.58;
  context.fillStyle = COLORS[BOMB];
  context.beginPath();
  context.arc(cx, cy, size * 0.34, 0, Math.PI * 2);
  context.fill();
  // mecha
  context.strokeStyle = fuseColor;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(cx + size * 0.2, cy - size * 0.25);
  context.quadraticCurveTo(px + size * 0.75, py + size * 0.08, px + size * 0.92, py + size * 0.16);
  context.stroke();
}

function drawGravity(context, px, py, size, radius, arrowColor) {
  context.fillStyle = COLORS[GRAVITY];
  context.beginPath();
  context.roundRect(px + 1, py + 1, size - 2, size - 2, size * radius);
  context.fill();
  // flecha hacia abajo
  context.fillStyle = arrowColor;
  context.fillRect(px + size * 0.42, py + size * 0.15, size * 0.16, size * 0.3);
  context.beginPath();
  context.moveTo(px + size * 0.25, py + size * 0.43);
  context.lineTo(px + size * 0.75, py + size * 0.43);
  context.lineTo(px + size * 0.5, py + size * 0.68);
  context.fill();
  // suelo
  context.fillRect(px + size * 0.2, py + size * 0.74, size * 0.6, size * 0.1);
}

function drawRing(context, px, py, size, width) {
  context.strokeStyle = COLORS[NUT];
  context.lineWidth = width;
  context.beginPath();
  context.arc(px + size / 2, py + size / 2, size / 2 - 3, 0, Math.PI * 2);
  context.stroke();
}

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
    ghostAlpha: 0.2,
    drawCell: drawRetroCell,
    drawBomb: (context, px, py, size) => drawBomb(context, px, py, size, '#ffb300'),
    drawGravity: (context, px, py, size) => drawGravity(context, px, py, size, 0.25, '#fff'),
    drawNutHole: (context, px, py, size) => drawRing(context, px, py, size, 3),
  },
  neon: {
    colors: [null, '#00f6ff', '#fff200', '#d400ff', '#39ff14', '#ff2a4d', '#2d7dff', '#ff9100', '#e0f7ff', '#ff0055', '#8f5bff'],
    ghostAlpha: 0.3,
    drawCell: drawNeonCell,
    drawBomb(context, px, py, size) {
      setGlow(context, COLORS[BOMB], size * 0.6);
      drawBomb(context, px, py, size, '#fff200');
    },
    drawGravity(context, px, py, size) {
      setGlow(context, COLORS[GRAVITY], size * 0.6);
      drawGravity(context, px, py, size, 0.25, '#fff');
    },
    drawNutHole(context, px, py, size) {
      setGlow(context, COLORS[NUT], size * 0.5);
      drawRing(context, px, py, size, 2);
    },
  },
  pastel: {
    colors: [null, '#a8e6ef', '#ffe9a8', '#d9b8e8', '#bfe8c0', '#f6b6b6', '#b9d3f7', '#ffd1a8', '#cfd8e3', '#f48fa8', '#b7a4f0'],
    ghostAlpha: 0.45,
    drawCell: drawPastelCell,
    drawBomb: (context, px, py, size) => drawBomb(context, px, py, size, '#e0a458'),
    drawGravity: (context, px, py, size) => drawGravity(context, px, py, size, 0.3, '#4a3b78'),
    drawNutHole: (context, px, py, size) => drawRing(context, px, py, size, 5),
  },
  pixel: {
    colors: [null, '#29adff', '#ffcc27', '#a0459c', '#00b543', '#e8364f', '#4361d8', '#f58220', '#8b9bb4', '#d8003c', '#7e46c9'],
    ghostAlpha: 0.3,
    drawCell: drawPixelCell,
    drawBomb(context, px, py, size) {
      drawSprite(context, px, py, size, [
        '.....FY',
        '....F..',
        '..BBB..',
        '.BWBBB.',
        '.BBBBB.',
        '.BBBBB.',
        '..BBB..',
      ], { B: COLORS[BOMB], W: '#fff', F: '#c2853a', Y: '#ffec27' });
    },
    drawGravity(context, px, py, size) {
      drawSprite(context, px, py, size, [
        'VVWWWVV',
        'VVWWWVV',
        'VWWWWWV',
        'VVWWWVV',
        'VVVWVVV',
        'VVVVVVV',
        'VWWWWWV',
      ], { V: COLORS[GRAVITY], W: '#fff' });
    },
    drawNutHole(context, px, py, size) {
      drawSprite(context, px, py, size, [
        '..NNN..',
        '.N...N.',
        'N.....N',
        'N.....N',
        'N.....N',
        '.N...N.',
        '..NNN..',
      ], { N: COLORS[NUT] });
    },
  },
};

// Skin activa; applySkin() las reemplaza
let skin = SKINS.retro;
let COLORS = skin.colors;

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId, piecesSincePowerUp, startLevel, ignoreRepeat, combo, maxCombo;
let records = loadRecords();
let pendingScore = null; // puntuación del top aún sin nombre guardado
let savedEntry = null;   // récord de la última partida, para resaltarlo

function loadRecords() {
  let data = null;
  try { data = JSON.parse(localStorage.getItem(RECORDS_KEY)); } catch (e) { /* sin almacenamiento o JSON roto */ }
  const top = Array.isArray(data?.top) ? data.top : [];
  return {
    top: top
      .filter(r => typeof r?.name === 'string' && Number.isFinite(r.score))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_RECORDS),
    bestCombo: Number(data?.bestCombo) || 0,
    maxLines: Number(data?.maxLines) || 0,
  };
}

function saveRecords() {
  try { localStorage.setItem(RECORDS_KEY, JSON.stringify(records)); } catch (e) { /* sin almacenamiento */ }
}

// Un empate no desplaza a un récord ya guardado
function qualifies(points) {
  return points > 0 && (records.top.length < MAX_RECORDS || points > records.top[MAX_RECORDS - 1].score);
}

function insertRecord(list, entry) {
  const i = list.findIndex(r => entry.score > r.score);
  const result = [...list];
  result.splice(i === -1 ? list.length : i, 0, entry);
  return result.slice(0, MAX_RECORDS);
}

function commitPending() {
  if (pendingScore === null) return;
  savedEntry = { name: nameInput.value.trim() || DEFAULT_NAME, score: pendingScore };
  records.top = insertRecord(records.top, savedEntry);
  pendingScore = null;
  nameForm.hidden = true;
  saveRecords();
}

function renderRecords() {
  let list = records.top;
  let highlight = savedEntry;
  if (pendingScore !== null) {
    highlight = { name: nameInput.value.trim() || 'Tú', score: pendingScore };
    list = insertRecord(list, highlight);
  }
  recordsList.replaceChildren(...list.map((record, i) => {
    const li = document.createElement('li');
    if (record === highlight) li.className = 'current';
    for (const text of [`${i + 1}.`, record.name, record.score.toLocaleString()]) {
      const span = document.createElement('span');
      span.textContent = text;
      li.append(span);
    }
    return li;
  }));
  if (!list.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Sin récords todavía';
    recordsList.append(li);
  }
  bestComboEl.textContent = records.bestCombo;
  bestLinesEl.textContent = records.maxLines;
}

function showStartScreen() {
  gameOver = true; // bloquea controles y pausa hasta pulsar Jugar
  overlayTitle.textContent = 'RÉCORDS';
  overlayScore.textContent = '';
  restartBtn.textContent = 'Jugar';
  renderRecords();
  showOverlay(false);
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function dropIntervalFor(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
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
  // combo: bloqueos consecutivos que eliminan al menos una línea
  combo = cleared ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = startLevel + Math.floor(lines / 10);
    dropInterval = dropIntervalFor(level);
    updateHUD();
  }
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
  scoreEl.classList.toggle('record', qualifies(score));
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  context.save(); // aísla alpha, sombras, etc.
  context.globalAlpha = alpha ?? 1;
  const px = x * size, py = y * size;
  if (colorIndex === BOMB) skin.drawBomb(context, px, py, size);
  else if (colorIndex === GRAVITY) skin.drawGravity(context, px, py, size);
  else skin.drawCell(context, px, py, size, COLORS[colorIndex]);
  context.restore();
}

// Arandela en el centro hueco de la tuerca; x, y = celda central
function drawNutHole(context, x, y, size, alpha) {
  context.save();
  context.globalAlpha = alpha ?? 1;
  skin.drawNutHole(context, x * size, y * size, size);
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
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, skin.ghostAlpha);
  if (current.type === NUT) drawNutHole(ctx, current.x + 1, gy + 1, BLOCK, skin.ghostAlpha);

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

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  restartBtn.textContent = 'Reiniciar';

  records.bestCombo = Math.max(records.bestCombo, maxCombo);
  records.maxLines = Math.max(records.maxLines, lines);
  saveRecords();
  pendingScore = qualifies(score) ? score : null;
  renderRecords();

  showOverlay(false);
  if (pendingScore !== null) nameInput.focus({ preventScroll: true });
}

// isPause: true = menú de pausa; false = inicio / game over (récords y botón principal)
function showOverlay(isPause) {
  resumeBtn.classList.toggle('hidden', !isPause);
  pauseOptions.classList.toggle('hidden', !isPause);
  setControlsVisible(false);
  recordsBox.hidden = isPause;
  nameForm.hidden = isPause || pendingScore === null;
  overlay.classList.remove('hidden');
}

function hideOverlay() {
  overlay.classList.add('hidden');
  document.activeElement?.blur(); // que Espacio/Enter no activen un botón oculto
  ignoreRepeat = true; // una tecla mantenida desde el menú no debe mover la pieza
}

function setControlsVisible(visible) {
  menuControls.classList.toggle('hidden', !visible);
  controlsBtn.textContent = visible ? 'Ocultar controles' : 'Ver controles';
  controlsBtn.setAttribute('aria-expanded', String(visible));
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    hideOverlay();
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    restartBtn.textContent = 'Reiniciar';
    showOverlay(true);
  }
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
  commitPending(); // si no se pulsó Guardar, el récord no se pierde
  savedEntry = null;
  combo = 0;
  maxCombo = 0;
  board = createBoard();
  score = 0;
  lines = 0;
  startLevel = Number(startLevelSelect.value);
  level = startLevel;
  paused = false;
  gameOver = false;
  dropInterval = dropIntervalFor(level);
  dropAccum = 0;
  lastTime = performance.now();
  piecesSincePowerUp = 0;
  next = randomPiece();
  spawn();
  updateHUD();
  hideOverlay();
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

const GAME_KEYS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space', 'KeyX', 'KeyP'];

document.addEventListener('keydown', e => {
  // Con el selector enfocado, las teclas de juego van al juego y no cambian la skin
  // (Alt+flecha se respeta para poder desplegarlo con el teclado)
  if (e.target === skinSelect) {
    if (e.altKey) return;
    if (GAME_KEYS.includes(e.code)) {
      e.preventDefault();
      skinSelect.blur();
    }
  }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (!e.repeat) togglePause();
    return;
  }
  // En el menú las teclas quedan para la navegación nativa (Tab, Enter, flechas)
  if (paused || gameOver) return;
  if (e.repeat && ignoreRepeat) {
    e.preventDefault();
    return;
  }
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

restartBtn.addEventListener('click', init);
resumeBtn.addEventListener('click', togglePause);
controlsBtn.addEventListener('click', () => {
  setControlsVisible(menuControls.classList.contains('hidden'));
});

for (let i = 1; i <= MAX_START_LEVEL; i++) startLevelSelect.add(new Option(i, i));

nameForm.addEventListener('submit', e => {
  e.preventDefault();
  commitPending();
  renderRecords();
});

nameInput.addEventListener('input', renderRecords);

resetRecordsBtn.addEventListener('click', () => {
  resetRecordsBtn.blur();
  if (!confirm('¿Borrar todos los récords?')) return;
  records = { top: [], bestCombo: 0, maxLines: 0 };
  pendingScore = null;
  savedEntry = null;
  nameForm.hidden = true;
  scoreEl.classList.remove('record');
  saveRecords();
  renderRecords();
});

window.addEventListener('pagehide', commitPending);

function applyTheme(theme, save) {
  document.documentElement.dataset.theme = theme;
  const light = theme === 'light';
  themeBtn.textContent = light ? '☀️' : '🌙';
  themeBtn.setAttribute('aria-pressed', String(light));
  themeBtn.setAttribute('aria-label', light ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro');
  if (save) {
    try { localStorage.setItem('theme', theme); } catch (e) { /* sin almacenamiento */ }
  }
  // Redibuja para que el canvas refleje el cambio aunque esté en pausa / game over
  if (current && next) { draw(); drawNext(); }
}

themeBtn.addEventListener('click', () => {
  applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', true);
  themeBtn.blur(); // evita que Espacio/Enter vuelvan a activar el botón
});

function applySkin(name, save) {
  if (!Object.hasOwn(SKINS, name)) name = 'retro';
  skin = SKINS[name];
  COLORS = skin.colors;
  document.documentElement.dataset.skin = name;
  skinSelect.value = name;
  // T E T R I S con los colores de Z, L, O, S, I, T
  [5, 7, 2, 4, 1, 3].forEach((type, i) => { titleLetters[i].style.color = COLORS[type]; });
  // Neon siempre es oscuro: el modo claro/oscuro no aplica
  themeBtn.disabled = name === 'neon';
  if (save) {
    try { localStorage.setItem('skin', name); } catch (e) { /* sin almacenamiento */ }
  }
  // Redibuja para que el canvas refleje el cambio aunque esté en pausa / game over
  if (current && next) { draw(); drawNext(); }
}

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value, true);
  skinSelect.blur();
});

applySkin(document.documentElement.dataset.skin, false);
applyTheme(document.documentElement.dataset.theme === 'light' ? 'light' : 'dark', false);
showStartScreen();
