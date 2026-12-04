/**
 * boardGenerator.js
 * ------------------------------------------------------------
 * Creates random 4 x 4 boards and keeps the first one that
 * contains enough valid words.
 *
 * Like solver.js, this file never touches the DOM. It imports the
 * solver, does the work, and returns plain data.
 *
 * Exports:
 *   DEFAULT_GENERATOR_OPTIONS -> { minWords, maxAttempts }
 *   pickWeightedLetter()
 *   createRandomBoard()
 *   generateBoard()
 */

import { BOARD_SIZE, solveBoard } from "./solver.js";

export const DEFAULT_GENERATOR_OPTIONS = {
  minWords: 12,
  maxAttempts: 100,
};

/**
 * Letter weights roughly based on how often each letter appears in
 * English words (plus small boosts for letters that make short words).
 * Bigger number = more likely to be picked.
 *
 * Picking letters with equal probability produces boards full of
 * Q, X and Z that contain almost no words, so we weight them instead.
 */
const LETTER_WEIGHTS = {
  A: 82, B: 15, C: 28, D: 43, E: 127, F: 22, G: 20, H: 61, I: 70,
  J: 2, K: 8, L: 40, M: 24, N: 67, O: 75, P: 19, Q: 1, R: 60,
  S: 63, T: 91, U: 28, V: 10, W: 24, X: 2, Y: 20, Z: 1,
};

/**
 * Flattened "bag" of letters. A letter with weight 82 appears
 * 82 times in the bag, so it is 82 times more likely than weight 1.
 * Built once when the module loads.
 */
const LETTER_BAG = (() => {
  const bag = [];
  for (const [letter, weight] of Object.entries(LETTER_WEIGHTS)) {
    for (let i = 0; i < weight; i += 1) {
      bag.push(letter);
    }
  }
  return bag;
})();

/**
 * Picks one letter using the weighted bag.
 * `random` can be swapped out for testing.
 */
export function pickWeightedLetter(random = Math.random) {
  const index = Math.floor(random() * LETTER_BAG.length);
  return LETTER_BAG[index];
}

/**
 * Builds a fresh random 4 x 4 board.
 * Returns an array of 4 rows, each row an array of 4 letters,
 * for example [["W","O","R","D"], ...].
 */
export function createRandomBoard(random = Math.random) {
  const board = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    const letters = [];
    for (let column = 0; column < BOARD_SIZE; column += 1) {
      letters.push(pickWeightedLetter(random));
    }
    board.push(letters);
  }
  return board;
}

/**
 * Generates boards until one has at least `minWords` valid words.
 *
 * @param {Array|Set} dictionary - the loaded dictionary words
 * @param {{minWords?: number, maxAttempts?: number}} options
 * @returns {{
 *   success: boolean,
 *   board: string[][],
 *   words: string[],
 *   attempts: number,
 *   minWords: number,
 *   message: string
 * }}
 */
export function generateBoard(dictionary, options = {}) {
  const settings = { ...DEFAULT_GENERATOR_OPTIONS, ...options };
  const minWords = Number(settings.minWords);
  const maxAttempts = Number(settings.maxAttempts);

  if (!Number.isFinite(minWords) || minWords < 1) {
    throw new Error("Minimum words must be a number of at least 1.");
  }
  if (!Number.isFinite(maxAttempts) || maxAttempts < 1) {
    throw new Error("Maximum attempts must be a number of at least 1.");
  }
  if (!dictionary) {
    throw new Error("A dictionary is required to generate a board.");
  }

  // Remember the strongest board in case no board reaches the target.
  let best = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const board = createRandomBoard();
    const words = solveBoard(board, dictionary);

    if (!best || words.length > best.words.length) {
      best = { board, words, attempts: attempt };
    }

    if (words.length >= minWords) {
      return {
        success: true,
        board,
        words,
        attempts: attempt,
        minWords,
        message:
          `Found a board with ${words.length} words ` +
          `after ${attempt} attempt${attempt === 1 ? "" : "s"}.`,
      };
    }
  }

  // Nothing reached the target: report it clearly and still show the best try.
  return {
    success: false,
    board: best.board,
    words: best.words,
    attempts: maxAttempts,
    minWords,
    message:
      `Tried ${maxAttempts} random boards but none had ${minWords} or more words. ` +
      `The best board had ${best.words.length} words. ` +
      `Try a lower minimum, or press Generate again.`,
  };
}
