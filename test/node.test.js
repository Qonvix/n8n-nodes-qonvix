'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
	CLIENT_HEADER,
	CLIENT_VERSION,
	idempotencyKey,
	qonvixApiRequest,
} = require('../dist/nodes/Qonvix/GenericFunctions');
const { Qonvix } = require('../dist/nodes/Qonvix/Qonvix.node');
const { QonvixTrigger, EVENTS } = require('../dist/nodes/QonvixTrigger/QonvixTrigger.node');
const { signPayload } = require('../dist/nodes/QonvixTrigger/signature');
const { QonvixApi } = require('../dist/credentials/QonvixApi.credentials');
const pkg = require('../package.json');

const node = {
	id: '5c1f2a9e-1111-4222-8333-944455556666',
	name: 'Qonvix AI',
	type: 'n8n-nodes-qonvix.qonvix',
	typeVersion: 1,
	position: [0, 0],
	parameters: {},
};

/** An n8n-like error from httpRequestWithAuthentication for an API error response. */
const apiError = (status, code, message, headers = {}) =>
	Object.assign(new Error(`Request failed with status code ${status}`), {
		httpCode: String(status),
		cause: {
			response: { status, headers, data: { error: { code, message, requestId: 'req_1' } } },
		},
	});

/** A fake execute/hook context whose HTTP calls are answered from `replies` in order. */
function context({
	replies = [],
	params = {},
	staticData = {},
	executionId = '42',
	runIndex = 0,
	items = [{ json: {} }],
} = {}) {
	const calls = [];
	return {
		calls,
		staticData,
		getNode: () => node,
		getCredentials: async () => ({ apiKey: 'qvx_live_x', baseUrl: 'https://api.qonvix.com/v1/' }),
		getExecutionId: () => executionId,
		getExecuteData: () => ({ runIndex }),
		getInputData: () => items,
		getNodeParameter: (name, i, fallback) => (params[name] === undefined ? fallback : params[name]),
		getCurrentNodeParameter: (name) => params[name],
		getNodeWebhookUrl: () => 'https://n8n.example.com/webhook/abc/webhook',
		getWorkflow: () => ({ id: 'wf1', name: 'Leads to Sheets' }),
		getWorkflowStaticData: () => staticData,
		continueOnFail: () => false,
		helpers: {
			httpRequestWithAuthentication: async (credentialType, options) => {
				calls.push({ credentialType, ...options, headers: { ...options.headers } });
				const reply = replies.shift();
				if (reply instanceof Error) throw reply;
				return reply;
			},
			returnJsonArray: (data) => (Array.isArray(data) ? data : [data]).map((json) => ({ json })),
		},
	};
}

test('the client version sent in X-Qonvix-Client matches package.json', () => {
	assert.equal(CLIENT_VERSION, pkg.version);
	assert.equal(CLIENT_HEADER, `n8n/${pkg.version}`);
	// The credential test (GET /me) sends it too.
	assert.equal(new QonvixApi().test.request.headers['X-Qonvix-Client'], CLIENT_HEADER);
});

test('the Idempotency-Key is stable for one execution, node, run and item, and differs otherwise', () => {
	const key = idempotencyKey('42', node.id, 0, 3);
	assert.equal(key, `n8n-42-${node.id}-0-3`);
	assert.equal(idempotencyKey('42', node.id, 0, 3), key);
	assert.notEqual(idempotencyKey('42', node.id, 1, 3), key);
	assert.notEqual(idempotencyKey('43', node.id, 0, 3), key);
	assert.match(idempotencyKey(undefined, node.id, 0, 0), /^n8n-manual-[a-z0-9]+-/);
	assert.match(key, /^[\x21-\x7e]{1,255}$/);
});

test('requests carry the client header and the base URL without a double slash', async () => {
	const ctx = context({ replies: [{ workspace: { name: 'Green Leaf' } }] });
	await qonvixApiRequest.call(ctx, { method: 'GET', path: '/me' });
	assert.equal(ctx.calls[0].credentialType, 'qonvixApi');
	assert.equal(ctx.calls[0].url, 'https://api.qonvix.com/v1/me');
	assert.equal(ctx.calls[0].headers['X-Qonvix-Client'], CLIENT_HEADER);
	assert.equal(ctx.calls[0].headers['Idempotency-Key'], undefined);
});

test('a send that gets a 503 is retried with the same Idempotency-Key', async () => {
	const ctx = context({ replies: [apiError(503, 'unavailable', 'Try again.'), { id: 'msg_1' }] });
	const result = await qonvixApiRequest.call(ctx, {
		method: 'POST',
		path: '/messages',
		body: { type: 'text' },
		idempotencyKey: 'n8n-42-x-0-0',
	});
	assert.deepEqual(result, { id: 'msg_1' });
	assert.equal(ctx.calls.length, 2);
	assert.equal(ctx.calls[1].headers['Idempotency-Key'], 'n8n-42-x-0-0');
});

test('a POST without an Idempotency-Key is not retried on a 5xx', async () => {
	const ctx = context({
		replies: [
			apiError(503, 'unavailable', 'Try again.'),
			{ id: '0192f4a0-0000-7000-8000-0000000000b1' },
		],
	});
	await assert.rejects(
		qonvixApiRequest.call(ctx, { method: 'POST', path: '/webhooks', body: {} }),
		/Try again\. \(request req_1\)/,
	);
	assert.equal(ctx.calls.length, 1);
});

test('a 429 waits and tries again', async () => {
	const ctx = context({
		replies: [apiError(429, 'rate_limited', 'Slow down.', { 'retry-after': '1' }), { data: [] }],
	});
	assert.deepEqual(await qonvixApiRequest.call(ctx, { method: 'GET', path: '/pipelines' }), {
		data: [],
	});
	assert.equal(ctx.calls.length, 2);
});

test('an API error shows its message, code and request id', async () => {
	const ctx = context({
		replies: [apiError(422, 'outside_window', 'The 24-hour window is closed: send a template.')],
	});
	await assert.rejects(
		qonvixApiRequest.call(ctx, {
			method: 'POST',
			path: '/messages',
			body: {},
			idempotencyKey: 'k',
		}),
		(error) => {
			assert.equal(error.name, 'NodeApiError');
			assert.match(error.message, /24-hour window is closed.*req_1/);
			assert.match(error.description, /outside_window/);
			assert.equal(error.httpCode, '422');
			return true;
		},
	);
});

test('the action node sends one request per item with a per-item Idempotency-Key', async () => {
	const ctx = context({
		params: {
			resource: 'contact',
			operation: 'create',
			phone: '+919876543210',
			additionalFields: { name: 'Meera' },
		},
		items: [{ json: {} }, { json: {} }],
		replies: [{ id: 'c1' }, { id: 'c2' }],
		runIndex: 2,
	});
	const [out] = await new Qonvix().execute.call(ctx);
	assert.deepEqual(
		out.map((o) => o.json.id),
		['c1', 'c2'],
	);
	assert.deepEqual(
		ctx.calls.map((c) => c.headers['Idempotency-Key']),
		[`n8n-42-${node.id}-2-0`, `n8n-42-${node.id}-2-1`],
	);
	assert.deepEqual(ctx.calls[0].body, { phone: '+919876543210', name: 'Meera' });
});

test('find by phone outputs each contact found, and nothing when there is none', async () => {
	const ctx = context({
		params: { resource: 'contact', operation: 'findByPhone', phone: '+919876543210' },
		replies: [{ data: [{ id: 'c1' }], nextCursor: null }],
	});
	const [out] = await new Qonvix().execute.call(ctx);
	assert.deepEqual(
		out.map((o) => o.json.id),
		['c1'],
	);
	assert.deepEqual(ctx.calls[0].qs, { phone: '+919876543210' });
	const empty = context({
		params: { resource: 'contact', operation: 'findByPhone', phone: '+919999999999' },
		replies: [{ data: [], nextCursor: null }],
	});
	assert.deepEqual((await new Qonvix().execute.call(empty))[0], []);
});

test('the trigger offers the thirteen Qonvix events, sorted by name', () => {
	assert.deepEqual(EVENTS.map((e) => e.value).sort(), [
		'ai.handover',
		'contact.created',
		'contact.opted_out',
		'deal.created',
		'deal.lost',
		'deal.stage_changed',
		'deal.won',
		'journey.completed',
		'journey.enrolled',
		'journey.exited',
		'journey.step_sent',
		'message.received',
		'message.status_changed',
	]);
	const names = EVENTS.map((e) => e.name);
	assert.deepEqual(
		names,
		[...names].sort((a, b) => a.localeCompare(b)),
	);
});

const JOURNEY = '0192f4a0-0000-7000-8000-00000000000d';
const CONTACT = '0192f4a0-0000-7000-8000-0000000000c1';

test('enrol a contact in a journey: POST with the contact and a per-item Idempotency-Key', async () => {
	const enrolment = {
		id: '0192f4a0-0000-7000-8000-00000000000f',
		journeyId: JOURNEY,
		contactId: CONTACT,
		status: 'active',
		source: 'api',
		enrolledAt: '2026-12-11T10:00:00.000Z',
	};
	const ctx = context({
		params: { resource: 'journey', operation: 'enrol', journeyId: JOURNEY, contactId: CONTACT },
		replies: [enrolment],
	});
	const [out] = await new Qonvix().execute.call(ctx);
	assert.deepEqual(out[0].json, enrolment);
	assert.equal(ctx.calls[0].method, 'POST');
	assert.equal(ctx.calls[0].url, `https://api.qonvix.com/v1/journeys/${JOURNEY}/enrolments`);
	assert.deepEqual(ctx.calls[0].body, { contactId: CONTACT });
	assert.equal(ctx.calls[0].headers['Idempotency-Key'], `n8n-42-${node.id}-0-0`);
});

test('enrolling a contact already in the journey fails with the API reason', async () => {
	const ctx = context({
		params: { resource: 'journey', operation: 'enrol', journeyId: JOURNEY, contactId: CONTACT },
		replies: [apiError(409, 'already_enrolled', 'This contact is in this journey now.')],
	});
	await assert.rejects(new Qonvix().execute.call(ctx), (error) => {
		assert.match(error.message, /in this journey now.*req_1/);
		assert.match(error.description, /already_enrolled/);
		return true;
	});
});

test('remove a contact from a journey; one who is not in it outputs removed: false', async () => {
	const params = {
		resource: 'journey',
		operation: 'remove',
		journeyId: JOURNEY,
		contactId: CONTACT,
	};
	const ctx = context({ params, replies: [{ removed: true }] });
	const [out] = await new Qonvix().execute.call(ctx);
	assert.deepEqual(out[0].json, { removed: true });
	assert.equal(ctx.calls[0].method, 'DELETE');
	assert.equal(
		ctx.calls[0].url,
		`https://api.qonvix.com/v1/journeys/${JOURNEY}/enrolments/${CONTACT}`,
	);
	assert.equal(ctx.calls[0].headers['Idempotency-Key'], undefined);

	const notIn = context({
		params,
		replies: [{ removed: false }],
	});
	assert.deepEqual((await new Qonvix().execute.call(notIn))[0][0].json, { removed: false });

	const unknown = context({ params, replies: [apiError(404, 'not_found', 'Journey not found.')] });
	await assert.rejects(new Qonvix().execute.call(unknown), /Journey not found/);
});

test('the journey list shows switched-on journeys with their trigger', async () => {
	const ctx = context({
		replies: [
			{
				data: [
					{
						id: 'j2',
						name: 'Win back',
						active: true,
						trigger: 'tag_added',
						createdAt: '2026-12-08T10:00:00.000Z',
					},
				],
				nextCursor: 'c2',
			},
			{
				data: [
					{
						id: 'j1',
						name: 'Welcome new contacts',
						active: true,
						trigger: 'contact_created',
						createdAt: '2026-12-07T10:00:00.000Z',
					},
				],
				nextCursor: null,
			},
		],
	});
	const options = await new Qonvix().methods.loadOptions.getJourneys.call(ctx);
	assert.deepEqual(options, [
		{ name: 'Win back', value: 'j2', description: 'Starts on: tag added' },
		{ name: 'Welcome new contacts', value: 'j1', description: 'Starts on: contact created' },
	]);
	assert.equal(ctx.calls[0].url, 'https://api.qonvix.com/v1/journeys');
	assert.deepEqual(ctx.calls[0].qs, { active: 'true', limit: 100 });
	assert.deepEqual(ctx.calls[1].qs, { active: 'true', limit: 100, cursor: 'c2' });
});

test('activating the trigger subscribes the n8n URL to one event and keeps the secret', async () => {
	const trigger = new QonvixTrigger();
	const ctx = context({
		params: { event: 'deal.won' },
		replies: [
			{
				id: '0192f4a0-0000-7000-8000-0000000000b1',
				secret: 'whsec_abc',
				url: 'https://n8n.example.com/webhook/abc/webhook',
				events: ['deal.won'],
			},
		],
	});
	assert.equal(await trigger.webhookMethods.default.create.call(ctx), true);
	assert.equal(ctx.calls[0].method, 'POST');
	assert.equal(ctx.calls[0].url, 'https://api.qonvix.com/v1/webhooks');
	assert.deepEqual(ctx.calls[0].body, {
		url: 'https://n8n.example.com/webhook/abc/webhook',
		events: ['deal.won'],
		description: 'n8n: Leads to Sheets',
	});
	assert.equal(ctx.calls[0].headers['Idempotency-Key'], undefined);
	assert.deepEqual(ctx.staticData, {
		webhookId: '0192f4a0-0000-7000-8000-0000000000b1',
		webhookSecret: 'whsec_abc',
		webhookEvent: 'deal.won',
	});
});

test('checkExists keeps a live subscription and forgets one that is gone', async () => {
	const trigger = new QonvixTrigger();
	const live = {
		id: '0192f4a0-0000-7000-8000-0000000000b1',
		url: 'https://n8n.example.com/webhook/abc/webhook',
		events: ['deal.won'],
	};
	const ctx = context({
		params: { event: 'deal.won' },
		staticData: { webhookId: '0192f4a0-0000-7000-8000-0000000000b1', webhookSecret: 'whsec_abc' },
		replies: [{ data: [live] }],
	});
	assert.equal(await trigger.webhookMethods.default.checkExists.call(ctx), true);
	const gone = context({
		params: { event: 'deal.won' },
		staticData: { webhookId: '0192f4a0-0000-7000-8000-0000000000b1', webhookSecret: 'whsec_abc' },
		replies: [{ data: [] }],
	});
	assert.equal(await trigger.webhookMethods.default.checkExists.call(gone), false);
	assert.deepEqual(gone.staticData, {});
	assert.equal(await trigger.webhookMethods.default.checkExists.call(context()), false);
});

test('deactivating deletes the subscription; one already deleted is fine', async () => {
	const trigger = new QonvixTrigger();
	const ctx = context({
		staticData: { webhookId: '0192f4a0-0000-7000-8000-0000000000b1', webhookSecret: 's' },
		replies: [{ deleted: true }],
	});
	assert.equal(await trigger.webhookMethods.default.delete.call(ctx), true);
	assert.equal(ctx.calls[0].method, 'DELETE');
	assert.equal(
		ctx.calls[0].url,
		'https://api.qonvix.com/v1/webhooks/0192f4a0-0000-7000-8000-0000000000b1',
	);
	assert.deepEqual(ctx.staticData, {});
	const gone = context({
		staticData: { webhookId: '0192f4a0-0000-7000-8000-0000000000b2', webhookSecret: 's' },
		replies: [apiError(404, 'not_found', 'Webhook subscription not found.')],
	});
	assert.equal(await trigger.webhookMethods.default.delete.call(gone), true);
});

function delivery({
	event = 'deal.won',
	secret = 'whsec_abc',
	t = Math.floor(Date.now() / 1000),
	tamper = false,
	stored = { webhookId: '0192f4a0-0000-7000-8000-0000000000b1', webhookSecret: 'whsec_abc' },
} = {}) {
	const body = {
		id: 'evt_1',
		type: event,
		createdAt: '2026-12-07T10:00:00.000Z',
		workspaceId: 'w1',
		data: { deal: { id: 'd1' } },
	};
	const raw = JSON.stringify(body);
	const signature = `t=${t},v1=${signPayload(secret, t, tamper ? `${raw} ` : raw)}`;
	const response = { statusCode: 200, sent: undefined };
	response.status = (code) => {
		response.statusCode = code;
		return response;
	};
	response.json = (payload) => {
		response.sent = payload;
		return response;
	};
	const ctx = context({ params: { event: 'deal.won' }, staticData: stored });
	Object.assign(ctx, {
		getRequestObject: () => ({ rawBody: Buffer.from(raw, 'utf8') }),
		getHeaderData: () => ({ 'qonvix-signature': signature }),
		getBodyData: () => body,
		getResponseObject: () => response,
	});
	return { ctx, response, body };
}

test('a signed delivery starts the workflow with the event', async () => {
	const { ctx, body } = delivery();
	const result = await new QonvixTrigger().webhook.call(ctx);
	assert.deepEqual(result, { workflowData: [[{ json: body }]] });
});

test('a bad signature, an old timestamp or a missing secret gets a 401 and no workflow run', async () => {
	for (const options of [
		{ tamper: true },
		{ secret: 'whsec_other' },
		{ t: Math.floor(Date.now() / 1000) - 301 },
		{ stored: {} },
	]) {
		const { ctx, response } = delivery(options);
		const result = await new QonvixTrigger().webhook.call(ctx);
		assert.deepEqual(result, { noWebhookResponse: true });
		assert.equal(response.statusCode, 401);
		assert.equal(response.sent.error.code, 'invalid_signature');
	}
});

test('a signed delivery of another event is acknowledged without a run', async () => {
	const { ctx } = delivery({ event: 'deal.lost' });
	const result = await new QonvixTrigger().webhook.call(ctx);
	assert.equal(result.workflowData, undefined);
	assert.deepEqual(result.webhookResponse, { received: true, ignored: true });
});

const properties = new Qonvix().description.properties;
const shownFor = (p, resource, operation) =>
	(p.displayOptions?.show?.resource ?? []).includes(resource) &&
	(p.displayOptions?.show?.operation ?? []).includes(operation);
const collectionFor = (name, resource, operation) =>
	properties.find(
		(p) => p.name === name && p.type === 'collection' && shownFor(p, resource, operation),
	);

test('optional fields live in collections: From Number, Pipeline, Stage and Lost Reason are not top level', () => {
	const topLevel = properties.map((p) => p.name);
	for (const name of ['from', 'pipelineId', 'stageId', 'lostReason']) {
		assert.equal(topLevel.includes(name), false, `${name} is a top-level field`);
	}
	// Every other optional top-level field picks what the form shows (as resource and operation do)
	// or is a collection.
	const optional = properties.filter(
		(p) => !p.required && !['collection', 'fixedCollection'].includes(p.type),
	);
	assert.deepEqual([...new Set(optional.map((p) => p.name))].sort(), [
		'assignTo',
		'operation',
		'resource',
		'sendTo',
	]);
});

test('Message › Send Template and Send Text: From Number is in Options', () => {
	for (const operation of ['sendTemplate', 'sendText']) {
		const options = collectionFor('options', 'message', operation);
		assert.ok(options, `no Options collection on ${operation}`);
		assert.equal(options.displayName, 'Options');
		assert.deepEqual(options.default, {});
		const from = options.options.find((o) => o.name === 'from');
		assert.equal(from.displayName, 'From Number Name or ID');
		assert.equal(from.typeOptions.loadOptionsMethod, 'getPhoneNumbers');
		assert.equal(from.default, '');
	}
});

test('Deal › Create and Update: Pipeline and Stage in the collection, the stages follow its pipeline', () => {
	for (const [operation, collection] of [
		['create', 'additionalFields'],
		['update', 'updateFields'],
	]) {
		const fields = collectionFor(collection, 'deal', operation);
		assert.ok(fields, `no ${collection} on deal ${operation}`);
		const names = fields.options.map((o) => o.displayName);
		assert.deepEqual(
			names,
			[...names].sort((a, b) => a.localeCompare(b)),
		);
		const pipeline = fields.options.find((o) => o.name === 'pipelineId');
		assert.equal(pipeline.displayName, 'Pipeline Name or ID');
		assert.equal(pipeline.typeOptions.loadOptionsMethod, 'getPipelines');
		const stage = fields.options.find((o) => o.name === 'stageId');
		assert.equal(stage.displayName, 'Stage Name or ID');
		assert.deepEqual(stage.typeOptions, {
			loadOptionsMethod: 'getStages',
			loadOptionsDependsOn: [`${collection}.pipelineId`],
		});
	}
	assert.equal(
		collectionFor('additionalFields', 'deal', 'create').options.some(
			(o) => o.name === 'lostReason',
		),
		false,
	);
	const lostReason = collectionFor('updateFields', 'deal', 'update').options.find(
		(o) => o.name === 'lostReason',
	);
	assert.equal(lostReason.displayName, 'Lost Reason');
	assert.equal(lostReason.type, 'string');
	assert.equal(lostReason.description, 'Required when the stage is a lost stage');
});

test('the stage list shows the stages of the pipeline picked in the same collection', async () => {
	const pipelines = {
		data: [
			{
				id: 'p1',
				name: 'Sales',
				stages: [
					{ id: 's1', name: 'New', kind: 'open' },
					{ id: 's5', name: 'Lost', kind: 'lost' },
				],
			},
			{ id: 'p2', name: 'Renewals', stages: [{ id: 's9', name: 'Due', kind: 'open' }] },
		],
	};
	const stages = (params) =>
		new Qonvix().methods.loadOptions.getStages.call(context({ params, replies: [pipelines] }));
	const sales = [
		{ name: 'New', value: 's1' },
		{ name: 'Lost (lost)', value: 's5' },
	];
	assert.deepEqual(
		await stages({ operation: 'create', additionalFields: { pipelineId: 'p1' } }),
		sales,
	);
	assert.deepEqual(
		await stages({ operation: 'update', updateFields: { pipelineId: 'p1' } }),
		sales,
	);
	// The other operation's collection is not read.
	assert.equal(
		(await stages({ operation: 'update', additionalFields: { pipelineId: 'p1' } })).length,
		3,
	);
	// No pipeline picked: every pipeline's stages, named with their pipeline.
	assert.deepEqual(await stages({ operation: 'create', additionalFields: {} }), [
		{ name: 'Sales › New', value: 's1' },
		{ name: 'Sales › Lost (lost)', value: 's5' },
		{ name: 'Renewals › Due', value: 's9' },
	]);
	assert.equal((await stages({ operation: 'create' })).length, 3);
});

test('the node sends From Number from Options and the deal fields from their collections', async () => {
	const send = context({
		params: {
			resource: 'message',
			operation: 'sendText',
			sendTo: 'phone',
			to: '+918334046000',
			text: 'Hi',
			options: { from: '0192f4a0-0000-7000-8000-0000000000f1' },
		},
		replies: [{ id: 'm1' }],
	});
	await new Qonvix().execute.call(send);
	assert.equal(
		JSON.stringify(send.calls[0].body),
		'{"type":"text","to":"+918334046000","from":"0192f4a0-0000-7000-8000-0000000000f1","text":"Hi"}',
	);
	const update = context({
		params: {
			resource: 'deal',
			operation: 'update',
			dealId: '0192f4a0-0000-7000-8000-0000000000d1',
			updateFields: { pipelineId: 'p1', stageId: 's5', lostReason: 'Budget' },
		},
		replies: [{ id: 'd1' }],
	});
	await new Qonvix().execute.call(update);
	assert.equal(update.calls[0].method, 'PATCH');
	assert.equal(JSON.stringify(update.calls[0].body), '{"stageId":"s5","lostReason":"Budget"}');
});
