const fs = require('fs');
const fs_copy_excl = require('./fs_copy_excl');

async function fs_move_excl(src, dest)
{
    try {
        await fs.promises.link(src, dest);
    }
    catch (error) {
        if ((error.code === 'EEXIST') || (error.code === 'ENOENT')) {
            throw error;
        }
        // Another volume, or a file system without hard links. A failed copy
        // removes its own part; by then `dest` may be the file of another move.
        await fs_copy_excl(src, dest);
    }
    await fs.promises.unlink(src);
}

module.exports = fs_move_excl;
