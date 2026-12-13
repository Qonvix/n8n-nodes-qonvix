'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { planRequest, InputError } = require('../dist/nodes/Qonvix/requests');

const reader = (params) => (name, fallback) =>
	params[name] === undefined ? fallback : params[name];
const plan = (resource, operation, params) => planRequest(resource, operation, reader(params));

test('send template: recipient, number, template id, variables, header file and buttons', () => {
	const call = plan('message', 'sendTemplate', {
		sendTo: 'phone',
		to: ' +919876543210 ',
		templateId: 'tpl_1',
		options: { from: 'num_1' },
		bodyVariables: { variable: [{ value: 'Meera' }, { value: 'ORD-42' }] },
		header: {
			mediaType: 'document',
			mediaUrl: 'https://example.com/invoice.pdf',
			filename: 'Invoice.pdf',
		},
		buttons: {
			button: [
				{ index: 1, payload: 'stop', urlSuffix: '' },
				{ index: 0, urlSuffix: 'ORD-42', payload: '' },
			],
		},
	});
	assert.deepEqual(call, {
		method: 'POST',
		path: '/messages',
		idempotent: true,
		body: {
			type: 'template',
			to: '+919876543210',
			from: 'num_1',
			template: {
				id: 'tpl_1',
				bodyVariables: ['Meera', 'ORD-42'],
				header: {
					media: {
						type: 'document',
						url: 'https://example.com/invoice.pdf',
						filename: 'Invoice.pdf',
					},
				},
				buttons: [
					{ index: 0, urlSuffix: 'ORD-42' },
					{ index: 1, payload: 'stop' },
				],
			},
		},
	});
});

test('send template with no extras sends only the template id', () => {
	const call = plan('message', 'sendTemplate', {
		sendTo: 'contact',
		contactId: '0192f4a0-0000-7000-8000-0000000000c1',
		templateId: 'tpl_1',
		header: { mediaType: 'image' },
	});
	assert.deepEqual(call.body, {
		type: 'template',
		contactId: '0192f4a0-0000-7000-8000-0000000000c1',
		template: { id: 'tpl_1' },
	});
});

test('send text to a contact', () => {
	const call = plan('message', 'sendText', {
		sendTo: 'contact',
		contactId: '0192f4a0-0000-7000-8000-0000000000c1',
		text: 'Yes, we deliver.',
	});
	assert.deepEqual(call.body, {
		type: 'text',
		contactId: '0192f4a0-0000-7000-8000-0000000000c1',
		text: 'Yes, we deliver.',
	});
	assert.throws(
		() => plan('message', 'sendText', { sendTo: 'phone', to: '', text: 'x' }),
		InputError,
	);
});

test('create contact sends only filled fields, tags as a list and custom fields as an object', () => {
	const call = plan('contact', 'create', {
		phone: '+919876543210',
		additionalFields: {
			name: 'Meera',
			email: '',
			tags: 'Lead, Bengaluru ,',
			optIn: 'opted_in',
			customFields: {
				field: [
					{ key: 'city', value: 'Bengaluru' },
					{ key: '', value: 'x' },
				],
			},
		},
	});
	assert.deepEqual(call, {
		method: 'POST',
		path: '/contacts',
		idempotent: true,
		body: {
			phone: '+919876543210',
			name: 'Meera',
			optIn: 'opted_in',
			tags: ['Lead', 'Bengaluru'],
			customFields: { city: 'Bengaluru' },
		},
	});
});

test('update contact is a PATCH without an Idempotency-Key', () => {
	const call = plan('contact', 'update', {
		contactId: ' 0192f4a0-0000-7000-8000-0000000000c1 ',
		updateFields: { blocked: false, ownerId: 'm1' },
	});
	assert.deepEqual(call, {
		method: 'PATCH',
		path: '/contacts/0192f4a0-0000-7000-8000-0000000000c1',
		idempotent: false,
		body: { blocked: false, ownerId: 'm1' },
	});
});

test('add tags and remove a tag', () => {
	assert.deepEqual(
		plan('contact', 'addTags', {
			contactId: '0192f4a0-0000-7000-8000-0000000000c1',
			tags: 'VIP, Repeat',
		}),
		{
			method: 'POST',
			path: '/contacts/0192f4a0-0000-7000-8000-0000000000c1/tags',
			body: { tags: ['VIP', 'Repeat'] },
			idempotent: true,
		},
	);
	assert.throws(
		() =>
			plan('contact', 'addTags', {
				contactId: '0192f4a0-0000-7000-8000-0000000000c1',
				tags: ' , ',
			}),
		/at least one tag/,
	);
	assert.deepEqual(
		plan('contact', 'removeTag', {
			contactId: '0192f4a0-0000-7000-8000-0000000000c1',
			tag: 'Follow up',
		}),
		{
			method: 'DELETE',
			path: '/contacts/0192f4a0-0000-7000-8000-0000000000c1/tags/Follow%20up',
			idempotent: false,
		},
	);
});

test('find by phone is a GET returning a list', () => {
	assert.deepEqual(plan('contact', 'findByPhone', { phone: '+919876543210' }), {
		method: 'GET',
		path: '/contacts',
		qs: { phone: '+919876543210' },
		idempotent: false,
		returnsList: true,
	});
});

test('search contacts is a GET with search, returning a list', () => {
	assert.deepEqual(plan('contact', 'search', { search: 'Asha Verma' }), {
		method: 'GET',
		path: '/contacts',
		qs: { search: 'Asha Verma' },
		idempotent: false,
		returnsList: true,
	});
});

test('create deal: pipeline, stage, value and the close date as YYYY-MM-DD', () => {
	const call = plan('deal', 'create', {
		contactId: '0192f4a0-0000-7000-8000-0000000000c1',
		title: '40 areca palms',
		additionalFields: {
			pipelineId: 'p1',
			stageId: '',
			valueMinor: 4320000,
			expectedCloseOn: '2026-12-20T00:00:00.000+05:30',
			ownerId: 'm1',
		},
	});
	assert.deepEqual(call.body, {
		contactId: '0192f4a0-0000-7000-8000-0000000000c1',
		title: '40 areca palms',
		pipelineId: 'p1',
		valueMinor: 4320000,
		ownerId: 'm1',
		expectedCloseOn: '2026-12-20',
	});
	assert.throws(
		() =>
			plan('deal', 'create', {
				contactId: '0192f4a0-0000-7000-8000-0000000000c1',
				title: 'x',
				additionalFields: { valueMinor: 15.5 },
			}),
		/whole number/,
	);
});

test('update deal moves the stage with a lost reason and never sends the pipeline', () => {
	const call = plan('deal', 'update', {
		dealId: '0192f4a0-0000-7000-8000-0000000000d1',
		updateFields: { pipelineId: 'p1', stageId: 's9', lostReason: 'Went with another supplier' },
	});
	assert.deepEqual(call, {
		method: 'PATCH',
		path: '/deals/0192f4a0-0000-7000-8000-0000000000d1',
		idempotent: false,
		body: { stageId: 's9', lostReason: 'Went with another supplier' },
	});
});

test('assign and unassign a conversation', () => {
	assert.deepEqual(
		plan('conversation', 'assign', {
			conversationId: '0192f4a0-0000-7000-8000-0000000000a1',
			assignTo: 'member',
			memberId: 'm1',
		}).body,
		{ memberId: 'm1' },
	);
	assert.deepEqual(
		plan('conversation', 'assign', {
			conversationId: '0192f4a0-0000-7000-8000-0000000000a1',
			assignTo: 'nobody',
			memberId: 'm1',
		}).body,
		{ memberId: null },
	);
	assert.throws(
		() =>
			plan('conversation', 'assign', {
				conversationId: '0192f4a0-0000-7000-8000-0000000000a1',
				assignTo: 'member',
				memberId: '',
			}),
		/Choose a teammate/,
	);
});

test('enrol in a journey and remove from it', () => {
	const journeyId = '0192f4a0-0000-7000-8000-00000000000d';
	const contactId = '0192f4a0-0000-7000-8000-0000000000c1';
	assert.deepEqual(
		plan('journey', 'enrol', { journeyId: ` ${journeyId} `, contactId: ` ${contactId} ` }),
		{
			method: 'POST',
			path: `/journeys/${journeyId}/enrolments`,
			body: { contactId },
			idempotent: true,
		},
	);
	assert.deepEqual(plan('journey', 'remove', { journeyId, contactId }), {
		method: 'DELETE',
		path: `/journeys/${journeyId}/enrolments/${contactId}`,
		idempotent: false,
	});
	assert.throws(
		() => plan('journey', 'enrol', { journeyId: '', contactId }),
		/Journey is required/,
	);
});

test('an unknown operation is refused', () => {
	assert.throws(() => plan('deal', 'delete', {}), /not supported/);
});

test('path values cannot change the endpoint: IDs must be UUIDs, a tag is one encoded segment', () => {
	const contactId = '0192f4a0-0000-7000-8000-0000000000c1';
	assert.equal(
		plan('contact', 'removeTag', { contactId, tag: '../../../webhooks/x?a=1#frag' }).path,
		`/contacts/${contactId}/tags/..%2F..%2F..%2Fwebhooks%2Fx%3Fa%3D1%23frag`,
	);
	for (const tag of ['..', '.']) {
		assert.throws(() => plan('contact', 'removeTag', { contactId, tag }), /Tag is not valid/);
	}
	for (const bad of ['../webhooks/x', '..', 'c1?x=1', 'c1#x', `${contactId}/tags`]) {
		assert.throws(
			() => plan('contact', 'update', { contactId: bad, updateFields: {} }),
			/Contact ID must be a Qonvix AI ID/,
		);
		assert.throws(
			() => plan('contact', 'addTags', { contactId: bad, tags: 'x' }),
			/Contact ID must be a Qonvix AI ID/,
		);
		assert.throws(
			() => plan('contact', 'removeTag', { contactId: bad, tag: 'x' }),
			/Contact ID must be a Qonvix AI ID/,
		);
		assert.throws(
			() => plan('deal', 'update', { dealId: bad, updateFields: {} }),
			/Deal ID must be a Qonvix AI ID/,
		);
		assert.throws(
			() => plan('conversation', 'assign', { conversationId: bad, assignTo: 'nobody' }),
			/Conversation ID must be a Qonvix AI ID/,
		);
		assert.throws(
			() => plan('journey', 'enrol', { journeyId: bad, contactId }),
			/Journey must be a Qonvix AI ID/,
		);
		assert.throws(
			() =>
				plan('journey', 'remove', {
					journeyId: '0192f4a0-0000-7000-8000-00000000000d',
					contactId: bad,
				}),
			/Contact ID must be a Qonvix AI ID/,
		);
	}
});

// 0.3.0 moved From Number into Options, Pipeline and Stage into Additional Fields (Create) and
// Update Fields (Update), and Lost Reason into Update Fields. The request bodies must not change:
// each string below is exactly the body 0.2.0 sent for the same values in its top-level fields.
const MOVED = {
	contactId: '0192f4a0-0000-7000-8000-0000000000c1',
	dealId: '0192f4a0-0000-7000-8000-0000000000d1',
	pipelineId: '0192f4a0-0000-7000-8000-0000000000e1',
	stageId: '0192f4a0-0000-7000-8000-0000000000e5',
	from: '0192f4a0-0000-7000-8000-0000000000f1',
	templateId: '0192f4a0-0000-7000-8000-0000000000a7',
};

test('moved fields: the request bodies are byte for byte the ones 0.2.0 sent', () => {
	const template = plan('message', 'sendTemplate', {
		sendTo: 'phone',
		to: ' +918334046000 ',
		templateId: MOVED.templateId,
		bodyVariables: { variable: [{ value: 'Biswa' }] },
		options: { from: ` ${MOVED.from} ` },
	});
	assert.equal(
		JSON.stringify(template.body),
		'{"type":"template","to":"+918334046000","from":"0192f4a0-0000-7000-8000-0000000000f1","template":{"id":"0192f4a0-0000-7000-8000-0000000000a7","bodyVariables":["Biswa"]}}',
	);
	const text = plan('message', 'sendText', {
		sendTo: 'contact',
		contactId: MOVED.contactId,
		text: 'Hello from n8n',
		options: { from: MOVED.from },
	});
	assert.equal(
		JSON.stringify(text.body),
		'{"type":"text","contactId":"0192f4a0-0000-7000-8000-0000000000c1","from":"0192f4a0-0000-7000-8000-0000000000f1","text":"Hello from n8n"}',
	);
	const create = plan('deal', 'create', {
		contactId: MOVED.contactId,
		title: 'Areca palms',
		additionalFields: {
			valueMinor: 150000,
			nextStep: 'Call',
			expectedCloseOn: '2026-12-20T00:00:00.000+05:30',
			pipelineId: MOVED.pipelineId,
			stageId: MOVED.stageId,
		},
	});
	assert.equal(
		JSON.stringify(create.body),
		'{"contactId":"0192f4a0-0000-7000-8000-0000000000c1","title":"Areca palms","pipelineId":"0192f4a0-0000-7000-8000-0000000000e1","stageId":"0192f4a0-0000-7000-8000-0000000000e5","valueMinor":150000,"expectedCloseOn":"2026-12-20","nextStep":"Call"}',
	);
	const update = plan('deal', 'update', {
		dealId: MOVED.dealId,
		updateFields: {
			title: 'Areca palms (lost)',
			nextStep: 'None',
			pipelineId: MOVED.pipelineId,
			stageId: MOVED.stageId,
			lostReason: 'Went with another supplier',
		},
	});
	assert.equal(
		JSON.stringify(update.body),
		'{"stageId":"0192f4a0-0000-7000-8000-0000000000e5","lostReason":"Went with another supplier","title":"Areca palms (lost)","nextStep":"None"}',
	);
});

test('moved fields: unset, empty or blank, their keys are left out of the body', () => {
	for (const options of [undefined, {}, { from: '' }, { from: '   ' }]) {
		for (const operation of ['sendTemplate', 'sendText']) {
			const call = plan('message', operation, {
				sendTo: 'phone',
				to: '+918334046000',
				templateId: MOVED.templateId,
				text: 'Hi',
				...(options === undefined ? {} : { options }),
			});
			assert.equal('from' in call.body, false, `${operation} with ${JSON.stringify(options)}`);
		}
	}
	for (const additionalFields of [undefined, {}, { pipelineId: '', stageId: '' }]) {
		const call = plan('deal', 'create', {
			contactId: MOVED.contactId,
			title: 'Areca palms',
			...(additionalFields === undefined ? {} : { additionalFields }),
		});
		assert.equal(
			JSON.stringify(call.body),
			'{"contactId":"0192f4a0-0000-7000-8000-0000000000c1","title":"Areca palms"}',
		);
	}
	for (const updateFields of [undefined, {}, { stageId: '', lostReason: '', pipelineId: '' }]) {
		const call = plan('deal', 'update', {
			dealId: MOVED.dealId,
			...(updateFields === undefined ? {} : { updateFields }),
		});
		assert.equal(JSON.stringify(call.body), '{}');
	}
	// The pipeline alone only lists stages in the editor: an update never sends it.
	assert.deepEqual(
		plan('deal', 'update', { dealId: MOVED.dealId, updateFields: { pipelineId: MOVED.pipelineId } })
			.body,
		{},
	);
});
