Sends a `PUT` request via axios with a string body sent as-is and resolves
with `response.data`. The `Content-Type` is `text/plain; charset=utf-8` unless
the caller gives another. Extra axios options pass through.

```js
await http_put_utf8(upload_url, csv, {headers: {'Content-Type': 'text/csv'}});
```

Sibling of `http_put_buffer` (binary body) and `http_put_json` (JSON body).
