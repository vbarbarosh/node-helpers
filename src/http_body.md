Makes a request body safe for axios. Of a typed array or a `DataView` axios
sends the whole memory behind it: for `bytes.subarray(0, 100)` all of `bytes`,
and for a small array in Node's shared pool other data of the program. Such a
body is returned as a Buffer over its own bytes (in a browser, as a copy of
them); any other body is returned as it is.

```js
await axios.put(url, http_body(bytes.subarray(0, 100)))    // 100 bytes arrive
```

`http_put_buffer`, `http_put_utf8` and the JSON helpers do this themselves.
