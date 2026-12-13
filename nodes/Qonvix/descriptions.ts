import type { INodeProperties } from 'n8n-workflow';

const show = (resource: string, operation: string[]) => ({
	show: { resource: [resource], operation },
});

const customFieldsProperty = (description: string): INodeProperties => ({
	displayName: 'Custom Fields',
	name: 'customFields',
	type: 'fixedCollection',
	typeOptions: { multipleValues: true },
	default: {},
	description,
	options: [
		{
			displayName: 'Field',
			name: 'field',
			values: [
				{
					displayName: 'Key',
					name: 'key',
					type: 'string',
					default: '',
					description: 'The custom field key',
				},
				{ displayName: 'Value', name: 'value', type: 'string', default: '' },
			],
		},
	],
});

const optInOptions = [
	{ name: 'Unknown', value: 'unknown' },
	{ name: 'Opted In', value: 'opted_in' },
	{ name: 'Opted Out', value: 'opted_out' },
];

export const resourceProperty: INodeProperties = {
	displayName: 'Resource',
	name: 'resource',
	type: 'options',
	noDataExpression: true,
	options: [
		{ name: 'Contact', value: 'contact' },
		{ name: 'Conversation', value: 'conversation' },
		{ name: 'Deal', value: 'deal' },
		{ name: 'Journey', value: 'journey' },
		{ name: 'Message', value: 'message' },
	],
	default: 'message',
};

export const operationProperties: INodeProperties[] = [
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['message'] } },
		options: [
			{
				name: 'Send Template',
				value: 'sendTemplate',
				description: 'Send an approved WhatsApp template, any time',
				action: 'Send a template message',
			},
			{
				name: 'Send Text',
				value: 'sendText',
				description: 'Send a free-text message within 24 hours of the customer’s last message',
				action: 'Send a session text message',
			},
		],
		default: 'sendTemplate',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['contact'] } },
		options: [
			{
				name: 'Add Tags',
				value: 'addTags',
				description: 'Add tags to a contact',
				action: 'Add tags to a contact',
			},
			{
				name: 'Create',
				value: 'create',
				description: 'Create a contact',
				action: 'Create a contact',
			},
			{
				name: 'Find by Phone',
				value: 'findByPhone',
				description: 'Find a contact by phone number',
				action: 'Find a contact by phone',
			},
			{
				name: 'Remove Tag',
				value: 'removeTag',
				description: 'Remove a tag from a contact',
				action: 'Remove a tag from a contact',
			},
			{
				name: 'Search',
				value: 'search',
				description: 'Search contacts by name or phone number',
				action: 'Search contacts by name or phone',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a contact',
				action: 'Update a contact',
			},
		],
		default: 'create',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['deal'] } },
		options: [
			{
				name: 'Create',
				value: 'create',
				description: 'Create a deal for a contact',
				action: 'Create a deal',
			},
			{
				name: 'Update',
				value: 'update',
				description: 'Update a deal or move it to another stage',
				action: 'Update a deal or move its stage',
			},
		],
		default: 'create',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['conversation'] } },
		options: [
			{
				name: 'Assign',
				value: 'assign',
				description: 'Assign a conversation to a teammate, or unassign it',
				action: 'Assign a conversation',
			},
		],
		default: 'assign',
	},
	{
		displayName: 'Operation',
		name: 'operation',
		type: 'options',
		noDataExpression: true,
		displayOptions: { show: { resource: ['journey'] } },
		options: [
			{
				name: 'Enrol Contact',
				value: 'enrol',
				description: 'Enrol a contact in a switched-on journey, which then sends its steps',
				action: 'Enrol a contact in a journey',
			},
			{
				name: 'Remove Contact',
				value: 'remove',
				description: 'Take a contact out of a journey: it sends them nothing more',
				action: 'Remove a contact from a journey',
			},
		],
		default: 'enrol',
	},
];

const messageOps = ['sendTemplate', 'sendText'];

export const messageProperties: INodeProperties[] = [
	{
		displayName: 'Send To',
		name: 'sendTo',
		type: 'options',
		options: [
			{ name: 'Phone Number', value: 'phone' },
			{ name: 'Contact', value: 'contact' },
		],
		default: 'phone',
		displayOptions: show('message', messageOps),
	},
	{
		displayName: 'Phone Number',
		name: 'to',
		type: 'string',
		required: true,
		default: '',
		placeholder: '+919876543210',
		description: 'The customer’s WhatsApp number with country code',
		displayOptions: { show: { resource: ['message'], operation: messageOps, sendTo: ['phone'] } },
	},
	{
		displayName: 'Contact ID',
		name: 'contactId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: { show: { resource: ['message'], operation: messageOps, sendTo: ['contact'] } },
	},
	{
		displayName: 'Template Name or ID',
		name: 'templateId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getTemplates' },
		required: true,
		default: '',
		displayOptions: show('message', ['sendTemplate']),
		description:
			'An approved template. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
	},
	{
		displayName: 'Body Variables',
		name: 'bodyVariables',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true, sortable: true },
		default: {},
		placeholder: 'Add Variable',
		description: 'Values for the body’s {{1}}, {{2}}, … in order',
		displayOptions: show('message', ['sendTemplate']),
		options: [
			{
				displayName: 'Variable',
				name: 'variable',
				values: [{ displayName: 'Value', name: 'value', type: 'string', default: '' }],
			},
		],
	},
	{
		displayName: 'Header',
		name: 'header',
		type: 'collection',
		placeholder: 'Add Header Value',
		default: {},
		displayOptions: show('message', ['sendTemplate']),
		options: [
			{
				displayName: 'Text Variable',
				name: 'text',
				type: 'string',
				default: '',
				description: 'The value of a text header’s {{1}}',
			},
			{
				displayName: 'File Type',
				name: 'mediaType',
				type: 'options',
				options: [
					{ name: 'Document', value: 'document' },
					{ name: 'Image', value: 'image' },
					{ name: 'Video', value: 'video' },
				],
				default: 'image',
			},
			{
				displayName: 'File URL',
				name: 'mediaUrl',
				type: 'string',
				default: '',
				description:
					'A public https link to the header file. Leave empty to send the file saved with the template.',
			},
			{ displayName: 'Document File Name', name: 'filename', type: 'string', default: '' },
		],
	},
	{
		displayName: 'Buttons',
		name: 'buttons',
		type: 'fixedCollection',
		typeOptions: { multipleValues: true },
		default: {},
		placeholder: 'Add Button Value',
		displayOptions: show('message', ['sendTemplate']),
		options: [
			{
				displayName: 'Button',
				name: 'button',
				values: [
					{
						displayName: 'Position',
						name: 'index',
						type: 'number',
						typeOptions: { minValue: 0, maxValue: 9 },
						default: 0,
						description: 'The button’s position, from 0',
					},
					{
						displayName: 'End of Link',
						name: 'urlSuffix',
						type: 'string',
						default: '',
						description: 'For a URL button whose link ends in {{1}}',
					},
					{
						displayName: 'Payload',
						name: 'payload',
						type: 'string',
						default: '',
						description: 'For a quick reply button: returned when the customer taps it',
					},
				],
			},
		],
	},
	{
		displayName: 'Text',
		name: 'text',
		type: 'string',
		typeOptions: { rows: 4 },
		required: true,
		default: '',
		description: 'Up to 4,096 characters',
		displayOptions: show('message', ['sendText']),
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add Option',
		default: {},
		displayOptions: show('message', messageOps),
		options: [
			{
				displayName: 'From Number Name or ID',
				name: 'from',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getPhoneNumbers' },
				default: '',
				description:
					'The business number to send from; needed only when the workspace has more than one. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
		],
	},
];

export const contactProperties: INodeProperties[] = [
	{
		displayName: 'Phone Number',
		name: 'phone',
		type: 'string',
		required: true,
		default: '',
		placeholder: '+919876543210',
		description: 'With country code. A local number uses the workspace’s country.',
		displayOptions: show('contact', ['create', 'findByPhone']),
	},
	{
		displayName: 'Search Text',
		name: 'search',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'Asha',
		description:
			'Part of a contact’s name or phone number, at least 2 characters. Returns up to 50 contacts, newest first.',
		displayOptions: show('contact', ['search']),
	},
	{
		displayName: 'Contact ID',
		name: 'contactId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: show('contact', ['update', 'addTags', 'removeTag']),
	},
	{
		displayName: 'Tags',
		name: 'tags',
		type: 'string',
		required: true,
		default: '',
		placeholder: 'VIP, Repeat',
		description: 'Comma-separated tag names (up to 20). A tag that does not exist yet is created.',
		displayOptions: show('contact', ['addTags']),
	},
	{
		displayName: 'Tag',
		name: 'tag',
		type: 'string',
		required: true,
		default: '',
		displayOptions: show('contact', ['removeTag']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('contact', ['create']),
		options: [
			customFieldsProperty('Values by custom field key (Contacts › Tags and fields)'),
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				placeholder: 'name@email.com',
				default: '',
			},
			{ displayName: 'Name', name: 'name', type: 'string', default: '' },
			{
				displayName: 'Marketing Opt-In',
				name: 'optIn',
				type: 'options',
				options: optInOptions,
				default: 'unknown',
				description: 'Set Opted In only when the person agreed to hear from you on WhatsApp',
			},
			{
				displayName: 'Tags',
				name: 'tags',
				type: 'string',
				default: '',
				description: 'Comma-separated tag names',
			},
		],
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('contact', ['update']),
		options: [
			{ displayName: 'Blocked', name: 'blocked', type: 'boolean', default: false },
			customFieldsProperty('Values by custom field key (Contacts › Tags and fields)'),
			{
				displayName: 'Email',
				name: 'email',
				type: 'string',
				placeholder: 'name@email.com',
				default: '',
			},
			{
				displayName: 'Marketing Opt-In',
				name: 'optIn',
				type: 'options',
				options: optInOptions,
				default: 'unknown',
			},
			{ displayName: 'Name', name: 'name', type: 'string', default: '' },
			{
				displayName: 'Owner Name or ID',
				name: 'ownerId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getMembers' },
				default: '',
				description:
					'The teammate who owns the contact. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
		],
	},
];

// The deal's optional fields. Each operation lists them in its collection, sorted by name.
const dealCustomFields = (): INodeProperties =>
	customFieldsProperty('Values by deal custom field key');

const dealExpectedCloseOn = (): INodeProperties => ({
	displayName: 'Expected Close Date',
	name: 'expectedCloseOn',
	type: 'dateTime',
	default: '',
});

const dealNextStep = (): INodeProperties => ({
	displayName: 'Next Step',
	name: 'nextStep',
	type: 'string',
	default: '',
});

const dealOwner = (): INodeProperties => ({
	displayName: 'Owner Name or ID',
	name: 'ownerId',
	type: 'options',
	typeOptions: { loadOptionsMethod: 'getMembers' },
	default: '',
	description:
		'The teammate who owns the deal. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
});

const dealValue = (): INodeProperties => ({
	displayName: 'Value (Smallest Currency Unit)',
	name: 'valueMinor',
	type: 'number',
	typeOptions: { minValue: 0 },
	default: 0,
	description: 'In paise or cents: ₹1,500.00 is 150000',
});

export const dealProperties: INodeProperties[] = [
	{
		displayName: 'Contact ID',
		name: 'contactId',
		type: 'string',
		required: true,
		default: '',
		description: 'The contact the deal is for',
		displayOptions: show('deal', ['create']),
	},
	{
		displayName: 'Title',
		name: 'title',
		type: 'string',
		required: true,
		default: '',
		displayOptions: show('deal', ['create']),
	},
	{
		displayName: 'Deal ID',
		name: 'dealId',
		type: 'string',
		required: true,
		default: '',
		displayOptions: show('deal', ['update']),
	},
	{
		displayName: 'Additional Fields',
		name: 'additionalFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('deal', ['create']),
		options: [
			dealCustomFields(),
			dealExpectedCloseOn(),
			dealNextStep(),
			dealOwner(),
			{
				displayName: 'Pipeline Name or ID',
				name: 'pipelineId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getPipelines' },
				default: '',
				description:
					'Leave empty for the default pipeline. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Stage Name or ID',
				name: 'stageId',
				type: 'options',
				// The stages of the pipeline picked above, or of every pipeline when none is.
				typeOptions: {
					loadOptionsMethod: 'getStages',
					loadOptionsDependsOn: ['additionalFields.pipelineId'],
				},
				default: '',
				description:
					'Leave empty for the pipeline’s first stage. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			dealValue(),
		],
	},
	{
		displayName: 'Update Fields',
		name: 'updateFields',
		type: 'collection',
		placeholder: 'Add Field',
		default: {},
		displayOptions: show('deal', ['update']),
		options: [
			dealCustomFields(),
			dealExpectedCloseOn(),
			{
				displayName: 'Lost Reason',
				name: 'lostReason',
				type: 'string',
				default: '',
				description: 'Required when the stage is a lost stage',
			},
			dealNextStep(),
			dealOwner(),
			{
				displayName: 'Pipeline Name or ID',
				name: 'pipelineId',
				type: 'options',
				typeOptions: { loadOptionsMethod: 'getPipelines' },
				default: '',
				description:
					'The deal’s pipeline, used only to list its stages (it is not sent). Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{
				displayName: 'Stage Name or ID',
				name: 'stageId',
				type: 'options',
				typeOptions: {
					loadOptionsMethod: 'getStages',
					loadOptionsDependsOn: ['updateFields.pipelineId'],
				},
				default: '',
				description:
					'The stage to move the deal to. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
			},
			{ displayName: 'Title', name: 'title', type: 'string', default: '' },
			dealValue(),
		],
	},
];

export const conversationProperties: INodeProperties[] = [
	{
		displayName: 'Conversation ID',
		name: 'conversationId',
		type: 'string',
		required: true,
		default: '',
		description: 'From a Qonvix AI trigger, such as Message Received or AI Handover',
		displayOptions: show('conversation', ['assign']),
	},
	{
		displayName: 'Assign To',
		name: 'assignTo',
		type: 'options',
		options: [
			{ name: 'Teammate', value: 'member' },
			{ name: 'Nobody (Unassign)', value: 'nobody' },
		],
		default: 'member',
		displayOptions: show('conversation', ['assign']),
	},
	{
		displayName: 'Teammate Name or ID',
		name: 'memberId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getMembers' },
		required: true,
		default: '',
		description:
			'The teammate is notified. Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		displayOptions: {
			show: { resource: ['conversation'], operation: ['assign'], assignTo: ['member'] },
		},
	},
];

export const journeyProperties: INodeProperties[] = [
	{
		displayName: 'Journey Name or ID',
		name: 'journeyId',
		type: 'options',
		typeOptions: { loadOptionsMethod: 'getJourneys' },
		required: true,
		default: '',
		description:
			'A switched-on journey (a switched-off one is not listed: give its ID). Choose from the list, or specify an ID using an <a href="https://docs.n8n.io/code/expressions/">expression</a>.',
		displayOptions: show('journey', ['enrol', 'remove']),
	},
	{
		displayName: 'Contact ID',
		name: 'contactId',
		type: 'string',
		required: true,
		default: '',
		description: 'From a Qonvix AI trigger, or from Contact › Find by Phone or Search',
		displayOptions: show('journey', ['enrol', 'remove']),
	},
];
