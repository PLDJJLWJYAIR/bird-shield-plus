// ProseGuard-ML, pinned revision and license in RULE_SOURCES.md and model/.
// One lazy instance per extension worker. No page-supplied URLs or WASM imports.
const LocalModel = (() => {
  'use strict';
  let engine;
  async function load() {
    const url = chrome.runtime.getURL('model/prose_guard_wasm.wasm');
    const response = await fetch(url);
    if (!response.ok) throw Error('Packaged model missing');
    const bytes = await response.arrayBuffer();
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    const hex = Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('');
    if (hex !== '60f4bd7ec5abba758146eba58c6a30faf1cb1d4cc489edda26fb4b01addc0a83') throw Error('Packaged model mismatch');
    const {instance} = await WebAssembly.instantiate(bytes,{});
    return instance.exports;
  }

  async function score(text) {
    if (typeof text !== 'string' || text.length > 32000 || !/\p{Script=Han}/u.test(text)) return null;
    const wasm = await (engine ??= load());
    const bytes = new TextEncoder().encode(text);
    const ptr = wasm.wasm_alloc(bytes.length);
    if (!ptr) throw Error('Allocation failed');
    try {
      new Uint8Array(wasm.memory.buffer,ptr,bytes.length).set(bytes);
      // Social threads, balanced sensitivity. No filtering based on the verdict.
      const size = wasm.wasm_analyze_article(ptr,bytes.length,3,1,1,1);
      if (!size || size !== wasm.wasm_report_len()) return null;
      const report = new Uint8Array(wasm.memory.buffer,wasm.wasm_report_ptr(),size);
      const {aiPct} = JSON.parse(new TextDecoder().decode(report));
      return Number.isFinite(aiPct) && aiPct >= 0 && aiPct <= 100 ? aiPct : null;
    } finally {
      wasm.wasm_dealloc(ptr,bytes.length);
    }
  }
  return {score};
})();
