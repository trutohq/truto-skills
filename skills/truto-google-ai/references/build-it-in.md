# Call Google's tools from a backend

Code to adapt for an AI product that uses Gmail, Google Calendar or Google Drive through Truto. The setup comes first: [the skill](../SKILL.md).

Each connection has its own MCP URL. Load it from the secret store on the backend, per user. Never log it, and never give it to the AI model or the browser.

## Call a tool

Send JSON-RPC in a `POST` to the URL. MCP version `2026-07-28` needs no session and no `initialize` call, and Google can ask for an approval on it.

```ts
type Approval = { inputResponses?: unknown; requestState?: string }

export async function callTool(
  mcpUrl: string,
  name: string,
  args: Record<string, unknown>,
  approval: Approval = {}
) {
  const response = await fetch(mcpUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2026-07-28',
      'Mcp-Method': 'tools/call',
      'Mcp-Name': name,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name,
        arguments: args,
        ...approval,
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientInfo': { name: 'Acme', version: '1.0.0' },
          'io.modelcontextprotocol/clientCapabilities': { elicitation: { form: {} } },
        },
      },
    }),
  })
  const body: any = await response.json()
  if (body.error || !response.ok) {
    // A refusal by Truto, such as a used-up limit, has its reason in `message`.
    throw new Error(body.error?.message ?? body.message ?? `MCP call failed: ${response.status}`)
  }
  return body.result
}

export function toolData(result: any) {
  return result.structuredContent ?? JSON.parse(result.content[0].text)
}
```

- `Mcp-Method` and `Mcp-Name` must match the body, or the call answers `400`.
- Check every result before you read its data. `resultType: "input_required"` means Google wants an [approval](#approvals). `isError: true` means the call failed, with the reason in `result.content[0].text`. An ended sign-in shows that way too. A used-up call limit shows that way or as a plain HTTP `429`, for which `callTool` throws the reason.
- To list the tools with their arguments, send the method `tools/list` with the header `Mcp-Method: tools/list`, no `Mcp-Name`, and only `_meta` in `params`. They are in `result.tools`.

```ts
const result = await callTool(mcpUrl, 'search_threads', { query: 'from:billing@example.com', pageSize: 10 })
if (result.resultType === 'input_required') {
  // Ask the user: see Approvals.
} else if (result.isError) {
  throw new Error(result.content[0].text)
} else {
  const threads = toolData(result).threads ?? []
}
```

Gmail tools used most:

| To | Tool | Arguments |
|---|---|---|
| Search the mailbox | `search_threads` | `query` in Gmail's own search syntax, `pageSize`, `pageToken` from the last answer's `nextPageToken` |
| Read one email | `get_message` | `messageId`. The text is in `plaintextBody` |
| Read a whole conversation | `get_thread` | `threadId` |
| Send | `send_message` | `to` (a list), `subject`, `body` |
| Reply | `reply` | `messageId` and the text. See `tools/list` for the rest |

- When nothing matches a search, the data is an empty object, with no `threads`.
- A thread in a search has at most 5 of its messages. Read the rest with `get_thread`.
- Prefer `get_message` to `get_thread` when one email is enough: it costs less.
- A reply stays in the conversation in the user's own mailbox. The recipient gets it as a new conversation.
- Calendar: read events with `list_events`.

## Approvals

Google decides on each call if the user must approve it. On every account, sending mail to another person and moving an item to the trash ask. On a company account, reading something from outside the company can ask too. Before a company uses the product, check this with that company's own test account.

**1. The first call does nothing yet.** It answers `resultType: "input_required"`, with the question in `inputRequests` and a `requestState`:

```json
{
  "resultType": "input_required",
  "inputRequests": {
    "approval_choice": {
      "method": "elicitation/create",
      "params": {
        "mode": "form",
        "message": "<the recipient, subject and body, as Markdown>",
        "requestedSchema": {
          "type": "object",
          "required": ["approval_choice"],
          "properties": {
            "approval_choice": {
              "type": "string",
              "title": "Allow Acme to use send_message for these recipients?",
              "enum": ["ALLOW_ONCE", "ALLOW_AUDIENCE_ALWAYS", "ALLOW_TOOL_ALWAYS", "DENY_ONCE"],
              "enumNames": ["Allow once", "Always allow for these recipients", "Always allow this tool", "Don't allow"]
            }
          }
        }
      }
    }
  },
  "requestState": "<opaque text>"
}
```

**2. Store the call and show the question.** Show the user the message, the title and one button for each choice. Take the choices from the answer each time, because they differ from call to call. The person chooses, never the AI model.

```ts
export function approvalQuestion(result: any) {
  const { message, requestedSchema } = result.inputRequests.approval_choice.params
  const choice = requestedSchema.properties.approval_choice
  return {
    message,
    title: choice.title,
    buttons: choice.enum.map((value: string, i: number) => ({ value, label: choice.enumNames?.[i] ?? value })),
  }
}
```

Store the tool's name, its arguments and `requestState` with the question. Truto keeps nothing between the two calls. The user can answer up to 7 days later.

**3. Send the answer.** Repeat the call with the same tool and the same arguments, the choice, and `requestState` unchanged:

```ts
export async function answerApproval(
  mcpUrl: string,
  stored: { name: string; args: Record<string, unknown>; requestState: string },
  choice: string | null // null: the user closed the question
) {
  return callTool(mcpUrl, stored.name, stored.args, {
    requestState: stored.requestState,
    inputResponses: {
      approval_choice: choice
        ? { action: 'accept', content: { approval_choice: choice } }
        : { action: 'cancel' },
    },
  })
}
```

- **Allowed:** the action is done, and the data has the result, for example the sent message's `id`. For a read in a chat, give the data to the model and let it answer the user's question again.
- **Refused or closed:** `isError: true` with "Action canceled. The user declined the confirmation request." Do not try again until the user asks.
- **Blocked by a company administrator:** the first call answers `isError: true`, with no question.
- If the `elicitation` capability is missing from `_meta`, or the MCP version is older, there is no question: the call fails and says that the user must approve. Keep both as in `callTool`.

## Attachments

Google's own tools list attachments but do not return their content. `truto_get_attachment` does, on the same Gmail MCP URL. A server with `"methods": ["read"]` has it. On a server that names its `tools`, add it to the list.

```ts
export async function getAttachment(mcpUrl: string, messageId: string, partId?: string) {
  const result = await callTool(mcpUrl, 'truto_get_attachment', { messageId, partId })
  if (result.isError) throw new Error(result.content[0].text)
  const file = result.content.find((item: any) => item.type === 'resource')
  return Buffer.from(file.resource.blob, 'base64')
}

const message = await callTool(mcpUrl, 'get_message', { messageId })
if (message.resultType === 'input_required') {
  // Ask the user: see Approvals.
} else if (message.isError) {
  throw new Error(message.content[0].text)
} else {
  for (const { filename, partId } of toolData(message).attachments ?? []) {
    const bytes = await getAttachment(mcpUrl, messageId, partId)
    // Use the file here, then go on to the next one.
  }
}
```

- `get_message` gives `attachments`, each with `filename`, `mimeType` and `partId`. Only its formats `MINIMAL` and `METADATA_ONLY` leave them out. Leave `partId` out only when the attachment has none.
- **One file at a time.** Do not fetch them in parallel.
- **Up to 10 MB for each file.** A larger one answers `isError: true` with its size and the limit, and nothing is downloaded. Trying again gives the same answer.
- One file is 2 calls.
- To send files, put them in the argument `attachments` of `send_message`, up to 25 MB for each message.

## Drive files

Use the MCP URL of the user's `googledrive` connection.

| To | Tool | Arguments |
|---|---|---|
| Find files by title, type or the text inside | `search_files` | `query`, for example `title contains 'invoice'` or `fullText contains 'renewal'` |
| Read a file as text | `read_file_content` | `fileId` |
| Get the file itself, as base64 | `download_file_content` | `fileId`, and `exportMimeType` for Google Docs and Sheets |

- `search_files` returns `files`, each with `id`, `title` and `mimeType`. Send the `id` as `fileId`.
- `read_file_content` reads Google Docs, Google Sheets, CSV, Word and PDF files. The text is in `fileContent`. If `textFormattingNotSupported` is `true`, Google cannot turn this file into text: use `download_file_content`, where the base64 is in `content`.
- A Google Doc exports as PDF, Markdown or Word, and a Google Sheet as CSV, PDF or Excel, for example `"exportMimeType": "application/pdf"`.
