Sends a `PUT` request via axios with `body` as JSON and resolves with
`response.data`. An object is serialized; a string that is JSON already, bytes
(a Buffer, a typed array, an `ArrayBuffer`) and a stream are sent as they are;
any other string becomes a JSON string, `text` arrives as `"text"`. Their
`Content-Type` is `application/json` unless the caller gives another. A form
(`FormData`, `URLSearchParams`) and a `Blob` are no JSON: axios chooses their
type. Extra axios options pass through.

```js
await http_put_json('https://api.example.com/items/15', {title: 'New title'})
// → parsed response body
```

Sibling of `http_post_json`, `http_patch_json`, `http_put_buffer`,
`http_put_utf8`.
