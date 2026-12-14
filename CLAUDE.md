# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla JavaScript Tetris on HTML5 Canvas. No dependencies, no `package.json`, no build step, no linter, and no test suite. The README is written in Spanish; the UI copy is a mix of English labels (SCORE, LINES) and Spanish text (`Reiniciar`, `pausa`).

## Running

- Open `index.html` directly, or serve the directory: `python3 -m http.server 8000` and visit `http://localhost:8000`.
- There are no test or lint commands. Verify changes by playing the game in a browser.
- CI: `.github/workflows/claude.yml` runs Claude Code on `@claude` mentions in issues/PRs, and `claude-code-review.yml` reviews PRs. There is no other CI.

## Architecture

Three files: `index.html` (DOM + two canvases), `style.css`, and `game.js`, which holds all logic and is loaded as a classic (non-module) script at the end of `<body>`.

`game.js` keeps all game state in module-level `let` variables (`board`, `current`, `next`, `score`, `lines`, `level`, `paused`, `gameOver`, `dropInterval`, ...), declared in one line near the top. `init()` resets all of it and is also the restart button handler. It no longer runs on load: the file ends by setting `gameOver = true` and showing the start overlay (`#start-overlay`), and the **Jugar** button calls `init()`.

- `loop(ts)` is the `requestAnimationFrame` loop. It accumulates elapsed time and drops the piece one row when `dropAccum >= dropInterval`, then calls `draw()`.
- `board` is a `ROWS x COLS` matrix of `0` or a color index `1-8` into `COLORS`. `PIECES` and `COLORS` are index-aligned.
- Landing a piece goes through `lockPiece()`, which calls `merge()`, `clearLines()`, then `spawn()`. A spawn that collides immediately triggers `endGame()`.
- `clearLines()` owns scoring, the level-up (`level = startLevel + floor(lines / 10)`) and the `dropInterval` formula, so speed and score tuning all live there. `init()` starts at `level = startLevel` (chosen in the pause menu, persisted in `localStorage` as `tetris.startLevel`).
- `P` or `Escape` opens the pause menu (`#pause-menu`, section `// ---- Pause menu ----` in `game.js`): Reanudar, Reiniciar, Ver controles, Nivel inicial. While paused the keydown handler routes everything to `handleMenuKey()`; `resumeGame()` sets `ignoreRepeat` so held keys (`e.repeat`) are ignored until a fresh keydown, and blurs menu buttons.
- `tryRotate()` does rotation with simple wall kicks (offsets `0, -1, 1, -2, 2`). `rotateCW()` is transpose plus row reverse.
- Visuals go through the `SKINS` object (`// ---- Skins ----` section near the end of `game.js`). `drawBlock()` delegates to the active skin (`SKINS[activeSkin].drawBlock(context, px, py, size, color, alpha)`), and each skin has its own `colors` array index-aligned with `PIECES` (so `COLORS` is just the Retro palette). Skins may define `boardBg`/`gridColor`; otherwise the CSS theme values apply. The choice persists in `localStorage` key `tetris.skin`. Skin `drawBlock`s must reset `shadowBlur`/`shadowColor`/`globalAlpha`.
- Piece shapes store their color index in each filled cell (not `1`), so `merge()` copies shape values straight into `board`. `PIECES[0]`/`COLORS[0]` are placeholders; `randomPiece()` picks `1` to `PIECES.length - 1` (currently `1-8`, where `8` is the hollow 3x3 "nut" piece), so adding a piece to `PIECES` and `COLORS` is enough to make it spawn.
- Pause and game over stop the loop in two ways: they call `cancelAnimationFrame(animId)`, and `loop()` returns early when `paused || gameOver`. Resuming from pause calls `loop()` directly. Any new stop/resume path must manage `animId` and these flags the same way.

## High scores

The `// ---- High scores ----` section of `game.js` stores the top 5 in `localStorage` (`tetris.highscores`, entries `{ name, score, lines, maxCombo, date }`), all-time bests in `tetris.highscores.bests` and the last name in `tetris.lastname`. The combo counters (`combo`, `maxCombo`) are declared there and updated from `lockPiece()` via `trackCombo()`. `endGame()` calls `onGameOverScores()`; a qualifying score waits in `pendingScore` until saved (Guardar, Enter, Reiniciar/Jugar via `init()`, or `pagehide`). The keydown handler ignores events from `<input>` so typing the name does not reach the game. All storage access is try/catch with empty fallback; names are rendered with `textContent`.

## Gotchas

- Canvas size is hard-coded in `index.html` (`#board` is 300x600, `#next-canvas` is 120x120). If you change `COLS`, `ROWS` or `BLOCK` in `game.js`, update the `width`/`height` attributes to `COLS*BLOCK` x `ROWS*BLOCK`.
- `endGame()` is called from inside `loop()` (via `lockPiece()` -> `spawn()`), so its `cancelAnimationFrame` can't stop the frame that is already running. `loop()` checks `gameOver` right after `lockPiece()` and returns before `requestAnimationFrame` re-schedules it. Keep that check if you touch game-over or loop logic, or the loop keeps running after game over.
- Input is handled with `e.code` (`KeyP`, `KeyX`, `ArrowUp`, `Space`, ...), so key bindings are layout-independent.
