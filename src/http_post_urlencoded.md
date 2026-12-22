Sends a `POST` request via axios with `body` serialized by Node's
`querystring.stringify` and resolves with `response.data`. The `Content-Type`
is `application/x-www-form-urlencoded` unless the caller gives another. Extra
axios options pass through.

```js
await http_post_urlencoded(url, {grant_type: 'refresh_token', refresh_token})
// body sent as 'grant_type=refresh_token&refresh_token=...'
```

See also `http_post_json` and `http_post_multipart`.
