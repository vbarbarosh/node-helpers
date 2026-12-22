Sends a `PATCH` request via axios with `body` as JSON and resolves with
`response.data`. An object is serialized; a string that is JSON already, or a
Buffer, is sent as it is; any other string becomes a JSON string. Their
`Content-Type` is `application/json` unless the caller gives another. Extra
axios options pass through.

```js
await http_patch_json('https://api.example.com/items/15', {title: 'New title'})
// → parsed response body
```

Sibling of `http_post_json`, `http_put_json`, `http_delete`.
