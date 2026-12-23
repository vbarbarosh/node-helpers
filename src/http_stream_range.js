const escape_content_disposition = require('./escape_content_disposition');
const escape_content_disposition_utf8 = require('./escape_content_disposition_utf8');
const fs_fclose = require('./fs_fclose');
const fs_fopen = require('./fs_fopen');
const fs_fread = require('./fs_fread');
const fs_path_basename = require('./fs_path_basename');
const fs_size = require('./fs_size');
const http_range_parse = require('./http_range_parse');
const mime_types = require('mime-types');

// https://stackoverflow.com/questions/63649387/get-vs-head-methods-in-express-example#comment120040338_63649698
// > Note: the app.get() function is automatically called for the HTTP HEAD
// > method in addition to the GET method if app.head() was not called for the
// > path before app.get().
//
// https://expressjs.com/en/api.html#router.METHOD
// > The router.get() function is automatically called for the HTTP HEAD method
// > in addition to the GET method if router.head() was not called for the path
// > before router.get().
//
// https://www.npmjs.com/package/send

async function http_stream_range(req, res, file)
{
    // req.log(`[http_stream_range_begin] ${JSON.stringify(req.headers)}`);

    const total = await fs_size(file);

    // Without a valid type a browser guesses, and runs a file with a script in it as a page
    const mime = mime_types.lookup(file) || 'application/octet-stream';

    if (req.method === 'HEAD') {
        res.header('Accept-Ranges', 'bytes');
        res.header('Content-Type', mime);
        res.header('Content-Length', total);
        res.header('Content-Disposition', content_disposition(fs_path_basename(file)));
        res.status(200);
        res.end();
        return;
    }

    if (req.method !== 'GET') {
        res.status(405).end();
        return;
    }

    res.header('Accept-Ranges', 'bytes');

    let first = 0;
    let last = total - 1;
    let status = 200;

    // bytes=0-
    // bytes=-100
    if (req.headers.range) {
        try {
            const range = http_range_parse(req.headers.range, total);
            first = range.first;
            last = range.last;
            status = 206;
        }
        catch (error) {
            // A Range expression we cannot parse is ignored (RFC 7233 says to
            // serve the whole resource), but a syntactically valid range which
            // cannot be satisfied gets 416
            if (error.message.startsWith('Invalid range')) {
                res.status(416);
                res.header('Content-Range', `bytes */${total}`);
                res.end();
                return;
            }
        }
    }

    const fp = await fs_fopen(file);
    const buf = Buffer.alloc(2*1024*1024);

    try {
        // The client may be gone already: it can disconnect while the file
        // is being sized and opened, before anything listens for it. Its
        // 'close' does not come again, and a write to it returns false with
        // no 'drain' to follow, so the state is read as well as listened for.
        let req_close = res.destroyed === true;
        req.once('close', () => req_close = true);

        // https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/Range
        res.status(status);
        res.header('Content-Type', mime);
        res.header('Content-Length', last - first + 1);
        if (status === 206) {
            res.header('Content-Range', `bytes ${first}-${last}/${total}`);
        }

        for (let offset = first; offset <= last && !req_close; ) {
            const chunk = await fs_fread(fp, buf, offset, Math.min(buf.length, last - offset + 1));
            if (chunk.length === 0) {
                const error = new Error(`File ended at byte ${offset} before the requested range ended at byte ${last}`);
                error.code = 'ERR_HTTP_STREAM_RANGE_SHORT_READ';
                throw error;
            }
            offset += chunk.length;
            if (res.write(chunk)) {
                // req.log(`[http_stream_range_write] ${chunk.length}`);
                continue;
            }
            if (res.destroyed === true) {
                break;
            }
            await new Promise(function (resolve) {
                res.on('drain', drain);
                res.on('close', close);
                function drain() {
                    // req.log('[http_stream_range_drain]');
                    res.off('drain', drain);
                    res.off('close', close);
                    resolve();
                }
                function close() {
                    // req.log('[http_stream_range_close]');
                    res.off('drain', drain);
                    res.off('close', close);
                    resolve();
                }
            });
        }

        // req.log(`[http_stream_range_end_ok] ${JSON.stringify({req_close})}`);
        res.end();
    }
    finally {
        await fs_fclose(fp);
    }
}

function content_disposition(name)
{
    // The quoted `filename` degrades anything outside ISO-8859-1 to '?', so a
    // non-ASCII name also gets the RFC 5987 `filename*` that browsers prefer.
    let out = `inline; filename=${escape_content_disposition(name)}`;
    // eslint-disable-next-line no-control-regex
    if (/[^\x00-\x7f]/.test(name)) {
        out += `; filename*=${escape_content_disposition_utf8(name)}`;
    }
    return out + ';';
}

module.exports = http_stream_range;
