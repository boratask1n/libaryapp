import { createVerify } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

interface ApiRequest extends IncomingMessage {
  body?: unknown;
}

interface TokenHeader {
  alg?: string;
  kid?: string;
}

interface FirebaseTokenClaims {
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  email?: string;
  email_verified?: boolean;
}

let cachedCertificates: { expiresAt: number; certificates: Record<string, string> } | null = null;

async function getFirebaseCertificates(): Promise<Record<string, string>> {
  if (cachedCertificates && cachedCertificates.expiresAt > Date.now()) {
    return cachedCertificates.certificates;
  }

  const response = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!response.ok) {
    throw new Error(`Firebase token certificates returned HTTP ${response.status}`);
  }

  const certificates = (await response.json()) as Record<string, string>;
  const cacheControl = response.headers.get('cache-control') || '';
  const maxAge = Number(cacheControl.match(/max-age=(\d+)/)?.[1] || 300);
  cachedCertificates = {
    certificates,
    expiresAt: Date.now() + maxAge * 1000,
  };
  return certificates;
}

export async function isAuthorizedAdmin(request: ApiRequest): Promise<boolean> {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) return false;

  const token = authorization.slice(7);
  const [encodedHeader, encodedClaims, encodedSignature] = token.split('.');
  if (!encodedHeader || !encodedClaims || !encodedSignature) return false;

  try {
    const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString()) as TokenHeader;
    const claims = JSON.parse(Buffer.from(encodedClaims, 'base64url').toString()) as FirebaseTokenClaims;
    if (!header.kid || header.alg !== 'RS256') return false;

    const projectId =
      process.env.FIREBASE_PROJECT_ID ||
      process.env.VITE_FIREBASE_PROJECT_ID ||
      'libary-app-2c1e0';
    const now = Math.floor(Date.now() / 1000);
    if (
      claims.aud !== projectId ||
      claims.iss !== `https://securetoken.google.com/${projectId}` ||
      !claims.sub ||
      claims.sub.length > 128 ||
      !claims.exp ||
      claims.exp <= now ||
      !claims.iat ||
      claims.iat > now ||
      claims.email?.toLowerCase() !== 'bora1n@hotmail.com' ||
      claims.email_verified !== true
    ) {
      return false;
    }

    const certificates = await getFirebaseCertificates();
    const certificate = certificates[header.kid];
    if (!certificate) return false;

    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${encodedHeader}.${encodedClaims}`);
    verifier.end();
    return verifier.verify(certificate, Buffer.from(encodedSignature, 'base64url'));
  } catch {
    return false;
  }
}
