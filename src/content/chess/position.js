import { Chess, DEFAULT_POSITION, validateFen } from "chess.js";

export const BOARD_SELECTOR = "wc-chess-board, chess-board";
export const LIST_SELECTOR = "wc-move-list, wc-simple-move-list, wc-vertical-move-list, .play-controller-movelist, .move-list";
const MOVE_SELECTOR = "[data-node], .node";
const START_PLACEMENT = placementOf(DEFAULT_POSITION);
const FILES = "abcdefgh";

function placementOf(fen) {
  return fen.split(" ", 1)[0];
}

export function formatSuggestedMove(fen, move) {
  const from = move.slice(0, 2);
  const to = move.slice(2, 4);
  const promotion = move[4];
  try {
    return new Chess(fen).move({ from, to, promotion }).san;
  } catch {
    return `${from} → ${to}${promotion ? `=${promotion.toUpperCase()}` : ""}`;
  }
}

function readBoard(board) {
  const squares = new Map();
  for (const piece of board.querySelectorAll(".piece")) {
    const classes = [...piece.classList];
    const square = classes.find((token) => /^square-[1-8]{2}$/.test(token));
    const code = classes.find((token) => /^[wb][pnbrqk]$/.test(token));
    if (!square || !code) continue;
    const key = square.slice(-2);
    if (squares.has(key)) return null;
    squares.set(key, code[0] === "w" ? code[1].toUpperCase() : code[1]);
  }
  const pieces = [...squares.values()];
  if (pieces.filter((piece) => piece === "K").length !== 1 ||
      pieces.filter((piece) => piece === "k").length !== 1) return null;

  const layout = Array.from({ length: 8 }, (_, row) =>
    Array.from({ length: 8 }, (_, file) => squares.get(`${file + 1}${8 - row}`) || "1")
      .join("")
      .replace(/1+/g, (empty) => String(empty.length))
  ).join("/");
  return { layout, squares };
}

function readLastMove(board, squares) {
  // Focus Mode removes the timeline, but Chess.com still marks the last move.
  const marked = [...board.querySelectorAll('.highlight[data-test-type="highlight"]')]
    .map((node) => [...node.classList].find((token) => /^square-[1-8]{2}$/.test(token))?.slice(-2));
  if (marked.length !== 2 || marked.some((square) => !square)) return null;
  const from = marked.find((square) => !squares.has(square));
  const to = marked.find((square) => squares.has(square));
  if (!from || !to) return null;

  const piece = squares.get(to);
  const turn = piece === piece.toUpperCase() ? "b" : "w";
  const file = FILES[Number(to[0]) - 1];
  const doublePawnPush = from[0] === to[0] &&
    ((piece === "P" && from[1] === "2" && to[1] === "4") ||
     (piece === "p" && from[1] === "7" && to[1] === "5"));
  const enPassant = doublePawnPush ? file + (turn === "b" ? "3" : "6") : "-";
  return { turn, enPassant };
}

function notation(node) {
  const content = node.querySelector?.(".node-highlight-content") || node;
  const figurine = content.querySelector?.("[data-figurine]")?.getAttribute("data-figurine") || "";
  const text = (content.textContent || "").trim();
  return (figurine && !text.startsWith(figurine) ? figurine + text : text)
    .replace(/[!?]+$/, "");
}

// chess.com ships several move-list components. Their internals differ: some
// use [data-node]/[.node], newer ones only expose .node-highlight-content, and
// a figurine span is sometimes the only element present. Query all of them
// before deciding the list is empty.
function moveNodes(list) {
  if (!list) return [];

  const direct = [...list.querySelectorAll(MOVE_SELECTOR)];
  if (direct.length) return direct;

  const contents = [...list.querySelectorAll(".node-highlight-content")];
  if (contents.length) return contents;

  const figurines = [...list.querySelectorAll("[data-figurine]")];
  if (figurines.length) return figurines.map((node) => node.parentElement || node);

  return [];
}

const SAN_TOKEN = /^(?:O-O(?:-O)?|[NBRQK][a-h]?[1-8]?x?[a-h][1-8](?:=[NBRQ])?|[a-h]x?[a-h]?[1-8](?:=[NBRQ])?)[+#]?$/;

// Last resort: tokenise the container text. This build's list carries the
// piece letters in plain text ("Nf3", "Nxd4"), so it is usable when the node
// structure is unknown.
function readFromText(list) {
  const raw = (list?.textContent || "").replace(/\s+/g, " ").trim();
  if (!raw) return [];

  const out = [];
  for (let part of raw.split(" ")) {
    part = part.trim();
    if (!part) continue;
    if (/^\d+\.*$/.test(part)) continue;
    if (/^\d+\.\d+$/.test(part)) continue;
    if (/^\d+-\d+$/.test(part)) continue;
    if (/^\d+\/\d+/.test(part)) continue;
    part = part.replace(/^\d+\.+/, "").replace(/[!?]+$/, "");
    if (!part) continue;
    if (SAN_TOKEN.test(part)) out.push(part);
  }

  return out;
}

function readLine(list) {
  const nodes = moveNodes(list);

  if (nodes.length) {
    const selected = nodes.find((node) =>
      node.matches?.(".selected, [aria-current='true']") ||
      node.querySelector?.(".selected, [aria-current='true']")
    );
    const mainLine = nodes.filter((node) => !node.closest?.(".variation-line"));
    const selectedIndex = mainLine.indexOf(selected);
    let line = selectedIndex < 0 ? mainLine : mainLine.slice(0, selectedIndex + 1);

    // Rebuild a nested variation: a variation is anchored at the move number
    // of its first node, so splice its branch into the main line at that index.
    // Dropping this made variation boards resolve to the wrong position.
    const variations = [];
    for (let variation = selected?.closest?.(".variation-line"); variation;
      variation = variation.parentElement?.closest?.(".variation-line")) {
      variations.unshift(variation);
    }
    for (const variation of variations) {
      const branch = nodes.filter((node) => node.closest?.(".variation-line") === variation);
      const first = branch[0];
      const numberText = first?.closest?.(".inline-move")?.querySelector?.(".move-number")?.textContent;
      const moveNumber = Number.parseInt(numberText, 10);
      if (!moveNumber) return [];
      const start = (moveNumber - 1) * 2 + Number(first.classList.contains("black-move"));
      if (start > line.length) return [];
      const end = branch.indexOf(selected);
      line = line.slice(0, start).concat(end < 0 ? branch : branch.slice(0, end + 1));
    }

    const mapped = line.map(notation).filter(Boolean);
    if (mapped.length) return mapped;
  }

  return readFromText(list);
}

export class PositionReader {
  constructor() {
    this.reset();
  }

  reset() {
    this.previous = DEFAULT_POSITION;
    this.moves = [];
    this.positions = [DEFAULT_POSITION];
    this.game = new Chess();
    this.key = null;
    this.fen = null;
  }

  read(board, list) {
    const position = readBoard(board);
    const layout = position?.layout;
    const exposedFen = board.getAttribute("data-fen") || board.getAttribute("fen") || "";
    const moves = readLine(list);
    const listText = (list?.textContent || "").trim();
    const lastMove = !moves.length && position ? readLastMove(board, position.squares) : null;
    const key = JSON.stringify([layout, exposedFen, moves, listText.length > 0, lastMove]);
    if (key === this.key) return this.fen;
    this.key = key;

    this.fen = this.resolve(layout, exposedFen, moves, lastMove, listText.length > 0);
    if (this.fen) this.previous = this.fen;
    return this.fen;
  }

  resolve(layout, exposedFen, moves, lastMove, listHasText) {
    if (exposedFen && (!layout || placementOf(exposedFen) === layout)) {
      try {
        return new Chess(exposedFen).fen();
      } catch {
        // Try the move list when the board publishes an invalid FEN.
      }
    }

    // Replay the move list. This does NOT require a readable board: WebGL
    // boards expose no .piece elements at all, so demanding a layout match
    // made every position unresolvable on those builds. chess.js derives
    // castling rights, en passant and the side to move from the moves.
    if (moves.length) {
      let common = 0;
      while (common < moves.length && moves[common] === this.moves[common]) common++;
      while (this.moves.length > common) {
        this.game.undo();
        this.moves.pop();
        this.positions.pop();
      }
      for (const move of moves.slice(common)) {
        try {
          const played = this.game.move(move);
          this.moves.push(move);
          this.positions.push(played.after);
        } catch {
          break;
        }
      }
      const listed = this.positions.at(-1);
      const replayedAll = this.moves.length === moves.length;
      if (replayedAll && (!layout || placementOf(listed) === layout)) return listed;
    }

    // The list has text but yielded no usable moves: the reader failed.
    // Returning the START position here would make the engine suggest opening
    // moves on a live board — illegal moves. Refuse instead.
    if (!moves.length && listHasText && !layout) return null;

    if (!layout) {
      // No pieces readable and no list text: a genuinely fresh board.
      if (!listHasText) return DEFAULT_POSITION;
      return null;
    }

    const matches = (fen) => placementOf(fen) === layout && (!lastMove || fen.split(" ")[1] === lastMove.turn);
    if (matches(this.previous)) return this.previous;

    const known = this.positions.findLast(matches);
    if (known && layout !== START_PLACEMENT) return known;

    // A board can update without a move list. Only accept an unambiguous legal move.
    const next = new Chess(this.previous).moves({ verbose: true })
      .filter((move) => matches(move.after));
    if (next.length === 1) return next[0].after;
    if (layout === START_PLACEMENT) return DEFAULT_POSITION;
    if (!lastMove) return null;

    // A position opened midgame has no reliable castling history until the list returns.
    const fallback = `${layout} ${lastMove.turn} - ${lastMove.enPassant} 0 1`;
    return validateFen(fallback).ok ? new Chess(fallback).fen() : null;
  }
}
