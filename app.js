(() => {
  "use strict";

  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  const MAX_SEED = 2 ** 30;
  const MAX_GAME_NUMBER = 2 ** 18;
  const CONFIG_MODULUS = 165888;
  const CONFIG_SETS = [
    [18, 22, 39],
    [10, 27, 31],
    [1, 5, 15, 34, 44, 48],
    [19, 20, 21, 28, 29, 30],
    [2, 4, 7, 8, 9, 11, 16, 17],
    [12, 13, 23, 24, 32, 33, 41, 42],
    [25, 26, 36, 37, 38, 40, 45, 47],
  ];
  const DIFFICULTY_MARKS = {
    1: [],
    2: [1, 2],
    3: [1, 2, 3],
    4: [1, 2, 3, 4],
    5: [1, 2, 3, 5],
  };
  const ROWS = [
    { start: 6, length: 1 },
    { start: 5, length: 3 },
    { start: 1, length: 11 },
    { start: 2, length: 9 },
    { start: 2, length: 9 },
    { start: 1, length: 11 },
    { start: 5, length: 3 },
    { start: 6, length: 1 },
  ];
  const H = Math.sqrt(3) / 2;
  const ROT = Array.from({ length: 6 }, (_, index) => {
    const angle = (Math.PI / 3) * index;
    return { cos: Math.cos(angle), sin: Math.sin(angle) };
  });
  const COLORS = {
    board: "#d9dde5",
    boardStroke: "#8d98a8",
    boardShadow: "rgba(32, 43, 56, 0.12)",
    prefill: "#ffffff",
    prefillText: "#6b7480",
    selectedStroke: "#0f766e",
    invalid: "#c73636",
  };
  const PIECE_DEFS = [
    {
      id: 1,
      color: "#173b74",
      flippable: false,
      cells: [[1, 0]],
    },
    {
      id: 2,
      color: "#f1c84b",
      flippable: false,
      cells: [
        [0, 0],
        [0, 1],
      ],
    },
    {
      id: 3,
      color: "#63b9df",
      flippable: false,
      cells: [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
    },
    {
      id: 4,
      color: "#7a4db3",
      flippable: false,
      cells: [
        [0, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ],
    },
    {
      id: 5,
      color: "#e8752d",
      flippable: false,
      cells: [
        [0, 0],
        [0, 1],
        [1, 1],
        [2, 1],
      ],
    },
    {
      id: 6,
      color: "#d45892",
      flippable: true,
      cells: [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 0],
      ],
    },
    {
      id: 7,
      color: "#cc3e37",
      flippable: false,
      cells: [
        [0, 0],
        [1, 0],
        [2, 0],
        [3, 0],
        [4, 0],
      ],
    },
    {
      id: 8,
      color: "#8a5735",
      flippable: true,
      cells: [
        [-1, 0],
        [0, 0],
        [-1, 1],
        [0, 1],
        [1, 1],
      ],
    },
    {
      id: 9,
      color: "#246b47",
      flippable: false,
      cells: [
        [0, 0],
        [1, 0],
        [2, 0],
        [0, 1],
        [2, 1],
      ],
    },
    {
      id: 10,
      color: "#76bd56",
      flippable: true,
      cells: [
        [0, 0],
        [0, 1],
        [1, 1],
        [2, 1],
        [3, 1],
      ],
    },
    {
      id: 11,
      color: "#63b9df",
      flippable: false,
      cells: [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
    },
  ].map(makePieceDef);

  const board = buildBoard();
  const screen = document.getElementById("screen");
  const state = {
    seed: null,
    gameNumber: null,
    fragment: null,
    configNumber: null,
    prefilled: [],
    difficulty: 1,
    progressNext: true,
    rounds: [],
    showRounds: false,
    mode: "empty",
    pieces: [],
    selectedId: null,
    completed: false,
    timerStart: 0,
    elapsed: 0,
    raf: 0,
    lastTimeText: "",
    ignoreUrlChangeUntil: 0,
    canvas: null,
    ctx: null,
    layout: null,
    drag: null,
    lastBlankTap: null,
  };

  window.addEventListener("hashchange", (event) => handleUrlChange(event));
  window.addEventListener("popstate", (event) => handleUrlChange(event));
  window.addEventListener("beforeunload", (event) => {
    if (!shouldProtectNavigation()) return;
    event.preventDefault();
    event.returnValue = "";
  });
  window.addEventListener("resize", () => {
    if (state.mode === "game") {
      resizeCanvas();
      draw();
    }
  });

  loadFromUrl(history.state);

  function handleUrlChange(event) {
    if (performance.now() < state.ignoreUrlChangeUntil) {
      return;
    }
    if (shouldProtectNavigation() && !window.confirm("A game is in progress. Leave this game?")) {
      const url = state.fragment ? `#${state.fragment}` : window.location.pathname + window.location.search;
      state.ignoreUrlChangeUntil = performance.now() + 250;
      history.pushState(makeHistoryState(), "", url);
      return;
    }
    loadFromUrl(event && "state" in event ? event.state : history.state);
  }

  function shouldProtectNavigation() {
    return (state.mode === "game" || state.mode === "confirm") && !state.completed;
  }

  function loadFromUrl(historyState) {
    const fragment = window.location.hash.replace(/^#/, "");
    const parsed = parseFragment(fragment);
    cancelTimer();
    state.completed = false;
    state.selectedId = null;
    state.drag = null;
    state.showRounds = false;
    if (!parsed) {
      state.mode = "empty";
      renderEmpty();
      return;
    }
    applyGame(parsed.seed, parsed.gameNumber, fragment);
    const snapshot = historyState && historyState.fragment === fragment ? historyState.snapshot : null;
    if (snapshot && snapshot.mode === "game") {
      restoreRoundSnapshot(snapshot);
      return;
    }
    state.mode = "setup";
    renderSetup();
  }

  function applyGame(seed, gameNumber, fragment) {
    state.seed = seed;
    state.gameNumber = gameNumber;
    state.fragment = fragment;
    state.configNumber = calculateConfig(seed, gameNumber);
    state.prefilled = derivePrefilled(state.configNumber);
  }

  function makeHistoryState() {
    return {
      fragment: state.fragment,
      snapshot: createSnapshot(),
    };
  }

  function replaceHistorySnapshot() {
    if (!state.fragment) return;
    history.replaceState(makeHistoryState(), "", `#${state.fragment}`);
  }

  function createSnapshot() {
    const snapshot = {
      mode: state.mode,
      difficulty: state.difficulty,
    };
    if (state.mode !== "game" || !state.pieces.length) {
      return snapshot;
    }
    const elapsed = state.completed ? state.elapsed : performance.now() - state.timerStart;
    return {
      ...snapshot,
      completed: state.completed,
      elapsed,
      selectedId: state.selectedId,
      pieces: state.pieces.map((piece) => {
        const home = state.layout ? homePositionFor(piece) : { x: piece.homeX, y: piece.homeY };
        const free = !piece.placement && state.layout && Math.hypot(piece.x - home.x, piece.y - home.y) > 1;
        return {
          id: piece.id,
          rotation: piece.rotation,
          flipped: piece.flipped,
          placement: piece.placement ? [...piece.placement] : null,
          free,
          xRatio: state.layout ? piece.x / state.layout.width : 0,
          yRatio: state.layout ? piece.y / state.layout.height : 0,
        };
      }),
    };
  }

  function restoreRoundSnapshot(snapshot) {
    state.mode = "game";
    state.difficulty = snapshot.difficulty || state.difficulty;
    state.completed = Boolean(snapshot.completed);
    state.elapsed = Number(snapshot.elapsed) || 0;
    state.lastTimeText = "";
    state.pieces = PIECE_DEFS.map((definition) => {
      const saved = (snapshot.pieces || []).find((piece) => piece.id === definition.id);
      return {
        definition,
        id: definition.id,
        rotation: saved ? saved.rotation : 0,
        flipped: saved ? saved.flipped : false,
        x: 0,
        y: 0,
        homeX: 0,
        homeY: 0,
        homeLeft: 0,
        homeTop: 0,
        placement: saved && saved.placement ? [...saved.placement] : null,
        free: saved ? saved.free : false,
        xRatio: saved ? saved.xRatio : 0,
        yRatio: saved ? saved.yRatio : 0,
      };
    });
    state.selectedId = state.completed ? null : snapshot.selectedId || null;
    renderGame();
    for (const piece of state.pieces) {
      if (!piece.free) continue;
      piece.x = piece.xRatio * state.layout.width;
      piece.y = piece.yRatio * state.layout.height;
      keepPieceVisible(piece);
    }
    updateTimerText();
    updateGameChrome();
    draw();
    if (!state.completed) {
      state.timerStart = performance.now() - state.elapsed;
      startTimer();
    }
  }

  function parseFragment(fragment) {
    if (!/^[A-Za-z0-9_-]{8}$/.test(fragment)) {
      return null;
    }
    const seed = decodeChars(fragment.slice(0, 5));
    const gameNumber = decodeChars(fragment.slice(5));
    if (seed >= MAX_SEED || gameNumber >= MAX_GAME_NUMBER) {
      return null;
    }
    return { seed, gameNumber };
  }

  function decodeChars(chars) {
    let value = 0;
    for (const char of chars) {
      const index = B64.indexOf(char);
      if (index < 0) return Number.NaN;
      value = value * 64 + index;
    }
    return value;
  }

  function encodeChars(value, length) {
    let remaining = value;
    let result = "";
    for (let index = 0; index < length; index += 1) {
      const shift = (length - index - 1) * 6;
      const digit = Math.floor(remaining / 64 ** (length - index - 1)) % 64;
      result += B64[digit];
      remaining -= digit * 64 ** (length - index - 1);
      void shift;
    }
    return result;
  }

  function makeFragment(seed, gameNumber) {
    return `${encodeChars(seed, 5)}${encodeChars(gameNumber, 3)}`;
  }

  function calculateConfig(seed, gameNumber) {
    return (((6 * seed + 1) * gameNumber) % CONFIG_MODULUS + CONFIG_MODULUS) % CONFIG_MODULUS;
  }

  function derivePrefilled(configNumber) {
    let value = configNumber;
    return CONFIG_SETS.map((set) => {
      const index = value % set.length;
      value = Math.floor(value / set.length);
      return set[index];
    });
  }

  function randomInt(max) {
    const bytes = new Uint32Array(1);
    crypto.getRandomValues(bytes);
    return bytes[0] % max;
  }

  function startNewGame() {
    replaceHistorySnapshot();
    const seed = randomInt(MAX_SEED);
    const gameNumber = randomInt(MAX_GAME_NUMBER);
    const fragment = makeFragment(seed, gameNumber);
    applyGame(seed, gameNumber, fragment);
    state.mode = "setup";
    history.pushState(makeHistoryState(), "", `#${fragment}`);
    renderSetup();
  }

  function resetGameSequence() {
    renderConfirmResetSequence();
  }

  function performResetGameSequence() {
    state.rounds = [];
    state.showRounds = false;
    startNewGame();
  }

  function advanceGame(completedRound) {
    if (state.mode === "game") {
      replaceHistorySnapshot();
    }
    let nextDifficulty = state.difficulty;
    if (completedRound && state.progressNext && nextDifficulty < 5) {
      nextDifficulty += 1;
    }
    const nextGameNumber = (state.gameNumber + 1) % MAX_GAME_NUMBER;
    const fragment = makeFragment(state.seed, nextGameNumber);
    state.difficulty = nextDifficulty;
    applyGame(state.seed, nextGameNumber, fragment);
    state.mode = "setup";
    state.completed = false;
    state.selectedId = null;
    state.showRounds = false;
    cancelTimer();
    history.pushState(makeHistoryState(), "", `#${fragment}`);
    renderSetup();
  }

  function renderEmpty() {
    screen.innerHTML = `
      <section class="center-screen">
        <div class="panel">
          <h1>Star Game</h1>
          <div class="actions">
            <button class="text-button" type="button" data-action="new-game">
              <img src="icons/plus.svg" alt="">
              <span>New game</span>
            </button>
          </div>
        </div>
      </section>
    `;
    screen.querySelector('[data-action="new-game"]').addEventListener("click", startNewGame);
  }

  function renderSetup() {
    const chips = [...state.prefilled]
      .sort((a, b) => a - b)
      .map((number) => `<span class="number-chip">${formatBoardNumber(number)}</span>`)
      .join("");
    const options = [1, 2, 3, 4, 5]
      .map((level) => `<option value="${level}"${level === state.difficulty ? " selected" : ""}>${level}</option>`)
      .join("");
    screen.innerHTML = `
      <section class="center-screen">
        <div class="panel setup-grid">
          <h1>Star Game</h1>
          <div class="number-list" aria-label="Prefilled triangle numbers">${chips}</div>
          <div class="field-row">
            <label for="difficulty">Difficulty</label>
            <select id="difficulty">${options}</select>
          </div>
          <div>
            <div class="share-status" data-share-status></div>
            <div class="actions">
              <button class="text-button secondary" type="button" data-action="share">
                <img src="icons/share.svg" alt="">
                <span>Share URL</span>
              </button>
              <button class="text-button" type="button" data-action="start">
                <img src="icons/play.svg" alt="">
                <span>Start</span>
              </button>
            </div>
            <button class="subtle-action" type="button" data-action="reset-sequence">
              <img src="icons/reset.svg" alt="">
              <span>Reset game sequence</span>
            </button>
          </div>
        </div>
      </section>
    `;
    screen.querySelector("#difficulty").addEventListener("change", (event) => {
      state.difficulty = Number(event.target.value);
    });
    screen.querySelector('[data-action="share"]').addEventListener("click", shareGameUrl);
    screen.querySelector('[data-action="reset-sequence"]').addEventListener("click", resetGameSequence);
    screen.querySelector('[data-action="start"]').addEventListener("click", startRound);
  }

  async function shareGameUrl() {
    const url = window.location.href;
    const status = screen.querySelector("[data-share-status]");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Star Game", url });
        status.textContent = "";
        return;
      }
      await navigator.clipboard.writeText(url);
      status.textContent = "URL copied.";
    } catch (error) {
      status.textContent = url;
    }
  }

  function startRound() {
    replaceHistorySnapshot();
    state.mode = "game";
    state.pieces = PIECE_DEFS.map((definition) => ({
      definition,
      id: definition.id,
      rotation: 0,
      flipped: false,
      x: 0,
      y: 0,
      homeX: 0,
      homeY: 0,
      homeLeft: 0,
      homeTop: 0,
      placement: null,
    }));
    state.selectedId = null;
    state.completed = false;
    state.elapsed = 0;
    state.lastTimeText = "";
    state.timerStart = performance.now();
    renderGame();
    replaceHistorySnapshot();
    startTimer();
  }

  function renderGame() {
    const toolbar = state.completed
      ? ""
      : `
          <div class="toolbar">
            <button class="icon-button secondary" type="button" data-action="rotate-ccw" title="Rotate counter-clockwise" aria-label="Rotate counter-clockwise">
              <img src="icons/rotate-ccw.svg" alt="">
            </button>
            <button class="icon-button secondary" type="button" data-action="rotate-cw" title="Rotate clockwise" aria-label="Rotate clockwise">
              <img src="icons/rotate-cw.svg" alt="">
            </button>
            <button class="icon-button secondary" type="button" data-action="flip" title="Flip" aria-label="Flip">
              <img src="icons/flip.svg" alt="">
            </button>
          </div>
        `;
    screen.innerHTML = `
      <section class="game-shell">
        <div class="canvas-wrap">
          <canvas id="gameCanvas"></canvas>
          ${toolbar}
        </div>
        <div class="game-status">
          <span>Time <button class="time-value time-button" type="button" data-time disabled>00:00</button></span>
          <span data-total-wrap></span>
        </div>
        <div data-round-list></div>
        <div class="game-footer" data-game-footer></div>
      </section>
    `;
    state.canvas = screen.querySelector("#gameCanvas");
    state.ctx = state.canvas.getContext("2d");
    state.canvas.addEventListener("pointerdown", onPointerDown);
    state.canvas.addEventListener("pointermove", onPointerMove);
    state.canvas.addEventListener("pointerup", onPointerUp);
    state.canvas.addEventListener("pointercancel", onPointerCancel);
    state.canvas.addEventListener("lostpointercapture", onPointerCancel);
    if (!state.completed) {
      screen.querySelector('[data-action="rotate-ccw"]').addEventListener("click", () => rotateSelected(-1));
      screen.querySelector('[data-action="rotate-cw"]').addEventListener("click", () => rotateSelected(1));
      screen.querySelector('[data-action="flip"]').addEventListener("click", flipSelected);
    }
    resizeCanvas();
    updateGameChrome();
    draw();
  }

  function resizeCanvas() {
    if (!state.canvas) return;
    const wrapper = state.canvas.parentElement;
    const width = Math.max(320, Math.floor(wrapper.clientWidth));
    const boardBounds = board.bounds;
    const boardTop = 14;
    const targetHeight = Math.max(460, window.innerHeight - 110);
    let scale = clamp((width - 30) / boardBounds.width, 34, 56);
    let tray = null;
    let height = 0;
    if (state.completed) {
      height = Math.ceil(boardBounds.maxY * scale + boardTop + 18);
    } else {
      for (;;) {
        const boardBottom = boardBounds.maxY * scale + boardTop;
        tray = layoutTray(width, boardBottom + 24, scale);
        height = Math.ceil(tray.bottom + 22);
        if (height <= targetHeight || scale <= 34) break;
        scale = Math.max(34, scale - 2);
      }
    }
    const boardLeft = width / 2 - ((boardBounds.minX + boardBounds.width / 2) * scale);
    const boardLayout = board.cells.map((cell) => ({
      ...cell,
      center: scalePoint(cell.center, scale, boardLeft, boardTop),
      vertices: cell.vertices.map((point) => scalePoint(point, scale, boardLeft, boardTop)),
    }));
    const ratio = window.devicePixelRatio || 1;
    state.canvas.style.height = `${height}px`;
    state.canvas.width = Math.floor(width * ratio);
    state.canvas.height = Math.floor(height * ratio);
    state.ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    state.layout = {
      width,
      height,
      scale,
      boardLeft,
      boardTop,
      boardCells: boardLayout,
      boardByNumber: new Map(boardLayout.map((cell) => [cell.number, cell])),
    };
    for (const piece of state.pieces) {
      if (piece.placement) {
        alignPieceToPlacement(piece);
      } else {
        const traySpot = tray.spots.get(piece.id);
        piece.homeX = traySpot.x;
        piece.homeY = traySpot.y;
        piece.homeLeft = traySpot.left;
        piece.homeTop = traySpot.top;
        resetPieceToHome(piece, false);
      }
    }
  }

  function layoutTray(width, startY, scale) {
    const padding = 16;
    const gap = clamp(scale * 0.28, 12, 18);
    const rightLimit = width - padding * 2;
    const spots = new Map();
    let x = padding;
    let y = startY;
    let rowHeight = 0;
    for (const definition of PIECE_DEFS) {
      const bounds = transformedPieceBounds(definition, 0, false);
      const pieceWidth = bounds.width * scale;
      const pieceHeight = bounds.height * scale;
      if (x > padding && x + pieceWidth > rightLimit) {
        x = padding;
        y += rowHeight + gap;
        rowHeight = 0;
      }
      spots.set(definition.id, {
        left: x,
        top: y,
        x: x - bounds.minX * scale,
        y: y - bounds.minY * scale,
      });
      x += pieceWidth + gap;
      rowHeight = Math.max(rowHeight, pieceHeight);
    }
    return { spots, bottom: y + rowHeight };
  }

  function startTimer() {
    cancelTimer();
    const tick = () => {
      if (!state.completed && state.mode === "game") {
        state.elapsed = performance.now() - state.timerStart;
      }
      updateTimerText();
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }

  function cancelTimer() {
    if (state.raf) {
      cancelAnimationFrame(state.raf);
      state.raf = 0;
    }
  }

  function updateTimerText() {
    const time = screen.querySelector("[data-time]");
    if (time) {
      const text = state.completed ? formatTime(state.elapsed) : formatTimeWithoutMillis(state.elapsed);
      if (text !== state.lastTimeText) {
        state.lastTimeText = text;
        time.textContent = text;
        if (!state.completed && state.mode === "game") {
          replaceHistorySnapshot();
        }
      }
    }
  }

  function updateGameChrome() {
    if (state.mode !== "game") return;
    const selected = getSelectedPiece();
    const disabled = !selected || state.completed;
    const rotateCcw = screen.querySelector('[data-action="rotate-ccw"]');
    const rotateCw = screen.querySelector('[data-action="rotate-cw"]');
    const flip = screen.querySelector('[data-action="flip"]');
    if (rotateCcw) rotateCcw.disabled = disabled;
    if (rotateCw) rotateCw.disabled = disabled;
    if (flip) flip.disabled = disabled || !selected.definition.flippable;
    const timeButton = screen.querySelector("[data-time]");
    if (timeButton) {
      timeButton.disabled = !(state.completed && state.rounds.length);
      timeButton.onclick =
        state.completed && state.rounds.length
          ? () => {
              state.showRounds = !state.showRounds;
              renderTotal();
            }
          : null;
    }
    renderFooter();
    renderTotal();
  }

  function renderFooter() {
    const footer = screen.querySelector("[data-game-footer]");
    if (!footer) return;
    if (state.completed) {
      const progress =
        state.difficulty < 5
          ? `<label class="progress-option">
              <input type="checkbox" data-action="progress-next"${state.progressNext ? " checked" : ""}>
              <span>Progress to difficulty ${state.difficulty + 1}</span>
            </label>`
          : "";
      footer.innerHTML = `
        ${progress}
        <button class="text-button" type="button" data-action="next-game">
          <img src="icons/next.svg" alt="">
          <span>Next game</span>
        </button>
      `;
      const progressInput = footer.querySelector('[data-action="progress-next"]');
      if (progressInput) {
        progressInput.addEventListener("change", (event) => {
          state.progressNext = event.target.checked;
        });
      }
      footer.querySelector('[data-action="next-game"]').addEventListener("click", () => advanceGame(true));
      return;
    }
    footer.innerHTML = `<button class="move-link" type="button" data-action="confirm-next">Move to next game</button>`;
    footer.querySelector('[data-action="confirm-next"]').addEventListener("click", renderConfirmNext);
  }

  function renderTotal() {
    const totalWrap = screen.querySelector("[data-total-wrap]");
    const roundList = screen.querySelector("[data-round-list]");
    if (!totalWrap || !roundList) return;
    if (state.rounds.length > 1) {
      const total = state.rounds.reduce((sum, round) => sum + round.timeMs, 0);
      totalWrap.innerHTML = `<button class="total-time" type="button" data-action="toggle-rounds">Total ${formatTime(total)}</button>`;
      totalWrap.querySelector("[data-action='toggle-rounds']").addEventListener("click", () => {
        state.showRounds = !state.showRounds;
        renderTotal();
      });
    } else {
      totalWrap.innerHTML = "";
    }
    if (!state.showRounds || !state.rounds.length) {
      roundList.innerHTML = "";
      return;
    }
    let cumulative = 0;
    const rows = state.rounds
      .map((round, index) => {
        cumulative += round.timeMs;
        return `
          <tr>
            <td>${index + 1}</td>
            <td>${round.difficulty}</td>
            <td>${formatTime(round.timeMs)}</td>
            <td>${formatTime(cumulative)}</td>
          </tr>
        `;
      })
      .join("");
    roundList.innerHTML = `
      <div class="round-list">
        <table>
          <thead>
            <tr><th>Round</th><th>Difficulty</th><th>Time</th><th>Total</th></tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  function renderConfirmNext() {
    replaceHistorySnapshot();
    state.mode = "confirm";
    cancelTimer();
    screen.innerHTML = `
      <section class="center-screen">
        <div class="panel">
          <h2>Move to next game?</h2>
          <p>The current round will not be added to the time list.</p>
          <div class="confirm-actions">
            <button class="secondary" type="button" data-action="stay">Stay</button>
            <button class="danger" type="button" data-action="move">Move</button>
          </div>
        </div>
      </section>
    `;
    screen.querySelector('[data-action="stay"]').addEventListener("click", () => {
      state.mode = "game";
      renderGame();
      startTimer();
    });
    screen.querySelector('[data-action="move"]').addEventListener("click", () => advanceGame(false));
  }

  function renderConfirmResetSequence() {
    screen.innerHTML = `
      <section class="center-screen">
        <div class="panel">
          <h2>Reset game sequence?</h2>
          <p>This will start a new sequence and clear the times for this open window.</p>
          <div class="confirm-actions">
            <button class="secondary" type="button" data-action="cancel">Cancel</button>
            <button class="danger" type="button" data-action="reset">Reset</button>
          </div>
        </div>
      </section>
    `;
    screen.querySelector('[data-action="cancel"]').addEventListener("click", renderSetup);
    screen.querySelector('[data-action="reset"]').addEventListener("click", performResetGameSequence);
  }

  function onPointerDown(event) {
    if (state.completed || !state.layout) return;
    event.preventDefault();
    const point = canvasPoint(event);
    const hitPiece = findPieceAt(point.x, point.y);
    state.canvas.setPointerCapture(event.pointerId);
    if (hitPiece) {
      if (state.selectedId !== hitPiece.id) {
        settleSelectedBeforeSwitch();
        state.selectedId = hitPiece.id;
      }
      state.drag = {
        pointerId: event.pointerId,
        pieceId: hitPiece.id,
        startX: point.x,
        startY: point.y,
        offsetX: point.x - hitPiece.x,
        offsetY: point.y - hitPiece.y,
        moved: false,
        blank: false,
      };
      updateGameChrome();
      draw();
      return;
    }
    const selected = getSelectedPiece();
    if (selected) {
      state.drag = {
        pointerId: event.pointerId,
        pieceId: selected.id,
        startX: point.x,
        startY: point.y,
        offsetX: point.x - selected.x,
        offsetY: point.y - selected.y,
        moved: false,
        blank: true,
      };
      return;
    }
    state.drag = {
      pointerId: event.pointerId,
      pieceId: null,
      startX: point.x,
      startY: point.y,
      moved: false,
      blank: true,
    };
  }

  function onPointerMove(event) {
    if (!state.drag || event.pointerId !== state.drag.pointerId) return;
    event.preventDefault();
    const point = canvasPoint(event);
    const distance = Math.hypot(point.x - state.drag.startX, point.y - state.drag.startY);
    if (distance < 4 && !state.drag.moved) return;
    state.drag.moved = true;
    const piece = state.pieces.find((candidate) => candidate.id === state.drag.pieceId);
    if (!piece) return;
    piece.placement = null;
    piece.x = point.x - state.drag.offsetX;
    piece.y = point.y - state.drag.offsetY;
    keepPieceVisible(piece);
    draw();
  }

  function onPointerUp(event) {
    if (!state.drag || event.pointerId !== state.drag.pointerId) return;
    event.preventDefault();
    const drag = state.drag;
    const point = canvasPoint(event);
    state.drag = null;
    if (drag.pieceId) {
      const piece = state.pieces.find((candidate) => candidate.id === drag.pieceId);
      if (piece && drag.moved) {
        snapAndCommit(piece);
        keepPieceVisible(piece);
      }
      checkCompletion();
      updateGameChrome();
      draw();
      replaceHistorySnapshot();
      return;
    }
    handleBlankTap(point, drag.moved);
  }

  function onPointerCancel(event) {
    if (!state.drag || event.pointerId !== state.drag.pointerId) return;
    state.drag = null;
  }

  function handleBlankTap(point, moved) {
    if (moved) return;
    const now = performance.now();
    const last = state.lastBlankTap;
    if (last && now - last.time < 360 && Math.hypot(point.x - last.x, point.y - last.y) < 28) {
      const selected = getSelectedPiece();
      if (selected && !isPieceValidInPlace(selected)) {
        resetPieceToHome(selected, false);
      }
      state.selectedId = null;
      state.lastBlankTap = null;
      updateGameChrome();
      draw();
      replaceHistorySnapshot();
      return;
    }
    state.lastBlankTap = { time: now, x: point.x, y: point.y };
  }

  function rotateSelected(direction) {
    const piece = getSelectedPiece();
    if (!piece || state.completed) return;
    piece.rotation = (piece.rotation + direction + 6) % 6;
    piece.placement = null;
    snapAndCommit(piece);
    keepPieceVisible(piece);
    checkCompletion();
    updateGameChrome();
    draw();
    replaceHistorySnapshot();
  }

  function flipSelected() {
    const piece = getSelectedPiece();
    if (!piece || !piece.definition.flippable || state.completed) return;
    piece.flipped = !piece.flipped;
    piece.placement = null;
    snapAndCommit(piece);
    keepPieceVisible(piece);
    checkCompletion();
    updateGameChrome();
    draw();
    replaceHistorySnapshot();
  }

  function settleSelectedBeforeSwitch() {
    const selected = getSelectedPiece();
    if (!selected) return;
    if (isPieceValidInPlace(selected)) {
      snapAndCommit(selected);
      return;
    }
    resetPieceToHome(selected, false);
    keepPieceVisible(selected);
  }

  function isPieceValidInPlace(piece) {
    const result = evaluatePiece(piece);
    return result.valid;
  }

  function snapAndCommit(piece) {
    if (!state.layout) return false;
    const snapped = snapPiece(piece);
    const result = evaluatePiece(piece);
    if (snapped && result.valid) {
      piece.placement = result.cells.map((cell) => cell.number);
      alignPieceToPlacement(piece);
      return true;
    }
    piece.placement = null;
    return false;
  }

  function snapPiece(piece) {
    const scale = state.layout.scale;
    const anchor = piece.definition.triangles[piece.definition.anchorIndex];
    const anchorCenter = worldPoint(anchor.center, piece);
    const orientation = transformedOrientation(anchor, piece);
    const nearest = nearestBoardCell(anchorCenter.x, anchorCenter.y, orientation, scale * 0.7);
    if (!nearest) return false;
    const localAnchor = transformedPoint(anchor.center, piece, false);
    piece.x = nearest.center.x - localAnchor.x * scale;
    piece.y = nearest.center.y - localAnchor.y * scale;
    return true;
  }

  function alignPieceToPlacement(piece) {
    if (!piece.placement || !piece.placement.length || !state.layout) return;
    const anchorCell = state.layout.boardByNumber.get(piece.placement[piece.definition.anchorIndex]);
    if (!anchorCell) return;
    const anchor = piece.definition.triangles[piece.definition.anchorIndex];
    const localAnchor = transformedPoint(anchor.center, piece, false);
    piece.x = anchorCell.center.x - localAnchor.x * state.layout.scale;
    piece.y = anchorCell.center.y - localAnchor.y * state.layout.scale;
  }

  function resetPieceToHome(piece, resetTransform) {
    if (resetTransform) {
      piece.rotation = 0;
      piece.flipped = false;
    }
    piece.placement = null;
    if (state.layout) {
      const home = homePositionFor(piece);
      piece.x = home.x;
      piece.y = home.y;
      return;
    }
    piece.x = piece.homeX;
    piece.y = piece.homeY;
  }

  function homePositionFor(piece) {
    const bounds = transformedPieceBounds(piece.definition, piece.rotation, piece.flipped);
    return {
      x: piece.homeLeft - bounds.minX * state.layout.scale,
      y: piece.homeTop - bounds.minY * state.layout.scale,
    };
  }

  function keepPieceVisible(piece) {
    if (!state.layout) return;
    const bounds = pieceWorldBounds(piece);
    const margin = Math.max(14, state.layout.scale * 0.35);
    let dx = 0;
    let dy = 0;
    if (bounds.maxX < margin) {
      dx = margin - bounds.maxX;
    } else if (bounds.minX > state.layout.width - margin) {
      dx = state.layout.width - margin - bounds.minX;
    }
    if (bounds.maxY < margin) {
      dy = margin - bounds.maxY;
    } else if (bounds.minY > state.layout.height - margin) {
      dy = state.layout.height - margin - bounds.minY;
    }
    piece.x += dx;
    piece.y += dy;
  }

  function checkCompletion() {
    if (state.completed) return;
    const allPlaced = state.pieces.every((piece) => piece.placement && piece.placement.length);
    if (!allPlaced) return;
    const filled = new Set(state.prefilled);
    for (const piece of state.pieces) {
      for (const number of piece.placement) {
        filled.add(number);
      }
    }
    if (filled.size !== board.cells.length) return;
    state.completed = true;
    state.selectedId = null;
    state.elapsed = performance.now() - state.timerStart;
    state.rounds.push({
      difficulty: state.difficulty,
      timeMs: state.elapsed,
      fragment: state.fragment,
    });
    cancelTimer();
    state.lastTimeText = "";
    renderGame();
    updateTimerText();
    replaceHistorySnapshot();
  }

  function evaluatePiece(piece) {
    const occupancy = buildOccupancy(piece.id);
    const prefilled = new Set(state.prefilled);
    const markedIds = new Set(DIFFICULTY_MARKS[state.difficulty]);
    const result = {
      valid: false,
      onBoard: true,
      invalidIndexes: new Set(),
      cells: [],
    };
    const used = new Set();
    for (let index = 0; index < piece.definition.triangles.length; index += 1) {
      const triangle = piece.definition.triangles[index];
      const center = worldPoint(triangle.center, piece);
      const orientation = transformedOrientation(triangle, piece);
      const cell = nearestBoardCell(center.x, center.y, orientation, state.layout.scale * 0.18);
      if (!cell) {
        result.onBoard = false;
        result.invalidIndexes.add(index);
        continue;
      }
      result.cells.push(cell);
      if (used.has(cell.number)) {
        result.invalidIndexes.add(index);
      }
      used.add(cell.number);
      if (prefilled.has(cell.number) || occupancy.has(cell.number)) {
        result.invalidIndexes.add(index);
      }
    }
    if (markedIds.has(piece.id) && result.cells.length === piece.definition.triangles.length) {
      for (let index = 0; index < result.cells.length; index += 1) {
        const cell = result.cells[index];
        for (const neighbor of cell.neighbors) {
          const occupiedBy = occupancy.get(neighbor);
          if (occupiedBy && markedIds.has(occupiedBy)) {
            result.invalidIndexes.add(index);
          }
        }
      }
    }
    result.valid =
      result.onBoard &&
      result.cells.length === piece.definition.triangles.length &&
      result.invalidIndexes.size === 0;
    return result;
  }

  function buildOccupancy(excludePieceId) {
    const occupancy = new Map();
    for (const piece of state.pieces) {
      if (piece.id === excludePieceId || !piece.placement) continue;
      for (const number of piece.placement) {
        occupancy.set(number, piece.id);
      }
    }
    return occupancy;
  }

  function nearestBoardCell(x, y, orientation, maxDistance) {
    let nearest = null;
    let nearestDistance = maxDistance;
    for (const cell of state.layout.boardCells) {
      if (cell.orientation !== orientation) continue;
      const distance = Math.hypot(cell.center.x - x, cell.center.y - y);
      if (distance <= nearestDistance) {
        nearest = cell;
        nearestDistance = distance;
      }
    }
    return nearest;
  }

  function draw() {
    if (!state.ctx || !state.layout) return;
    const ctx = state.ctx;
    ctx.clearRect(0, 0, state.layout.width, state.layout.height);
    drawBoard(ctx);
    drawPieces(ctx);
  }

  function drawBoard(ctx) {
    ctx.save();
    ctx.lineWidth = 1.2;
    ctx.shadowColor = COLORS.boardShadow;
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 3;
    const prefilled = new Set(state.prefilled);
    for (const cell of state.layout.boardCells) {
      pathPolygon(ctx, cell.vertices);
      ctx.fillStyle = prefilled.has(cell.number) ? COLORS.prefill : COLORS.board;
      ctx.fill();
      ctx.strokeStyle = COLORS.boardStroke;
      ctx.stroke();
    }
    ctx.shadowColor = "transparent";
    for (const cell of state.layout.boardCells) {
      if (!prefilled.has(cell.number)) continue;
      ctx.fillStyle = COLORS.prefillText;
      ctx.font = `700 ${Math.max(10, state.layout.scale * 0.24)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(formatBoardNumber(cell.number), cell.center.x, cell.center.y);
    }
    ctx.restore();
  }

  function drawPieces(ctx) {
    const selected = getSelectedPiece();
    const pieces = state.pieces.filter((piece) => piece !== selected);
    if (selected) pieces.push(selected);
    for (const piece of pieces) {
      const isSelected = piece === selected && !state.completed;
      const evaluation = isSelected ? evaluatePiece(piece) : { invalidIndexes: new Set() };
      drawPiece(ctx, piece, isSelected, evaluation.invalidIndexes);
    }
  }

  function drawPiece(ctx, piece, selected, invalidIndexes) {
    const scale = state.layout.scale;
    const marked = DIFFICULTY_MARKS[state.difficulty].includes(piece.id);
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (let index = 0; index < piece.definition.triangles.length; index += 1) {
      const triangle = piece.definition.triangles[index];
      const vertices = triangle.vertices.map((point) => worldPoint(point, piece));
      pathPolygon(ctx, vertices);
      ctx.fillStyle = piece.definition.color;
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.82)";
      ctx.lineWidth = Math.max(1, scale * 0.035);
      ctx.stroke();
      if (invalidIndexes.has(index)) {
        drawInvalidPattern(ctx, vertices, scale);
      }
      if (marked) {
        const center = worldPoint(triangle.center, piece);
        ctx.beginPath();
        ctx.arc(center.x, center.y, Math.max(3, scale * 0.09), 0, Math.PI * 2);
        ctx.fillStyle = "#ffffff";
        ctx.fill();
        ctx.strokeStyle = "rgba(35, 45, 56, 0.22)";
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }
    if (selected) {
      const bounds = pieceWorldBounds(piece);
      ctx.strokeStyle = COLORS.selectedStroke;
      ctx.lineWidth = Math.max(2, scale * 0.05);
      ctx.strokeRect(
        bounds.minX - scale * 0.13,
        bounds.minY - scale * 0.13,
        bounds.width + scale * 0.26,
        bounds.height + scale * 0.26,
      );
    }
    ctx.restore();
  }

  function drawInvalidPattern(ctx, vertices, scale) {
    ctx.save();
    pathPolygon(ctx, vertices);
    ctx.clip();
    const bounds = polygonBounds(vertices);
    const diagonal = Math.hypot(bounds.width, bounds.height);
    pathPolygon(ctx, vertices);
    ctx.fillStyle = "rgba(199, 54, 54, 0.24)";
    ctx.fill();
    ctx.strokeStyle = COLORS.invalid;
    ctx.lineWidth = Math.max(2, scale * 0.055);
    const spacing = Math.max(7, scale * 0.16);
    for (let x = bounds.minX - diagonal; x < bounds.maxX + diagonal; x += spacing) {
      ctx.beginPath();
      ctx.moveTo(x, bounds.maxY + diagonal);
      ctx.lineTo(x + diagonal * 2, bounds.minY - diagonal);
      ctx.stroke();
    }
    ctx.restore();
  }

  function findPieceAt(x, y) {
    const order = [...state.pieces];
    const selected = getSelectedPiece();
    if (selected) {
      const index = order.indexOf(selected);
      if (index >= 0) order.splice(index, 1);
      order.push(selected);
    }
    for (let index = order.length - 1; index >= 0; index -= 1) {
      const piece = order[index];
      for (const triangle of piece.definition.triangles) {
        const vertices = triangle.vertices.map((point) => worldPoint(point, piece));
        if (pointInPolygon(x, y, vertices)) return piece;
      }
    }
    return null;
  }

  function canvasPoint(event) {
    const rect = state.canvas.getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function getSelectedPiece() {
    if (!state.selectedId) return null;
    return state.pieces.find((piece) => piece.id === state.selectedId) || null;
  }

  function makePieceDef(definition) {
    const triangles = definition.cells.map(([h, row]) => triangleFromCell(h, row));
    const bounds = boundsForPoints(triangles.flatMap((triangle) => triangle.vertices));
    const normalized = triangles.map((triangle) => ({
      ...triangle,
      center: {
        x: triangle.center.x - bounds.minX,
        y: triangle.center.y - bounds.minY,
      },
      vertices: triangle.vertices.map((point) => ({
        x: point.x - bounds.minX,
        y: point.y - bounds.minY,
      })),
    }));
    const normalizedBounds = boundsForPoints(normalized.flatMap((triangle) => triangle.vertices));
    const middle = {
      x: normalizedBounds.minX + normalizedBounds.width / 2,
      y: normalizedBounds.minY + normalizedBounds.height / 2,
    };
    let anchorIndex = 0;
    let anchorDistance = Infinity;
    for (let index = 0; index < normalized.length; index += 1) {
      const distance = Math.hypot(normalized[index].center.x - middle.x, normalized[index].center.y - middle.y);
      if (distance < anchorDistance) {
        anchorIndex = index;
        anchorDistance = distance;
      }
    }
    return {
      ...definition,
      triangles: normalized,
      anchorIndex,
      pivot: { ...normalized[anchorIndex].center },
      bounds: normalizedBounds,
    };
  }

  function buildBoard() {
    const cells = [];
    let number = 1;
    for (let row = 0; row < ROWS.length; row += 1) {
      for (let column = 0; column < ROWS[row].length; column += 1) {
        const h = ROWS[row].start + column;
        cells.push({ ...triangleFromCell(h, row), number });
        number += 1;
      }
    }
    const edgeOwners = new Map();
    for (const cell of cells) {
      cell.neighbors = [];
      for (const edge of edgesFor(cell.vertices)) {
        if (!edgeOwners.has(edge)) {
          edgeOwners.set(edge, []);
        }
        edgeOwners.get(edge).push(cell.number);
      }
    }
    for (const owners of edgeOwners.values()) {
      if (owners.length !== 2) continue;
      const [a, b] = owners;
      cells[a - 1].neighbors.push(b);
      cells[b - 1].neighbors.push(a);
    }
    return {
      cells,
      bounds: boundsForPoints(cells.flatMap((cell) => cell.vertices)),
    };
  }

  function triangleFromCell(h, row) {
    const x = h / 2;
    const y = row * H;
    const up = positiveModulo(h + row, 2) === 0;
    const vertices = up
      ? [
          { x: x + 0.5, y },
          { x, y: y + H },
          { x: x + 1, y: y + H },
        ]
      : [
          { x, y },
          { x: x + 1, y },
          { x: x + 0.5, y: y + H },
        ];
    return {
      h,
      row,
      orientation: up ? "up" : "down",
      vertices,
      center: {
        x: (vertices[0].x + vertices[1].x + vertices[2].x) / 3,
        y: (vertices[0].y + vertices[1].y + vertices[2].y) / 3,
      },
    };
  }

  function transformedPoint(point, piece, includeTranslate) {
    const pivot = piece.definition.pivot;
    let x = point.x - pivot.x;
    const y = point.y - pivot.y;
    if (piece.flipped) x = -x;
    const rotation = ROT[piece.rotation];
    const transformed = {
      x: pivot.x + x * rotation.cos - y * rotation.sin,
      y: pivot.y + x * rotation.sin + y * rotation.cos,
    };
    if (!includeTranslate) return transformed;
    return {
      x: piece.x + transformed.x * state.layout.scale,
      y: piece.y + transformed.y * state.layout.scale,
    };
  }

  function worldPoint(point, piece) {
    return transformedPoint(point, piece, true);
  }

  function transformedOrientation(triangle, piece) {
    const vertices = triangle.vertices.map((point) => transformedPoint(point, piece, false));
    const ys = vertices.map((point) => point.y);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const topCount = ys.filter((value) => Math.abs(value - minY) < 0.000001).length;
    const bottomCount = ys.filter((value) => Math.abs(value - maxY) < 0.000001).length;
    return bottomCount >= topCount ? "up" : "down";
  }

  function transformedPieceBounds(definition, rotation, flipped) {
    const temp = { definition, rotation, flipped, x: 0, y: 0 };
    const points = definition.triangles.flatMap((triangle) =>
      triangle.vertices.map((point) => transformedPoint(point, temp, false)),
    );
    return boundsForPoints(points);
  }

  function pieceWorldBounds(piece) {
    return boundsForPoints(
      piece.definition.triangles.flatMap((triangle) => triangle.vertices.map((point) => worldPoint(point, piece))),
    );
  }

  function boundsForPoints(points) {
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    return {
      minX,
      maxX,
      minY,
      maxY,
      width: maxX - minX,
      height: maxY - minY,
    };
  }

  function polygonBounds(vertices) {
    return boundsForPoints(vertices);
  }

  function pathPolygon(ctx, vertices) {
    ctx.beginPath();
    ctx.moveTo(vertices[0].x, vertices[0].y);
    for (let index = 1; index < vertices.length; index += 1) {
      ctx.lineTo(vertices[index].x, vertices[index].y);
    }
    ctx.closePath();
  }

  function pointInPolygon(x, y, vertices) {
    let inside = false;
    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i, i += 1) {
      const xi = vertices[i].x;
      const yi = vertices[i].y;
      const xj = vertices[j].x;
      const yj = vertices[j].y;
      const intersects = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;
      if (intersects) inside = !inside;
    }
    return inside;
  }

  function edgesFor(vertices) {
    return [
      edgeKey(vertices[0], vertices[1]),
      edgeKey(vertices[1], vertices[2]),
      edgeKey(vertices[2], vertices[0]),
    ];
  }

  function edgeKey(a, b) {
    const one = pointKey(a);
    const two = pointKey(b);
    return one < two ? `${one}|${two}` : `${two}|${one}`;
  }

  function pointKey(point) {
    return `${Math.round(point.x * 100000)}:${Math.round(point.y * 100000)}`;
  }

  function scalePoint(point, scale, offsetX, offsetY) {
    return {
      x: point.x * scale + offsetX,
      y: point.y * scale + offsetY,
    };
  }

  function positiveModulo(value, divisor) {
    return ((value % divisor) + divisor) % divisor;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function formatBoardNumber(number) {
    return String(number);
  }

  function formatTime(ms) {
    const totalMs = Math.max(0, Math.floor(ms));
    const minutes = Math.floor(totalMs / 60000);
    const seconds = Math.floor((totalMs % 60000) / 1000);
    const millis = totalMs % 1000;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}.${String(millis).padStart(3, "0")}`;
  }

  function formatTimeWithoutMillis(ms) {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
})();
