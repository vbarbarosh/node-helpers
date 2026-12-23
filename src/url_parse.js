function url_parse(url)
{
    if (URL.canParse(url)) {
        return new URL(url);
    }

    // `new URL` puts the whole url into its error, with the password in it.
    // Half a url may still have half a password: none of it is shown
    const shown = url ? '(hidden: it may carry a password, which has to be percent-encoded)' : url;
    const error = new TypeError(`Invalid URL: ${shown}`);
    error.code = 'ERR_INVALID_URL';
    throw error;
}

module.exports = url_parse;
