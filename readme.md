# CamraChess ♟️

CamraChess analyzes Chess.com positions using a bundled Stockfish engine. The engine runs locally in the extension and positions stay in your browser.

![CamraChess arrows guide White from mate in three to checkmate against a Chess.com bot](screenshots/demo.gif)

*From mate in three to `Nb7#` against a Chess.com bot.*

## ⚙️ Installation

### Install from source

1. Open your browser’s extensions page and turn on **Developer mode**.

   | Browser | Extensions page |
   | --- | --- |
   | Chrome | `chrome://extensions` |
   | Brave | `brave://extensions` |
   | Microsoft Edge | `edge://extensions` |

2. Click **Load unpacked** and choose `dist/`.
3. Open a Chess.com analysis board or bot game to see the panel.

### Build from source

```bash
npm ci
npm run build
```

Then select `dist/` in **Load unpacked**.

## 🚀 Usage

1. Open the toolbar popup. If you're already on Chess.com, it prompts you to start a bot game or open an analysis board. On other sites it offers an **Open Chess.com** button.
2. Once the board loads, select **White** or **Black** in the overlay. CamraChess runs the configured search for your side and a short evaluation for the opponent's turn. Select **Off** to cancel analysis.
3. The panel shows your side’s win estimate and engine score, including forced mates such as **+M6**.
4. Open **Settings** to adjust search depth or choose how move hints appear.

### Autoplay

Enable **Play my moves** in Settings. CamraChess sends the engine's move through `chrome.debugger` as trusted browser input, so the board accepts it. Chrome shows a yellow debugging banner while the tab is attached. Two gestures are tried per move: a drag, then a click-click fallback.

## Development

Run `npm test` for the board, engine, and UI tests, then `npm run build` to package the extension into `dist/`.

- `src/popup/` handles the toolbar popup and reads the active tab using the extension's Chess.com host permission.
- `src/content/chess/` reads the board and position. `src/content/app.js` coordinates searches, `src/content/ui/panel.js` renders the controls and evaluation, and `src/content/utils/visuals.js` draws the board arrow.
- `src/content/services/autoplay.js` converts a UCI move into pointer coordinates and drives the trusted input path.
- `src/background.js` opens the offscreen document and handles `chrome.debugger` input. `src/engine/session.js` keeps a WebAssembly worker warm, streams UCI updates, and waits for canceled searches to finish before starting the latest position.

## 👏 Credits

- **1skf** on Discord — maintained build.
- **Stockfish:** The bundled [Stockfish.js 10.0.2 WebAssembly build](https://www.npmjs.com/package/stockfish.js/v/10.0.2) is distributed under GPLv3. See the [upstream source](https://github.com/lichess-org/stockfish.js/tree/ddugovic) and the [license](public/engine/COPYING.txt).
- **Chess.js:** The library that translates "Knight to f3" into something the engine actually understands.

## License

Original code uses the [ISC license](LICENSE). The bundled Stockfish engine uses the [GNU GPL v3](public/engine/COPYING.txt).
