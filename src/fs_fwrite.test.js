const assert = require('assert');
const fs = require('fs');
const fs_fclose = require('./fs_fclose');
const fs_fopen = require('./fs_fopen');
const fs_fwrite = require('./fs_fwrite');
const fs_path_resolve = require('./fs_path_resolve');
const fs_read_utf8 = require('./fs_read_utf8');
const fs_tempdir = require('./fs_tempdir');

const {write} = fs;

describe('fs_fwrite', function () {
    afterEach(function () {
        fs.write = write;
    });
    it('should return the number of bytes written', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_resolve(d, 'data.bin');
            const fp = await fs_fopen(file, 'w');
            try {
                const out = await fs_fwrite(fp, Buffer.from('hello'));
                assert.strictEqual(out, 5);
            }
            finally {
                await fs_fclose(fp);
            }
            assert.strictEqual(await fs_read_utf8(file), 'hello');
        });
    });
    it('should write at an offset', async function () {
        await fs_tempdir(async function (d) {
            const file = fs_path_resolve(d, 'data.bin');
            const fp = await fs_fopen(file, 'w');
            try {
                assert.strictEqual(await fs_fwrite(fp, Buffer.from('hello world')), 11);
                assert.strictEqual(await fs_fwrite(fp, Buffer.from('WORLD'), 6), 5);
            }
            finally {
                await fs_fclose(fp);
            }
            assert.strictEqual(await fs_read_utf8(file), 'hello WORLD');
        });
    });
    it('should write nothing for an empty buffer, and refuse a text', async function () {
        await fs_tempdir(async function (d) {
            const fp = await fs_fopen(fs_path_resolve(d, 'data.bin'), 'w');
            try {
                assert.strictEqual(await fs_fwrite(fp, Buffer.alloc(0)), 0);
                await assert.rejects(fs_fwrite(fp, 'hello'), {code: 'ERR_INVALID_ARG_TYPE'});
            }
            finally {
                await fs_fclose(fp);
            }
        });
    });
    it('should write the rest when a write takes only a part', async function () {
        await with_short_writes([3, 3, 3, 3], async function (fp, file) {
            assert.strictEqual(await fs_fwrite(fp, Buffer.from('hello world')), 11);
            assert.strictEqual(await fs_read_utf8(file), 'hello world');
        });
        await with_short_writes([5, 3, 3], async function (fp, file) {
            await fs_fwrite(fp, Buffer.from('-----'));
            assert.strictEqual(await fs_fwrite(fp, Buffer.from('hello'), 2), 5);
            assert.strictEqual(await fs_read_utf8(file), '--hello');
        });
    });
    it('should reject when nothing more is written', async function () {
        await with_short_writes([3, 0], async function (fp) {
            await assert.rejects(fs_fwrite(fp, Buffer.from('hello')), /Only 3 of 5 bytes were written/);
        });
    });
    it('should write all bytes of a typed array', async function () {
        await with_short_writes([Infinity], async function (fp, file) {
            assert.strictEqual(await fs_fwrite(fp, new Float32Array([1, 2, 3, 4])), 16);
            assert.strictEqual(fs.statSync(file).size, 16);
        });
    });
});

// Runs `fn` with a file open for writing, while the n-th write takes at most sizes[n] bytes
async function with_short_writes(sizes, fn)
{
    await fs_tempdir(async function (d) {
        const file = fs_path_resolve(d, 'data.bin');
        const fp = await fs_fopen(file, 'w');
        fs.write = function (fd, buffer, offset, length, position, callback) {
            write(fd, buffer, offset, Math.min(length, sizes.shift()), position, callback);
        };
        try {
            await fn(fp, file);
        }
        finally {
            await fs_fclose(fp);
        }
    });
}
