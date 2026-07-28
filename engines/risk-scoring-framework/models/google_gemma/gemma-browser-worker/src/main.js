import "./style.css";

document.querySelector("#app").innerHTML = `
  <header>
    <h1>Gemma in the browser</h1>
    <p>Runs <code>gemma-3n-E2B-it-int4-Web</code> on-device via MediaPipe + WebGPU, off the main thread.</p>
    <p id="adapter" class="adapter"></p>
  </header>

  <textarea id="prompt" placeholder="Ask Gemma something..."></textarea>

  <div class="controls">
    <button id="run" type="button">Run</button>
    <span id="status"></span>
  </div>

  <div id="output"></div>
`;

// Deliberately a classic worker (no `type: "module"`) — MediaPipe's WASM glue
// only reaches the global scope via importScripts. See gemma.worker.js.
const worker = new Worker(new URL("./gemma.worker.js", import.meta.url));

const input = document.querySelector("#prompt");
const button = document.querySelector("#run");
const output = document.querySelector("#output");
const status = document.querySelector("#status");
const adapter = document.querySelector("#adapter");

// A cold load pulls ~2.8 GB of weights and MediaPipe exposes no progress
// callback, so the only honest signal we can give is a running clock. Without
// it a slow load is indistinguishable from a hung one.
let tickerId = null;
let startedAt = 0;

const secondsSince = () => ((performance.now() - startedAt) / 1000).toFixed(1);

function startTicker(label) {
  stopTicker();
  startedAt = performance.now();
  const tick = () => (status.textContent = `${label} ${secondsSince()}s`);
  tick();
  tickerId = setInterval(tick, 500);
}

// Returns the final elapsed reading so callers can bake it into their message.
function stopTicker() {
  if (tickerId !== null) {
    clearInterval(tickerId);
    tickerId = null;
  }
  return secondsSince();
}

// Centralised so "ready", "done" and "error" all flip the same state. Always
// stops the ticker first, otherwise the next tick overwrites statusText.
function setBusy(busy, statusText) {
  stopTicker();
  button.disabled = busy;
  if (statusText !== undefined) status.textContent = statusText;
}

worker.onmessage = (event) => {
  const message = event.data;

  switch (message.type) {
    case "adapter":
      adapter.textContent = `GPU: ${message.text}`;
      break;

    case "ready":
      setBusy(false, `Model ready in ${stopTicker()}s`);
      break;

    case "start":
      output.textContent = "";
      startTicker("Generating...");
      break;

    case "token":
      // Worker streams deltas, so append rather than replace.
      output.textContent += message.text;
      break;

    case "done":
      // Re-enable only now, so a second prompt can't overlap an in-flight one.
      setBusy(false, `Done in ${stopTicker()}s`);
      break;

    case "error":
      setBusy(false, `Error: ${message.error}`);
      break;
  }
};

// The worker reports its own failures over postMessage, but a worker that never
// starts — bad URL, syntax error, importScripts 404 — cannot report anything.
// Without these the UI sits on "Loading model..." forever and nothing surfaces.
worker.onerror = (event) => {
  // event.message is empty for cross-origin failures; fall back to the filename.
  const detail = event.message || event.filename || "failed to start";
  setBusy(false, `Error: worker ${detail}`);
};

worker.onmessageerror = () => {
  setBusy(false, "Error: worker sent an undeserialisable message");
};

// Disabled until the (2.8 GB) model has finished loading.
setBusy(true);
startTicker("Loading model...");
worker.postMessage({ type: "load" });

button.addEventListener("click", () => {
  const prompt = input.value.trim();
  if (!prompt) return; // ignore empty prompts

  setBusy(true); // block re-entry while generating; keeps last status text
  worker.postMessage({ type: "generate", prompt });
});
