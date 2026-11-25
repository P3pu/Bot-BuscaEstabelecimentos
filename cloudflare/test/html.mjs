// Faz `import X from "./arquivo.html"` funcionar no Node como no Worker (o wrangler importa .html como texto).
// Uso: node --import ./test/html.mjs --test
import { register } from "node:module";

register("data:text/javascript," + encodeURIComponent(`
  import { readFile } from "node:fs/promises";
  export async function load(url, ctx, next) {
    if (!url.endsWith(".html")) return next(url, ctx);
    const texto = await readFile(new URL(url), "utf8");
    return { format: "module", shortCircuit: true, source: "export default " + JSON.stringify(texto) + ";" };
  }
`));
