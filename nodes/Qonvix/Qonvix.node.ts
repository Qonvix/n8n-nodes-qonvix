import type {
	IDataObject,
	IExecuteFunctions,
	ILoadOptionsFunctions,
	INodeExecutionData,
	INodePropertyOptions,
	INodeType,
	INodeTypeDescription,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';
import { idempotencyKey, qonvixApiRequest, qonvixApiRequestAll } from './GenericFunctions';
import {
	contactProperties,
	conversationProperties,
	dealProperties,
	journeyProperties,
	messageProperties,
	operationProperties,
	resourceProperty,
} from './descriptions';
import { planRequest } from './requests';

export class Qonvix implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Qonvix AI',
		name: 'qonvix',
		icon: { light: 'file:qonvix.svg', dark: 'file:qonvix.dark.svg' },
		group: ['output'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description:
			'Send WhatsApp messages and manage contacts, deals, conversations and journeys in Qonvix AI',
		defaults: { name: 'Qonvix AI' },
		usableAsTool: true,
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		credentials: [{ name: 'qonvixApi', required: true }],
		properties: [
			resourceProperty,
			...operationProperties,
			...messageProperties,
			...contactProperties,
			...dealProperties,
			...conversationProperties,
			...journeyProperties,
		],
	};

	methods = {
		loadOptions: {
			async getPhoneNumbers(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const response = await qonvixApiRequest.call(this, {
					method: 'GET',
					path: '/phone-numbers',
				});
				return ((response.data as IDataObject[]) ?? []).map((n) => ({
					name: n.verifiedName ? `${n.displayPhone} (${n.verifiedName})` : String(n.displayPhone),
					value: String(n.id),
				}));
			},
			async getTemplates(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const templates = await qonvixApiRequestAll.call(this, '/templates', {
					status: 'approved',
				});
				return templates.map((t) => {
					const header = t.header as IDataObject;
					const parts = [`${t.bodyVariables} body variable(s)`];
					if (header?.format && header.format !== 'none') parts.push(`${header.format} header`);
					return {
						name: `${t.name} (${t.language})`,
						value: String(t.id),
						description: parts.join(', '),
					};
				});
			},
			async getPipelines(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const response = await qonvixApiRequest.call(this, { method: 'GET', path: '/pipelines' });
				return ((response.data as IDataObject[]) ?? []).map((p) => ({
					name: p.isDefault ? `${p.name} (default)` : String(p.name),
					value: String(p.id),
				}));
			},
			async getStages(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const response = await qonvixApiRequest.call(this, { method: 'GET', path: '/pipelines' });
				// The pipeline picked in the same collection: Additional Fields (Create) or Update Fields.
				const collection =
					this.getCurrentNodeParameter('operation') === 'update'
						? 'updateFields'
						: 'additionalFields';
				const fields = (this.getCurrentNodeParameter(collection) ?? {}) as IDataObject;
				const chosen = String(fields.pipelineId ?? '').trim();
				const pipelines = ((response.data as IDataObject[]) ?? []).filter(
					(p) => !chosen || p.id === chosen,
				);
				const many = pipelines.length > 1;
				return pipelines.flatMap((p) =>
					((p.stages as IDataObject[]) ?? []).map((s) => ({
						name: `${many ? `${p.name} › ` : ''}${s.name}${s.kind === 'open' ? '' : ` (${s.kind})`}`,
						value: String(s.id),
					})),
				);
			},
			async getMembers(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				const members = await qonvixApiRequestAll.call(this, '/members');
				return members.map((m) => ({
					name: m.name ? `${m.name} (${m.email})` : String(m.email),
					value: String(m.id),
				}));
			},
			async getJourneys(this: ILoadOptionsFunctions): Promise<INodePropertyOptions[]> {
				// Switched-on journeys only, newest first.
				const journeys = await qonvixApiRequestAll.call(this, '/journeys', { active: 'true' });
				return journeys.map((j) => ({
					name: String(j.name),
					value: String(j.id),
					description: j.trigger ? `Starts on: ${String(j.trigger).replace(/_/g, ' ')}` : undefined,
				}));
			},
		},
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];
		const node = this.getNode();
		const runIndex = this.getExecuteData()?.runIndex ?? 0;

		for (let i = 0; i < items.length; i++) {
			try {
				const resource = this.getNodeParameter('resource', i) as string;
				const operation = this.getNodeParameter('operation', i) as string;
				const call = planRequest(resource, operation, (name, fallback) =>
					this.getNodeParameter(name, i, fallback),
				);
				const response = await qonvixApiRequest.call(this, {
					method: call.method,
					path: call.path,
					body: call.body,
					qs: call.qs,
					idempotencyKey: call.idempotent
						? idempotencyKey(this.getExecutionId(), node.id, runIndex, i)
						: undefined,
				});
				const results = call.returnsList ? ((response.data as IDataObject[]) ?? []) : [response];
				for (const result of results) returnData.push({ json: result, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({ json: { error: (error as Error).message }, pairedItem: { item: i } });
					continue;
				}
				if (error instanceof NodeApiError) {
					// Keep the API's message, code and status, and say which item failed.
					throw new NodeApiError(node, (error.cause ?? {}) as JsonObject, {
						itemIndex: i,
						message: error.message,
						description: error.description ?? undefined,
						httpCode: error.httpCode ?? undefined,
					});
				}
				throw new NodeOperationError(node, error as Error, { itemIndex: i });
			}
		}
		return [returnData];
	}
}
