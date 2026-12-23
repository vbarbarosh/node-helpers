const json_stringify_safe = require('./json_stringify_safe');

const MASK = '***';

// As much of an answer as the report has room for
const MAX_BODY = 10240;

// A log takes only so much of one report, and an AggregateError may hold
// thousands of errors
const MAX_ERRORS = 10;

// Header names (lower-cased) whose value is masked in the report
const SENSITIVE_HEADERS = new Set([
    'api-key',
    'authorization',
    'cookie',
    'proxy-authorization',
    'set-cookie',
    'x-api-key',
    'x-auth-token',
]);

// A query parameter is sensitive when any of its name's segments (split on
// `_`, `-`, `.` and camelCase boundaries, lower-cased) is one of these words,
// so `api_key`, `apiKey`, `access_token`, `x-auth-token`, `sig` and `key`
// match while `keyword`, `design`, `author`, `keyboard`, `signal` do not
const SENSITIVE_QUERY_WORDS = new Set([
    'accesstoken',
    'apikey',
    'auth',
    'authorization',
    'key',
    'pass',
    'passwd',
    'password',
    'pwd',
    'secret',
    'sig',
    'signature',
    'token',
]);

// A segment that ends with one of these is sensitive as well, once a
// trailing number and a plural "s" are dropped: `authtoken`, `clientsecret`,
// `NEWPASSWORD`, `password1`, `tokens`; `tokenizer` and `secretary` are not
const SENSITIVE_QUERY_ENDINGS = ['apikey', 'passwd', 'password', 'secret', 'token'];

// Names that are sensitive only as the whole name, separators removed:
// `code` but not `postal_code`, `sid` but not `sidebar`
const SENSITIVE_QUERY_NAMES = new Set([
    'accesskey',
    'assertion',
    'authkey',
    'clientassertion',
    'code',
    'credential',
    'credentials',
    'csrf',
    'hapikey',
    'jwt',
    'otp',
    'passphrase',
    'privatekey',
    'pw',
    'samlrequest',
    'samlresponse',
    'secretkey',
    'session',
    'sessionid',
    'sessionkey',
    'sid',
    'xsrf',
]);

function format_error_report(error)
{
    if (!error) {
        return json_stringify_safe({error: error === undefined ? '---undefined---' : error});
    }
    const report = fm_error(error);
    return typeof report === 'string' ? report : json_stringify_safe(report, null, 4);
}

/**
 * The report on an error and on what led to it: a text for an axios error,
 * the fields of any other. `parents` are the errors it led to: one that leads
 * back to itself is given once.
 */
function fm_error(error, parents = [], budget = {errors: MAX_ERRORS})
{
    budget.errors -= 1;
    if (!error || typeof error !== 'object') {
        // throw 'some text'
        return {message: mask_text(String(error))};
    }
    const axios_report = fm_axios_error(error);
    if (axios_report) {
        return axios_report + fm_axios_cause(error, parents, budget);
    }
    const out = {
        code: fm_field(error.code),
        name: fm_field(error.name),
        message: fm_field(error.message ?? 'n/a'),
        stack: error.stack && mask_text(String(error.stack)).split(/\n\s*/),
    };
    if (typeof error.response?.status === 'number') {
        // Of another library than axios, which does not say what was asked
        out.response = fm_answer(error.response).split('\n');
    }
    if (is_parsed_json(error)) {
        // throw {status: 507, reason: 'disk full'}
        out.value = mask_parsed_json(error);
    }
    Object.assign(out, fm_causes(error, parents, budget));
    return out;
}

// A thrown object may have an object for its message or its code too. A text is
// given in full: a message may be long
function fm_field(value)
{
    return (typeof value === 'string') ? mask_text(value) : mask_parsed_json(value);
}

// What led to an error: its `cause`, and the `errors` of an AggregateError
function fm_causes(error, parents, budget)
{
    const out = {};
    const seen = [...parents, error];
    if (error.cause && !seen.includes(error.cause)) {
        out.cause = fm_errors([error.cause], seen, budget)[0];
    }
    if (Array.isArray(error.errors)) {
        out.errors = fm_errors(error.errors.filter(v => !seen.includes(v)), seen, budget);
    }
    return out;
}

// As many of the errors as the report has room for, and the number of the others
function fm_errors(errors, parents, budget)
{
    const out = [];
    for (const error of errors) {
        if (budget.errors === 0) {
            out.push(`… and ${errors.length - out.length} more`);
            break;
        }
        const report = fm_error(error, parents, budget);
        out.push(typeof report === 'string' ? report.trim().split('\n') : report);
    }
    return out;
}

// The report on an axios error, null for any other
function fm_axios_error(error)
{
    if (error.response?.status && (error.response.config || error.config)) {
        return fm_axios_response(error);
    }
    // Errors of other libraries may have a `config` of their own
    if (error.config && (error.isAxiosError || error.config.url)) {
        return fm_axios_config(error);
    }
    return null;
}

/**
 * What led to an axios error, a section after its stack. Axios copies the
 * error it caught: of a cause that says the same, only what led to it is new.
 */
function fm_axios_cause(error, parents, budget)
{
    const cause = error.cause;
    const is_copied = cause && cause.name === error.name && (!cause.message || cause.message === error.message);
    const causes = is_copied ? fm_causes(cause, [...parents, error], budget) : fm_causes(error, parents, budget);
    return Object.keys(causes).length ? `\n--- CAUSE ---\n\n${json_stringify_safe(causes, null, 4)}\n` : '';
}

function fm_axios_response(error)
{
    const config = error.response.config || error.config;
    return `
${mask_text(error.message ?? 'n/a')}

--- REQUEST ---

${(config.method || '').toUpperCase()} ${mask_url(config.url)}

${JSON.stringify(mask_headers(config.headers || {}), null, 4).slice(1, -1).replace(/^\s+|,$/mg, '').trim()}

--- RESPONSE ---

${fm_answer(error.response)}

--- STACK ---

${mask_text(error.stack ?? 'n/a')}
`.trimStart();
}

function fm_axios_config(error)
{
    return `
${mask_text(error.message ?? 'n/a')}

--- REQUEST ---

${(error.config.method || '').toUpperCase()} ${mask_url(error.config.url)}

${JSON.stringify(mask_headers(error.config.headers || {}), null, 4).slice(1, -1).replace(/^\s+|,$/mg, '').trim()}

--- STACK ---

${mask_text(error.stack ?? 'n/a')}
`.trimStart();
}

// The status of an answer and the beginning of its body
function fm_answer(response)
{
    // HTTP/2 has no reason phrase, and some servers send none
    const status = `${response.status} ${response.statusText || ''}`.trim();
    return `${status}\n\n${fm_body(response.data).slice(0, MAX_BODY) || 'n/a'}`;
}

/**
 * Axios hands a JSON body over parsed: it is written as JSON again, with its
 * secrets masked. Everything else is given as text.
 */
function fm_body(data)
{
    try {
        if (is_parsed_json(data)) {
            return JSON.stringify(mask_parsed_json(data), null, 4) ?? '';
        }
        if (typeof data?.pipe === 'function') {
            return 'n/a (a stream)';
        }
        return String(data ?? '');
    }
    catch (error) {
        // an object that cannot be written as text: the report goes on without it
        return `n/a (${error.message})`;
    }
}

// A list or a plain object, but not a Buffer or a stream
function is_parsed_json(data)
{
    if (!data || typeof data !== 'object') {
        return false;
    }

    // querystring.parse() gives an object with no prototype
    return Array.isArray(data) || [Object.prototype, null].includes(Object.getPrototypeOf(data));
}

/**
 * Returns a copy of `headers` with sensitive values replaced by [MASK].
 * Header names are matched case-insensitively. Axios may nest headers per
 * method (`headers.common`, `headers.get`, ...) and may pass an AxiosHeaders
 * instance (which serializes via `toJSON`), so nested objects are walked too.
 */
function mask_headers(headers)
{
    if (typeof headers === 'function') {
        return undefined; // as in copy_masked
    }
    if (!headers || typeof headers !== 'object') {
        return headers;
    }
    if (typeof headers.toJSON === 'function') {
        headers = headers.toJSON();
    }
    if (Array.isArray(headers)) {
        return headers.map(mask_headers);
    }
    const out = {};
    for (const [key, value] of Object.entries(headers)) {
        if (SENSITIVE_HEADERS.has(String(key).toLowerCase()) || is_sensitive_query_name(String(key))) {
            out[key] = MASK;
        }
        else if (typeof value === 'string') {
            // Referer, Location, Origin, ...
            out[key] = mask_text(value);
        }
        else {
            out[key] = mask_headers(value);
        }
    }
    return out;
}

/**
 * Replaces URL userinfo (`scheme://user:pass@host`) and the values of query
 * parameters with a sensitive-looking name by [MASK]. Works on the raw
 * string so the rest of the URL is reported exactly as it was requested.
 */
function mask_url(url, depth = 0)
{
    if (url === undefined || url === null) {
        return url;
    }
    return String(url)
        // everything up to the last "@" of the authority: a password may
        // hold an "@" of its own; a scheme-relative //user:pass@host too
        .replace(/^((?:[a-z][a-z0-9+.-]*:)?\/\/)[^/?#]*@/i, `$1${MASK}@`)
        // name=value pairs of the query and of the fragment, split by & or ;
        .replace(/([?&;#])([^=&;#?]*)=([^&;#]*)/g, function (match, sep, name, value) {
            if (is_sensitive_query_name(name)) {
                return `${sep}${name}=${MASK}`;
            }
            return `${sep}${name}=${mask_value(value, depth)}`;
        });
}

/**
 * A value that is itself a URL, or JSON, may carry a secret of its own. What
 * has to be decoded, or parsed, lies one level deeper: JSON is gone through
 * twice, so each level may double the work. What lies deeper than three levels
 * is masked as a whole.
 */
function mask_value(value, depth)
{
    if (!/[:=%{[]/.test(value)) {
        return value;
    }
    if ((depth >= 3) && /[%{[]/.test(value)) {
        return MASK;
    }
    if (!/%|^\s*[{[]/.test(value)) {
        return mask_links(value, depth);
    }
    let decoded = value;
    try {
        decoded = decodeURIComponent(value);
    }
    catch {
        // keep the raw value
    }
    let masked = decoded;
    let is_json = false;
    if (/^\s*[{[]/.test(decoded)) {
        try {
            const parsed = JSON.parse(decoded);
            const after = JSON.stringify(mask_json(parsed, depth + 1));
            // JSON with nothing to mask is reported as it was written
            if (after !== JSON.stringify(parsed)) {
                masked = after;
            }
            masked = mask_json_texts(masked, depth + 1);
            is_json = true;
        }
        catch {
            // not JSON after all
        }
    }
    if (!is_json && /\/\/|=/.test(decoded)) {
        masked = mask_url(decoded, depth + 1);
    }
    if (masked === decoded) {
        return value;
    }
    return decoded === value ? masked : encodeURIComponent(masked);
}

/**
 * A value with nothing encoded in it. Links may follow each other in it,
 * `https://a.com/?w=1,https://b.com/?w=1`: up to the next `&` all of that is the
 * value of the first `w`, yet no link lies deeper than the one before it.
 */
function mask_links(value, depth)
{
    // The user and the password of each link, but not what follows a `//` in a path
    const masked = value.replace(/(?<![\w+./-])\/\/[^/?#]*@/g, `//${MASK}@`);

    for (const match of masked.matchAll(/\?([^=?]*)=/g)) {
        const end = match.index + match[0].length;
        if (is_sensitive_query_name(match[1])) {
            return masked.slice(0, end) + MASK;
        }
        if (/^\s*[{[]/.test(masked.slice(end))) {
            return masked.slice(0, end) + mask_value(masked.slice(end), depth + 1);
        }
    }
    return masked;
}

/**
 * Each text of the JSON as an address: `mask_text` finds only links, and a path
 * with a query, `/cb?token=abc`, is none. Among other words a blank ends it, yet
 * a name may follow one, `theme=dark; token=abc`: so first word by word, and then
 * the text as a whole.
 */
function mask_json_texts(json, depth)
{
    return json.replace(/"[^"\\]*(?:\\.[^"\\]*)*"/g, function (written) {
        const text = JSON.parse(written);
        const words = text.replace(/\S+/g, v => mask_url(v, depth));
        const masked = mask_url(words, depth);
        return (masked === text) ? written : JSON.stringify(masked);
    });
}

// A masked copy of an answer, of as much of it as the report has room for
function mask_parsed_json(data)
{
    try {
        return copy_masked(data, [], {chars: MAX_BODY});
    }
    catch (error) {
        // a property that cannot be read: the report goes on without it
        return `n/a (${error.message})`;
    }
}

/**
 * An answer may have millions of values, or thousands of levels. Written as
 * JSON each value takes a line, four blanks deeper on every level: `budget`
 * counts them, and once the report is full nothing more is looked at. `…`
 * stands for what is left out.
 */
function copy_masked(value, parents, budget)
{
    if (typeof value?.toJSON === 'function') {
        value = value.toJSON(); // a Date
    }
    if (typeof value === 'bigint') {
        return String(value); // JSON has no such number
    }
    if (typeof value === 'string') {
        const text = mask_text(value);
        budget.chars -= text.length;
        return (text.length > MAX_BODY) ? `${text.slice(0, MAX_BODY)}…` : text;
    }
    if (typeof value === 'function') {
        // JSON has no functions, and a `toJSON` in the copy would be called once
        // more: it may write the object as it was, with its secrets
        return undefined;
    }
    if (!value || (typeof value !== 'object')) {
        return value;
    }
    if (parents.includes(value)) {
        return '[Circular]';
    }
    const inside = [...parents, value];

    // The blanks, one character at least, and the end of the line
    const line = 4*inside.length + 2;
    if (Array.isArray(value)) {
        const out = [];
        for (const item of value) {
            if (budget.chars <= 0) {
                out.push('…');
                break;
            }
            budget.chars -= line;
            out.push(copy_masked(item, inside, budget));
        }
        return out;
    }
    const entries = [];
    for (const name of Object.keys(value)) {
        if (budget.chars <= 0) {
            entries.push(['…', '…']);
            break;
        }
        budget.chars -= line + name.length;
        entries.push([name, is_sensitive_body_name(name) ? MASK : copy_masked(value[name], inside, budget)]);
    }
    return Object.fromEntries(entries); // `__proto__` is a name like any other
}

function mask_json(value, depth)
{
    if (Array.isArray(value)) {
        return value.map(v => mask_json(v, depth));
    }
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, is_sensitive_query_name(k) ? MASK : mask_json(v, depth)]));
    }
    return (typeof value === 'string') ? mask_text(value, depth) : value;
}

/**
 * Masks every URL found in a piece of text: a message, a stack, a header
 * value.
 */
function mask_text(text, depth = 0)
{
    if (typeof text !== 'string') {
        return text;
    }
    // A scheme is looked for only where a word begins: tried from each of its
    // letters, a long word without spaces would take seconds
    return text.replace(/(?:(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:)?\/\/[^\s"'<>\\)]+/gi, v => mask_url(v, depth));
}

// `code` is a secret in a URL; in an answer it says what went wrong. Some
// servers send the headers of the request back
function is_sensitive_body_name(name)
{
    if (whole_name(name) === 'code') {
        return false;
    }
    return SENSITIVE_HEADERS.has(name.toLowerCase()) || is_sensitive_query_name(name);
}

function is_sensitive_query_name(name)
{
    try {
        name = decodeURIComponent(name);
    }
    catch {
        // keep the raw name
    }
    const whole = whole_name(name);
    if (SENSITIVE_QUERY_WORDS.has(whole) || SENSITIVE_QUERY_NAMES.has(whole)) {
        return true;
    }
    return name
        .replace(/([a-z0-9])([A-Z])/g, '$1_$2')
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .some(function (segment) {
            if (SENSITIVE_QUERY_WORDS.has(segment)) {
                return true;
            }
            // password1, tokens, api_keys; the digits are looked for only where a
            // run of them begins, as for the scheme in mask_text
            const bare = segment.replace(/(?<!\d)\d+$/, '').replace(/s$/, '');
            return SENSITIVE_QUERY_WORDS.has(bare) || SENSITIVE_QUERY_ENDINGS.some(v => bare.endsWith(v));
        });
}

// `apikey` for `api-key`, `API_KEY` and `apiKey`
function whole_name(name)
{
    return name.toLowerCase().replace(/[^a-z0-9]/g, '');
}

module.exports = format_error_report;
