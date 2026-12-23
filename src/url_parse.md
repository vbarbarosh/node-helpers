The same as `new URL(url)`, for a URL with a password in it: when it is not
valid, the error does not show it. The error of `new URL` carries the whole
URL in `error.input`, and `console.error(error)` or `JSON.stringify(error)`
writes it to the log.

```js
url_parse('redis://:secret@10.0.0.1:6379').hostname     // '10.0.0.1'
url_parse('redis://:sec#ret@10.0.0.1:6379')
// TypeError: Invalid URL: (hidden: it may carry a password, which has to be percent-encoded)
url_parse(process.env.NO_SUCH_VARIABLE)                 // TypeError: Invalid URL: undefined
```

The code of the error is `ERR_INVALID_URL`, as with `new URL`. A password goes
into a URL as `encodeURIComponent(password)`: a `#`, `/`, `?` or `%` in it means
something else there.
