import type {
	IAuthenticateGeneric,
	ICredentialTestRequest,
	ICredentialType,
	Icon,
	INodeProperties,
} from 'n8n-workflow';

export class QonvixApi implements ICredentialType {
	name = 'qonvixApi';

	displayName = 'Qonvix AI API';

	icon: Icon = { light: 'file:qonvix.svg', dark: 'file:qonvix.dark.svg' };

	documentationUrl = 'https://qonvix.com/developers/';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'qvx_live_…',
			description:
				'Create a key in Qonvix AI under Settings › Developers › API keys. The API is part of the Growth and Scale plans.',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			default: 'https://api.qonvix.com/v1',
			description: 'Leave as it is unless Qonvix AI support gives you another address',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl}}',
			url: '/me',
			method: 'GET',
			headers: { 'X-Qonvix-Client': 'n8n/0.2.0' },
		},
	};
}
