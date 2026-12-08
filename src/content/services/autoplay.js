const FILES = "abcdefgh";

// Board-relative units: the board element is the 8x8 grid, so square centres
// are (file + 0.5, rank + 0.5) flipped where needed. Same mapping the arrow
// overlay uses, so a move always lands where the arrow points.
function centre(square, flipped) {
  const file = square.charCodeAt(0) - 97;
  const rank = Number(square[1]) - 1;
  const [x, y] = flipped ? [7.5 - file, rank + 0.5] : [file + 0.5, 7.5 - rank];
  return [x / 8, y / 8];
}

function pixels(board, square, flipped) {
  const rect = board.getBoundingClientRect();
  const [fx, fy] = centre(square, flipped);
  return {
    x: rect.left + fx * rect.width,
    y: rect.top + fy * rect.height,
  };
}

function request(type, payload) {
  return new Promise((resolve) => {
    try {
      chrome.runtime.sendMessage({ type, ...payload }, (response) => {
        resolve(response ?? { ok: false, error: "no response" });
      });
    } catch (error) {
      resolve({ ok: false, error: error?.message ?? String(error) });
    }
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// chess.com shows a promotion dialog as DOM elements; pick the right piece.
export async function choosePromotion(piece) {
  await sleep(220);
  const options = document.querySelectorAll(
    ".promotion-piece, promotion-dialog piece, [class*=\"promotion\"] [class*=\"piece\"]",
  );
  for (const option of options) {
    const name = (option.className ?? "").toLowerCase();
    if (name.includes(piece)) {
      option.click();
      return true;
    }
  }
  return false;
}

export class Autoplay {
  constructor() {
    // fen -> true. Prevents replaying the same position after the board has
    // already moved on, and prevents a retry storm on a rejected move.
    this.played = new Set();
    this.attempts = new Map();
    this.busy = false;
    this.timer = null;
  }

  reset() {
    this.played.clear();
    this.attempts.clear();
    clearTimeout(this.timer);
    this.timer = null;
  }

  stop() {
    clearTimeout(this.timer);
    this.timer = null;
  }

  // Returns true when a move was scheduled, so the caller can skip drawing.
  schedule({ board, fen, flipped, move, delay, onStatus }) {
    if (this.busy || !board || !fen || !move) return false;
    if (this.played.has(fen)) return false;

    this.played.add(fen);
    this.busy = true;

    const from = move.slice(0, 2);
    const to = move.slice(2, 4);
    const promotion = move[4] ?? null;

    const a = pixels(board, from, flipped);
    const b = pixels(board, to, flipped);

    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      onStatus?.(`Playing ${from}${to}…`);

      const result = await request("camrachess-drag", {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
      });

      if (!result.ok) {
        this.busy = false;
        // A debugger refusal is not the move's fault — do not burn the fen.
        this.played.delete(fen);
        onStatus?.(`Input refused: ${result.error}`);
        return;
      }

      if (promotion) await choosePromotion(promotion);

      // A dropped drag is common right after attaching; click-click is the
      // fallback. The board redraws either way, so re-checking the move list
      // from here is unreliable — the caller detects progress via the FEN.
      await sleep(650);
      await request("camrachess-click", { x: a.x, y: a.y });
      await sleep(140);
      await request("camrachess-click", { x: b.x, y: b.y });

      const tries = (this.attempts.get(fen) ?? 0) + 1;
      this.attempts.set(fen, tries);

      // Allow one retry if the position never advanced, then give up so a
      // rejected move cannot loop forever.
      if (tries >= 2) {
        this.played.delete(fen);
        onStatus?.(`Could not play ${from}${to}`);
      } else {
        this.played.delete(fen);
        onStatus?.(`Retry queued for ${from}${to}`);
      }

      this.busy = false;
    }, Math.max(0, delay));

    return true;
  }
}
