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
		from: 'num_1',
		templateId: 'tpl_1',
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
		pipelineId: 'p1',
		stageId: '',
		additionalFields: {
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
		pipelineId: 'p1',
		stageId: 's9',
		lostReason: 'Went with another supplier',
		updateFields: {},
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
