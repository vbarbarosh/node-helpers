Sends a `PUT` request via axios with `body` (a Buffer, a typed array, or
anything else axios accepts as a request body) sent as-is, and resolves with
`response.data`. Of an array that is a part of a larger buffer only the part
is sent. The `Content-Type` is `application/octet-stream` unless the caller
gives another. Extra axios options pass through.

```js
await http_put_buffer(upload_url, buf, {headers: {'Content-Type': 'image/png'}});
```

Sibling of `http_put_utf8` (string body) and `http_put_json` (JSON body).
