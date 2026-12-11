import type {
	IDataObject,
	IHookFunctions,
	INodeType,
	INodeTypeDescription,
	IWebhookFunctions,
	IWebhookResponseData,
} from 'n8n-workflow';
import { NodeConnectionTypes } from 'n8n-workflow';
import { qonvixApiRequest } from '../Qonvix/GenericFunctions';
import { UUID } from '../Qonvix/requests';
import { verifySignature } from './signature';

export const EVENTS = [
	{
		name: 'AI Handed a Chat to the Team',
		value: 'ai.handover',
		description: 'An AI agent passed a WhatsApp chat to your team',
	},
	{ name: 'Contact Created', value: 'contact.created' },
	{
		name: 'Contact Enrolled in Journey',
		value: 'journey.enrolled',
		description: 'A contact entered a journey (by its trigger, by hand or through the API)',
	},
	{
		name: 'Contact Opted Out',
		value: 'contact.opted_out',
		description: 'A contact opted out of marketing messages (STOP, a Stop button, by hand, …)',
	},
	{ name: 'Deal Created', value: 'deal.created' },
	{ name: 'Deal Lost', value: 'deal.lost' },
	{ name: 'Deal Stage Changed', value: 'deal.stage_changed' },
	{ name: 'Deal Won', value: 'deal.won' },
	{
		name: 'Journey Completed',
		value: 'journey.completed',
		description: 'A contact finished a journey; says whether they reached its goal',
	},
	{
		name: 'Journey Exited',
		value: 'journey.exited',
		description: 'A contact left a journey before its end (replied, opted out, removed, …)',
	},
	{
		name: 'Journey Step Sent',
		value: 'journey.step_sent',
		description: 'A journey sent a contact a WhatsApp template',
	},
	{
		name: 'Message Received',
		value: 'message.received',
		description: 'A customer sent a WhatsApp message',
	},
	{
		name: 'Message Status Changed',
		value: 'message.status_changed',
		description: 'A message you sent was sent, delivered, read or failed',
	},
];

interface StoredSubscription extends IDataObject {
	webhookId?: string;
	webhookSecret?: string;
	webhookEvent?: string;
}

export class QonvixTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Qonvix AI Trigger',
		name: 'qonvixTrigger',
		icon: { light: 'file:qonvix.svg', dark: 'file:qonvix.dark.svg' },
		group: ['trigger'],
		version: 1,
		subtitle: '={{$parameter["event"]}}',
		description:
			'Starts the workflow when something happens in Qonvix AI: a WhatsApp message, a new contact, a deal change, an AI handover, a journey or an opt-out',
		defaults: { name: 'Qonvix AI Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'qonvixApi', required: true }],
		webhooks: [
			{ name: 'default', httpMethod: 'POST', responseMode: 'onReceived', path: 'webhook' },
		],
		properties: [
			{
				displayName: 'Event',
				name: 'event',
				type: 'options',
				required: true,
				default: 'message.received',
				options: EVENTS,
			},
		],
	};

	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				const stored = this.getWorkflowStaticData('node') as StoredSubscription;
				if (!stored.webhookId) return false;
				const webhookUrl = this.getNodeWebhookUrl('default');
				const event = this.getNodeParameter('event') as string;
				const response = await qonvixApiRequest.call(this, { method: 'GET', path: '/webhooks' });
				const found = ((response.data as IDataObject[]) ?? []).find(
					(s) => s.id === stored.webhookId,
				);
				if (
					found &&
					found.url === webhookUrl &&
					(found.events as string[]).includes(event) &&
					stored.webhookSecret
				)
					return true;
				// Gone, or set up for another URL or event: forget it so create() makes a fresh one.
				delete stored.webhookId;
				delete stored.webhookSecret;
				delete stored.webhookEvent;
				return false;
			},

			async create(this: IHookFunctions): Promise<boolean> {
				const webhookUrl = this.getNodeWebhookUrl('default') as string;
				const event = this.getNodeParameter('event') as string;
				const workflow = this.getWorkflow();
				// No Idempotency-Key: the signing secret is returned only once, so a replay could not give it back.
				const response = await qonvixApiRequest.call(this, {
					method: 'POST',
					path: '/webhooks',
					body: {
						url: webhookUrl,
						events: [event],
						description: `n8n: ${workflow.name ?? workflow.id ?? 'workflow'}`.slice(0, 200),
					},
				});
				if (!response.id || !response.secret) return false;
				const stored = this.getWorkflowStaticData('node') as StoredSubscription;
				stored.webhookId = String(response.id);
				stored.webhookSecret = String(response.secret);
				stored.webhookEvent = event;
				return true;
			},

			async delete(this: IHookFunctions): Promise<boolean> {
				const stored = this.getWorkflowStaticData('node') as StoredSubscription;
				// The stored id came from the API; anything that is not a UUID is not ours to delete.
				if (stored.webhookId && UUID.test(stored.webhookId)) {
					try {
						await qonvixApiRequest.call(this, {
							method: 'DELETE',
							path: `/webhooks/${encodeURIComponent(stored.webhookId)}`,
						});
					} catch (error) {
						// Already deleted in Settings › Developers: nothing left to undo.
						if ((error as { httpCode?: string }).httpCode !== '404') return false;
					}
				}
				delete stored.webhookId;
				delete stored.webhookSecret;
				delete stored.webhookEvent;
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const stored = this.getWorkflowStaticData('node') as StoredSubscription;
		const request = this.getRequestObject();
		const rawBody = request.rawBody
			? request.rawBody.toString('utf8')
			: JSON.stringify(this.getBodyData());
		const problem = stored.webhookSecret
			? verifySignature(this.getHeaderData()['qonvix-signature'], rawBody, stored.webhookSecret)
			: 'no signing secret stored for this trigger';
		if (problem !== null) {
			const response = this.getResponseObject();
			response
				.status(401)
				.json({ error: { code: 'invalid_signature', message: `Refused: ${problem}.` } });
			return { noWebhookResponse: true };
		}
		const body = this.getBodyData();
		const event = this.getNodeParameter('event') as string;
		if (body.type !== event) {
			// Signed, but for another event: acknowledge without starting the workflow.
			return { webhookResponse: { received: true, ignored: true } };
		}
		return { workflowData: [this.helpers.returnJsonArray(body)] };
	}
}
