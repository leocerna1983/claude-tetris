'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#90caf9', // J - pale blue
  '#ffb74d', // L - orange
  '#b0bec5', // N - nut (steel grey)
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // N - nut (hollow center)
];

const LINE_SCORES = [0, 100, 300, 500, 800];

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

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * (PIECES.length - 1)) + 1;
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
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = startLevel + Math.floor(lines / 10);
    dropInterval = speedFor(level);
    updateHUD();
  }
}

function speedFor(lvl) {
  return Math.max(100, 1000 - (lvl - 1) * 90);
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
  merge();
  const linesBefore = lines;
  clearLines();
  trackCombo(lines > linesBefore);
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
  const skin = SKINS[activeSkin];
  skin.drawBlock(context, x * size, y * size, size, skin.colors[colorIndex], alpha ?? 1);
}

function drawGrid() {
  ctx.strokeStyle = SKINS[activeSkin].gridColor || gridColor;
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
  paintBackground(ctx, canvas);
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

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  paintBackground(nextCtx, nextCanvas);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  overlay.classList.remove('hidden');
  onGameOverScores();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    showPauseMenu();
  }
}

function loop(ts) {
  if (paused || gameOver) return;
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
      // endGame() can't cancel the frame that is currently running, so stop here
      if (gameOver) return;
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  commitPendingScore(); // save an unsaved high score before the state is reset
  resetCombo();
  board = createBoard();
  score = 0;
  lines = 0;
  level = startLevel;
  paused = false;
  gameOver = false;
  dropInterval = speedFor(level);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  hidePauseMenu();
  hideGameOverScores();
  startOverlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
  if (e.target && e.target.tagName === 'INPUT') return; // typing the name
  if (document.activeElement === skinSelect) skinSelect.blur(); // keys belong to the game
  if (paused && !gameOver) { handleMenuKey(e); return; }
  if (e.code === 'KeyP' || e.code === 'Escape') {
    if (!e.repeat) togglePause();
    return;
  }
  if (gameOver) return;
  // After resuming, ignore held keys until a fresh keydown arrives
  if (e.repeat && ignoreRepeat) return;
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
window.addEventListener('pagehide', commitPendingScore); // do not lose an unsaved record on reload

// ---- Tema claro/oscuro (oscuro por defecto) ----
const themeToggle = document.getElementById('theme-toggle');
let gridColor = '#22222e';

function applyTheme(theme) {
  const light = theme === 'light';
  if (light) document.documentElement.dataset.theme = 'light';
  else delete document.documentElement.dataset.theme;
  themeToggle.setAttribute('aria-checked', String(light));
  gridColor = getComputedStyle(document.documentElement).getPropertyValue('--grid').trim() || gridColor;
  if (current) draw(); // refresca el canvas aunque esté en pausa o game over
}

themeToggle.addEventListener('click', () => {
  const light = document.documentElement.dataset.theme !== 'light';
  applyTheme(light ? 'light' : 'dark');
  themeToggle.blur(); // evita que Espacio/Enter vuelva a activar el toggle
});

// ---- Skins ----
// Each skin: colors (index-aligned with PIECES), drawBlock(context, px, py, size, color, alpha)
// and optional boardBg / gridColor (fall back to the CSS theme when absent).
const SKIN_KEY = 'tetris.skin';

// Outline drawn on ghost pieces (alpha < 1) so they stay visible in every skin
function ghostOutline(context, px, py, size, color, alpha) {
  context.globalAlpha = Math.min(1, alpha * 3);
  context.strokeStyle = color;
  context.lineWidth = 1.5;
  context.strokeRect(px + 2, py + 2, size - 4, size - 4);
  context.globalAlpha = 1;
}

function roundedRectPath(context, x, y, w, h, r) {
  context.beginPath();
  context.moveTo(x + r, y);
  context.arcTo(x + w, y, x + w, y + h, r);
  context.arcTo(x + w, y + h, x, y + h, r);
  context.arcTo(x, y + h, x, y, r);
  context.arcTo(x, y, x + w, y, r);
  context.closePath();
}

const SKINS = {
  retro: {
    label: 'Retro',
    colors: COLORS,
    drawBlock(context, px, py, size, color, alpha) {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      context.fillStyle = 'rgba(255,255,255,0.12)';
      context.fillRect(px + 1, py + 1, size - 2, 4);
      context.globalAlpha = 1;
      if (alpha < 1) ghostOutline(context, px, py, size, color, alpha);
    },
  },
  neon: {
    label: 'Neon',
    boardBg: '#05050a',
    gridColor: '#15152a',
    colors: [null, '#00f0ff', '#fff200', '#d400ff', '#39ff14', '#ff2a55', '#3d7bff', '#ff8c00', '#e0e0ff'],
    drawBlock(context, px, py, size, color, alpha) {
      context.save();
      context.shadowColor = color;
      context.shadowBlur = alpha < 1 ? 4 : 12;
      context.fillStyle = color;
      context.globalAlpha = alpha * 0.35;
      context.fillRect(px + 3, py + 3, size - 6, size - 6);
      context.globalAlpha = Math.min(1, alpha * (alpha < 1 ? 3 : 1));
      context.strokeStyle = color;
      context.lineWidth = 2;
      context.strokeRect(px + 3, py + 3, size - 6, size - 6);
      context.restore();
    },
  },
  pastel: {
    label: 'Pastel',
    colors: [null, '#a8e6ef', '#fff1a8', '#d9b8f0', '#b5ead7', '#ffb3ba', '#b8d4ff', '#ffd6a5', '#cfd8dc'],
    drawBlock(context, px, py, size, color, alpha) {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      roundedRectPath(context, px + 1.5, py + 1.5, size - 3, size - 3, 7);
      context.fill();
      context.fillStyle = 'rgba(255,255,255,0.45)';
      roundedRectPath(context, px + 5, py + 5, size - 14, 4, 2);
      context.fill();
      context.globalAlpha = 1;
      if (alpha < 1) {
        context.globalAlpha = Math.min(1, alpha * 3);
        context.strokeStyle = color;
        context.lineWidth = 1.5;
        roundedRectPath(context, px + 2, py + 2, size - 4, size - 4, 7);
        context.stroke();
        context.globalAlpha = 1;
      }
    },
  },
  pixel: {
    label: 'Pixel art',
    colors: [null, '#29b6f6', '#fbc02d', '#8e44ad', '#43a047', '#e53935', '#3949ab', '#fb8c00', '#78909c'],
    drawBlock(context, px, py, size, color, alpha) {
      context.globalAlpha = alpha;
      context.fillStyle = color;
      context.fillRect(px + 1, py + 1, size - 2, size - 2);
      // checkerboard texture of cell x cell pixels
      const n = Math.round((size - 2) / 5);
      const cell = (size - 2) / n;
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          context.fillStyle = (i + j) % 2 ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.14)';
          context.fillRect(px + 1 + i * cell, py + 1 + j * cell, cell, cell);
        }
      }
      // dark pixel border
      context.strokeStyle = 'rgba(0,0,0,0.55)';
      context.lineWidth = 2;
      context.strokeRect(px + 2, py + 2, size - 4, size - 4);
      context.globalAlpha = 1;
      if (alpha < 1) ghostOutline(context, px, py, size, color, alpha);
    },
  },
};

const skinSelect = document.getElementById('skin-select');
let activeSkin = 'retro';

function loadSkin() {
  try {
    const saved = localStorage.getItem(SKIN_KEY);
    if (Object.prototype.hasOwnProperty.call(SKINS, saved)) return saved;
  } catch (e) { /* storage unavailable */ }
  return 'retro';
}

// Fill the canvas with the skin background when it defines one
function paintBackground(context, cnv) {
  const bg = SKINS[activeSkin].boardBg;
  if (!bg) return;
  context.fillStyle = bg;
  context.fillRect(0, 0, cnv.width, cnv.height);
}

function setSkin(name) {
  activeSkin = Object.prototype.hasOwnProperty.call(SKINS, name) ? name : 'retro';
  skinSelect.value = activeSkin;
  try { localStorage.setItem(SKIN_KEY, activeSkin); } catch (e) { /* ignore */ }
  // redraw only; never start/stop the loop (works while paused or after game over)
  if (current) draw();
  if (next) drawNext();
}

skinSelect.addEventListener('change', () => {
  setSkin(skinSelect.value);
  skinSelect.blur(); // give keyboard back to the game
});

activeSkin = loadSkin();
skinSelect.value = activeSkin;

// ---- Pause menu ----
const pauseMenu = document.getElementById('pause-menu');
const menuItems = [...pauseMenu.querySelectorAll('[data-menu-item]')];
const controlsList = document.getElementById('pause-controls');
const controlsBtn = document.getElementById('pause-controls-btn');
const levelSelector = document.getElementById('start-level');
const levelValueEl = document.getElementById('start-level-value');
const MAX_START_LEVEL = 10;
let ignoreRepeat = false;
let startLevel = 1;

try {
  const saved = parseInt(localStorage.getItem('tetris.startLevel'), 10);
  if (saved >= 1 && saved <= MAX_START_LEVEL) startLevel = saved;
} catch (err) { /* localStorage unavailable */ }

function setStartLevel(n) {
  startLevel = Math.min(MAX_START_LEVEL, Math.max(1, n));
  levelValueEl.textContent = startLevel;
  levelSelector.setAttribute('aria-valuenow', String(startLevel));
  try { localStorage.setItem('tetris.startLevel', String(startLevel)); } catch (err) { /* ignore */ }
}

function showPauseMenu() {
  controlsList.classList.add('hidden');
  controlsBtn.setAttribute('aria-expanded', 'false');
  levelValueEl.textContent = startLevel;
  pauseMenu.classList.remove('hidden');
  menuItems[0].focus();
}

function hidePauseMenu() {
  pauseMenu.classList.add('hidden');
  if (pauseMenu.contains(document.activeElement)) document.activeElement.blur();
}

function resumeGame() {
  if (!paused || gameOver) return;
  ignoreRepeat = true;
  hidePauseMenu();
  togglePause();
}

function handleMenuKey(e) {
  if (e.code === 'KeyP' || e.code === 'Escape') {
    e.preventDefault();
    if (!e.repeat) resumeGame();
    return;
  }
  const i = menuItems.findIndex(el => el.contains(document.activeElement));
  if (e.repeat && e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') { e.preventDefault(); return; }
  switch (e.code) {
    case 'ArrowDown':
      e.preventDefault();
      menuItems[(i + 1) % menuItems.length].focus();
      break;
    case 'ArrowUp':
      e.preventDefault();
      menuItems[(i - 1 + menuItems.length) % menuItems.length].focus();
      break;
    case 'ArrowLeft':
    case 'ArrowRight':
      if (i === menuItems.indexOf(levelSelector)) {
        e.preventDefault();
        setStartLevel(startLevel + (e.code === 'ArrowRight' ? 1 : -1));
      }
      break;
    case 'Tab':
      // Keep focus inside the menu
      e.preventDefault();
      menuItems[(i + (e.shiftKey ? -1 : 1) + menuItems.length) % menuItems.length].focus();
      break;
    case 'Enter':
    case 'Space':
      if (i === -1) { e.preventDefault(); menuItems[0].focus(); }
      break;
  }
}

document.getElementById('pause-resume-btn').addEventListener('click', resumeGame);
document.getElementById('pause-restart-btn').addEventListener('click', () => {
  ignoreRepeat = true;
  init();
});
controlsBtn.addEventListener('click', () => {
  const open = controlsList.classList.toggle('hidden') === false;
  controlsBtn.setAttribute('aria-expanded', String(open));
});
document.getElementById('start-level-dec').addEventListener('click', () => setStartLevel(startLevel - 1));
document.getElementById('start-level-inc').addEventListener('click', () => setStartLevel(startLevel + 1));
setStartLevel(startLevel);

applyTheme('dark');

// ---- High scores ----
const HS_KEY = 'tetris.highscores';
const HS_BESTS_KEY = 'tetris.highscores.bests';
const HS_NAME_KEY = 'tetris.lastname';
const HS_MAX = 5;
const HS_NAME_LEN = 12;

const startOverlay = document.getElementById('start-overlay');
const startBtn = document.getElementById('start-btn');
const startScores = document.getElementById('start-scores');
const gameoverExtra = document.getElementById('gameover-extra');
const overScores = document.getElementById('over-scores');
const nameEntry = document.getElementById('name-entry');
const nameInput = document.getElementById('name-input');
const saveNameBtn = document.getElementById('save-name-btn');
const clearBtns = document.querySelectorAll('.clear-scores-btn');

let combo = 0, maxCombo = 0, pendingScore = null, clearTimer = null;

function storageGet(key) {
  try { return localStorage.getItem(key); } catch (err) { return null; }
}

function storageSet(key, value) {
  try { localStorage.setItem(key, value); } catch (err) { /* unavailable or full */ }
}

function storageRemove(key) {
  try { localStorage.removeItem(key); } catch (err) { /* unavailable */ }
}

function cleanName(name) {
  return String(name ?? '').trim().slice(0, HS_NAME_LEN);
}

function loadScores() {
  try {
    const data = JSON.parse(storageGet(HS_KEY));
    if (!Array.isArray(data)) return [];
    return data
      .filter(e => e && Number.isFinite(e.score))
      .map(e => ({
        name: cleanName(e.name) || 'Jugador',
        score: e.score,
        lines: Number.isFinite(e.lines) ? e.lines : 0,
        maxCombo: Number.isFinite(e.maxCombo) ? e.maxCombo : 0,
        date: typeof e.date === 'string' ? e.date : '',
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, HS_MAX);
  } catch (err) {
    return [];
  }
}

function loadBests() {
  try {
    const b = JSON.parse(storageGet(HS_BESTS_KEY));
    return {
      maxCombo: b && Number.isFinite(b.maxCombo) ? b.maxCombo : 0,
      maxLines: b && Number.isFinite(b.maxLines) ? b.maxLines : 0,
    };
  } catch (err) {
    return { maxCombo: 0, maxLines: 0 };
  }
}

function updateBests() {
  const b = loadBests();
  b.maxCombo = Math.max(b.maxCombo, maxCombo);
  b.maxLines = Math.max(b.maxLines, lines);
  storageSet(HS_BESTS_KEY, JSON.stringify(b));
}

function qualifies(s) {
  if (s <= 0) return false;
  const list = loadScores();
  return list.length < HS_MAX || s > list[list.length - 1].score;
}

// Inserts the entry and returns { list, index } (index -1 if it fell off the table)
function addScore(entry) {
  const list = loadScores();
  let i = list.findIndex(e => entry.score > e.score);
  if (i < 0) i = list.length;
  list.splice(i, 0, entry);
  const top = list.slice(0, HS_MAX);
  storageSet(HS_KEY, JSON.stringify(top));
  return { list: top, index: i < HS_MAX ? i : -1 };
}

function resetCombo() {
  combo = 0;
  maxCombo = 0;
}

function trackCombo(cleared) {
  if (cleared) {
    combo++;
    maxCombo = Math.max(maxCombo, combo);
  } else {
    combo = 0;
  }
}

function makeCell(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function renderScores(container, list = loadScores(), highlight = -1) {
  container.textContent = '';
  const table = document.createElement('table');
  table.className = 'hs-table';
  const head = table.createTHead().insertRow();
  ['#', 'Nombre', 'Puntos', 'Líneas', 'Combo'].forEach(t => head.appendChild(makeCell('th', t)));
  const body = table.createTBody();
  if (!list.length) {
    const row = body.insertRow();
    const td = makeCell('td', 'Sin récords todavía', 'hs-empty');
    td.colSpan = 5;
    row.appendChild(td);
  }
  list.forEach((e, i) => {
    const row = body.insertRow();
    if (i === highlight) row.className = 'hs-current';
    row.appendChild(makeCell('td', String(i + 1)));
    row.appendChild(makeCell('td', e.name, 'hs-name'));
    row.appendChild(makeCell('td', e.score.toLocaleString()));
    row.appendChild(makeCell('td', String(e.lines)));
    row.appendChild(makeCell('td', String(e.maxCombo)));
  });
  container.appendChild(table);
  const bests = loadBests();
  container.appendChild(makeCell('p', `Mejor combo: ${bests.maxCombo} · Líneas máximas: ${bests.maxLines}`, 'hs-bests'));
}

function renderAllScores(list, highlight) {
  renderScores(startScores, list);
  renderScores(overScores, list, highlight);
}

function showStartScreen() {
  renderScores(startScores);
  startOverlay.classList.remove('hidden');
}

function hideGameOverScores() {
  pendingScore = null;
  nameEntry.classList.add('hidden');
  gameoverExtra.classList.add('hidden');
}

function onGameOverScores() {
  updateBests();
  gameoverExtra.classList.remove('hidden');
  renderScores(overScores);
  if (qualifies(score)) {
    pendingScore = { score, lines, maxCombo };
    nameInput.value = cleanName(storageGet(HS_NAME_KEY));
    nameEntry.classList.remove('hidden');
    nameInput.focus();
    nameInput.select();
  } else {
    nameEntry.classList.add('hidden');
  }
}

function commitPendingScore() {
  if (!pendingScore) return;
  const name = cleanName(nameInput.value) || 'Jugador';
  const entry = { name, score: pendingScore.score, lines: pendingScore.lines, maxCombo: pendingScore.maxCombo, date: new Date().toISOString() };
  pendingScore = null;
  storageSet(HS_NAME_KEY, name);
  const { list, index } = addScore(entry);
  nameEntry.classList.add('hidden');
  renderAllScores(list, index);
}

function resetClearButtons() {
  clearTimeout(clearTimer);
  clearBtns.forEach(b => { b.textContent = 'Borrar records'; b.classList.remove('confirm'); });
}

startBtn.addEventListener('click', () => { startBtn.blur(); init(); });
saveNameBtn.addEventListener('click', () => { saveNameBtn.blur(); commitPendingScore(); });
nameInput.addEventListener('keydown', e => {
  if (e.code === 'Enter' || e.code === 'NumpadEnter') { e.preventDefault(); commitPendingScore(); nameInput.blur(); }
});
clearBtns.forEach(btn => btn.addEventListener('click', () => {
  btn.blur();
  if (!btn.classList.contains('confirm')) {
    // inline confirmation: second click within 3s wipes the records
    resetClearButtons();
    btn.textContent = '¿Seguro? Pulsa otra vez';
    btn.classList.add('confirm');
    clearTimer = setTimeout(resetClearButtons, 3000);
    return;
  }
  resetClearButtons();
  // Drop an unsaved record too, or init()/pagehide would write it back
  pendingScore = null;
  nameEntry.classList.add('hidden');
  storageRemove(HS_KEY);
  storageRemove(HS_BESTS_KEY);
  renderAllScores([], -1);
}));

// Start screen first: the game begins when the player clicks Jugar
gameOver = true;
showStartScreen();
