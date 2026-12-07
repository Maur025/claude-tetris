# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

Vanilla JS Tetris (HTML5 Canvas). No dependencies, no build, no tests, no linter. README and UI text are in Spanish.

## Run

Open `index.html` directly, or serve statically (e.g. `python3 -m http.server`) and visit `localhost:8000`.

## Architecture

Three files: `index.html` (DOM + canvases), `style.css`, `game.js` (all logic, one global script, `'use strict'`, no modules).

`game.js` details that span the file:

- Game state lives in module-level `let` globals (`board`, `current`, `next`, `score`, `lines`, `level`, `dropInterval`, `animId`...), reset in `init()`. Restart button calls `init()` again.
- Board is a `ROWS×COLS` 2D array; `0` = empty, `1–8` = piece type index (8 = nut, 3×3 ring) into both `COLORS` (active skin's palette, from `SKINS`) and `PIECES` (same index scheme; shape cells hold their own type number). Indices `9` = bomb and `10` = gravity power-ups (1×1), never stored in `board`.
- Loop: `requestAnimationFrame(loop)` accumulates `dropAccum` vs `dropInterval`; `draw()` runs every frame. Pause/game over cancel `animId`; unpause restarts `loop` manually.
- Pause menu and game over share `#overlay`; `.is-pause` class shows the `.pause-only` items. `closeMenu()` sets `ignoreRepeat` so held keys don't act on return.
- Piece lifecycle: `lockPiece()` = `merge()` (or `explode()` for the bomb: clears 3×3, per-column gravity, scores per cell; or `compact()` for gravity: drops every column to fill gaps) → `clearLines()` → `spawn()`. `randomPiece()` enforces `POWERUP_COOLDOWN` normal pieces between power-ups (`piecesSincePowerUp`). `spawn()` promotes `next` and triggers `endGame()` if the new piece collides.
- Scoring/levels in `clearLines()`: `LINE_SCORES[cleared] * level`; level = `startLevel + floor(lines/10)` (`startLevel` read from `#start-level` in `init()`); `dropInterval = intervalFor(level)` = `max(100, 1000 - (level-1)*90)`. Soft drop +1/cell, hard drop +2/cell.
- Records: `localStorage` key `tetris-records` (`{top, bestCombo, maxLines}`), top 5. Combo = consecutive locks clearing lines (no score effect). Page loads on a start screen (`gameOver = true` until `Jugar` clicked); `showOverlay()` drives start/pause/game over.
- Rotation: `rotateCW` + horizontal-only kicks `[0,-1,1,-2,2]` in `tryRotate()`.
- Skins: `SKINS[name]` = `{colors, block, glow?}`; `applySkin()` swaps `skin`/`COLORS`, sets `data-skin` (CSS vars per skin in `style.css`), persists in `localStorage.skin`.
- Input: single `keydown` listener (arrows, Up/X rotate, Space hard drop, P/Escape pause menu).
