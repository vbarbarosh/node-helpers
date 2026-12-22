The axios options of `http_post_json`, `http_put_json` and `http_patch_json`:
`options` with `Content-Type: application/json` when `body` is a string, bytes
(a Buffer, a typed array, an `ArrayBuffer`) or a stream, unless the caller
gives another type. axios would send these as a form. For any other body
`options` is returned as it is and axios chooses the type: `application/json`
for an object, a type of its own for a form (`FormData`, `URLSearchParams`)
and for a `Blob`.

```js
http_json_options('{"a":1}', {timeout: 1000})
// → {timeout: 1000, headers: {'Content-Type': 'application/json'}}
http_json_options({a: 1}, {timeout: 1000})
// → {timeout: 1000}
```
