PUTs a local file to `url` with an explicit `Content-Length` header (some
services, e.g. S3, reject `Transfer-Encoding: chunked`). Any 2xx status
resolves with `{request, response, data}` where `data` is the response body
as a Buffer; any other status rejects with an error containing the status
line and the response body. Errors reading the file reject too, even when
the request is already in flight. Whatever the outcome, nothing stays open:
the file is closed, and what was not sent before the answer or the error came
is not sent any more.

The file is opened once, and what was opened is sent, whole, also when another
file takes its place meanwhile. One that grows is sent up to the size it had at
the start; one that gets shorter fails the upload. A file that is rewritten in
place is sent as it is read: upload a copy where that can happen. A file with a
size of 0 that is not empty, as those of `/proc`, fails before anything is sent,
and so does what is no regular file: a folder, a pipe, `/dev/null`.

**Options:**
- `headers` — extra request headers. `Content-Length` is always the size of the
  file; `Transfer-Encoding` fails the upload before anything is sent.
- `timeout` — a number of milliseconds: the upload fails with the code
  `ECONNABORTED` when this side sees nothing move for so long, while connecting,
  sending or reading the answer. The system takes some megabytes ahead and sends
  them unseen: give more than a slow line needs for those, and the server for
  its answer. None by default: a server that never answers is waited for for
  ever.
- `signal` — an `AbortSignal`; when it is aborted, the upload fails with the
  code `ABORT_ERR`.
- `progress_upload(delta, ready, total)` — called on socket drain.
- `progress_download(delta, ready, total)` — called per response chunk;
  `total` is `null` without a response `Content-Length`.

```js
const {response, data} = await http_put_file(signed_url, '/tmp/build.zip');
```
