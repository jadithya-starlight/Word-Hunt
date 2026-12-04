/**
 * script.js
 * ------------------------------------------------------------
 * Controller for the Word Hunt 4x4 Solver & Board Generator:
 *   - loads dictionary.json via fetch()
 *   - builds and manages the interactive 4x4 letter grid
 *   - handles difficulty selection (Easy / Medium / Hard)
 *   - runs board generation, solving, and 60-second round timer
 *   - renders clickable word chips and highlights 8-direction paths
 */

import {
  BOARD_SIZE,
  MIN_WORD_LENGTH,
  solveBoardWithPaths,
  findWordPath,
  scoreWord,
  scoreWords,
} from "./solver.js";
import {
  createRandomBoard,
  generateBoard,
  DEFAULT_GENERATOR_OPTIONS,
} from "./boardGenerator.js";

/* ---------- Constants ---------- */

const DICTIONARY_URL = "./dictionary.json";
const ROUND_DURATION_SECONDS = 60;
const BEST_SCORE_STORAGE_KEY = "wordHuntBestScore";

const DIFFICULTY_MIN_WORDS = {
  easy: 12,
  medium: 22,
  hard: 34,
};

const STARTING_BOARD = [
  "W", "O", "R", "D",
  "H", "U", "N", "T",
  "S", "T", "A", "R",
  "E", "L", "M", "S",
];

/* ---------- Application State ---------- */

const state = {
  board: [...STARTING_BOARD],
  dictionary: [],
  dictionaryReady: false,
  busy: false,
  difficulty: "medium",
  words: [],
  wordPaths: {},
  selectedWord: null,
  bestScore: loadBestScore(),
  secondsRemaining: ROUND_DURATION_SECONDS,
  timerId: null,
};

const elements = {};

/* ============================================================
   1. START UP
   ============================================================ */

init();

async function init() {
  buildBoardGrid(document.querySelector("#board-grid"));
  cacheElements();
  bindEvents();
  resetResults();
  renderTimer();
  renderBestScore();
  paintBoard();
  setBusy(true);
  setEmptyState("Loading dictionary…");

  try {
    await loadDictionary();
    state.dictionaryReady = true;
    setEmptyState(
      `Dictionary ready (${state.dictionary.length.toLocaleString()} words). ` +
        `Edit tiles or click Generate New Board, then press Solve Board.`
    );
  } catch (error) {
    setEmptyState("Dictionary unavailable.");
    showError(
      `${error.message} Make sure all project files are in the same folder and ` +
        `serve the project through a local server rather than opening index.html directly.`
    );
  } finally {
    setBusy(false);
  }
}

function cacheElements() {
  elements.boardStage = document.querySelector(".board-stage");
  elements.boardGrid = document.querySelector("#board-grid");
  elements.pathOverlay = document.querySelector("#path-overlay");
  elements.difficultyControl = document.querySelector("#difficulty-control");
  elements.difficultyButtons = Array.from(
    document.querySelectorAll(".segment-btn")
  );
  elements.generateButton = document.querySelector("#generate-button");
  elements.solveButton = document.querySelector("#solve-button");
  elements.clearButton = document.querySelector("#clear-button");
  elements.wordList = document.querySelector("#word-list");
  elements.emptyState = document.querySelector("#empty-state");
  elements.wordCount = document.querySelector("#word-count");
  elements.foundCountBadge = document.querySelector("#found-count-badge");
  elements.totalScore = document.querySelector("#total-score");
  elements.roundTimer = document.querySelector("#round-timer");
  elements.bestScore = document.querySelector("#best-score");
  elements.statusMessage = document.querySelector("#status-message");
  elements.errorMessage = document.querySelector("#error-message");
  elements.cells = Array.from(elements.boardGrid.querySelectorAll(".cell"));
}

function buildBoardGrid(container) {
  const fragment = document.createDocumentFragment();

  for (let index = 0; index < BOARD_SIZE * BOARD_SIZE; index += 1) {
    const input = document.createElement("input");
    input.type = "text";
    input.className = "cell";
    input.maxLength = 1;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.inputMode = "text";
    input.dataset.index = String(index);
    input.setAttribute("role", "gridcell");
    input.setAttribute(
      "aria-label",
      `Row ${Math.floor(index / BOARD_SIZE) + 1}, column ${(index % BOARD_SIZE) + 1}`
    );
    fragment.append(input);
  }

  container.append(fragment);
}

function bindEvents() {
  elements.boardGrid.addEventListener("input", handleCellInput);
  elements.boardGrid.addEventListener("keydown", handleCellKeydown);
  elements.boardGrid.addEventListener("focusin", handleCellFocus);
  elements.boardGrid.addEventListener("focusout", handleCellBlur);

  elements.difficultyControl.addEventListener("click", handleDifficultyClick);
  elements.generateButton.addEventListener("click", generateNewBoard);
  elements.solveButton.addEventListener("click", solveCurrentBoard);
  elements.clearButton.addEventListener("click", clearBoard);
  elements.wordList.addEventListener("click", handleWordChipClick);

  window.addEventListener("resize", () => {
    if (state.selectedWord) {
      drawPathOverlay(state.wordPaths[state.selectedWord] || []);
    }
  });
}

/* ============================================================
   2. DICTIONARY LOADING
   ============================================================ */

async function loadDictionary() {
  let response;

  try {
    response = await fetch(DICTIONARY_URL, { cache: "no-cache" });
  } catch (error) {
    throw new Error("Could not reach dictionary.json.");
  }

  if (!response.ok) {
    throw new Error(`Could not load dictionary.json (HTTP ${response.status}).`);
  }

  let data;
  try {
    data = await response.json();
  } catch (error) {
    throw new Error("dictionary.json is not valid JSON.");
  }

  const rawWords = Array.isArray(data) ? data : data && data.words;
  if (!Array.isArray(rawWords)) {
    throw new Error('dictionary.json must contain a "words" array.');
  }

  const cleaned = rawWords
    .filter((word) => typeof word === "string")
    .map((word) => word.trim().toUpperCase())
    .filter((word) => word.length >= MIN_WORD_LENGTH && /^[A-Z]+$/.test(word));

  if (cleaned.length === 0) {
    throw new Error("dictionary.json did not contain any usable words.");
  }

  state.dictionary = Array.from(new Set(cleaned));
  return state.dictionary;
}

/* ============================================================
   3. BOARD INPUT & DIFFICULTY
   ============================================================ */

function paintBoard() {
  elements.cells.forEach((cell, index) => {
    const letter = state.board[index] || "";
    cell.value = letter;
    cell.classList.toggle("is-empty", letter === "");
  });
}

function readBoardFromInputs() {
  state.board = elements.cells.map((cell) =>
    (cell.value || "").trim().toUpperCase()
  );
  return state.board;
}

function handleCellInput(event) {
  const input = event.target;
  if (!input.classList.contains("cell")) return;

  clearSelectedWord();

  const letter = input.value.replace(/[^a-zA-Z]/g, "").slice(-1).toUpperCase();
  input.value = letter;
  input.classList.toggle("is-empty", letter === "");

  const index = Number(input.dataset.index);
  state.board[index] = letter;

  if (letter !== "") {
    const next = elements.cells[index + 1];
    if (next) next.focus();
  }
}

function handleCellKeydown(event) {
  const input = event.target;
  if (!input.classList.contains("cell")) return;

  const index = Number(input.dataset.index);
  const row = Math.floor(index / BOARD_SIZE);
  const column = index % BOARD_SIZE;

  let nextIndex = null;

  switch (event.key) {
    case "ArrowRight":
      nextIndex = column < BOARD_SIZE - 1 ? index + 1 : index;
      break;
    case "ArrowLeft":
      nextIndex = column > 0 ? index - 1 : index;
      break;
    case "ArrowDown":
      nextIndex = row < BOARD_SIZE - 1 ? index + BOARD_SIZE : index;
      break;
    case "ArrowUp":
      nextIndex = row > 0 ? index - BOARD_SIZE : index;
      break;
    case "Backspace":
      clearSelectedWord();
      if (input.value === "" && index > 0) {
        event.preventDefault();
        const previous = elements.cells[index - 1];
        previous.focus();
        previous.value = "";
        previous.classList.add("is-empty");
        state.board[index - 1] = "";
      }
      return;
    case "Enter":
      event.preventDefault();
      solveCurrentBoard();
      return;
    case "Delete":
      clearSelectedWord();
      input.value = "";
      input.classList.add("is-empty");
      state.board[index] = "";
      return;
    default:
      return;
  }

  event.preventDefault();
  if (nextIndex !== null) {
    elements.cells[nextIndex].focus();
    elements.cells[nextIndex].select();
  }
}

function handleCellFocus(event) {
  if (event.target.classList.contains("cell")) {
    event.target.classList.add("is-active");
    event.target.select();
  }
}

function handleCellBlur(event) {
  event.target.classList.remove("is-active");
}

function handleDifficultyClick(event) {
  const button = event.target.closest(".segment-btn");
  if (!button || state.busy) return;

  const difficulty = button.dataset.difficulty;
  if (!difficulty || !(difficulty in DIFFICULTY_MIN_WORDS)) return;

  state.difficulty = difficulty;
  elements.difficultyButtons.forEach((btn) => {
    const active = btn.dataset.difficulty === difficulty;
    btn.classList.toggle("is-active", active);
    btn.setAttribute("aria-checked", String(active));
  });
}

/* ============================================================
   4. ACTIONS
   ============================================================ */

async function solveCurrentBoard() {
  if (state.busy) return;

  if (!state.dictionaryReady) {
    showError("The dictionary is not loaded yet. Please wait a moment.");
    return;
  }

  const board = readBoardFromInputs();
  const missing = board.findIndex((letter) => !/^[A-Z]$/.test(letter));
  if (missing !== -1) {
    showError(
      `Cell ${missing + 1} is empty or invalid. Fill all 16 tiles with letters A–Z, or click Generate New Board.`
    );
    elements.cells[missing].focus();
    return;
  }

  clearMessages();
  clearSelectedWord();
  stopTimer();
  setBusy(true);
  showStatus("Searching the board…", "loading");

  try {
    await nextFrame();
    const { words, paths } = solveBoardWithPaths(board, state.dictionary);
    hideStatus();
    renderWords(words, paths);

    if (words.length === 0) {
      setEmptyState(
        "No valid words found on this board. Try different letters or generate a new board."
      );
    }
  } catch (error) {
    hideStatus();
    showError(error.message || "Something went wrong while solving the board.");
  } finally {
    setBusy(false);
  }
}

async function generateNewBoard() {
  if (state.busy) return;

  if (!state.dictionaryReady) {
    showError("The dictionary is not loaded yet. Please wait a moment.");
    return;
  }

  const minWords =
    DIFFICULTY_MIN_WORDS[state.difficulty] ?? DEFAULT_GENERATOR_OPTIONS.minWords;

  clearMessages();
  clearSelectedWord();
  setBusy(true);
  showStatus(`Generating a ${state.difficulty} board…`, "loading");

  try {
    await nextFrame();

    const result = generateBoard(state.dictionary, {
      minWords,
      maxAttempts: DEFAULT_GENERATOR_OPTIONS.maxAttempts,
    });

    state.board = result.board.flat().map((letter) => letter.toUpperCase());
    paintBoard();

    const { words, paths } = solveBoardWithPaths(state.board, state.dictionary);
    hideStatus();
    renderWords(words, paths);
    startRoundTimer();

    if (!result.success) {
      showError(result.message);
    }
  } catch (error) {
    hideStatus();
    showError(error.message || "Could not generate a board.");
  } finally {
    setBusy(false);
  }
}

function clearBoard() {
  if (state.busy) return;

  clearSelectedWord();
  resetTimer();
  state.board = Array(BOARD_SIZE * BOARD_SIZE).fill("");
  paintBoard();
  resetResults();
  clearMessages();

  if (state.dictionaryReady) {
    setEmptyState(
      "Board cleared. Type 16 letters or click Generate New Board to play."
    );
  }
  elements.cells[0].focus();
}

/* ============================================================
   5. RENDERING & PATH HIGHLIGHTING
   ============================================================ */

function renderWords(words, paths = {}) {
  state.words = words;
  state.wordPaths = paths;

  elements.wordList.replaceChildren();
  const fragment = document.createDocumentFragment();

  words.forEach((word) => {
    const item = document.createElement("li");
    item.className = "word-item";

    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "word-chip";
    chip.dataset.word = word;
    chip.setAttribute("aria-pressed", "false");

    const points = scoreWord(word);
    chip.title = `${word} (${word.length} letters, ${points} pt${points === 1 ? "" : "s"})`;

    const text = document.createElement("span");
    text.textContent = word;

    const pts = document.createElement("span");
    pts.className = "word-pts";
    pts.textContent = `+${points}`;

    chip.append(text, pts);
    item.append(chip);
    fragment.append(item);
  });

  elements.wordList.append(fragment);
  elements.emptyState.hidden = words.length > 0;
  updateStats(words);
}

function updateStats(words) {
  const totalScore = scoreWords(words);

  elements.wordCount.textContent = String(words.length);
  elements.foundCountBadge.textContent = String(words.length);
  elements.totalScore.textContent = String(totalScore);

  if (totalScore > state.bestScore) {
    state.bestScore = totalScore;
    saveBestScore(totalScore);
    renderBestScore();
  }
}

function resetResults() {
  state.words = [];
  state.wordPaths = {};
  state.selectedWord = null;
  elements.wordList.replaceChildren();
  elements.emptyState.hidden = false;
  elements.wordCount.textContent = "0";
  elements.foundCountBadge.textContent = "0";
  elements.totalScore.textContent = "0";
}

function handleWordChipClick(event) {
  const chip = event.target.closest(".word-chip");
  if (!chip) return;

  const word = chip.dataset.word;
  if (!word) return;

  if (state.selectedWord === word) {
    clearSelectedWord();
    return;
  }

  selectWord(word);
}

function selectWord(word) {
  state.selectedWord = word;

  const chips = elements.wordList.querySelectorAll(".word-chip");
  chips.forEach((chip) => {
    const active = chip.dataset.word === word;
    chip.classList.toggle("is-selected", active);
    chip.setAttribute("aria-pressed", String(active));
  });

  let path = state.wordPaths[word];
  if (!path) {
    path = findWordPath(state.board, word) || [];
    state.wordPaths[word] = path;
  }

  highlightBoardPath(path);
}

function clearSelectedWord() {
  state.selectedWord = null;
  const chips = elements.wordList.querySelectorAll(".word-chip.is-selected");
  chips.forEach((chip) => {
    chip.classList.remove("is-selected");
    chip.setAttribute("aria-pressed", "false");
  });
  highlightBoardPath([]);
}

function highlightBoardPath(path) {
  elements.cells.forEach((cell) => {
    cell.classList.remove("is-path", "is-path-start");
  });

  if (!path || path.length === 0) {
    elements.pathOverlay.replaceChildren();
    return;
  }

  path.forEach((cellIndex, step) => {
    const cell = elements.cells[cellIndex];
    if (!cell) return;
    cell.classList.add("is-path");
    if (step === 0) {
      cell.classList.add("is-path-start");
    }
  });

  drawPathOverlay(path);
}

function drawPathOverlay(path) {
  const svg = elements.pathOverlay;
  svg.replaceChildren();

  if (!path || path.length < 2) return;

  const width = elements.boardStage.clientWidth;
  const height = elements.boardStage.clientHeight;
  if (!width || !height) return;

  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);

  const stageRect = elements.boardStage.getBoundingClientRect();
  const points = path
    .map((cellIndex) => {
      const cell = elements.cells[cellIndex];
      if (!cell) return null;
      const rect = cell.getBoundingClientRect();
      const x = rect.left - stageRect.left + rect.width / 2;
      const y = rect.top - stageRect.top + rect.height / 2;
      return { x, y };
    })
    .filter(Boolean);

  if (points.length < 2) return;

  const ns = "http://www.w3.org/2000/svg";

  const defs = document.createElementNS(ns, "defs");
  const grad = document.createElementNS(ns, "linearGradient");
  grad.setAttribute("id", "wordPathGrad");
  grad.setAttribute("x1", "0%");
  grad.setAttribute("y1", "0%");
  grad.setAttribute("x2", "100%");
  grad.setAttribute("y2", "100%");

  const stop1 = document.createElementNS(ns, "stop");
  stop1.setAttribute("offset", "0%");
  stop1.setAttribute("stop-color", "#818CF8");

  const stop2 = document.createElementNS(ns, "stop");
  stop2.setAttribute("offset", "100%");
  stop2.setAttribute("stop-color", "#C084FC");

  grad.append(stop1, stop2);
  defs.append(grad);

  const polyline = document.createElementNS(ns, "polyline");
  polyline.setAttribute("class", "path-line");
  polyline.setAttribute(
    "points",
    points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")
  );

  const startDot = document.createElementNS(ns, "circle");
  startDot.setAttribute("class", "path-dot");
  startDot.setAttribute("cx", points[0].x.toFixed(1));
  startDot.setAttribute("cy", points[0].y.toFixed(1));
  startDot.setAttribute("r", "5");

  svg.append(defs, polyline, startDot);
}

/* ============================================================
   6. TIMER & BEST SCORE
   ============================================================ */

function startRoundTimer() {
  stopTimer();
  state.secondsRemaining = ROUND_DURATION_SECONDS;
  renderTimer();

  state.timerId = setInterval(() => {
    if (state.secondsRemaining <= 1) {
      state.secondsRemaining = 0;
      stopTimer();
      renderTimer();
      return;
    }
    state.secondsRemaining -= 1;
    renderTimer();
  }, 1000);
}

function stopTimer() {
  if (state.timerId !== null) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function resetTimer() {
  stopTimer();
  state.secondsRemaining = ROUND_DURATION_SECONDS;
  renderTimer();
}

function renderTimer() {
  const minutes = Math.floor(state.secondsRemaining / 60);
  const seconds = state.secondsRemaining % 60;
  elements.roundTimer.textContent = `${minutes}:${String(seconds).padStart(2, "0")}`;
  elements.roundTimer.classList.toggle(
    "is-low-time",
    state.secondsRemaining > 0 && state.secondsRemaining <= 10
  );
}

function renderBestScore() {
  elements.bestScore.textContent = String(state.bestScore);
}

function loadBestScore() {
  try {
    const saved = Number(localStorage.getItem(BEST_SCORE_STORAGE_KEY));
    return Number.isFinite(saved) && saved > 0 ? saved : 0;
  } catch {
    return 0;
  }
}

function saveBestScore(score) {
  try {
    localStorage.setItem(BEST_SCORE_STORAGE_KEY, String(score));
  } catch {
    // Ignore storage errors in private browsing or restricted environments.
  }
}

/* ============================================================
   7. HELPERS
   ============================================================ */

function setBusy(isBusy) {
  state.busy = isBusy;
  elements.solveButton.disabled = isBusy;
  elements.generateButton.disabled = isBusy;
  elements.clearButton.disabled = isBusy;
  elements.difficultyButtons.forEach((btn) => {
    btn.disabled = isBusy;
  });
}

function setEmptyState(message) {
  elements.emptyState.textContent = message;
}

function showStatus(message, tone = "info") {
  elements.statusMessage.textContent = message;
  elements.statusMessage.classList.toggle("is-success", tone === "success");
  elements.statusMessage.classList.toggle("is-loading", tone === "loading");
  elements.statusMessage.hidden = false;
}

function hideStatus() {
  elements.statusMessage.hidden = true;
}

function showError(message) {
  elements.errorMessage.textContent = message;
  elements.errorMessage.hidden = false;
  hideStatus();
}

function clearMessages() {
  hideStatus();
  elements.errorMessage.hidden = true;
  elements.errorMessage.textContent = "";
}

function nextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  });
}

window.wordHunt = { state, createRandomBoard };
