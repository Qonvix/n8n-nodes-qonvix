import type { IDataObject, IHttpRequestMethods } from 'n8n-workflow';

/** Reads a node parameter for the current item (getNodeParameter bound to the item). */
export type ParamReader = (name: string, fallback?: unknown) => unknown;

export interface PlannedCall {
	method: IHttpRequestMethods;
	path: string;
	body?: IDataObject;
	qs?: IDataObject;
	/** A POST that creates or sends: it gets an Idempotency-Key. */
	idempotent: boolean;
	/** Find by phone returns a list: each contact becomes an item. */
	returnsList?: boolean;
}

export class InputError extends Error {}

const str = (value: unknown): string =>
	value === undefined || value === null ? '' : String(value).trim();

/** Drops undefined, null and empty-string values: an unfilled optional field is not sent. */
export function compact(object: IDataObject): IDataObject {
	const out: IDataObject = {};
	for (const [key, value] of Object.entries(object)) {
		if (value !== undefined && value !== null && value !== '') out[key] = value;
	}
	return out;
}

export function tagList(value: unknown): string[] {
	const raw = Array.isArray(value) ? value : String(value ?? '').split(',');
	return raw.map((tag) => String(tag).trim()).filter((tag) => tag.length > 0);
}

/** A fixedCollection of { key, value } pairs as an object. */
export function customFields(value: unknown): IDataObject | undefined {
	const pairs = (
		(value as { field?: Array<{ key?: string; value?: unknown }> } | undefined)?.field ?? []
	).filter((p) => str(p.key) !== '');
	if (pairs.length === 0) return undefined;
	return Object.fromEntries(pairs.map((p) => [str(p.key), p.value as string]));
}

function valueMinor(value: unknown): number | undefined {
	if (value === undefined || value === null || value === '') return undefined;
	const n = Number(value);
	if (!Number.isInteger(n) || n < 0) {
		throw new InputError('Value must be a whole number of paise or cents (₹1,500.00 is 150000).');
	}
	return n;
}

/** n8n date-times are ISO strings; the API wants YYYY-MM-DD. */
const dateOnly = (value: unknown): string | undefined =>
	str(value) ? str(value).slice(0, 10) : undefined;

// Path parameters. A value from an earlier node (a tag taken from a customer's message, say) must
// never change which endpoint is called: an ID must be a UUID, and any other value is one encoded
// path segment that cannot be "." or "..".
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const idSegment = (value: unknown, what: string): string => {
	const s = str(value);
	if (!s) throw new InputError(`${what} is required.`);
	if (!UUID.test(s)) {
		throw new InputError(
			`${what} must be a Qonvix AI ID, such as 0192f4a0-0000-7000-8000-000000000001.`,
		);
	}
	return encodeURIComponent(s);
};

export const textSegment = (value: unknown, what: string): string => {
	const s = str(value);
	if (!s) throw new InputError(`${what} is required.`);
	if (s === '.' || s === '..') throw new InputError(`${what} is not valid.`);
	return encodeURIComponent(s);
};

function recipient(get: ParamReader): IDataObject {
	const by = get('sendTo', 'phone');
	if (by === 'contact') {
		const contactId = str(get('contactId'));
		if (!contactId) throw new InputError('Contact ID is required.');
		return { contactId };
	}
	const to = str(get('to'));
	if (!to) throw new InputError('Phone Number is required.');
	return { to };
}

function templateObject(get: ParamReader): IDataObject {
	const variables = (
		(get('bodyVariables', {}) as { variable?: Array<{ value?: unknown }> }).variable ?? []
	).map((v) => String(v.value ?? ''));
	const headerInput = get('header', {}) as IDataObject;
	const header: IDataObject = {};
	if (str(headerInput.text)) header.text = str(headerInput.text);
	if (str(headerInput.mediaUrl)) {
		const type = ['image', 'video', 'document'].includes(str(headerInput.mediaType))
			? str(headerInput.mediaType)
			: 'image';
		header.media = compact({
			type,
			url: str(headerInput.mediaUrl),
			filename: type === 'document' ? str(headerInput.filename) : undefined,
		});
	}
	const buttons = (
		(
			get('buttons', {}) as {
				button?: Array<{ index?: unknown; urlSuffix?: unknown; payload?: unknown }>;
			}
		).button ?? []
	)
		.map((b) =>
			compact({
				index: Number(b.index ?? 0),
				urlSuffix: str(b.urlSuffix),
				payload: str(b.payload),
			}),
		)
		.sort((a, b) => Number(a.index) - Number(b.index));
	return compact({
		id: str(get('templateId')),
		bodyVariables: variables.length > 0 ? variables : undefined,
		header: Object.keys(header).length > 0 ? header : undefined,
		buttons: buttons.length > 0 ? buttons : undefined,
	});
}

/** The API call for a resource and operation, from the node's parameters for one item. */
export function planRequest(resource: string, operation: string, get: ParamReader): PlannedCall {
	const key = `${resource}.${operation}`;
	switch (key) {
		case 'message.sendTemplate':
		case 'message.sendText': {
			const options = (get('options', {}) ?? {}) as IDataObject;
			const body: IDataObject = {
				type: operation === 'sendTemplate' ? 'template' : 'text',
				...recipient(get),
			};
			if (str(options.from)) body.from = str(options.from);
			if (operation === 'sendTemplate') body.template = templateObject(get);
			else body.text = String(get('text') ?? '');
			return { method: 'POST', path: '/messages', body, idempotent: true };
		}
		case 'contact.create': {
			const extra = get('additionalFields', {}) as IDataObject;
			const tags = tagList(extra.tags);
			return {
				method: 'POST',
				path: '/contacts',
				body: compact({
					phone: str(get('phone')),
					name: str(extra.name),
					email: str(extra.email),
					optIn: str(extra.optIn),
					tags: tags.length > 0 ? tags : undefined,
					customFields: customFields(extra.customFields),
				}),
				idempotent: true,
			};
		}
		case 'contact.update': {
			const fields = get('updateFields', {}) as IDataObject;
			return {
				method: 'PATCH',
				path: `/contacts/${idSegment(get('contactId'), 'Contact ID')}`,
				body: compact({
					name: str(fields.name),
					email: str(fields.email),
					optIn: str(fields.optIn),
					ownerId: str(fields.ownerId),
					blocked: typeof fields.blocked === 'boolean' ? fields.blocked : undefined,
					customFields: customFields(fields.customFields),
				}),
				idempotent: false,
			};
		}
		case 'contact.addTags': {
			const tags = tagList(get('tags'));
			if (tags.length === 0) throw new InputError('Give at least one tag.');
			return {
				method: 'POST',
				path: `/contacts/${idSegment(get('contactId'), 'Contact ID')}/tags`,
				body: { tags },
				idempotent: true,
			};
		}
		case 'contact.removeTag':
			return {
				method: 'DELETE',
				path: `/contacts/${idSegment(get('contactId'), 'Contact ID')}/tags/${textSegment(get('tag'), 'Tag')}`,
				idempotent: false,
			};
		case 'contact.findByPhone':
			return {
				method: 'GET',
				path: '/contacts',
				qs: { phone: str(get('phone')) },
				idempotent: false,
				returnsList: true,
			};
		case 'contact.search':
			return {
				method: 'GET',
				path: '/contacts',
				qs: { search: str(get('search')) },
				idempotent: false,
				returnsList: true,
			};
		case 'deal.create': {
			const extra = get('additionalFields', {}) as IDataObject;
			return {
				method: 'POST',
				path: '/deals',
				body: compact({
					contactId: str(get('contactId')),
					title: str(get('title')),
					pipelineId: str(extra.pipelineId),
					stageId: str(extra.stageId),
					valueMinor: valueMinor(extra.valueMinor),
					ownerId: str(extra.ownerId),
					expectedCloseOn: dateOnly(extra.expectedCloseOn),
					nextStep: str(extra.nextStep),
					customFields: customFields(extra.customFields),
				}),
				idempotent: true,
			};
		}
		case 'deal.update': {
			const fields = get('updateFields', {}) as IDataObject;
			return {
				method: 'PATCH',
				path: `/deals/${idSegment(get('dealId'), 'Deal ID')}`,
				// The pipeline in Update Fields only lists its stages: it is never sent.
				body: compact({
					stageId: str(fields.stageId),
					lostReason: str(fields.lostReason),
					title: str(fields.title),
					valueMinor: valueMinor(fields.valueMinor),
					ownerId: str(fields.ownerId),
					expectedCloseOn: dateOnly(fields.expectedCloseOn),
					nextStep: str(fields.nextStep),
					customFields: customFields(fields.customFields),
				}),
				idempotent: false,
			};
		}
		case 'conversation.assign': {
			const unassign = get('assignTo', 'member') === 'nobody';
			const memberId = str(get('memberId'));
			if (!unassign && !memberId)
				throw new InputError('Choose a teammate, or set Assign To to Nobody.');
			return {
				method: 'POST',
				path: `/conversations/${idSegment(get('conversationId'), 'Conversation ID')}/assign`,
				body: { memberId: unassign ? null : memberId },
				idempotent: true,
			};
		}
		case 'journey.enrol':
			return {
				method: 'POST',
				path: `/journeys/${idSegment(get('journeyId'), 'Journey')}/enrolments`,
				body: { contactId: str(get('contactId')) },
				idempotent: true,
			};
		case 'journey.remove':
			return {
				method: 'DELETE',
				path: `/journeys/${idSegment(get('journeyId'), 'Journey')}/enrolments/${idSegment(get('contactId'), 'Contact ID')}`,
				// Not in the journey (never enrolled, or already finished or left): { removed: false }.
				idempotent: false,
			};
		default:
			throw new InputError(`The operation ${key} is not supported.`);
	}
}
