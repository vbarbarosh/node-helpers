Express/Node request handler that streams a file from disk, honoring a single
HTTP `Range` header (parsed with `http_range_parse`; see its doc for supported
forms and clamping). `Content-Type` comes from `mime-types` lookup on the file
name. A name it does not know, or one without an extension, gives
`application/octet-stream`: a browser saves such a file and does not open it.

## Signature

```
http_stream_range(req, res, file) → Promise
```

- `HEAD` → 200 with `Content-Type`, `Content-Length`, and an
  `inline; filename=...` `Content-Disposition` (escaped via
  `escape_content_disposition`, so control characters are encoded and a
  non-ASCII basename is also sent as an RFC 5987 `filename*=UTF-8''...`
  parameter); no body.
- `GET` with `Range` → 206 with `Content-Range: bytes first-last/total` and a
  matching `Content-Length`.
- `GET` without `Range` → 200 with the whole file.
- A `Range` expression it cannot parse is ignored → 200 with the whole file
  (RFC 7233); an unsatisfiable range → 416 with `Content-Range: bytes */total`.
- Any other method → 405.

`GET` and `HEAD` responses advertise `Accept-Ranges: bytes`.

Reads in 2 MiB chunks with an `fs_fread` loop, respecting backpressure
(`res.write` + `drain`) and stopping early when the client disconnects, also
when it is gone before the first chunk is written: the promise settles and the
file is closed either way. If the file becomes shorter than the size captured
at the beginning of the request, the handler rejects with code
`ERR_HTTP_STREAM_RANGE_SHORT_READ` instead of waiting indefinitely.

```js
app.get('/file', (req, res) => http_stream_range(req, res, '/data/movie.mp4'));
```
