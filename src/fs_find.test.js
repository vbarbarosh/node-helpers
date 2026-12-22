const assert = require('assert');
const fs = require('fs');
const fs_find = require('./fs_find');
const fs_list_deep = require('./fs_list_deep');
const fs_lsr = require('./fs_lsr');
const fs_mkdirp = require('./fs_mkdirp');
const fs_path_resolve = require('./fs_path_resolve');
const fs_tempdir = require('./fs_tempdir');
const fs_write = require('./fs_write');

describe('fs_find', function () {
    it('should list a directory tree', async function () {
        await fs_tempdir(async function (d) {
            await fs_mkdirp(fs_path_resolve(d, 'sub'));
            await fs_write(fs_path_resolve(d, 'a.txt'), 'a');
            await fs_write(fs_path_resolve(d, 'sub/b.txt'), 'b');
            const rows = await fs_find(d);
            assert.strictEqual(rows[0].pathname, fs_path_resolve(d));
            assert.deepStrictEqual(rows.slice(1).map(v => v.basename).sort(), ['a.txt', 'b.txt', 'sub']);
        });
    });
    it('should not fail on a broken symlink', async function () {
        await fs_tempdir(async function (d) {
            await fs_write(fs_path_resolve(d, 'a.txt'), 'a');
            await fs.promises.symlink('/nonexistent-target-xyz', fs_path_resolve(d, 'broken'));
            const rows = await fs_find(d);
            assert.deepStrictEqual(rows.slice(1).map(v => v.basename).sort(), ['a.txt', 'broken']);
        });
    });
});

for (const listing of [fs_find, fs_list_deep, fs_lsr]) {
    describe(`${listing.name}: a folder with very many files`, function () {
        const {lstat, readdir} = fs.promises;
        afterEach(function () {
            Object.assign(fs.promises, {lstat, readdir});
        });
        it('should list them all', async function () {
            this.timeout(20000);
            // More than a call takes as arguments, some 125,000. They are not on
            // the disk: there it takes seconds to make so many
            const names = Array.from({length: 130000}, (_, i) => `${i}.txt`);
            const dir_fi = await lstat(__dirname);
            const file_fi = await lstat(__filename);
            fs.promises.readdir = async function (path) {
                if (path === '/top') {
                    return ['wide'];
                }
                return names;
            };
            fs.promises.lstat = async function (path) {
                if (path.endsWith('.txt')) {
                    return Object.create(file_fi);
                }
                return Object.create(dir_fi);
            };
            const rows = await listing('/top');
            assert.strictEqual(new Set(rows.map(v => v.pathname)).size, names.length + 2);
        });
    });
}
