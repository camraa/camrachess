let opening;

async function openEngineDocument() {
  const url = chrome.runtime.getURL("src/engine/offscreen.html");
  if (opening) return opening;

  opening = (async () => {
    const contexts = await chrome.runtime.getContexts({
      contextTypes: ["OFFSCREEN_DOCUMENT"],
      documentUrls: [url],
    });
    if (!contexts.length) {
      await chrome.offscreen.createDocument({
        url,
        reasons: ["WORKERS"],
        justification: "Run the bundled Stockfish worker for board analysis.",
      });
    }
  })();

  try {
    await opening;
  } finally {
    opening = null;
  }
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ trusted input via CDP â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Synthetic DOM events carry isTrusted === false and chess.com's board drops
// them. chrome.debugger injects events at the browser level, so they are
// indistinguishable from a real mouse.

const attached = new Set();
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function attach(tabId) {
  if (attached.has(tabId)) return;

  let url = "";
  try {
    const tab = await chrome.tabs.get(tabId);
    url = tab?.url ?? "";
  } catch {
    throw new Error(`tab ${tabId} not readable`);
  }

  // chrome.debugger refuses chrome://, about:, devtools:// and extension pages.
  if (!/^https?:/i.test(url)) {
    throw new Error(`refusing to attach to non-http tab: ${url || "unknown"}`);
  }

  try {
    await chrome.debugger.attach({ tabId }, "1.3");
  } catch (error) {
    if (!/already attached/i.test(error?.message ?? "")) throw error;
  }

  attached.add(tabId);
}

function send(tabId, method, params) {
  return chrome.debugger.sendCommand({ tabId }, method, params);
}

async function drag(tabId, x1, y1, x2, y2) {
  await attach(tabId);

  await send(tabId, "Input.dispatchMouseEvent", {
    type: "mouseMoved", x: x1, y: y1, button: "none", buttons: 0,
  });
  await sleep(25);

  await send(tabId, "Input.dispatchMouseEvent", {
    type: "mousePressed", x: x1, y: y1, button: "left", buttons: 1, clickCount: 1,
  });
  await sleep(50);

  const steps = 10;
  for (let step = 1; step <= steps; step++) {
    await send(tabId, "Input.dispatchMouseEvent", {
      type: "mouseMoved",
      x: x1 + ((x2 - x1) * step) / steps,
      y: y1 + ((y2 - y1) * step) / steps,
      button: "left",
      buttons: 1,
    });
    await sleep(16);
  }

  await sleep(50);
  await send(tabId, "Input.dispatchMouseEvent", {
    type: "mouseReleased", x: x2, y: y2, button: "left", buttons: 0, clickCount: 1,
  });

  return { ok: true };
}

async function click(tabId, x, y) {
  await attach(tabId);

  await send(tabId, "Input.dispatchMouseEvent", {
    type: "mouseMoved", x, y, button: "none", buttons: 0,
  });
  await sleep(20);
  await send(tabId, "Input.dispatchMouseEvent", {
    type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1,
  });
  await sleep(40);
  await send(tabId, "Input.dispatchMouseEvent", {
    type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1,
  });

  return { ok: true };
}

chrome.debugger.onDetach.addListener((source) => {
  if (source?.tabId != null) attached.delete(source.tabId);
});

chrome.tabs.onRemoved.addListener((tabId) => attached.delete(tabId));

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ routing â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type === "camrachess-open-engine") {
    if (!sender.tab) return;
    openEngineDocument().then(
      () => respond({ ready: true }),
      (error) => respond({ error: error.message }),
    );
    return true;
  }

  if (message?.type === "camrachess-drag" || message?.type === "camrachess-click") {
    const tabId = sender.tab?.id;
    if (tabId == null) {
      respond({ ok: false, error: "no tab id" });
      return true;
    }

    const run = message.type === "camrachess-drag"
      ? drag(tabId, message.x1, message.y1, message.x2, message.y2)
      : click(tabId, message.x, message.y);

    run.then(
      (result) => respond(result),
      (error) => respond({ ok: false, error: error?.message ?? String(error) }),
    );
    return true;
  }
});
