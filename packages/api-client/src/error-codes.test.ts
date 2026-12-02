import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import statusCodes from "./status-codes.json";
import { KNOWN_ERROR_CODES } from "./index";

const script = resolve("packages/api-client/scripts/generate-error-codes.mjs");
const contractPath = resolve("openapi/openapi.json");
const workDir = mkdtempSync(join(tmpdir(), "atrio-error-codes-"));

afterAll(() => rmSync(workDir, { recursive: true, force: true }));

type Contract = { components: { schemas: { ErrorBody: Record<string, unknown> } } };
const currentContract = () => JSON.parse(readFileSync(contractPath, "utf-8")) as Contract;

function generate(contract: unknown, name: string) {
  const contractFile = join(workDir, `${name}.json`);
  const out = join(workDir, `${name}.ts`);
  writeFileSync(contractFile, JSON.stringify(contract));
  const result = spawnSync("node", [script, "--contract", contractFile, "--out", out], {
    encoding: "utf-8",
  });
  return { status: result.status, stderr: result.stderr, out };
}

function withCodes(codes: unknown): Contract {
  const contract = currentContract();
  contract.components.schemas.ErrorBody["x-error-codes"] = codes;
  return contract;
}

describe("KNOWN_ERROR_CODES se genera de x-error-codes del contrato", () => {
  it("coincide con la lista publicada en openapi/openapi.json", () => {
    const published = currentContract().components.schemas.ErrorBody["x-error-codes"];
    expect(Array.isArray(published)).toBe(true);
    expect([...KNOWN_ERROR_CODES]).toEqual(published);
  });

  it("todo estado HTTP de status-codes.json apunta a un código publicado", () => {
    for (const code of Object.values(statusCodes)) {
      expect(KNOWN_ERROR_CODES as readonly string[], code).toContain(code);
    }
  });

  it("un código nuevo del contrato aparece en la lista generada", () => {
    const { status, out } = generate(withCodes(["FORBIDDEN", "VISIT_EXPIRED"]), "nuevo");
    expect(status).toBe(0);
    const source = readFileSync(out, "utf-8");
    expect(source).toContain('"VISIT_EXPIRED"');
    expect(source).toContain("as const");
  });

  it("falla sin generar nada si el contrato no trae la extensión", () => {
    const contract = currentContract();
    delete contract.components.schemas.ErrorBody["x-error-codes"];
    const { status, stderr, out } = generate(contract, "sin-extension");
    expect(status).toBe(1);
    expect(stderr).toContain("x-error-codes");
    expect(existsSync(out)).toBe(false);
  });

  it.each([
    ["una lista vacía", []],
    ["algo que no es una lista", "FORBIDDEN"],
    ["códigos que no son SCREAMING_SNAKE_CASE", ["FORBIDDEN", "not_valid"]],
    ["códigos que no son texto", ["FORBIDDEN", 42]],
    ["códigos repetidos", ["FORBIDDEN", "FORBIDDEN"]],
  ])("falla sin generar nada con %s", (_label, codes) => {
    const { status, stderr, out } = generate(withCodes(codes), "invalido");
    expect(status).toBe(1);
    expect(stderr).toContain("error-codes");
    expect(existsSync(out)).toBe(false);
  });
});
