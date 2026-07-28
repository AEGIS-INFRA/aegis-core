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

// Centralised so "ready", "done" and "error" all flip the same state.
function setBusy(busy, statusText) {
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
      setBusy(false, "Model ready");
      break;

    case "start":
      output.textContent = "";
      status.textContent = "Generating...";
      break;

    case "token":
      // Worker streams deltas, so append rather than replace.
      output.textContent += message.text;
      break;

    case "done":
      // Re-enable only now, so a second prompt can't overlap an in-flight one.
      setBusy(false, "Done");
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

// Disabled until the (3 GB) model has finished loading.
setBusy(true, "Loading model...");
worker.postMessage({ type: "load" });

button.addEventListener("click", () => {
  const prompt = input.value.trim();
  if (!prompt) return; // ignore empty prompts

  setBusy(true); // block re-entry while generating; keeps last status text
  worker.postMessage({ type: "generate", prompt });
});
