import * as pkijs from "pkijs";
import * as asn1js from "asn1js";
import * as x509 from "@peculiar/x509";

// Ensure PKI.js engine is initialized with WebCrypto
if (typeof globalThis !== "undefined" && globalThis.crypto) {
  try {
    pkijs.setEngine(
      "webcrypto",
      new pkijs.CryptoEngine({
        name: "webcrypto",
        crypto: globalThis.crypto,
        subtle: globalThis.crypto.subtle,
      })
    );
  } catch {
    // Already registered
  }
}

/**
 * Creates an RFC 5652 CMS SignedData detached signature for the given data bytes.
 * Uses Web Crypto CryptoKey directly without extracting private key bytes.
 */
export async function createDetachedCmsSignature(
  dataToSign: Uint8Array,
  privateKey: CryptoKey,
  certificateDer: ArrayBuffer
): Promise<Uint8Array> {
  const pkiCert = pkijs.Certificate.fromBER(certificateDer);
  const dataDigest = await crypto.subtle.digest("SHA-256", dataToSign as unknown as BufferSource);
  const now = new Date();

  const signerInfo = new pkijs.SignerInfo({
    version: 1,
    sid: new pkijs.IssuerAndSerialNumber({
      issuer: pkiCert.issuer,
      serialNumber: pkiCert.serialNumber,
    }),
    signedAttrs: new pkijs.SignedAndUnsignedAttributes({
      type: 0,
      attributes: [
        new pkijs.Attribute({
          type: "1.2.840.113549.1.9.3", // id-contentType
          values: [new asn1js.ObjectIdentifier({ value: "1.2.840.113549.1.7.1" })], // id-data
        }),
        new pkijs.Attribute({
          type: "1.2.840.113549.1.9.5", // id-signingTime
          values: [new asn1js.UTCTime({ valueDate: now })],
        }),
        new pkijs.Attribute({
          type: "1.2.840.113549.1.9.4", // id-messageDigest
          values: [new asn1js.OctetString({ valueHex: dataDigest })],
        }),
      ],
    }),
  });

  const signedData = new pkijs.SignedData({
    version: 1,
    encapContentInfo: new pkijs.EncapsulatedContentInfo({
      eContentType: "1.2.840.113549.1.7.1", // id-data
    }),
    signerInfos: [signerInfo],
    certificates: [pkiCert],
  });

  // Sign detached data using SHA-256 and Web Crypto private key
  await signedData.sign(privateKey, 0, "SHA-256", dataToSign.buffer as unknown as ArrayBuffer);

  // Wrap in ContentInfo (id-signedData = 1.2.840.113549.1.7.2)
  const contentInfo = new pkijs.ContentInfo({
    contentType: "1.2.840.113549.1.7.2",
    content: signedData.toSchema(true),
  });

  const ber = contentInfo.toSchema().toBER(false);
  return new Uint8Array(ber);
}

/**
 * Parses and verifies an RFC 5652 CMS SignedData detached signature against signed data.
 */
export async function verifyDetachedCmsSignature(
  dataSigned: Uint8Array,
  cmsDer: Uint8Array
): Promise<{
  isValid: boolean;
  signerCertificate?: x509.X509Certificate;
  signingTime?: Date;
  digestAlgorithm: string;
}> {
  try {
    let signedData: pkijs.SignedData;
    const cmsBuf = cmsDer.buffer as unknown as ArrayBuffer;

    try {
      // Try parsing as ContentInfo wrapper first
      const ci = pkijs.ContentInfo.fromBER(cmsBuf);
      if (ci.contentType === "1.2.840.113549.1.7.2") {
        signedData = new pkijs.SignedData({ schema: ci.content });
      } else {
        signedData = pkijs.SignedData.fromBER(cmsBuf);
      }
    } catch {
      signedData = pkijs.SignedData.fromBER(cmsBuf);
    }

    if (!signedData.certificates || signedData.certificates.length === 0) {
      return { isValid: false, digestAlgorithm: "unknown" };
    }

    const certSchema = signedData.certificates[0].toSchema();
    const certDer = certSchema.toBER(false);
    const parsedX509 = new x509.X509Certificate(certDer);

    // Verify cryptographic signature against data
    const verifyResult = await signedData.verify({
      signer: 0,
      data: dataSigned.buffer as unknown as ArrayBuffer,
      checkChain: false,
    });

    let signingTime: Date | undefined;
    const signerInfo = signedData.signerInfos[0];
    if (signerInfo && signerInfo.signedAttrs) {
      for (const attr of signerInfo.signedAttrs.attributes) {
        if (attr.type === "1.2.840.113549.1.9.5") {
          // id-signingTime
          const timeAsn1 = attr.values[0] as any;
          if (timeAsn1) {
            if (typeof timeAsn1.toDate === "function") {
              signingTime = timeAsn1.toDate();
            } else if (timeAsn1.valueDate instanceof Date) {
              signingTime = timeAsn1.valueDate;
            }
          }
        }
      }
    }

    return {
      isValid: verifyResult === true,
      signerCertificate: parsedX509,
      signingTime,
      digestAlgorithm: "SHA-256",
    };
  } catch {
    return { isValid: false, digestAlgorithm: "unknown" };
  }
}
