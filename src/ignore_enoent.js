const fs_path_basename = require('./fs_path_basename');

/**
 * For .catch(): a file that is not there is no failure, any other error goes on.
 */
function ignore_enoent(error)
{
    if ((error?.code !== 'ENOENT') || is_misread(error.path)) {
        throw error;
    }
}

// Node reads a name that is not UTF-8 with U+FFFD in it, and then does not find
// the file. That one is there, so it is not passed over in silence
function is_misread(path)
{
    // The errors of other libraries may have a path that is no text
    return (typeof path === 'string') && fs_path_basename(path).includes('\uFFFD');
}

module.exports = ignore_enoent;
