Sends a `POST` request via axios with `body` as JSON and resolves with
`response.data`. An object is serialized; a string that is JSON already, bytes
(a Buffer, a typed array, an `ArrayBuffer`) and a stream are sent as they are;
any other string becomes a JSON string, `text` arrives as `"text"`. Their
`Content-Type` is `application/json` unless the caller gives another. A form
(`FormData`, `URLSearchParams`) and a `Blob` are no JSON: axios chooses their
type. Extra axios options pass through.

```js
await http_post_json('https://api.example.com/items', {title: 'Hello'})
// → parsed response body
```

See also `http_post_urlencoded` and `http_post_multipart` for other request
body encodings.
