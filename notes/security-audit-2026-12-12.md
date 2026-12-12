# Security audit of @vbarbarosh/node-helpers

**12 December 2026** · [Commit `7a202cedb500`](https://github.com/vbarbarosh/node-helpers/tree/7a202cedb50041f71b2e78672f75032ce5066610) · Linux x86-64

## Release decision

**Restore server identity checks before shipping the current SFTP code.** A caller
that omits the SSH host fingerprint now sends its password to whichever server
answers. The last local release tag rejected this configuration. The checked-in
docs still promise rejection. Until this is resolved, supply a nonempty SHA-256
fingerprint obtained through a trusted channel on every SFTP connection.

Two other checks warrant immediate attention in affected applications. Under
umask `0022`, both download helpers changed a replacement file's permissions
from `0600` to `0644`. All three queue workers accepted an invalid expiry
date. The production lockfile audit was clean, while development dependencies
and scripts loaded by the docs page had separate advisories.

This review covers the working source at the commit above. The manifest still
says `3.80.1`, but the commit is 14 commits beyond the local `v3.80.1` tag
(`772069a`). The distinction matters for SFTP. This report makes no claim that
the registry tarball or the live documentation site contains the newer behavior.

| Priority | Findings | Recommended action |
| --- | --- | --- |
| High | S01 | Restore SFTP verification by default and align the docs and tests. |
| Medium | S02–S06 | Protect downloaded files and logs. Validate job lifetimes, database identifiers and dictionary keys. |
| Medium | S07–S11 | Bound transfer and parsing work, verify file integrity, and handle worker failures. |
| Medium | S12–S13 | Separate publishing authority from build and browser steps. Control the scripts loaded by the docs. |
| Low | S14–S17 | Address development advisories, invalid queue limits, migration examples and demo defaults. |

These are **17 findings grouped by remediation**, with one High, twelve Medium
and four Low. High means a security guarantee fails in ordinary use with a
plausible path to significant harm. Medium findings depend on a stated input,
deployment or failure condition. Low findings have limited observed reach or
concern guidance and tooling. Advisory publishers' ratings are reported
separately from exposure in this project.

## Scope and assumptions

This is a library, a browser bundle, a watchdog CLI and a documentation site.
Applications decide who can invoke helpers and which files, destinations,
commands and credentials are allowed. The review assumes the host application
and its configuration are trusted. Data received from remote peers, submitted
jobs, imported documents and file contents can cross trust boundaries. Where a
finding also requires a shared directory, a less trusted queue reader or some
other condition, that condition is stated below.

The review inventoried 789 tracked files, including 256 JavaScript source files
under `src/` outside tests and fixture directories, 153 test files, the demos,
build and release scripts, workflows, npm package contents and browser assets.
Manual inspection focused on security-sensitive paths. Checks used temporary
copies, local fixtures and a disposable loopback Redis instance. The
[July](audit-2026-07-28.md), [September](audit-2026-09-02.md) and
[November](audit-2026-11-09.md) reports provide history. References to AUD
numbers below map to those reports. Results and limits are at the end.

## Identity, confidentiality and data integrity

### S01 · High · SFTP permits password authentication without a verified host

**Evidence** — [sftp_connect.js](../src/sftp_connect.js#L18) lines 18–42 and
79–85, [sftp_connect.test.js](../src/sftp_connect.test.js#L27) lines 27–48
and 68–89. Related to AUD-02.

The host verifier returns true for an empty fingerprint list after emitting a
warning. The special value `any` also wins over other entries in a list.
Both [file info](../src/sftp_get_file_info.js#L11) and
[range reads](../src/sftp_get_stream_range.js#L11) use this connection.
Without an independently trusted pin, an impersonating server can receive the
password and supply untrusted file contents. Encryption of the connection
does not establish which server received it.

The local SSH tests passed for omitted and empty fingerprints, a correct pin,
and a mismatched pin. Only the mismatch among those cases refused the
connection before login. The [source guide](../src/sftp_connect.md#L25)
documents the intended compatibility change. The generated
[docs/data.json](../docs/data.json#L1922) still shows
`ERR_SFTP_HOST_KEY_NOT_PINNED` at lines 1922–1923, 1931 and 1939.
Regeneration changed six helper records, including all three SFTP entries.
The release workflow checks this drift, while ordinary CI checks only the
bundle copies.

**Change and verify** — Reject absent, blank and invalid pins before
authentication. Keep any compatibility override explicit, separate from a
URL supplied with the transfer and incompatible with a pin list. Retain
multiple trusted pins for rotation. Require the fixture's login count to stay
unchanged for every rejection, including via both wrappers. Regenerate the
docs and compare them in pull requests.

### S02 · Medium · Replacing a download can broaden read permissions

**Evidence** — [http_get_file.js](../src/http_get_file.js#L11) lines 11–21
and [fastdl.js](../src/fastdl.js#L28) lines 28–41 and 138–142.

Both helpers create a sibling temporary file exclusively and rename it over
the destination. Neither sets a creation mode. The new inode gets the
[Node.js creation defaults](https://nodejs.org/api/fs.html#fscreatewritestreampath-options)
subject to the process umask. In a private test directory, with umask
`0022`, both helpers replaced a `0600` file with a `0644` file containing the
correct bytes. Other local users who can traverse the directory could read a
formerly private download. The temporary file can also be readable during
transfer. The test measured mode bits, without accessing another user's data.

**Change and verify** — Create temporary files with mode `0o600`. Support an
explicit destination permission policy if broader access is required. Apply
it to the owned file before rename. Limit cleanup to files the call actually
created and keep the destination directory private. Test new files, replacement
of `0600` files, failure and concurrent downloads under a permissive umask.

### S03 · Medium · Diagnostics expose data beyond the request mask

**Evidence** — AUD-05 is partially addressed. The following paths have
different audiences and need separate controls.

| Destination | What crosses the boundary |
| --- | --- |
| [Error reports](../src/format_error_report.js#L90), lines 90–109 and 168–183 | The first 10,240 characters of a string response and the URL path remain visible. A synthetic report retained the path and body markers while masking the authorization header and token parameter. The [guide](../src/format_error_report.md#L66) acknowledges both exceptions. |
| [Watchdog stdout](../src/cli-apps/watchdog.js#L39), lines 39, 73 and 108 | The entire child argument list is logged at startup and exit. A harmless marker appeared twice during a successful local run. Signed URLs and command-line secrets would follow the same path. |
| [Generic poller](../src/redis_poll.js#L59), [callback poller](../src/redis_poll_zshift_callback_rpush.js#L96) and [spawn poller](../src/redis_poll_zshift_spawn_rpush.js#L105) | Failure responses contain raw stacks or messages and are logged. The spawned worker also logs stdout, stderr and status lines at lines 148–153. Queue readers and log users may have wider access than the worker. |
| [Upload errors](../src/http_put_file.js#L39) and [progress reporting](../src/fs_walk.js#L16) | A failed PUT puts the entire response body in an error. The file walker puts full paths into a status hook that the [README](../README.md#L69) describes as safe for end users. |

**Change and verify** — Default to a status, operation name, correlation ID
and a safe error code. Make body capture and raw child output explicit,
bounded debug options. Omit command arguments, use path templates and keep
stacks in restricted diagnostics. Return a stable public error to queue
readers. Add marker tests across success and failure logs, status callbacks,
error reports and serialized queue replies. [OWASP logging guidance](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html#data-to-exclude)
lists data to exclude.

### S04 · Medium · All three pollers accept invalid expiry dates

**Evidence** — [redis_poll.js](../src/redis_poll.js#L43) lines 43–54,
[callback worker](../src/redis_poll_zshift_callback_rpush.js#L79) lines 79–91
and [spawn worker](../src/redis_poll_zshift_spawn_rpush.js#L88) lines 88–100.
Related to AUD-89.

A truthy value that parses to an invalid date yields `NaN`. The comparison
with the current time evaluates to false, so work begins. In-memory queues
gave the same result across all three implementations. An invalid date and a
valid future date both produced success, while a past date produced an error.
The spawn check used a local no-op executable. This defeats the worker's
freshness check. A signed URL service can still enforce its own expiry.

**Change and verify** — Define the wire format and parse it once in a shared
validator. Require a finite timestamp strictly in the future. Where producers
are less trusted, enforce a maximum lifetime and validate the producer's
authority independently. Test missing, malformed, wrong-type, expired,
boundary and future inputs. Invalid jobs must never start work or send a
started status.

### S05 · Medium · MongoDB replacements can lose their document selector

**Evidence** — [mongo_stream_upsert.js](../src/mongo_stream_upsert.js#L30)
lines 30–48. Related to AUD-89.

Only the outer array is checked. A mock collection received a `replaceOne`
operation with `filter: {_id: undefined}` and `upsert: true` for a document
missing its ID. The [MongoDB driver](https://www.mongodb.com/docs/drivers/node/current/data-formats/bson/undefined-values/)
can encode undefined as null or omit the field with `ignoreUndefined`.
Omitting the sole filter field risks an unconstrained
[replacement](https://www.mongodb.com/docs/manual/reference/method/db.collection.replaceOne/).
The mock confirms the operation shape. No database write or actual loss was
observed.

**Change and verify** — Validate every document before dispatching the batch.
Require an own, defined ID of a type allowed by the collection, including
legitimate BSON IDs. Reject query expressions where a literal ID is expected.
Keep tenant authorization in the application. Assert that a single invalid
row prevents the entire batch reaching `bulkWrite`, including with either
undefined serialization setting.

### S06 · Medium · Reserved keys change dictionary behavior

**Evidence** — [array_index.js](../src/array_index.js#L12) lines 12–13,
[array_group_map.js](../src/array_group_map.js#L10) lines 10–14 and
[object_schema.js](../src/object_schema.js#L12) lines 12–15. Related to AUD-12.

Local checks with ordinary reserved property names showed three results.
An index keyed by `__proto__` inherited from the row and lacked the expected
own property. The schema lost that key. Grouping by `constructor` threw a
`TypeError`. Consumers that trust inherited values or process outside data
can get incorrect lookups or fail a batch. The prototype change was local to
the returned object. There was no evidence of global prototype modification.

**Change and verify** — Use `Map`, null-prototype dictionaries or explicit
own data properties. If plain objects are part of the public API, reuse the
[XML helper's pattern](../src/stream_xml_parse.js#L105) of `Object.hasOwn`
and `Object.defineProperty`. Cover reserved keys, duplicates, nested schemas
and JSON round trips, including the browser exports.

## Transfers and worker availability

### S07 · Medium · File uploads can send a body inconsistent with its declared length

**Evidence** — [http_put_file.js](../src/http_put_file.js#L17) lines 17–21
and 43–59. Source review of AUD-38 and AUD-72.

The helper sizes a path, sets `Content-Length`, then opens the path again
and reads to EOF. Changes to the file or the path between these operations
can change the content or byte count. Growth can transmit more data than
intended. Truncation can leave the peer waiting. This matters when uploading
logs, files still being written, or files in a shared staging area.
[HTTP/1.1 framing](https://www.rfc-editor.org/rfc/rfc9112.html#section-6.3)
depends on the declared length. No downstream request interpretation was
tested.

The request error handler rejects the promise without explicitly closing
the reader. An early response can also finish the promise independently of
the upload. A caller cannot infer from resolution that all local bytes
were consumed.

**Change and verify** — Open once, obtain the size from that handle, require
a regular file, send at most that many bytes and check the exact count.
Handle zero-length files explicitly. Use an immutable snapshot if the source
can change in place. Reject conflicting framing headers. On early response,
abort or error, stop the source, close the request and release the handle.
Test growing, shrinking and replaced inputs, early rejection and an empty file.

### S08 · Medium · HTTP responses can retain memory, sockets and disk space

**Evidence** — AUD-54 and AUD-71. The [PUT helper](../src/http_put_file.js#L19)
collects every response chunk and concatenates them on success and failure.
It forwards headers but no timeout or abort signal. The
[JSON](../src/http_get_json.js#L5) and [buffer](../src/http_get_buffer.js#L5)
helpers accept Axios options. Without overrides, the locked Axios 1.21.1
defaults are `timeout: 0` and `maxContentLength: -1`. File downloads can
likewise consume space until the stream ends.

There is also an ownership gap on errors. A loopback 404 with a seven-byte
body left an unread, undestroyed response on the rejected error for
[http_get_stream](../src/http_get_stream.js#L6),
[http_get_stream_range](../src/http_get_stream_range.js#L13) and
[http_get_file](../src/http_get_file.js#L13). The check inspected each stream
after 40 ms, then closed it. A consumer that only catches the error may hold
resources while the body remains unread. This check establishes the unread
body, without assuming every such connection is permanently lost.

**Change and verify** — Provide a common deadline, cancellation and response
byte policy, with separate limits for buffered data, streamed downloads and
error previews. Count bytes after decompression. Close rejected bodies that
will not be consumed, or explicitly transfer responsibility to the caller
through a documented API. Test cancellation, stalled peers, a bounded
oversized fixture and non-success responses. Check that sockets and partial
files are released on every path.

### S09 · Medium · Parallel downloads do not establish that ranges belong together

**Evidence** — [fastdl.js](../src/fastdl.js#L54) lines 54–62, 100–146,
[http_get_stream_range.js](../src/http_get_stream_range.js#L7) lines 7–39
and [parse_http_content_range.js](../src/parse_http_content_range.js#L6)
lines 6–16. Source review, including AUD-70.

The downloader compares the reported total size between calls and checks
the aggregate byte count at the end. It never checks each successful
writer's count against its assigned span. Neither size comparison identifies
the source version. A same-size update during a multi-connection transfer
can leave the final file with parts from different revisions. The HTTP
reader checks several range bounds but accepts the client's automatic
decompression and does not require byte units or safe integer metadata.
Encoded and decoded offsets can disagree.

**Change and verify** — Request identity encoding for ranges and reject
unexpected encodings. Validate units, offsets and safe integer lengths
before writing. Enforce each span during the write and at EOF. Bind HTTP
requests to a strong validator such as a strong ETag, as described in
[RFC 9110 §15.3.7.3](https://www.rfc-editor.org/rfc/rfc9110.html#section-15.3.7.3).
For other transports use immutable versions or check a trusted digest
before rename. Test same-length source revisions, inaccurate span lengths
and an encoded response. Failure must preserve the previous destination.

### S10 · Medium · Redis and child failures can stop queue processing

**Evidence** — [redis_connect.js](../src/redis_connect.js#L19) lines 19–34
and [redis_poll_zshift_spawn_rpush.js](../src/redis_poll_zshift_spawn_rpush.js#L136)
lines 136–160. Related to AUD-28, AUD-74 and AUD-75.

- A ready local `redis@6.3.1` client had zero `error` listeners immediately
  after `redis_connect` returned. Both paths await connection before handing
  control to the caller. [node-redis documents](https://github.com/redis/node-redis#events)
  that an unhandled error event can terminate the process.
- The spawn worker opens stdin without ending it. It waits for child exit
  without a deadline. A command waiting for EOF can occupy the poller
  indefinitely and keep its temporary `request.json` on disk.
- A status line starts an asynchronous Redis push without awaiting or
  catching it. Completion can race the final reply, and a rejected push can
  become an unhandled rejection.

**Change and verify** — Register a reporting handler before connecting,
define bounded retry behavior, and surface failures to the caller. Ignore
unused stdin, limit child lifetime, and clean up the entire owned job on
cancellation. Serialize or bound pending status writes, handle rejection
and settle them before the final response. Test a disconnect, rejected
status push, child awaiting EOF and a slow worker with local fixtures.
Confirm the worker reports one outcome and can process the next job.

### S11 · Medium · Streaming helpers can accumulate unbounded work

**Evidence** — Source review of AUD-35, AUD-36, AUD-40, AUD-68 and AUD-69.
The following risks apply when input size, nesting or expansion is outside
the application's control.

| Code | Risk and corrective action |
| --- | --- |
| [stream_xml_parse.js](../src/stream_xml_parse.js#L21) lines 21–42, [stream_xml_analyze.js](../src/stream_xml_analyze.js#L17) lines 17–26 | Matching nodes are removed, but ancestor text, unmatched subtrees and distinct path statistics can accumulate. Limit depth, text, node counts and distinct paths. Discard irrelevant subtrees when the mapper permits. |
| [stream_strpbrk.js](../src/stream_strpbrk.js#L47) lines 47–79, [stream_data_ln.js](../src/stream_data_ln.js#L31) lines 31–44, [stream_parse_csv.js](../src/stream_parse_csv.js#L8) | Partial lines grow without a byte cap. Repeated delimiter searches can rescan a large chunk, and spreading all fragments into one call has an argument limit. Use a single-pass splitter, join fragments, cap records and expose CSV record limits. |
| [stream_map_flatten.js](../src/stream_map_flatten.js#L12) lines 12–15 | The transform continues yielding a whole expansion after `push()` signals a full buffer. Pause production until demand resumes or use a pull-based async generator. See [Node stream backpressure](https://nodejs.org/en/learn/modules/backpressuring-in-streams). |
| [str_camel_to_snake.js](../src/str_camel_to_snake.js#L5) through [sanitize_var_name.js](../src/sanitize_var_name.js#L6) | The acronym expression can repeatedly scan a long uppercase run. Split at the case transition in one pass and limit identifier length at ingestion. |

**Verify** — Use bounded fixtures for deep XML, long and fragmented records,
ordinary LF-only data, a slow consumer and long identifiers. Assert explicit
limit errors, bounded unread items, prompt cancellation and approximately
linear work as input doubles. Include decompressed size in the input budget
when using [stream_gunzip](../src/stream_gunzip.js).

## Release process, browser and supporting tools

### S12 · Medium · Build and browser checks share npm publishing authority

**Evidence** — [npm-publish.yml](../.github/workflows/npm-publish.yml#L12)
lines 12–55, [node.js.yml](../.github/workflows/node.js.yml#L22) lines 22–55,
[check-docs-page.js](../bin/check-docs-page.js#L101) lines 101–110 and
[bin/release](../bin/release#L38) lines 38–47. Related to AUD-19 and AUD-93.

The release job has `id-token: write` throughout installation, build, browser
checks, tests and publishing. [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)
avoids a stored npm token, but code executing on that runner can request an
OIDC token subject to the configured trust rules. CI and release use mutable
Action references and install `npm@latest`. CI also pulls an unpinned Redis
image. The browser check explicitly disables Chrome's sandbox while loading
external scripts. Web page JavaScript has no direct access to the job token.
The concern is reduced isolation in the event of a compromised build input or
browser flaw. No compromise was observed.

The workflow checks a version tag against the manifest. It does not itself
require a successful main-branch build for that commit. The release script
stages all files and pushes all local tags. Repository-side tag rules and
approval policies were outside the review.

**Change and verify** — Build, test and pack in a read-only job without OIDC.
Pass a reviewed tarball and digest to a minimal protected publishing job.
Verify the digest, publish that tarball without running package scripts and
restrict release tags. Keep the job that produces the package subject to
review as well. Pin Actions to [reviewed commit SHAs](https://docs.github.com/en/actions/reference/security/secure-use),
pin npm and the Redis image, and specify read-only CI permissions. Push only
the intended commit and tag. Remove `--no-sandbox` and keep browser tests in
the unprivileged job. The check passed locally with this flag removed.
[Chrome automation guidance](https://pptr.dev/troubleshooting#setting-up-chrome-linux-sandbox)
recommends keeping sandboxing enabled. Verify permissions and artifact
identity in a dry run without publishing.

### S13 · Medium · The docs load unverified third-party code beyond the Axios check

**Evidence** — [docs/index.html](../docs/index.html#L16) lines 16–42,
[main-helpers.js](../docs/js/components/main-helpers.js#L10),
[dist.templ/index.html](../dist.templ/index.html#L6) and
[check-cdn-dependencies.js](../bin/check-cdn-dependencies.js#L13).
Related to AUD-19.

In a sandboxed Chrome snapshot, the rendered docs had 115 external script
tags and five external stylesheet links covering **115 distinct URLs**.
None had an integrity attribute. Ten distinct URLs used floating versions
of Prism, D3, Plot or Fancyapps UI. The external UI loader adds many of
these after the initial HTML loads. A changed script can alter the page,
the code visitors copy and the downloadable examples. The shipped demo
HTML also trusts CDN assets directly. The HTML supplies no Content Security
Policy. Hosting response headers were not inspected.

The Axios checks passed. A separate npm advisory check on the **16 observed
CDN package versions** identified two other packages outside the project
lockfile.

| Observed script | Advisory and exposure in this page |
| --- | --- |
| [markdown-it 14.1.0](https://cdn.jsdelivr.net/npm/markdown-it@14.1.0/dist/markdown-it.min.js) | Six matching advisories include high-severity [link reference processing](https://github.com/advisories/GHSA-gfr2-rv44-r23c) and [smartquotes processing](https://github.com/advisories/GHSA-r7fv-28h4-cvq7). Markdown displayed here comes from repository files. The page's search input filters names. No visitor-supplied Markdown rendering path was identified. Upgrade to a reviewed 14.x version at least 14.3.3 or a patched later major. |
| [Element Plus 2.10.4](https://unpkg.com/element-plus@2.10.4/dist/index.full.js) | The [link validation advisory](https://github.com/advisories/GHSA-5m5x-9j46-h678) concerns untrusted link destinations. The project components showed no user-controlled `el-link` binding. Remove unused components and restrict allowed destination schemes before passing links to UI code. The advisory lists no patched version. |

**Change and verify** — Prefer an audited, locally built set of assets.
Otherwise require immutable versions and
[Subresource Integrity](https://developer.mozilla.org/en-US/docs/Web/Security/Practical_implementation_guides/SRI)
on every external script and stylesheet, including dynamically inserted
ones. Move inline logic into reviewed files and introduce a restrictive
content policy. Have the browser test compare final resource URLs and
integrity metadata against an approved manifest. Include the manifest in
advisory checks. Repeat with an empty browser cache.

### S14 · Low in this project · Development tooling includes critical and high advisories

**Evidence** — `npm audit --omit=dev` reported **zero** affected packages.
The full audit reported **eight** affected package names, comprising one
critical, one high and six moderate. These counts include dependent packages
and are distinct from the number of advisories and the browser inventory in
S13. Related to AUD-17 and AUD-92.

| Lockfile entry | npm rating | Assessment and action |
| --- | --- | --- |
| [cross-spawn 7.0.6](../package-lock.json#L1420) | Critical | Used by ESLint and c8 through foreground-child. The [batch file](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [argument handling](https://github.com/advisories/GHSA-m6qr-m48x-3xhh) and [command handling](https://github.com/advisories/GHSA-w3gc-668g-rf8f) advisories concern Windows. Both workflows run Linux. Update to at least 7.1.1 on the 7.x line promptly for Windows developers. |
| [redis-v2 alias 2.8.0](../package-lock.json#L3622) | High | [Monitor-mode processing](https://github.com/advisories/GHSA-35q2-47q7-3pc3) affects a legacy compatibility fixture. The three tests use list and sorted-set commands, with no monitor call. Isolate the legacy matrix or retire this version. Updating the alias to a different major would lose the intended coverage. |
| [terser 5.51.2](../package-lock.json#L4474) | Moderate | The [source map advisory](https://github.com/advisories/GHSA-6jpm-p5cq-9q44) is less relevant here because [webpack](../webpack.config.js#L10) disables source maps and the package inventory contained none. Update to at least 5.51.3 within 5.x. |
| [glob 13.0.7](../package-lock.json#L2320) and [minimatch](../package-lock.json#L3005) 10.2.6 and 11.0.8 | Moderate | [Ignore handling](https://github.com/advisories/GHSA-qxr8-q827-836c), [path matching](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g), [pattern expansion](https://github.com/advisories/GHSA-g3hv-75wg-m249), [escaping](https://github.com/advisories/GHSA-c859-jr93-m5j4) and [cache accounting](https://github.com/advisories/GHSA-3924-r96c-gp9w) affect tooling. The checked-in test patterns are fixed. Update the parent tools and recheck all nested copies. |
| [c8 12.0.0](../package-lock.json#L1107), [mocha 12.0.3](../package-lock.json#L3104), [test-exclude 8.0.0](../package-lock.json#L4493) | Moderate | npm propagates the glob and minimatch findings to these dependents. They are included in the eight. Review upgrades manually because npm proposes major downgrades. |

**Verify** — Run both audits in CI and on a schedule. After updating, check
the installed tree, tests, coverage and bundle reproducibility. Record a
review date and exact advisory for any compatibility exception. Move
`split` to development dependencies if it remains used only by
[stream_data_ln.test.js](../src/stream_data_ln.test.js#L3). Consumers need
their own audit of the optional [Redis and ssh2 peers](../package.json#L62).

### S15 · Low · A zero queue limit selects the entire queue

**Evidence** — [redis_lshift.js](../src/redis_lshift.js#L3) and
[redis_zshift.js](../src/redis_zshift.js#L3) lines 3–13. Related to AUD-42.
With two disposable items per queue, a zero limit returned both list items
and left both in place. It returned both sorted-set entries and removed
both. An externally configured batch size could therefore cause duplicate
processing, unexpected removal or excessive memory use. The built-in
pollers use the default limit of one.

**Change and verify** — Validate a positive safe integer with a practical
upper bound before opening the transaction. Test zero, negatives, fractions
and oversized values with both client interfaces. On rejection, verify
that no commands were sent and queue contents are unchanged.

### S16 · Low · A migration example selects unauthenticated decryption from input

**Evidence** — The [legacy guide](../src/crypto_decrypt_aes256_legacy.md#L20)
shows selecting a decoder from the first byte of a stored value. The
[legacy reader](../src/crypto_decrypt_aes256_legacy.js#L27) uses AES-CTR
without an integrity check. Copying this dispatch into a reader of untrusted
records would allow the record to choose weaker verification. The default
GCM reader correctly rejects the old format. No automatic fallback was
found in the implementation.

**Change and verify** — Keep the migration in a separate job driven by a
trusted inventory. Validate recovered data against independent records
before re-encrypting. Remove the mixed-reader example and test that the
normal reader always rejects legacy input. Also label the MD5 default in
[stream_hash](../src/stream_hash.js#L4) as suitable only for non-security
checksums. Use authenticated encryption for protected records and trusted
SHA-256 digests for integrity checks. See [OWASP cryptographic storage](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html)
and [RFC 6151](https://www.rfc-editor.org/rfc/rfc6151).

### S17 · Low · The HTTP echo demo listens beyond loopback and logs headers

**Evidence** — [demos/http-server-echo/index.js](../demos/http-server-echo/index.js#L8)
lines 8–28. The demo uses [Node's default bind address](https://nodejs.org/api/net.html#serverlistenport-host-backlog-callback),
logs raw URLs and headers, accepts a redirect destination from a query
parameter and reflects the request
content type and body. A network-reachable developer machine could expose
this behavior to other users. The demo is included in the documentation
data but excluded from the npm tarball.

**Change and verify** — Bind to loopback by default, omit sensitive headers
and query fields, constrain redirects to local test destinations and opt in
to reflecting content types. Verify the bound address and that synthetic
authorization values never reach captured output.

## Controls that passed and boundaries for callers

The current tests and source support these improvements over earlier audits.
They also identify where an application must supply its own policy.

| Area | Verified behavior and residual responsibility |
| --- | --- |
| Redis TLS · AUD-01 | The [TLS tests](../src/redis_connect.test.js#L84) refused an unknown certificate and a wrong server name before any credentials were received. They accepted a configured CA. Keep the connection URL under trusted configuration. [URL options](../src/redis_connect.js#L39) can still disable name or certificate checks, and only disabling certificate verification triggers the warning. |
| Encryption · AUD-03 and AUD-62 | [Encryption](../src/crypto_encrypt_aes256.js#L22) uses random salt and nonce, scrypt, AES-256-GCM and authenticated header bytes. [Decryption](../src/crypto_decrypt_aes256.js#L30) rejects legacy envelopes, tampering and wrong passwords. Keep synchronous scrypt off latency-sensitive request paths or limit concurrent work. [random_hex](../src/random_hex.js) uses cryptographic randomness. [random_int](../src/random_int.md) is for ordinary sampling. |
| Watchdog · AUD-07 and AUD-21 | [Heartbeat tests](../src/HeartbeatServer.test.js#L75) reject empty and malformed frames and confirm private directory and socket permissions. The [server](../src/HeartbeatServer.js#L42) checks a trimmed PING. The boundary is the OS user. Any process with that user's access may be able to send a heartbeat. Signal helpers reject non-integers and IDs at or below one. |
| File serving · AUD-06, AUD-24 and AUD-61 | [Range tests](../src/http_stream_range.test.js) cover truncated files, escaped filenames and early disconnects. The [handler](../src/http_stream_range.js#L27) trusts the file path and infers the media type from the filename. Authorize the file first. For untrusted uploads use a [separate origin](https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html#file-storage-location), safe download disposition, a binary fallback type and `nosniff`. Avoid inline rendering of active content. |
| Deletion and temporary files · AUD-13, AUD-14, AUD-64 and AUD-65 | [Recursive deletion](../src/fs_rmrf.js#L17) has path guards, byte-preserving names, directory identity rechecks and bounded filesystem calls. The [documented race](../src/fs_rmrf.md#L23) remains if untrusted writers can change ancestors. Use private trees. [fs_tempdir](../src/fs_tempdir.js#L18) handles normal completion and SIGINT. Plan for sensitive job files left by abrupt termination. |
| Commands and outbound requests | [shell](../src/shell.js#L6) and [shell_spawn](../src/shell_spawn.js#L45) use argument arrays. Keep executable paths, environment, options and flags trusted. The Redis worker writes the job to JSON and uses a configured command. For externally supplied download destinations use an approved origin policy, control resolution and egress, and restrict redirects at every hop. [urlparts](../src/urlparts.md) explicitly describes its tolerant parsing. See [OWASP request forgery prevention](https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html). |
| Rendering · AUD-23 | The [XML mapper](../src/stream_xml_parse.js#L105) uses own-property handling for element names. Its separate [ashtml](../src/stream_xml_parse.js#L126) method interpolates tag names and text without HTML sanitization. Treat that result as untrusted markup. No use of that method to render the docs was found. |
| Axios · AUD-04, AUD-63 and AUD-92 | The manifest, lock, README, HTML pins and observed browser version agree on 1.21.1. The lock now resolves [follow-redirects 1.16.3](../package-lock.json#L2147). The earlier production audit finding did not recur. |

## Verification record

Checks ran in temporary `git archive HEAD` trees using npm 11.21.3.
Node 22 used a clean `npm ci`. The other trees used a copy of the installed
dependencies, with the native SSH binding rebuilt for Node 24. Redis 8.0.5
ran on loopback with persistence disabled. Use a disposable instance for
these tests because the compatibility fixtures delete and rewrite a fixed
queue named `TESTING`.

| Check | Result |
| --- | --- |
| Node 22.24.0 and 24.24.0, `npm test` with Redis | 1,481 passed and one intentionally pending on each. The skipped [process test](../src/pid_kill_grace.test.js#L37) covers the case where a process survives SIGKILL. |
| Node 24.24.0, `npm run coverage` | 1,481 passed, one pending. Lines and statements 80.44%, branches 87.31%, functions 79.55%. |
| Node 26.14.0 | Initial default coverage without Redis had 1,458 passes, 19 pending and five failures. Three SFTP transfers exceeded two seconds, followed by listener and descriptor count failures. The optional ssh2 native binding failed to compile against the local Node 26 headers. With Redis and `npm run coverage -- --timeout 30000`, 1,481 passed and one was pending. The extended-timeout result leaves default-timeout compatibility unresolved. |
| Lint, build and package | `npm run lint` and `npm run check:cdn` passed. `npm run build` reproduced the committed dist files and docs browser copy byte for byte. `npm pack --dry-run --json --ignore-scripts` listed 511 files and 362,118 unpacked bytes, with no tests, fixtures, notes, demos or lockfile. |
| Generated documentation | Running `bin/build-docs.js` and `bin/update-version.js` changed only `docs/data.json`. The six affected records were clamp, cli, redis_connect, sftp_connect, sftp_get_file_info and sftp_get_stream_range. S01 describes the security impact. |
| Browser and CDN | Chrome 158.0.8127.107 loaded the committed docs over loopback. A temporary `CHROME_BIN` wrapper removed `--no-sandbox`. `npm run check:docs` found Axios 1.21.1, two matching script tags and 306 entries. A separate instrumented run counted DOM resources and recorded versions from final response URLs and jsDelivr version headers. A temporary manifest of the 16 observed versions produced the S13 advisory results. |
| Dependency integrity | The 373 non-root lock entries resolved to the public npm registry with SHA-512 integrity fields. Only ssh2 and cpu-features declared install scripts. [`npm audit signatures`](https://docs.npmjs.com/cli/v11/commands/npm-audit/) verified 373 registry signatures and 75 attestations. Signature checks establish provenance evidence and do not assess code behavior. |
| Secret review | Checked tracked filenames, current text and added lines in history reachable from HEAD (835 commits) for private-key headers and common AWS, GitHub, npm, Stripe, Slack and Google credential patterns. No matches for those patterns. Separate URL review found signed-looking download links in comments in [fastdl](../demos/fastdl/index.js#L13), [stream download](../demos/stream-download-with-progress/index.js#L13) and [stream download with MD5](../demos/stream-download-with-progress-and-md5/index.js#L16). The [docs generator](../bin/build-docs.js#L41) copies demo contents. Replace the links with placeholders and scan generated output. No credential was tested against a service. |

**Limits** — This was a defensive repository review with targeted local checks.
No external deployment, registry publication, GitHub settings, live MongoDB
server, production credentials or downstream application was assessed.
Browser observations cover one Chrome environment and versions resolved at
the time of testing. Windows and macOS behavior, sustained load, filesystem
races and complete third-party source review remain unverified. Pattern
searches can miss custom or encoded secrets. A passing test or a clean
production dependency audit covers only the conditions checked.

## Suggested order of work

1. **Before release**, resolve S01, regenerate the documentation, and confirm
   every SFTP caller has a trusted pin. For private downloads and sensitive
   jobs, apply the file mode and diagnostic protections in S02–S03 immediately.
2. **In the next patch**, reject invalid work before dispatch (S04–S06 and
   S15), enforce transfer and worker limits (S07–S11), and update the affected
   tooling used on Windows (S14).
3. **Before the next publishing run**, separate build and publish jobs,
   inventory browser assets in CI and require review for changes to external
   code (S12–S13). Track the remaining development exceptions and update the
   migration and demo guidance (S14, S16–S17).
