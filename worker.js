import { analyze } from "./engine.js";
import { loadModule } from "libpg-query";
import wasm from "libpg-query/wasm/libpg-query.wasm";
onmessage = async ({ data }) => {
  try {
    await loadModule({ wasm });
    postMessage({ report: await analyze(...data) });
  } catch (e) {
    postMessage({ error: e.message });
  }
};
