import "reflect-metadata";
import { describe, it, expect } from "vitest";
import { PDFDocument } from "pdf-lib";
import { argon2id } from "hash-wasm";
import * as x509 from "@peculiar/x509";
import * as pkijs from "pkijs";

describe("Smoke Test - Core Cryptography & PDF Libraries", () => {
  it("computes SHA-256 with Web Crypto", async () => {
    const data = new TextEncoder().encode("SecureDocs-Smoke-Test");
    const digest = await crypto.subtle.digest("SHA-256", data);
    const hex = Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
    expect(hex.length).toBe(64);
  });

  it("generates ECDSA P-256 keypair and signs data", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      false,
      ["sign", "verify"]
    );
    expect(keyPair.privateKey.extractable).toBe(false);

    const message = new TextEncoder().encode("Document-To-Sign");
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      keyPair.privateKey,
      message
    );
    expect(signature.byteLength).toBeGreaterThan(0);

    const isValid = await crypto.subtle.verify(
      { name: "ECDSA", hash: { name: "SHA-256" } },
      keyPair.publicKey,
      signature,
      message
    );
    expect(isValid).toBe(true);
  });

  it("derives key using hash-wasm Argon2id", async () => {
    const salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
    const hash = await argon2id({
      password: "MasterPassword123!",
      salt,
      parallelism: 1,
      iterations: 2,
      memorySize: 1024, // 1MB for unit test
      hashLength: 32,
      outputType: "binary",
    });
    expect(hash.length).toBe(32);
  });

  it("creates and manipulates a PDF with pdf-lib", async () => {
    const pdfDoc = await PDFDocument.create();
    const page = pdfDoc.addPage([600, 400]);
    page.drawText("SecureDocs Smoke Test Page", { x: 50, y: 350 });
    const pdfBytes = await pdfDoc.save();
    expect(pdfBytes.length).toBeGreaterThan(0);
    // Starts with %PDF-
    const header = new TextDecoder().decode(pdfBytes.subarray(0, 5));
    expect(header).toBe("%PDF-");
  });

  it("creates an X.509 self-signed certificate with @peculiar/x509", async () => {
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDSA", namedCurve: "P-256" },
      true,
      ["sign", "verify"]
    );
    const cert = await x509.X509CertificateGenerator.createSelfSigned({
      serialNumber: "01",
      name: "CN=SecureDocs Test User",
      notBefore: new Date(),
      notAfter: new Date(Date.now() + 86400000),
      signingAlgorithm: { name: "ECDSA", hash: "SHA-256" },
      keys: keyPair,
    });
    expect(cert.subject).toBe("CN=SecureDocs Test User");
    const rawDer = cert.rawData;
    expect(rawDer.byteLength).toBeGreaterThan(0);
  });
});
