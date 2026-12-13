# n8n-nodes-qonvix

n8n nodes for [Qonvix AI](https://qonvix.com), the WhatsApp CRM: start workflows when something
happens in your WhatsApp inbox, pipeline or journeys, and send WhatsApp messages, update contacts,
deals and conversations, and enrol contacts in journeys from your workflows.

[Installation](#installation) · [Credentials](#credentials) · [Nodes](#nodes) ·
[Example](#example) · [Compatibility](#compatibility) · [Resources](#resources)

## Installation

Follow n8n's [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/)
and install `n8n-nodes-qonvix`.

## Credentials

You need a Qonvix AI workspace on the Growth or Scale plan.

1. In Qonvix AI, open **Settings › Developers › API keys** and create a key. It starts with
   `qvx_live_` and is shown once.
2. In n8n, create a **Qonvix AI API** credential and paste the key. Leave the base URL as it is.
   n8n checks the key with `GET /me`.

## Nodes

### Qonvix AI Trigger

Starts a workflow on one Qonvix AI event: Message Received, Message Status Changed, Contact
Created, Contact Opted Out, Deal Created, Deal Stage Changed, Deal Won, Deal Lost, AI Handed a
Chat to the Team, Contact Enrolled in Journey, Journey Step Sent, Journey Completed (with whether
the contact reached the journey's goal) or Journey Exited (with the reason).

Activating the workflow subscribes its webhook URL in Qonvix AI (you see it under Settings ›
Developers › Webhooks); deactivating it removes the subscription. Every delivery is checked
against its `Qonvix-Signature` (HMAC-SHA256 with the subscription's secret, within 5 minutes);
anything else is refused with 401. Qonvix AI delivers only to public https URLs, so your n8n
must be reachable over https.

### Qonvix AI

- **Message:** Send Template (an approved template, with body variables, a header text or file,
  and button values), Send Text (within 24 hours of the customer's last message).
- **Contact:** Create, Update, Add Tags, Remove Tag, Find by Phone, Search.
- **Deal:** Create (pipeline, stage, owner, value, close date), Update (including moving the stage;
  a lost stage needs a lost reason).
- **Conversation:** Assign to a teammate, or unassign.
- **Journey:** Enrol Contact (in a switched-on journey; a contact already in it is refused),
  Remove Contact (their enrolment ends; a contact who is not in the journey outputs
  `removed: false`). Journeys are on the Growth and Scale plans.

Sends and creates carry an `Idempotency-Key` made from the execution, node, run and item, so
n8n's Retry On Fail does not send a message or create a contact twice.

## Example

When a deal is won, send the customer a thank-you template:

1. **Qonvix AI Trigger**, Event: Deal Won.
2. **Qonvix AI**, Resource: Message, Operation: Send Template, Send To: Contact, Contact ID:
   `{{ $json.data.contact.id }}`, Template: your approved thank-you template.

## Compatibility

Built against n8n-workflow 2.50 (n8n 2.50). Requires Node.js 20.15 or later.

## Resources

- [Qonvix AI developer docs](https://qonvix.com/developers/)
- [n8n community nodes](https://docs.n8n.io/integrations/#community-nodes)

## Version history

- **0.3.0** (13 Dec 2026): optional fields are in collections, as n8n's node guidelines ask: Message › Send Template and Send Text have **From Number** under **Options**; Deal › Create has **Pipeline** and **Stage** under **Additional Fields**; Deal › Update has **Pipeline**, **Stage** and **Lost Reason** under **Update Fields**. The requests sent to Qonvix AI are unchanged. A workflow saved with an earlier version that set one of these four fields needs it set again in its new place.
- **0.2.0** (11 Dec 2026): Journey › Enrol Contact and Remove Contact; five more trigger events (Contact Enrolled in Journey, Journey Step Sent, Journey Completed, Journey Exited, Contact Opted Out).
- **0.1.3** (7 Dec 2026): Contact › Search finds contacts by part of a name or phone number (up to 50), so an AI Agent can look a contact up by name.
- **0.1.2** (7 Dec 2026): the custom fields help text points to Contacts › Tags and fields in Qonvix AI (it named a screen that does not exist).
- **0.1.1** (7 Dec 2026): published from GitHub Actions with npm trusted publishing (OIDC) and provenance. No change to the nodes.
- **0.1.0** (7 Dec 2026): first release: the Qonvix AI and Qonvix AI Trigger nodes and the Qonvix AI API credential.
