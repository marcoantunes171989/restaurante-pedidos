// @vitest-environment node
import { describe, it, expect } from "vitest";
import tls from "node:tls";
import { X509Certificate } from "node:crypto";
import { intermediariaRootYr, cadeiaDosPortais } from "./cadeiaPortais.js";

describe("cadeia dos portais do monitor", () => {
  it("a Root YR é assinada pela ISRG Root X1, que o Node já confia", () => {
    const yr = new X509Certificate(intermediariaRootYr());
    const x1 = tls.rootCertificates.map((p) => new X509Certificate(p)).find((c) => /CN=ISRG Root X1$/m.test(c.subject));
    expect(yr.ca).toBe(true);
    expect(yr.verify(x1.publicKey)).toBe(true);
    expect(cadeiaDosPortais()).toContain(intermediariaRootYr());
  });
});
