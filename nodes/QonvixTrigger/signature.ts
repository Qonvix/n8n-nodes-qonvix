import { createHmac, timingSafeEqual } from 'crypto';

/** Deliveries older (or newer) than this are refused, as the API recommends. */
export const TOLERANCE_SECONDS = 300;

export function signPayload(secret: string, timestamp: number, rawBody: string): string {
	return createHmac('sha256', secret).update(`${timestamp}.${rawBody}`, 'utf8').digest('hex');
}

/**
 * Checks `Qonvix-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`.
 * Returns null for a genuine delivery, otherwise why it was refused.
 */
export function verifySignature(
	header: string | string[] | undefined,
	rawBody: string,
	secret: string,
	nowMs: number = Date.now(),
): string | null {
	const value = Array.isArray(header) ? header[0] : header;
	if (typeof value !== 'string' || value.length === 0) return 'missing signature';
	const parts = value.split(',').map((part) => part.trim().split('='));
	const t = Number(parts.find(([key]) => key === 't')?.[1]);
	const signatures = parts.filter(([key]) => key === 'v1').map(([, v]) => v ?? '');
	if (!Number.isInteger(t) || signatures.length === 0) return 'malformed signature';
	if (Math.abs(Math.floor(nowMs / 1000) - t) > TOLERANCE_SECONDS)
		return 'timestamp outside the 300-second tolerance';
	const expected = Buffer.from(signPayload(secret, t, rawBody), 'utf8');
	const ok = signatures.some((signature) => {
		const given = Buffer.from(signature, 'utf8');
		return given.length === expected.length && timingSafeEqual(given, expected);
	});
	return ok ? null : 'signature mismatch';
}
