/**
 * solver.js
 * ------------------------------------------------------------
 * The "brain" of the project.
 *
 * This file knows nothing about the page, the buttons or the DOM.
 * It only knows about boards, dictionaries and the depth-first
 * search (DFS) algorithm.
 *
 * Exports:
 *   BOARD_SIZE          -> 4 (the board is 4 x 4)
 *   MIN_WORD_LENGTH     -> 3 (shortest word we accept)
 *   validateBoard()     -> friendly check for the UI
 *   flattenBoard()      -> turns any board shape into 16 letters
 *   solveBoard()        -> returns every valid, unique word on a board
 *   solveBoardWithPaths() -> returns { words, paths } with cell index paths
 *   findWordPath()      -> returns cell index path for a single word
 *   scoreWord()         -> points for one word
 *   scoreWords()        -> points for a whole list of words
 */

export const BOARD_SIZE = 4;
export const MIN_WORD_LENGTH = 3;

/**
 * The eight directions a word may travel from any cell:
 * up, down, left, right and the four diagonals.
 * Each pair is [rowChange, columnChange].
 */
const NEIGHBOUR_OFFSETS = [
  [-1, -1], [-1, 0], [-1, 1], // top-left,   top,    top-right
  [0, -1], [0, 1],            // left,              right
  [1, -1], [1, 0], [1, 1],    // bottom-left, bottom, bottom-right
];

/**
 * Turns many possible board shapes into one predictable shape:
 * a flat array of 16 uppercase letters.
 *
 * Accepted input:
 *   ["W", "O", "R", ...]                 (flat array, 16 items)
 *   ["WORD", "HUNT", "SOLV", "ERAB"]     (array of 4 strings)
 *   [["W","O","R","D"], ...]             (array of 4 arrays)
 *   ["W","O","R", ...] with lowercase    (we uppercase it)
 *
 * Throws an Error with a readable message when the board is wrong.
 */
export function flattenBoard(board) {
  if (!Array.isArray(board)) {
    throw new Error("The board must be an array of 16 letters.");
  }

  // Case 1: four rows (each row is a string or an array of letters).
  if (
    board.length === BOARD_SIZE &&
    board.every((row) => typeof row === "string" || Array.isArray(row))
  ) {
    const letters = board.flatMap((row) =>
      typeof row === "string" ? row.split("") : row
    );
    return checkAndCleanLetters(letters);
  }

  // Case 2: a flat list of 16 letters.
  return checkAndCleanLetters(board);
}

/**
 * Shared validation for whatever flattenBoard() produced.
 * Uppercases everything and rejects anything that is not A-Z.
 */
function checkAndCleanLetters(letters) {
  if (letters.length !== BOARD_SIZE * BOARD_SIZE) {
    throw new Error(
      `A board needs exactly ${BOARD_SIZE * BOARD_SIZE} letters (4 rows of 4). ` +
        `Received ${letters.length}.`
    );
  }

  const cleaned = letters.map((letter) =>
    String(letter ?? "").trim().toUpperCase()
  );

  const badIndex = cleaned.findIndex((letter) => !/^[A-Z]$/.test(letter));
  if (badIndex !== -1) {
    throw new Error(
      `Every cell must contain one letter A-Z. Cell ${badIndex + 1} is invalid.`
    );
  }

  return cleaned;
}

/**
 * A safe, non-throwing check that the UI can call before solving.
 * Returns { valid: true } or { valid: false, message: "..." }.
 */
export function validateBoard(board) {
  try {
    flattenBoard(board);
    return { valid: true, message: "" };
  } catch (error) {
    return { valid: false, message: error.message };
  }
}

/**
 * Turns the flat 16-letter list into a 4 x 4 grid so we can
 * talk about rows and columns while searching.
 */
function toGrid(letters) {
  const grid = [];
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    grid.push(letters.slice(row * BOARD_SIZE, row * BOARD_SIZE + BOARD_SIZE));
  }
  return grid;
}

/**
 * Builds a Set of dictionary words so lookups are O(1) instead of
 * scanning a long array for every path we try.
 * Also records the longest word so the search can stop early.
 */
function buildDictionary(dictionaryWords) {
  let words = dictionaryWords;

  // Allow either a plain array or an object like dictionary.json.
  if (!Array.isArray(words) && words && Array.isArray(words.words)) {
    words = words.words;
  }
  if (!(words instanceof Set) && !Array.isArray(words)) {
    throw new Error("The dictionary must be an array or a Set of words.");
  }

  const wordSet = new Set();
  const prefixSet = new Set();
  let maxLength = 0;

  for (const entry of words) {
    if (typeof entry !== "string") continue;
    const word = entry.trim().toUpperCase();
    if (word.length < MIN_WORD_LENGTH) continue;
    wordSet.add(word);
    if (word.length > maxLength) maxLength = word.length;
    for (let len = 1; len <= word.length; len += 1) {
      prefixSet.add(word.slice(0, len));
    }
  }

  return { wordSet, prefixSet, maxLength };
}

/**
 * Finds every valid word on a 4 x 4 board along with one valid cell-index path
 * for each discovered word.
 *
 * @param {Array} board            - any shape flattenBoard() accepts
 * @param {Array|Set} dictionary   - list of uppercase dictionary words
 * @returns {{ words: string[], paths: Object<string, number[]> }}
 */
export function solveBoardWithPaths(board, dictionary) {
  const letters = flattenBoard(board); // throws a friendly error if invalid
  const grid = toGrid(letters);
  const { wordSet, prefixSet, maxLength } = buildDictionary(dictionary);

  if (wordSet.size === 0) {
    return { words: [], paths: {} };
  }

  const foundPaths = new Map(); // prevents duplicate results & keeps cell path

  // visited[row][col] is true while that cell is part of the current word.
  const visited = Array.from({ length: BOARD_SIZE }, () =>
    Array(BOARD_SIZE).fill(false)
  );
  const currentPath = [];

  /**
   * Recursive depth-first search from one cell.
   * `prefix` is the word built so far (not including this cell yet).
   */
  function searchFrom(row, column, prefix) {
    const word = prefix + grid[row][column];
    if (!prefixSet.has(word)) {
      return;
    }

    const cellIndex = row * BOARD_SIZE + column;
    visited[row][column] = true; // mark this cell as used
    currentPath.push(cellIndex);

    if (word.length >= MIN_WORD_LENGTH && wordSet.has(word) && !foundPaths.has(word)) {
      foundPaths.set(word, [...currentPath]);
    }

    // No dictionary word is longer than maxLength, so deeper paths are pointless.
    if (word.length < maxLength) {
      for (const [rowOffset, columnOffset] of NEIGHBOUR_OFFSETS) {
        const nextRow = row + rowOffset;
        const nextColumn = column + columnOffset;

        const insideBoard =
          nextRow >= 0 &&
          nextRow < BOARD_SIZE &&
          nextColumn >= 0 &&
          nextColumn < BOARD_SIZE;

        if (insideBoard && !visited[nextRow][nextColumn]) {
          searchFrom(nextRow, nextColumn, word);
        }
      }
    }

    currentPath.pop();
    visited[row][column] = false; // backtracking: free the cell again
  }

  // A word may start on any cell.
  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let column = 0; column < BOARD_SIZE; column += 1) {
      searchFrom(row, column, "");
    }
  }

  // Longest words first, then alphabetical, so the best results lead the list.
  const words = Array.from(foundPaths.keys()).sort(
    (a, b) => b.length - a.length || a.localeCompare(b)
  );
  const paths = Object.fromEntries(foundPaths);

  return { words, paths };
}

/**
 * Finds a valid 8-direction path of cell indices (0..15) for a single word.
 */
export function findWordPath(board, targetWord) {
  const word = String(targetWord ?? "").trim().toUpperCase();
  if (!word) return null;

  const letters = flattenBoard(board);
  const grid = toGrid(letters);
  const visited = Array.from({ length: BOARD_SIZE }, () =>
    Array(BOARD_SIZE).fill(false)
  );
  const path = [];

  function dfs(row, column, depth) {
    if (grid[row][column] !== word[depth]) return false;

    visited[row][column] = true;
    path.push(row * BOARD_SIZE + column);

    if (depth === word.length - 1) {
      return true;
    }

    for (const [rowOffset, columnOffset] of NEIGHBOUR_OFFSETS) {
      const nextRow = row + rowOffset;
      const nextColumn = column + columnOffset;
      const insideBoard =
        nextRow >= 0 &&
        nextRow < BOARD_SIZE &&
        nextColumn >= 0 &&
        nextColumn < BOARD_SIZE;

      if (insideBoard && !visited[nextRow][nextColumn]) {
        if (dfs(nextRow, nextColumn, depth + 1)) {
          return true;
        }
      }
    }

    path.pop();
    visited[row][column] = false;
    return false;
  }

  for (let row = 0; row < BOARD_SIZE; row += 1) {
    for (let column = 0; column < BOARD_SIZE; column += 1) {
      if (dfs(row, column, 0)) {
        return path;
      }
    }
  }

  return null;
}

/**
 * Finds every valid word on a 4 x 4 board.
 *
 * How it works:
 *   1. Start from every one of the 16 cells.
 *   2. Walk to unvisited neighbours, building a word letter by letter.
 *   3. If the word is in the dictionary and has 3+ letters, keep it.
 *   4. Undo the last step (backtrack) and try the next neighbour.
 *
 * @param {Array} board            - any shape flattenBoard() accepts
 * @param {Array|Set} dictionary   - list of uppercase dictionary words
 * @returns {string[]} all unique words, longest first
 */
export function solveBoard(board, dictionary) {
  return solveBoardWithPaths(board, dictionary).words;
}

/**
 * Word Hunt style points:
 *   3 letters -> 1, 4 -> 2, 5 -> 3, 6 -> 4, 7 -> 5, 8+ -> 6
 */
export function scoreWord(word) {
  const length = String(word ?? "").trim().length;
  if (length < MIN_WORD_LENGTH) return 0;
  return Math.min(length - 2, 6);
}

/**
 * Adds up the points of every word in a list.
 */
export function scoreWords(words) {
  if (!Array.isArray(words)) return 0;
  return words.reduce((total, word) => total + scoreWord(word), 0);
}
