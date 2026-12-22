const json_stringify_safe = require('./json_stringify_safe');

const MASK = '***';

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
        code: error.code,
        name: error.name,
        message: mask_text(error.message ?? 'n/a'),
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

${(config.method||'').toUpperCase()} ${mask_url(config.url)}

${JSON.stringify(mask_headers(config.headers||{}), null, 4).slice(1, -1).replace(/^\s+|,$/mg, '').trim()}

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

${(error.config.method||'').toUpperCase()} ${mask_url(error.config.url)}

${JSON.stringify(mask_headers(error.config.headers||{}), null, 4).slice(1, -1).replace(/^\s+|,$/mg, '').trim()}

--- STACK ---

${mask_text(error.stack ?? 'n/a')}
`.trimStart();
}

// The status of an answer and the beginning of its body
function fm_answer(response)
{
    // HTTP/2 has no reason phrase, and some servers send none
    const status = `${response.status} ${response.statusText || ''}`.trim();
    return `${status}\n\n${fm_body(response.data).slice(0, 10240) || 'n/a'}`;
}

/**
 * Axios hands a JSON body over parsed: it is written as JSON again, with its
 * secrets masked. Everything else is given as text.
 */
function fm_body(data)
{
    if (is_parsed_json(data)) {
        return JSON.stringify(mask_parsed_json(data), null, 4);
    }
    if (typeof data?.pipe === 'function') {
        return 'n/a (a stream)';
    }
    return String(data ?? '');
}

// A list or a plain object, but not a Buffer or a stream
function is_parsed_json(data)
{
    if (!data || typeof data !== 'object') {
        return false;
    }
    return Array.isArray(data) || Object.getPrototypeOf(data) === Object.prototype;
}

/**
 * Returns a copy of `headers` with sensitive values replaced by [MASK].
 * Header names are matched case-insensitively. Axios may nest headers per
 * method (`headers.common`, `headers.get`, ...) and may pass an AxiosHeaders
 * instance (which serializes via `toJSON`), so nested objects are walked too.
 */
function mask_headers(headers)
{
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
    Object.entries(headers).forEach(function ([key, value]) {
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
    });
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

// A value that is itself a URL, or JSON, may carry a secret of its own
function mask_value(value, depth)
{
    if (depth >= 3 || !/[:=%{[]/.test(value)) {
        return value;
    }
    let decoded = value;
    try {
        decoded = decodeURIComponent(value);
    }
    catch {
        // keep the raw value
    }
    let masked = decoded;
    if (/^\s*[{[]/.test(decoded)) {
        try {
            const parsed = JSON.parse(decoded);
            const after = JSON.stringify(mask_json(parsed));
            // JSON with nothing to mask is reported as it was written
            if (after !== JSON.stringify(parsed)) {
                masked = after;
            }
        }
        catch {
            // not JSON after all
        }
    }
    if (masked === decoded && /\/\/|=/.test(decoded)) {
        masked = mask_url(decoded, depth + 1);
    }
    if (masked === decoded) {
        return value;
    }
    return decoded === value ? masked : encodeURIComponent(masked);
}

/**
 * Returns a masked copy of an answer. It may have millions of values, and the
 * report has room for a few hundred: those after 10,240 are not looked at.
 */
function mask_parsed_json(data)
{
    let count = 0;
    try {
        return JSON.parse(json_stringify_safe(data, mask));
    }
    catch (error) {
        // nested too deep, or a BigInt: the report goes on without it
        return `n/a (${error.message})`;
    }
    function mask(name, value) {
        count++;
        if (count > 10240) {
            return '…';
        }
        if (is_sensitive_body_name(name)) {
            return MASK;
        }
        return mask_text(value);
    }
}

function mask_json(value)
{
    if (Array.isArray(value)) {
        return value.map(mask_json);
    }
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, is_sensitive_query_name(k) ? MASK : mask_json(v)]));
    }
    return typeof value === 'string' ? mask_text(value) : value;
}

/**
 * Masks every URL found in a piece of text: a message, a stack, a header
 * value.
 */
function mask_text(text)
{
    if (typeof text !== 'string') {
        return text;
    }
    // A scheme is looked for only where a word begins: tried from each of its
    // letters, a long word without spaces would take seconds
    return text.replace(/(?:(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:)?\/\/[^\s"'<>\\)]+/gi, v => mask_url(v));
}

// `code` is a secret in a URL; in an answer it says what went wrong
function is_sensitive_body_name(name)
{
    return name !== 'code' && is_sensitive_query_name(name);
}

function is_sensitive_query_name(name)
{
    try {
        name = decodeURIComponent(name);
    }
    catch {
        // keep the raw name
    }
    // whole names such as `apikey`, `accesstoken`, `api-key`, `session_id`
    const whole = name.toLowerCase().replace(/[^a-z0-9]/g, '');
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

module.exports = format_error_report;
