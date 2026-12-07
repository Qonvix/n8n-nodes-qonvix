'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
	signPayload,
	verifySignature,
	TOLERANCE_SECONDS,
} = require('../dist/nodes/QonvixTrigger/signature');

const secret = 'whsec_test_secret';
const body = JSON.stringify({
	id: 'evt_1',
	type: 'contact.created',
	data: { contact: { id: 'c1' } },
});
const now = Date.UTC(2026, 11, 7, 10, 0, 0);
const t = Math.floor(now / 1000);
const header = (ts = t, s = secret, raw = body) => `t=${ts},v1=${signPayload(s, ts, raw)}`;

test('the signature matches the API scheme: HMAC-SHA256(secret, "<t>.<raw body>") in hex', () => {
	const crypto = require('node:crypto');
	const expected = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
	assert.equal(signPayload(secret, t, body), expected);
});

test('a genuine delivery passes', () => {
	assert.equal(verifySignature(header(), body, secret, now), null);
	assert.equal(verifySignature([header()], body, secret, now), null);
});

test('several v1 values (during a secret rotation) pass when one matches', () => {
	const value = `t=${t},v1=${'0'.repeat(64)},v1=${signPayload(secret, t, body)}`;
	assert.equal(verifySignature(value, body, secret, now), null);
});

test('a wrong secret, a changed body or a changed timestamp is refused', () => {
	assert.equal(verifySignature(header(t, 'whsec_other'), body, secret, now), 'signature mismatch');
	assert.equal(verifySignature(header(), `${body} `, secret, now), 'signature mismatch');
	const forged = `t=${t - 1},v1=${signPayload(secret, t, body)}`;
	assert.equal(verifySignature(forged, body, secret, now), 'signature mismatch');
});

test('a timestamp more than 300 seconds away is refused, even when signed', () => {
	assert.equal(TOLERANCE_SECONDS, 300);
	assert.equal(verifySignature(header(t - 300), body, secret, now), null);
	assert.match(verifySignature(header(t - 301), body, secret, now), /tolerance/);
	assert.match(verifySignature(header(t + 301), body, secret, now), /tolerance/);
});

test('a missing or malformed header is refused', () => {
	assert.equal(verifySignature(undefined, body, secret, now), 'missing signature');
	assert.equal(verifySignature('', body, secret, now), 'missing signature');
	assert.equal(verifySignature('v1=abc', body, secret, now), 'malformed signature');
	assert.equal(verifySignature(`t=${t}`, body, secret, now), 'malformed signature');
	assert.equal(verifySignature(`t=${t},v1=short`, body, secret, now), 'signature mismatch');
});
