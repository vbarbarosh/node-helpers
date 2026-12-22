const fs_path_basename = require('./fs_path_basename');

/**
 * For .catch(): a file that is not there is no failure, any other error goes on.
 */
function ignore_enoent(error)
{
    // Node reads a name that is not UTF-8 with U+FFFD in it, and then does not
    // find the file. That one is there, so it is not passed over in silence
    const basename = fs_path_basename(error.path ?? '');
    if (error.code !== 'ENOENT' || basename.includes('\uFFFD')) {
        throw error;
    }
}

module.exports = ignore_enoent;
