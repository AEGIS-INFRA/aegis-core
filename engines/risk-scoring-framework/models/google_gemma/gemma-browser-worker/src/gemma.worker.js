// This is a CLASSIC worker, not a module worker, and that is load-bearing.
//
// MediaPipe loads its WASM glue by calling importScripts(), and then reads the
// factory off the global as `self.ModuleFactory`. The glue declares it as a
// bare `var ModuleFactory = ...` with no ESM export, so it only reaches the
// global when evaluated as a classic script. In a module worker importScripts()
// exists but throws TypeError, and MediaPipe falls back to import() — where the
// `var` stays module-scoped, self.ModuleFactory is never set, and loading dies
// with "ModuleFactory not set."
//
// So: no ESM imports in this file. Pull the library in as a classic script too,
// via its IIFE build, which exposes the global `GenAI`.
importScripts("/mediapipe/genai_bundle.js");

const { FilesetResolver, LlmInference } = GenAI;

// Report which GPU we actually landed on, before the model load buries it.
// On Windows, Chrome ignores requestAdapter's powerPreference entirely
// (crbug.com/369219127), so a laptop with a discrete card can still be handed
// integrated graphics — worth knowing before blaming the model for being slow.
// Also turns "no WebGPU at all" into a readable message rather than whatever
// MediaPipe throws several layers down.
async function describeAdapter() {
  if (!navigator.gpu) {
    throw new Error("WebGPU is unavailable in this browser — check chrome://gpu");
  }

  const adapter = await navigator.gpu.requestAdapter();
  if (!adapter) {
    throw new Error("No WebGPU adapter available — check chrome://gpu");
  }

  const { vendor = "?", architecture = "?" } = adapter.info ?? {};
  const { maxBufferSize, maxStorageBufferBindingSize } = adapter.limits;
  const gib = (n) => `${(n / 1024 ** 3).toFixed(2)} GiB`;

  const summary =
    `${vendor} ${architecture} · maxBuffer ${gib(maxBufferSize)} · ` +
    `maxStorageBinding ${gib(maxStorageBufferBindingSize)}`;

  console.info(`[gemma] WebGPU adapter: ${summary}`);
  self.postMessage({ type: "adapter", text: summary });
}

let llm = null;
// Holds the in-flight load Promise (null when idle). Using a Promise instead of a
// boolean flag de-dupes concurrent load calls AND lets callers await the same load,
// so a "generate" that arrives mid-load won't run before the model is ready.
let loading = null;

async function loadModel() {
  if (llm) return llm;
  if (loading) return loading;

  loading = (async () => {
    await describeAdapter();

    // Serve the WASM locally from public/wasm (copied verbatim from
    // node_modules/@mediapipe/tasks-genai/wasm) so the binary always matches the
    // JS glue. Re-copy via `npm run setup` after upgrading the package.
    //
    // These files must stay OUT of the module graph: importScripts() fetches
    // them as plain URLs, whereas an import() of anything under public/ makes
    // Vite append `?import` and answer 500 ("should not be imported from source
    // code"). Classic worker + public/ is the combination that works.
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
      // Use the returned instance rather than the `llm` global. Both are the
      // same object today, but only because the initiating call assigns the
      // global in a continuation that happens to be queued before this one —
      // a microtask-ordering detail, not a guarantee. A "generate" arriving
      // mid-load takes the `return loading` path and must not depend on it.
      const model = await loadModel();

      self.postMessage({ type: "start" });

      // Await the full generation so errors thrown mid-stream propagate to the
      // catch below instead of escaping as an unhandled rejection. The callback
      // only streams chunks; completion is signalled once, after it resolves.
      // NOTE: `partialResult` is the new chunk (a delta), not the full text —
      // the main thread must append chunks, not replace.
      await model.generateResponse(prompt, (partialResult, done) => {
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
