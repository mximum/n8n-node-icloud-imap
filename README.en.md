# iCloud Mail for n8n

[Deutsch](README.md) · **English** · [0.3.4 release notes in German](RELEASE-NOTES-0.3.4.md)

Read and search iCloud Mail, move messages into existing folders, and start an n8n workflow when a message arrives.

**Two nodes · IMAP over verified TLS · zero additional runtime dependencies · MIT**

This independent, unverified community package is for self-hosted n8n. It connects directly to iCloud Mail. It contains no AI client. If you connect a language model downstream, your workflow determines which data leaves n8n.

> **Experimental software.** Use a test folder and non-sensitive messages first. Avoid business-critical production workflows. Deliveries may repeat, a workflow can fail, and a move may have completed even if its confirmation was lost.

OpenAI Codex assisted with development and a security scan during development. That scan provides no independent certification or guarantee for this release. Contributions and pull requests are welcome.

```mermaid
flowchart LR
  A[Mail arrives] --> B[iCloud Mail Trigger]
  B --> C{Does your rule match?}
  C -->|Yes| D[iCloud Mail - Move Message]
  C -->|No| E[Keep in current mailbox]
  D --> F[Existing destination folder]
```

## What's new in 0.3.4

- Read-only actions can recover once from a temporary connection failure. A partially completed search resumes at the first unfinished message.
- The quoted-printable decoder now uses a byte buffer to reduce temporary memory use.
- CI checks the TypeScript interfaces of two pinned `n8n-workflow` versions. The package still ships without runtime dependencies.

Upgrading from 0.3.3 within the same installation method preserves the node names, credentials, output fields and checkpoint format. See [Updating safely](#updating-safely).

## Requirements and installation

You need self-hosted n8n with unverified community nodes enabled, Node.js 22 or later within your n8n version's supported range, [iCloud Mail](https://support.apple.com/en-us/102525) and an [Apple app-specific password](https://support.apple.com/en-us/102654). Allow outbound TLS to `imap.mail.me.com:993`. The endpoint is fixed and certificate verification is enabled.

### Community package

1. As an owner or admin, open **Instance settings → Community nodes → Install**.
2. Enter **`n8n-nodes-icloud-imap`**. To pin a release, append `@` and a version available on [npm](https://www.npmjs.com/package/n8n-nodes-icloud-imap).
3. Review the unverified-code warning and select **Install** if you accept it.
4. Add **iCloud Mail** or **iCloud Mail Trigger** and create an **iCloud Mail IMAP** credential.

See the [n8n installation guide](https://docs.n8n.io/integrations/community-nodes/installation-and-management/gui-installation/). A GitHub commit by itself does not release a package on npm.

### Standalone installation without npm on the server

Use a compiled custom build or run `pnpm run build:custom` on your development machine. Copy only `artifacts/custom-<version>/icloud-imap/` into the n8n custom directory. A typical Docker container sees this as `/home/node/.n8n/custom/icloud-imap/`. Use the host directory mapped to your container's volume. Give the n8n service user read access to files and traversal access to directories. Restart n8n.

Install one variant at a time. Both register the same credential type.

## First workflow

In the **iCloud Mail IMAP** credential, enter your iCloud Mail username in **IMAP Username**. Try the full email address if needed. Enter Apple's app-specific password in **App-Specific Password**. Keep passwords in n8n credentials and out of exported workflows, screenshots and issues.

Start with **Manual Trigger → iCloud Mail**. Choose **Get Many Messages**, `INBOX`, a limit of `5` and **Headers Only**. Keep **Mark as Read** off. Run the workflow and check the returned UIDs and headers before enabling moves.

| Operation | How to use it |
| --- | --- |
| List Mailboxes | Find the exact server path, delimiter, flags, special use and whether each mailbox is selectable. |
| Get Many Messages | Filter and read the highest matching UIDs first. An empty mailbox returns zero items. |
| Get Message | Supply the source mailbox and one positive IMAP UID. |
| Move Message | Supply the source mailbox, UID, source UIDVALIDITY and an existing destination path. |
| iCloud Mail Trigger | Watch one mailbox using IMAP IDLE and periodic catch-up scans. |

The nodes do not send mail, create folders or provide general flag management.

### Move a single message

Connect the matching branch of an **IF** or **Switch** node to **iCloud Mail → Move Message**. Pass the original message fields through each step.

| Field | Value |
| --- | --- |
| Mailbox Name or ID | `{{ $json.mailbox }}` |
| Message UID | `{{ $json.uid }}` |
| Source UIDVALIDITY | `{{ $json.uidValidity }}` |
| Destination Mailbox Name or ID | Select an existing mailbox or supply the exact path returned by **List Mailboxes**. |

A UID identifies a message within one mailbox generation. The source UIDVALIDITY must come from the same message. A mismatch stops the move. The node uses `UID MOVE` or a UIDPLUS fallback with a UID-scoped copy, delete flag and expunge. It refuses to move if neither method is available. If the connection drops during a move, inspect both folders before attempting it again.

### Search and message fields

| Option | Default and behavior |
| --- | --- |
| Limit | 50 per input item, configurable from 1 to 1,000. No pagination. |
| Filters | Unread, from, to, subject, text, received since (inclusive) and before (exclusive). IMAP date filters use day precision. |
| Headers Only | Off. Enable to return metadata and top-level headers without body or attachment downloads. |
| Download Attachments | Off. Enable to add binary properties named `attachment_0`, `attachment_1`, etc. |
| Maximum Message Size (MB) | 25, configurable from 1 to 100. Larger messages return metadata and headers with `bodySkipped: true`. |
| Mark as Read | Off. Available for Get Message and Get Many Messages. The trigger leaves messages unread if they were unread. |

Common fields include `uid`, `uidValidity`, `mailbox`, `messageKey`, `messageId`, `subject`, addresses, dates, flags and size. Full messages can also contain `text`, `html`, `replyTo`, `inReplyTo`, `references` and attachment metadata. Sanitize HTML before displaying it in a browser.

Top-level header names are lowercase. Values are arrays, including repeated fields. For example, read the first unsubscribe header with this expression.

```javascript
{{ $json.headers?.['list-unsubscribe']?.[0] ?? '' }}
```

The header map excludes nested parts and attached messages. The MIME parser applies limits to size, nesting and part count. The trigger can return metadata with `parseError` on recognized content errors. Route those items separately. A failed filtered search never silently becomes an unfiltered result.

### What gets retried?

**List Mailboxes**, **Get Message** and **Get Many Messages** wait one second and reconnect once per input item on temporary IMAP connection failures. If the search already succeeded, the node retains the UID list, skips completed items and resumes at the first unfinished UID. If the mailbox generation changed, it stops. An unfinished search reuses its filters and limit.

The node never repeats **Move Message** or an action with **Mark as Read** enabled. Rejected credentials, invalid certificates, parser errors and binary-storage failures do not trigger this reconnect. n8n's own **Retry On Fail** and retries of an entire workflow are separate. Avoid replaying actions with side effects.

## Trigger and recovery

For a manual test, start **Listen for test event** and then send a new test message. A manual listener uses its own connection and leaves production progress untouched. Running it alongside a published listener can trigger both. Publish the workflow for continuous operation.

| Option | Default and behavior |
| --- | --- |
| Catch-Up Interval (Seconds) | 60, range 10–3,600. Periodic scans supplement IDLE. |
| Batch Size | 50, range 1–500. Each message starts a separate execution. |
| Include Existing Messages on First Activation | Off. Includes existing messages when there is no previous position. Ignored during manual testing. |
| Resume After Successful Workflow | Off. When enabled in production, wait for each workflow to succeed before saving progress. |
| Catch Up From | Optional inclusive start time based on IMAP INTERNALDATE in success mode. An existing checkpoint takes precedence. |
| Retry Failed Workflow After (Seconds) | Initially 30 seconds in success mode. Repeated failures increase the delay to at most five minutes. |
| Include Trigger Diagnostics | Off. Adds implementation version, session, process and workflow identifiers in `triggerInfo`. |

On connection loss the trigger reconnects with delays ranging from one to 60 seconds. Catch-up can only find messages still present in the watched mailbox. Moving a message into that mailbox can count as a new arrival.

**Execution engine compatibility.** The optional success mode relies on a workflow completion signal. [Engine v2 in n8n 3.5.8](https://github.com/n8n-io/n8n/blob/n8n%403.5.8/packages/cli/src/workflows/triggers/engine-v2-active-triggers.ts) and [2.50.11](https://github.com/n8n-io/n8n/blob/n8n%402.50.11/packages/cli/src/workflows/triggers/engine-v2-active-triggers.ts) rejects triggers that wait for completion. Engine selection is independent of the n8n major version. Use the default handoff mode for a new Engine v2 workflow. Review saved progress before changing modes on an existing workflow.

### Persistent state

- **Default mode** uses n8n node static data to track the account, mailbox, UIDVALIDITY and last UID handed to n8n. Downstream workflow success is not required.
- **Success mode** uses separate checkpoint files. Each filename is derived from the workflow ID, trigger ID, account identity and mailbox. Files contain progress information and may include a date boundary or unresolved UID. They contain no message text or passwords.

The default location is `.n8n/icloud-imap-checkpoints` under `N8N_USER_FOLDER` or the service user's home. In Docker, mount persistent storage and make the directory writable by the n8n process. Set an explicit path when running as a different user.

```yaml
environment:
  ICLOUD_IMAP_CHECKPOINT_DIR: /home/node/.n8n/icloud-imap-checkpoints
```

Include the directory in backups. Keep it outside the package. Investigate unresolved execution results and UIDVALIDITY changes before resetting anything. Deleting a checkpoint can replay work. Design downstream actions to tolerate duplicates. There is no distributed lock across processes or exactly-once delivery guarantee.

## Updating safely

1. Save your workflows and n8n data, including any external checkpoint directory. Pause affected workflows and let running executions finish.
2. **Community installation** – once the target version is on npm, use **Instance settings → Community nodes → Update** and check the version. **Custom installation** – replace the compiled folder and restart n8n. Keep the backup outside the custom loader's directory.
3. Preserve the existing workflow, trigger, credential identity, mailbox and checkpoint location. Test a read in a non-sensitive folder. Activate one production listener and verify one new test message.
4. To roll back, pause processing and restore the previous package version. Reconcile any changes made since the backup before restoring progress. Reverting code cannot undo a move.

### Switching from custom to npm

Remove the standalone copy from the loader path before installing the npm package. Restart n8n, install the chosen published version and change the type references in the existing workflow.

| Custom type | Community package type |
| --- | --- |
| `CUSTOM.iCloudMail` | `n8n-nodes-icloud-imap.iCloudMail` |
| `CUSTOM.iCloudMailTrigger` | `n8n-nodes-icloud-imap.iCloudMailTrigger` |

Retain the original IDs if you want to keep the checkpoint. Recheck credentials, expressions and destination paths before reactivating.

## Development and testing

Use Node.js 24 and OpenSSL for local development. On Windows, set `ICLOUD_TEST_OPENSSL` to your OpenSSL executable if necessary. Tests generate short-lived TLS certificates and use loopback servers with synthetic messages.

```sh
npm install --global pnpm@11.25.0 --ignore-scripts
pnpm install --frozen-lockfile --ignore-scripts
pnpm run check
pnpm run test:package
pnpm run build:custom
pnpm pack --pack-destination artifacts/npm
```

Run `pnpm run check:compat` for just the type checks. The full `check` command compiles against `n8n-workflow` 2.50.10 and 3.5.3, builds the project and runs the tests. These checks cover pinned interfaces and local behavior. Test your own n8n deployment and iCloud account separately.

The source examples under `examples/` use custom node types. Examples in the npm archive under `dist/examples/` use community package types. All examples omit credentials and start with move nodes disabled. Select your account and destination before enabling them.

GitHub Actions builds and checks pull requests and pushes to `main`. Publishing requires a separate manual run of `publish.yml` on `main` with `stage_release`, the configured `npm-publish` environment, [npm Trusted Publishing](https://docs.npmjs.com/trusted-publishers/) and approval on npm.

## Contributing and license

[Issues](https://github.com/mximum/n8n-node-icloud-imap/issues) and pull requests are welcome. Explain the behavior, include your test steps and use synthetic mail fixtures. Never share private correspondence, app-specific passwords or execution logs containing personal data.

[MIT](LICENSE). iCloud is a trademark of Apple Inc. This project is independent of Apple and n8n.
