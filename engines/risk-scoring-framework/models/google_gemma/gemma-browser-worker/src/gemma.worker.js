import { FilesetResolver, LlmInference } from "@mediapipe/tasks-genai";

let llm = null;
// Holds the in-flight load Promise (null when idle). Using a Promise instead of a
// boolean flag de-dupes concurrent load calls AND lets callers await the same load,
// so a "generate" that arrives mid-load won't run before the model is ready.
let loading = null;

async function loadModel() {
  if (llm) return llm;
  if (loading) return loading;

  loading = (async () => {
    // Serve the WASM locally from public/wasm (copied verbatim from
    // node_modules/@mediapipe/tasks-genai/wasm). This guarantees the WASM matches
    // the bundled JS glue exactly — a CDN version drift was throwing
    // "ModuleFactory not set". Re-copy via `npm run setup:wasm` after upgrades.
    const genai = await FilesetResolver.forGenAiTasks("/wasm");

    return LlmInference.createFromOptions(genai, {
      baseOptions: {
        modelAssetPath: "/assets/gemma-3n-E2B-it-int4-Web.litertlm",
      },
      maxTokens: 512,
      topK: 40,
      temperature: 0.7,
      randomSeed: 101,
    });
  })();

  try {
    llm = await loading;
    return llm;
  } finally {
    // Always clear the in-flight marker. On success llm is set and we never
    // re-enter the load body; on failure llm stays null so a later call can retry.
    loading = null;
  }
}

self.onmessage = async (event) => {
  const { type, prompt } = event.data;

  try {
    if (type === "load") {
      await loadModel();
      self.postMessage({ type: "ready" });
      return;
    }

    if (type === "generate") {
      await loadModel();

      self.postMessage({ type: "start" });

      // Await the full generation so errors thrown mid-stream propagate to the
      // catch below instead of escaping as an unhandled rejection. The callback
      // only streams chunks; completion is signalled once, after it resolves.
      // NOTE: `partialResult` is the new chunk (a delta), not the full text —
      // the main thread must append chunks, not replace.
      await llm.generateResponse(prompt, (partialResult, done) => {
        self.postMessage({ type: "token", text: partialResult, done });
      });

      self.postMessage({ type: "done" });
    }
  } catch (error) {
    self.postMessage({
      type: "error",
      error: error.message || String(error),
    });
  }
};
