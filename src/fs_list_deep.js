const fs_fi = require('./fs_fi');
const fs_path_join = require('./fs_path_join');
const fs_readdir = require('./fs_readdir');
const ignore_enoent = require('./ignore_enoent');

async function fs_list_deep(path = '.')
{
    const out = [];
    const queue = [path];
    while (queue.length) {
        try {
            let names = [];

            const fi = await fs_fi(queue.pop());
            if (fi.isDirectory()) {
                names = await fs_readdir(fi.pathname);
            }
            out.push(fi);
            // Not push(...names): a call takes some 125,000 arguments at most
            for (const name of names) {
                queue.push(fs_path_join(fi.pathname, name));
            }
        }
        catch (error) {
            // Only `path` itself, the first one, has to be there: any other
            // entry may have been removed in the meantime
            if (!out.length) {
                throw error;
            }
            ignore_enoent(error);
        }
    }
    return out;
}

module.exports = fs_list_deep;
