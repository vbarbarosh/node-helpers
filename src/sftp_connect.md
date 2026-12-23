Connects to an ssh server described by a URL
(`sftp://user:pass@host:port/path`) and resolves with a ready `ssh2.Client`.
When a fingerprint is given, the server's host key is checked against it
first. Credentials are percent-decoded; the port defaults to 22.
`sftp_get_file_info` and `sftp_get_stream_range` connect through it.

**Signature:** `sftp_connect(url, {fingerprint} = {}) → Promise<ssh2.Client>`

The fingerprint is the one `ssh-keygen -l` and `ssh` itself print,
`SHA256:...`. It comes from the `fingerprint` option (a string, or an array
while a key is being rotated) or from a `fingerprint=` parameter of the URL
(several separated by commas):

```js
const conn = await sftp_connect('sftp://user:pass@example.com/upload?fingerprint=SHA256:mEy/QR7so0+QUZXGSoxOzuLJ5MCzRPdxrxoOivArdH4');
conn.end();
```

An invalid URL rejects with `ERR_INVALID_URL`, and the error does not show it,
since there is a password in it (see `url_parse`).

The host key is looked at before any credentials are sent:

- the fingerprint given: connects;
- another fingerprint than the one given: rejects with the code
  `ERR_SFTP_HOST_KEY_MISMATCH`, and `error.fingerprint` carries the one the
  server presented. Nothing is sent to that server;
- no fingerprint, or `fingerprint=any`: connects without verifying, as up to
  v3.79.2. Whoever answers at that address receives the password.

`ssh-keyscan example.com | ssh-keygen -lf -` prints the fingerprint to pin.

The client keeps an `'error'` listener of its own for its whole life. ssh2
can emit several errors for one failure (a handshake timeout, then
`Connection lost before handshake` as the socket closes): `sftp_connect`
rejects with the first, and none of them ends the process as an `'error'`
nobody listens to, as the second did up to v3.80.1. Once connected, a lost
connection reaches the caller through its calls in flight, which fail, and
the client's `'close'`.

v3.80.0 to v3.80.2 refused a URL with no fingerprint
(`ERR_SFTP_HOST_KEY_NOT_PINNED`), which stopped every call written for an
earlier 3.x; later versions connect again.

**A slow transfer.** `ssh2` builds its encryption when it is installed. Without
it `ssh2` falls back to JavaScript, says nothing at run time, and a transfer
takes about twenty times as long (10 MiB from OpenSSH in 7 s instead of 0.4 s).
`true` here means that it is there:

```sh
node -p "require('ssh2/lib/protocol/crypto').bindingAvailable"
```

It is missing

- on Node 26 with `ssh2` 1.x, which cannot be built there: `npm install ssh2@2`;
- under npm 12, which blocks an install script the project has not allowed, and
  ends with `install scripts blocked`. Allow the two scripts in the project that
  installs this package, then install again or rebuild:

```sh
npm install-scripts approve ssh2 cpu-features
npm rebuild ssh2 cpu-features
```

The list is the project's own `allowScripts` in `package.json`; the one in
this package covers only its own checkout. The build needs a compiler.

node-helpers 3.x installs ssh2 itself; from 4.0.0 a project that uses the
sftp helpers installs it (`npm install ssh2`).
