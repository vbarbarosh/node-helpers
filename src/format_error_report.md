Formats an error into a multi-line text report suitable for logs. Axios
errors get special treatment; everything else becomes indented JSON.

**Rules:**
- Axios error with a response (`error.response.status/config`) — plain-text
  report with `--- REQUEST ---` (method, url, headers), `--- RESPONSE ---`
  (status, first 10240 chars of body; a JSON body is written as JSON), and
  `--- STACK ---` sections.
- Axios error without a response (`error.config`) — same, minus the RESPONSE
  section.
- What led to an Axios error — a `--- CAUSE ---` section after the stack, JSON
  as below. None when it only says the same again: Axios copies the error it
  caught.
- Any other error — JSON with `code`, `name`, `message`, and `stack` split into
  an array of lines; `response`, the status and the body, when it has one; then
  in the same form what led to it: `cause`, and the `errors` of an
  `AggregateError`. An Axios error among them is given as the lines of its own
  report. Ten errors in all: `… and 37 more` stands for the others.
- A thrown value that is no error — a text or a number is the `message`; a
  plain object is given as `value`, its secrets masked, and `…` in place of
  what goes beyond the size of a body. So is an object that stands as the
  `code`, the `name` or the `message` of an error.
- Any other property of an error is left out: it may hold a password, as the
  `input` of an invalid URL does.
- Falsy error — `{"error":null}`-style JSON; `undefined` is reported as the
  string `'---undefined---'`.

**Masking:** credentials are replaced by `***` so the report can be logged
or sent to error tracking: in the REQUEST section, and in any URL found in
the message, the stack or a header value.

A name is secret-looking when, split on `_`/`-`/`.` and camelCase boundaries
and lower-cased, any segment is one of these words, or when the whole name
with separators removed is one of them:

- `accesstoken`
- `apikey`
- `auth`
- `authorization`
- `key`
- `pass`
- `passwd`
- `password`
- `pwd`
- `secret`
- `sig`
- `signature`
- `token`

A segment that ends with `apikey`, `passwd`, `password`, `secret` or `token`
counts too, once a trailing number and a plural `s` are dropped
(`authtoken`, `clientsecret`, `NEWPASSWORD`, `password1`, `tokens`,
`api_keys`). These count only as the whole name: `accesskey`, `assertion`,
`authkey`, `clientassertion`, `code`, `credential`, `credentials`, `csrf`,
`hapikey`, `jwt`, `otp`, `passphrase`, `privatekey`, `pw`, `samlrequest`,
`samlresponse`, `secretkey`, `session`, `sessionid`, `sessionkey`, `sid`,
`xsrf`.

So `api_key`, `apiKey`, `access_token`, `x-auth-token`, `client_secret`,
`sig`, `key`, `code` and `session_id` are masked while `keyword`, `design`,
`author`, `keyboard`, `signal`, `client_id`, `postal_code` and `sidebar` are
not.

**Headers:** a value is masked when the header's name is secret-looking by
the rule above (`X-Goog-Api-Key`, `Private-Token`, `X-Amz-Security-Token`,
`X-CSRF-Token`, ...) or, matched case-insensitively, one of `api-key`,
`authorization`, `cookie`, `proxy-authorization`, `set-cookie`, `x-api-key`,
`x-auth-token`. Headers nested per method the Axios way (`headers.common`,
`headers.get`, ...) and `AxiosHeaders` instances (via `toJSON`) are handled;
the error object itself is not modified.

**URLs:** userinfo is masked up to the last `@` of the authority
(`https://user:p@ss@host` becomes `https://***@host`, a scheme-relative
`//user:pass@host` too), and so is the value of every parameter with a
secret-looking name, in the query and in the fragment, separated by `&` or
`;` (`?token=abc&page=2` becomes `?token=***&page=2`). A value that is itself
a URL or JSON, percent-encoded or not, is masked inside by the same rules,
three levels deep; what is encoded deeper still is masked as a whole. The links
of a list and the texts of one JSON lie side by side, on one level, but a value
in brackets (`?ids=[1]`) puts the links after it one level deeper. A secret may
have a blank in it: in a text of JSON the words after it are masked too.
The rest of the URL is reported verbatim.

**Response body:** in a JSON body the value of every secret-looking name is
masked, and so are the headers listed above, which some servers send back;
`code`, in any spelling, is not: there it says what went wrong. A secret inside
a text (`{"message": "token abc is invalid"}`) stays. However many values a
body has, and however deep they lie, no more of them is looked at than the
report has room for; a single text is masked whole before it is cut.

**Not masked:** a secret carried in the path of a URL (a bot token, a
webhook address), in a URL that is encoded twice inside another one, or in JSON
that is a text of other JSON, and a response body that Axios did not parse as
JSON, a text or a Buffer, which is only truncated to 10240 characters. The
request body is never included.
