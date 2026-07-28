# gemma-browser-worker

Runs `gemma-3n-E2B-it-int4-Web` **on-device**, in the browser, off the main
thread — MediaPipe LLM Inference on WebGPU inside a Web Worker. This is the
inference spike for the risk scoring framework; it does no scoring yet.

## Setup

```bash
npm install          # postinstall runs `npm run setup`
npm run dev          # http://localhost:5173
```

`npm run setup` copies two things out of `node_modules` into `public/`:

| Copied to | From | Why |
|---|---|---|
| `public/wasm/` | `@mediapipe/tasks-genai/wasm` | Keeps the WASM binary and its JS glue on the same version |
| `public/mediapipe/genai_bundle.js` | `@mediapipe/tasks-genai` | The IIFE build the classic worker loads via `importScripts` |

Both are gitignored — re-run `npm run setup` after upgrading
`@mediapipe/tasks-genai`.

### The model weights are not in the repo

You must place the model here yourself:

```
public/assets/gemma-3n-E2B-it-int4-Web.litertlm     # 3,038,117,888 bytes (2.83 GiB)
```

It comes from Google's gated LiteRT-LM distribution of Gemma 3n (accepting the
Gemma license is required), and is far too large to commit — `.gitignore`
excludes `public/assets/*.litertlm`. Without it the app loads and reports the
adapter, then fails when MediaPipe tries to fetch the weights.

## Requirements

- **A WebGPU-capable browser.** Verified on Chrome 150. The worker fails fast
  with a readable message if `navigator.gpu` is missing or no adapter is
  returned — check `chrome://gpu`.
- **Enough GPU memory for a 2.83 GiB int4 model.** Measured on Intel Iris Xe
  (`gen-12lp`), which reports a 2.00 GiB `maxBufferSize`, so the weights span
  multiple buffers.

Load time from the local dev server is roughly **15–22 s**. Generation on Iris
Xe ranges from a few seconds to ~45 s depending on how many tokens come back.
The page prints both, plus the adapter it selected:

```
GPU: intel gen-12lp · maxBuffer 2.00 GiB · maxStorageBinding 2.00 GiB
Model ready in 19.3s
```

### Getting a discrete GPU on Windows

**Chrome ignores `requestAdapter`'s `powerPreference` on Windows**
([crbug.com/369219127](https://crbug.com/369219127)). On a hybrid-graphics
laptop you get integrated graphics even when explicitly asking for
`high-performance` — confirmed here on a machine with an RTX 3050 Ti, where all
three power preferences returned the same Intel adapter.

To actually use the discrete GPU, choose it outside the page:

- launch Chrome with `--force-high-performance-gpu`, or
- Windows **Settings → System → Display → Graphics**, add Chrome, set
  *High performance*.

Confirm it worked by reading the `GPU:` line the page prints.

## Why this is a classic worker

`src/gemma.worker.js` is deliberately **not** a module worker, and the app will
break if you add `{ type: "module" }` back.

MediaPipe loads its WASM glue with `importScripts()` and then reads the factory
off the global as `self.ModuleFactory`. That glue declares a bare
`var ModuleFactory = ...` with no ESM export, so it only reaches the global when
evaluated as a *classic* script. In a module worker `importScripts` exists but
throws `TypeError`, MediaPipe falls back to `import()`, the `var` stays
module-scoped, and loading dies with **"ModuleFactory not set."**

A second trap sits behind that one: because MediaPipe `import()`s the glue,
anything it loads must stay out of Vite's module graph. Vite appends `?import`
and answers **500** for files under `public/` — *"this file is in /public ...
should not be imported from source code"*. `importScripts` is a plain fetch, so
the classic worker sidesteps that too.

So: no ESM imports in the worker; the library arrives as an IIFE exposing the
global `GenAI`.

## Known rough edges

- **Terse instruction prompts can return nothing.** `"Reply with exactly:
  RISK_SCORE=0.42"` ran for 13.6 s and produced an empty string — a clean
  `done` with zero token content. Anything built on this must treat empty
  output as a real case.
- **Generation runs to `maxTokens`.** `"Name three colours."` answered, then
  kept going through invented follow-ups until the 512-token cap. Stop
  conditions need work before this drives scoring.
- **`npm run build` copies the 2.83 GiB model into `dist/`,** because it lives
  in `public/`. Fine for `npm run dev`; needs solving before any real deploy.
