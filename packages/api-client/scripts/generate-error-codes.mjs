/* global console, process */
// Genera `src/generated/error-codes.ts` con los códigos de error estables del backend (API-03),
// leídos de `components.schemas.ErrorBody["x-error-codes"]` de `openapi/openapi.json`. Es una lista
// abierta, no un `enum` (API-09): un código nuevo entra por el contrato y `tsc` exige su mensaje
// `api.error.<CODE>`. No se versiona (REP-07). Falla, sin generar nada, si el contrato no la trae.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const here = dirname(fileURLToPath(import.meta.url));
const { values } = parseArgs({
  options: {
    contract: { type: "string", default: resolve(here, "../../../openapi/openapi.json") },
    out: { type: "string", default: resolve(here, "../src/generated/error-codes.ts") },
  },
});

const SCREAMING_SNAKE_CASE = /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)*$/;

function fail(reason) {
  console.error(`❌ error-codes: ${reason}`);
  process.exit(1);
}

const contract = JSON.parse(readFileSync(values.contract, "utf-8"));
const codes = contract.components?.schemas?.ErrorBody?.["x-error-codes"];

if (!Array.isArray(codes) || codes.length === 0) {
  fail(
    "el contrato no publica una lista en components.schemas.ErrorBody['x-error-codes'] " +
      "(backend#55). No se genera una lista vacía.",
  );
}
const invalid = codes.filter(
  (code) => typeof code !== "string" || !SCREAMING_SNAKE_CASE.test(code),
);
if (invalid.length > 0) {
  fail(`códigos que no son SCREAMING_SNAKE_CASE: ${JSON.stringify(invalid)}`);
}
const duplicated = codes.filter((code, index) => codes.indexOf(code) !== index);
if (duplicated.length > 0) {
  fail(`códigos repetidos: ${JSON.stringify([...new Set(duplicated)])}`);
}

const lines = [
  "// GENERADO por scripts/generate-error-codes.mjs desde openapi/openapi.json. No editar ni versionar.",
  "export const KNOWN_ERROR_CODES = [",
  ...codes.map((code) => `  ${JSON.stringify(code)},`),
  "] as const;",
  "",
];
mkdirSync(dirname(values.out), { recursive: true });
writeFileSync(values.out, lines.join("\n"));
console.log(`🏷️  códigos de error → src/generated/error-codes.ts (${codes.length} códigos)`);
