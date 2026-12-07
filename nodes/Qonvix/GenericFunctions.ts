import type {
	IDataObject,
	IExecuteFunctions,
	IHookFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError, sleep } from 'n8n-workflow';

/** Sent as X-Qonvix-Client: Settings › Developers in Qonvix AI shows n8n as connected. Keep in step with package.json. */
export const CLIENT_VERSION = '0.1.3';
export const CLIENT_HEADER = `n8n/${CLIENT_VERSION}`;
export const DEFAULT_BASE_URL = 'https://api.qonvix.com/v1';

type Context = IExecuteFunctions | ILoadOptionsFunctions | IHookFunctions;

export interface ApiCall {
	method: IHttpRequestMethods;
	path: string;
	body?: IDataObject;
	qs?: IDataObject;
	/** POST creates and sends: the Idempotency-Key header to send. */
	idempotencyKey?: string;
}

const MAX_ATTEMPTS = 3;

/**
 * An Idempotency-Key for one action on one item: the same on n8n's "Retry On Fail" (same
 * execution, node, run and item), so a retried send or create is done once.
 */
export function idempotencyKey(
	executionId: string | undefined,
	nodeId: string,
	runIndex: number,
	itemIndex: number,
): string {
	const execution =
		executionId && /^[\x21-\x7e]+$/.test(executionId) ? executionId : `manual-${randomPart()}`;
	return `n8n-${execution}-${nodeId}-${runIndex}-${itemIndex}`.slice(0, 255);
}

function randomPart(): string {
	return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

/** The API's error body, { error: { code, message, details?, requestId } }, in one line. */
export function describeApiError(
	body: unknown,
	status?: number,
): { message: string; code?: string } {
	const error = (
		body as
			| {
					error?: {
						code?: string;
						message?: string;
						details?: Array<{ path?: string; message?: string }>;
						requestId?: string;
					};
			  }
			| undefined
	)?.error;
	if (!error || typeof error !== 'object')
		return { message: `Qonvix AI answered ${status ?? 'with an error'}.` };
	const details =
		Array.isArray(error.details) && error.details.length > 0
			? ` ${error.details.map((d) => (d.path ? `${d.path}: ${d.message}` : d.message)).join('; ')}.`
			: '';
	const request = error.requestId ? ` (request ${error.requestId})` : '';
	return { message: `${error.message ?? 'Request failed.'}${details}${request}`, code: error.code };
}

function statusOf(error: unknown): number | undefined {
	const e = error as {
		httpCode?: string;
		statusCode?: number;
		response?: { status?: number };
		cause?: { status?: number };
	};
	const status = Number(e?.httpCode ?? e?.statusCode ?? e?.response?.status ?? e?.cause?.status);
	return Number.isFinite(status) && status > 0 ? status : undefined;
}

function bodyOf(error: unknown): unknown {
	const e = error as {
		response?: { body?: unknown; data?: unknown };
		cause?: { response?: { body?: unknown; data?: unknown } };
		description?: unknown;
	};
	return (
		e?.response?.body ?? e?.response?.data ?? e?.cause?.response?.body ?? e?.cause?.response?.data
	);
}

function retryAfterSeconds(error: unknown): number {
	const e = error as {
		response?: { headers?: Record<string, string> };
		cause?: { response?: { headers?: Record<string, string> } };
	};
	const headers = e?.response?.headers ?? e?.cause?.response?.headers ?? {};
	const value = Number(headers['retry-after'] ?? headers['Retry-After']);
	return Number.isFinite(value) && value > 0 ? Math.min(value, 10) : 1;
}

/**
 * One call to the Qonvix AI public API with the node's credentials. A 429 waits for Retry-After
 * and tries again; a 5xx or a dropped connection is retried only when the call is safe to repeat
 * (GET, PATCH, or a POST carrying an Idempotency-Key).
 */
export async function qonvixApiRequest(this: Context, call: ApiCall): Promise<IDataObject> {
	const credentials = await this.getCredentials<{ baseUrl?: string }>('qonvixApi');
	const baseUrl = String(credentials.baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
	const headers: IDataObject = { 'X-Qonvix-Client': CLIENT_HEADER, Accept: 'application/json' };
	if (call.idempotencyKey) headers['Idempotency-Key'] = call.idempotencyKey;
	const options: IHttpRequestOptions = {
		method: call.method,
		url: `${baseUrl}${call.path}`,
		headers,
		json: true,
	};
	if (call.body !== undefined) options.body = call.body;
	if (call.qs !== undefined) options.qs = call.qs;
	const repeatable =
		call.method === 'GET' || call.method === 'PATCH' || Boolean(call.idempotencyKey);

	for (let attempt = 1; ; attempt++) {
		try {
			return (await this.helpers.httpRequestWithAuthentication.call(
				this,
				'qonvixApi',
				options,
			)) as IDataObject;
		} catch (error) {
			const status = statusOf(error);
			const body = bodyOf(error);
			const code = describeApiError(body, status).code;
			const retry =
				attempt < MAX_ATTEMPTS &&
				(status === 429 ||
					(repeatable &&
						(status === undefined ||
							status >= 500 ||
							(status === 409 && code === 'idempotency_in_progress'))));
			if (retry) {
				await sleep(status === 429 ? retryAfterSeconds(error) * 1000 : 500 * attempt);
				continue;
			}
			const described = describeApiError(body, status);
			throw new NodeApiError(this.getNode(), (body as JsonObject) ?? (error as JsonObject), {
				message: described.message,
				description: described.code ? `Qonvix AI error code: ${described.code}` : undefined,
				httpCode: status ? String(status) : undefined,
			});
		}
	}
}

/** Every page of a cursor-paged list (templates, members), up to `maxPages` pages of 100. */
export async function qonvixApiRequestAll(
	this: Context,
	path: string,
	qs: IDataObject = {},
	maxPages = 10,
): Promise<IDataObject[]> {
	const items: IDataObject[] = [];
	let cursor: string | undefined;
	for (let page = 0; page < maxPages; page++) {
		const response = await qonvixApiRequest.call(this, {
			method: 'GET',
			path,
			qs: { ...qs, limit: 100, ...(cursor ? { cursor } : {}) },
		});
		items.push(...((response.data as IDataObject[]) ?? []));
		cursor = (response.nextCursor as string | null) ?? undefined;
		if (!cursor) break;
	}
	return items;
}
