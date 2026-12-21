'use strict';

const Crypto = require('crypto');
const Fs = require('fs');
const Fsp = require('fs/promises');
const Http = require('http');
const Os = require('os');
const Path = require('path');
const Stream = require('stream');
const Zlib = require('zlib');

const Code = require('@hapi/code');
const File = require('@hapi/file');
const FormData = require('form-data');
const Hoek = require('@hapi/hoek');
const Lab = require('@hapi/lab');
const Subtext = require('..');
const Wreck = require('@hapi/wreck');


const internals = {};


const { describe, it } = exports.lab = Lab.script();
const expect = Code.expect;


describe('parse()', () => {

    it('returns a raw body', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: false, output: 'data' });
        expect(mime).to.equal('application/json');
        expect(Buffer.isBuffer(payload)).to.be.true();
        expect(payload.toString()).to.equal(body);
    });

    it('returns a parsed body', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(mime).to.equal('application/json');
        expect(payload).to.equal(JSON.parse(body));
    });

    it('returns a parsed body as stream', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        const { payload: stream, mime } = await Subtext.parse(request, null, { parse: true, output: 'stream' });
        expect(mime).to.equal('application/json');
        const payload = await Wreck.read(stream);
        expect(payload.toString()).to.equal(body);
    });

    it('returns a raw body as stream', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        const { payload: stream, mime } = await Subtext.parse(request, null, { parse: false, output: 'stream' });
        expect(mime).to.equal('application/json');
        const payload = await Wreck.read(stream);
        expect(payload.toString()).to.equal(body);
    });

    it('returns a parsed body (json-derived media type)', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json-patch+json'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(mime).to.equal('application/json-patch+json');
        expect(payload).to.equal(JSON.parse(body));
    });

    it('returns an empty parsed body', async () => {

        const body = '';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(mime).to.equal('application/json');
        expect(payload).to.equal(null);
    });

    it('returns an empty string', async () => {

        const body = '';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'text/plain'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(payload).to.equal('');
    });

    it('removes __proto__ from input', async () => {

        const body = '{"x":1,"y":2,"z":3,"__proto__":{"a":1}}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data', protoAction: 'remove' });
        expect(mime).to.equal('application/json');
        expect(payload).to.equal({ x: 1, y: 2, z: 3 });
    });

    it('errors on invalid content type header', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'steve'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data' })).to.reject('Invalid content-type header');
    });

    it('errors on unsupported content type', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'james/bond'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data' })).to.reject('Unsupported Media Type');
    });

    it('errors when content-length header greater than maxBytes', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-length': '50',
            'content-type': 'application/json'
        };

        const err = await expect(Subtext.parse(request, null, { parse: false, output: 'data', maxBytes: 10 })).to.reject('Payload content length greater than maximum allowed: 10');
        expect(err.output.statusCode).to.equal(413);
    });

    it('errors when content-length header greater than maxBytes (file)', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        const err = await expect(Subtext.parse(request, null, { parse: false, output: 'file', maxBytes: 10 })).to.reject('Payload content length greater than maximum allowed: 10');
        expect(err.output.statusCode).to.equal(413);
    });

    it('allows file within the maxBytes limit', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        await expect(Subtext.parse(request, null, { parse: false, output: 'file', maxBytes: 100 })).to.not.reject();
    });

    it('limits maxBytes when content-length header missing', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };
        request.destroy = function () { };

        await expect(Subtext.parse(request, null, { parse: false, output: 'data', maxBytes: 10 })).to.reject('Payload content length greater than maximum allowed: 10');
    });

    it('validates maxBytes when content is within limit', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-length': '50',
            'content-type': 'application/json'
        };

        await expect(Subtext.parse(request, null, { parse: false, output: 'data', maxBytes: 100 })).to.not.reject();
    });

    it('errors on invalid JSON payload', async () => {

        const body = '{"x":"1","y":"2","z":"3"';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        const err = await expect(Subtext.parse(request, null, { parse: true, output: 'data' })).to.reject('Invalid request payload JSON format');
        expect(err.raw.toString()).to.equal(body);
    });

    it('errors on invalid JSON payload (__proto__)', async () => {

        const body = '{"x":1,"y":2,"z":3,"__proto__":{"a":1}}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        const err = await expect(Subtext.parse(request, null, { parse: true, output: 'data' })).to.reject('Invalid request payload JSON format');
        expect(err.raw.toString()).to.equal(body);
    });

    it('peeks at the unparsed stream of a parsed body', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        let raw = '';
        const tap = new Stream.Transform();
        tap._transform = function (chunk, encoding, callback) {

            raw = raw + chunk.toString();
            this.push(chunk, encoding);
            callback();
        };

        const { payload } = await Subtext.parse(request, tap, { parse: true, output: 'data' });
        expect(payload).to.equal(JSON.parse(body));
        expect(raw).to.equal(body);
    });

    it('peeks at the unparsed stream of an unparsed body', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/json'
        };

        let raw = '';
        const tap = new Stream.Transform();
        tap._transform = function (chunk, encoding, callback) {

            raw = raw + chunk.toString();
            this.push(chunk, encoding);
            callback();
        };

        const { payload } = await Subtext.parse(request, tap, { parse: false, output: 'data' });
        expect(payload.toString()).to.equal(body);
        expect(raw).to.equal(body);
    });

    it('saves file', async () => {

        const request = Wreck.toReadableStream('payload');
        request.headers = {
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: false, output: 'file' });
        expect(payload).to.only.contain(['path', 'bytes']);
        const receivedContents = Fs.readFileSync(payload.path);
        Fs.unlinkSync(payload.path);
        expect(receivedContents.toString()).to.equal('payload');
    });

    it('saves a file after content decoding', async () => {

        const path = Path.join(__dirname, './file/image.jpg');
        const sourceContents = Fs.readFileSync(path);
        const stats = Fs.statSync(path);

        const compressed = await internals.compress('gzip', sourceContents);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'gzip'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'file', compression: {} });
        const receivedContents = Fs.readFileSync(payload.path);
        Fs.unlinkSync(payload.path);
        expect(receivedContents).to.equal(sourceContents);
        expect(payload.bytes).to.equal(stats.size);
    });

    it('saves a file ignoring content decoding when parse is false', async () => {

        const path = Path.join(__dirname, './file/image.jpg');
        const sourceContents = Fs.readFileSync(path);

        const compressed = await internals.compress('gzip', sourceContents);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: false, output: 'file' });
        const receivedContents = Fs.readFileSync(payload.path);
        Fs.unlinkSync(payload.path);
        expect(receivedContents).to.equal(compressed);
    });

    it('errors on invalid upload directory (parse false)', async () => {

        const request = Wreck.toReadableStream('payload');
        request.headers = {
            'content-type': 'application/json'
        };

        await expect(Subtext.parse(request, null, { parse: false, output: 'file', uploads: '/a/b/c/no/such/folder' })).to.reject(/ENOENT/);
    });

    it('errors on invalid upload directory (parse true)', async () => {

        const request = Wreck.toReadableStream('payload');
        request.headers = {
            'content-type': 'application/json'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'file', uploads: '/a/b/c/no/such/folder' })).to.reject(/ENOENT/);
    });

    it('processes application/octet-stream', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/octet-stream'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(mime).to.equal('application/octet-stream');
        expect(Buffer.isBuffer(payload)).to.be.true();
        expect(payload.toString()).to.equal(body);
    });

    it('defaults to application/octet-stream', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {};

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(mime).to.equal('application/octet-stream');
        expect(Buffer.isBuffer(payload)).to.be.true();
        expect(payload.toString()).to.equal(body);
    });

    it('returns null on empty payload and application/octet-stream', async () => {

        const body = '';
        const request = Wreck.toReadableStream(body);
        request.headers = {};

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(mime).to.equal('application/octet-stream');
        expect(payload).to.be.null();
    });

    it('overrides content-type', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'text/plain'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data', override: 'application/json' });
        expect(mime).to.equal('application/json');
        expect(payload).to.equal(JSON.parse(body));
    });

    it('custom default content-type', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {};

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data', defaultContentType: 'application/json' });
        expect(mime).to.equal('application/json');
        expect(payload).to.equal(JSON.parse(body));
    });

    it('returns a parsed text payload', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'text/plain'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(mime).to.equal('text/plain');
        expect(payload).to.equal(body);
    });

    it('parses an allowed content-type', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'text/plain'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data', allow: 'text/plain' });
        expect(mime).to.equal('text/plain');
        expect(payload).to.equal(body);
    });

    it('parses an allowed content-type (array)', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'text/plain'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data', allow: ['text/plain'] });
        expect(mime).to.equal('text/plain');
        expect(payload).to.equal(body);
    });

    it('errors on an unallowed content-type', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'text/plain'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data', allow: 'application/json' })).to.reject('Unsupported Media Type');
    });

    it('errors on an unallowed content-type (array)', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'text/plain'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data', allow: ['application/json'] })).to.reject('Unsupported Media Type');
    });

    it('parses form encoded payload', async () => {

        const body = 'x=abc';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/x-www-form-urlencoded'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(mime).to.equal('application/x-www-form-urlencoded');
        expect(payload.x).to.equal('abc');
    });

    it('parses form encoded payload (custom parser)', async () => {

        const body = 'x=abc';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/x-www-form-urlencoded'
        };

        const querystring = (x) => {

            return { x };
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data', querystring });
        expect(mime).to.equal('application/x-www-form-urlencoded');
        expect(payload.x).to.equal(body);
    });

    it('parses empty form encoded payload', async () => {

        const body = '';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'application/x-www-form-urlencoded'
        };

        const { payload, mime } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(mime).to.equal('application/x-www-form-urlencoded');
        expect(payload).to.equal({});
    });

    it('errors on malformed zipped payload', async () => {

        const body = '7d8d78347h8347d58w347hd58w374d58w37h5d8w37hd4';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        const err = await expect(Subtext.parse(request, null, { parse: true, output: 'data' })).to.reject('Invalid compressed payload');
        expect(err.output.statusCode).to.equal(400);
    });

    it('errors on malformed zipped payload (parse gunzip only)', async () => {

        const body = '7d8d78347h8347d58w347hd58w374d58w37h5d8w37hd4';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        const err = await expect(Subtext.parse(request, null, { parse: 'gunzip', output: 'data' })).to.reject('Invalid compressed payload');
        expect(err.output.statusCode).to.equal(400);
    });

    it('errors on malformed zipped payloa (with tap and raw)', async () => {

        const body = '7d8d78347h8347d58w347hd58w374d58w37h5d8w37hd4';
        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        let raw = '';
        const tap = new Stream.Transform();
        tap._transform = function (chunk, encoding, callback) {

            raw = raw + chunk.toString();
            this.push(chunk, encoding);
            callback();
        };

        const { payload } = await Subtext.parse(request, tap, { parse: 'gunzip', output: 'stream' });
        const err = await expect(Wreck.read(payload)).to.reject('Invalid compressed payload');
        expect(err.output.statusCode).to.equal(400);
    });

    it('does not crash on a malformed zipped multipart payload when multipart is disabled', async () => {

        for (const [encoding, body] of [['gzip', 'not compressed'], ['deflate', 'not compressed'], ['gzip', '']]) {
            const request = Wreck.toReadableStream(body);
            request.headers = {
                'content-encoding': encoding,
                'content-type': 'multipart/form-data; boundary=AaBb'
            };

            const piped = internals.piped(request);
            const err = await expect(Subtext.parse(request, null, { parse: true, output: 'data', multipart: false })).to.reject('Unsupported Media Type');
            expect(err.output.statusCode).to.equal(415);

            internals.drain(request);
            await internals.closed(piped[0]);
        }
    });

    it('errors on a failed parse with a custom decoder without destroy()', async () => {

        const decoder = () => {

            const stream = new Stream.Stream();
            stream.writable = true;
            stream.write = (chunk) => stream.emit('data', chunk);
            stream.end = () => stream.emit('end');
            return stream;
        };

        const request = Wreck.toReadableStream('{"a":');
        request.headers = {
            'content-encoding': 'x-legacy',
            'content-type': 'application/json'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data', decoders: { 'x-legacy': decoder } })).to.reject('Invalid request payload JSON format');
    });

    it('does not crash on a malformed zipped multipart payload when multipart is disabled (with tap)', async () => {

        const request = Wreck.toReadableStream('not compressed');
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'multipart/form-data; boundary=AaBb'
        };

        const piped = internals.piped(request);
        await expect(Subtext.parse(request, new Stream.PassThrough(), { parse: true, output: 'data', multipart: false })).to.reject('Unsupported Media Type');

        internals.drain(request);
        await internals.closed(piped[0]);
    });

    it('does not crash when the request errors after a failed parse (with tap)', async () => {

        const request = new Stream.PassThrough();
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaBb'
        };

        request.write('--AaBb\r\n');
        await expect(Subtext.parse(request, new Stream.PassThrough(), { parse: true, output: 'data', multipart: false })).to.reject('Unsupported Media Type');

        internals.drain(request);
        const closed = new Promise((resolve) => request.once('close', resolve));
        request.destroy(new Error('aborted'));
        await closed;
    });

    it('does not crash on a malformed zipped payload left unread as stream', async () => {

        for (const parse of [true, 'gunzip']) {
            for (const tap of [null, new Stream.PassThrough()]) {
                const request = Wreck.toReadableStream('not compressed');
                request.headers = {
                    'content-encoding': 'gzip',
                    'content-type': 'application/json'
                };

                const piped = internals.piped(request);
                await Subtext.parse(request, tap, { parse, output: 'stream' });
                await internals.closed(piped[0]);
            }
        }
    });

    it('stops decoding the payload once the parse failed', async (flags) => {

        const uploads = await internals.uploads(flags);
        const compressed = Zlib.gzipSync(Crypto.randomBytes(1024 * 1024));          // Random data does not compress

        const failures = [
            { options: { parse: true, output: 'data', multipart: false }, type: 'multipart/form-data; boundary=AaBb', message: 'Unsupported Media Type' },
            { options: { parse: true, output: 'data', timeout: 1 }, type: 'application/json', message: 'Request Time-out' },
            { options: { parse: true, output: 'file', maxBytes: 10, uploads }, type: 'application/json', message: 'Payload content length greater than maximum allowed: 10' },
            { options: { parse: 'gunzip', output: 'file', maxBytes: 10, uploads }, type: 'application/json', message: 'Payload content length greater than maximum allowed: 10' },
            { options: { parse: true, output: 'data', multipart: false }, type: 'multipart/form-data; boundary=AaBb', message: 'Unsupported Media Type', encoding: 'identity', tap: new Stream.PassThrough() }
        ];

        for (const { options, type, message, encoding = 'gzip', tap = null } of failures) {
            const request = new Stream.PassThrough();
            request.headers = {
                'content-encoding': encoding,
                'content-type': type
            };

            const piped = internals.piped(request);
            request.write(compressed.subarray(0, 1024));
            await expect(Subtext.parse(request, tap, options)).to.reject(message);
            expect(piped[0].destroyed).to.equal(!tap);

            internals.drain(request);
            for (let i = 1024; i < compressed.length; i += 1024) {
                request.write(compressed.subarray(i, i + 1024));
            }

            const ended = new Promise((resolve) => request.once('end', resolve));
            request.end();
            await ended;

            expect(piped[0].writableLength).to.be.below(64 * 1024);
        }
    });

    it('parses a gzipped payload', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('gzip', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(payload).to.equal(JSON.parse(body));
    });

    it('parses a gzipped payload (external decoders)', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('gzip', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data', decoders: { gzip: (options) => Zlib.createGunzip(options) } });
        expect(payload).to.equal(JSON.parse(body));
    });

    it('unzips payload without parsing', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('gzip', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: 'gunzip', output: 'data' });
        expect(payload.toString()).to.equal(body);
    });

    it('unzips payload without parsing (deflate)', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('deflate', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'deflate',
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: 'gunzip', output: 'data' });
        expect(payload.toString()).to.equal(body);
    });

    it('leaves payload raw when encoding unknown', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('gzip', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'unknown',
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: 'gunzip', output: 'data' });
        expect(payload.toString()).to.equal(compressed.toString());
    });

    it('unzips payload without parsing (external decoders)', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('gzip', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: 'gunzip', output: 'data', compression: {}, decoders: { gzip: (options) => Zlib.createGunzip(options) } });
        expect(payload.toString()).to.equal(body);
    });

    it('unzips payload without parsing (gzip options)', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('gzip', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        const gzip = (options) => {

            expect(options).to.equal({ level: 5 });
            return Zlib.createGunzip();
        };

        const { payload } = await Subtext.parse(request, null, { parse: 'gunzip', output: 'data', decoders: { gzip }, compression: { gzip: { level: 5 } } });
        expect(payload.toString()).to.equal(body);
    });

    it('unzips payload (gzip options)', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('gzip', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'gzip',
            'content-type': 'application/json'
        };

        const gzip = (options) => {

            expect(options).to.equal({ level: 5 });
            return Zlib.createGunzip();
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data', decoders: { gzip }, compression: { gzip: { level: 5 } } });
        expect(payload).to.equal({ x: '1', y: '2', z: '3' });
    });

    it('parses a deflated payload', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('deflate', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'deflate',
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(payload).to.equal(JSON.parse(body));
    });

    it('deflates payload without parsing', async () => {

        const body = '{"x":"1","y":"2","z":"3"}';
        const compressed = await internals.compress('deflate', body);
        const request = Wreck.toReadableStream(compressed);
        request.headers = {
            'content-encoding': 'deflate',
            'content-type': 'application/json'
        };

        const { payload } = await Subtext.parse(request, null, { parse: 'gunzip', output: 'data' });
        expect(payload.toString()).to.equal(body);
    });

    it('parses a multipart payload', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'First\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Second\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Third\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Joe Blow\r\nalmost tricked you!\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Repeated name segment\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            '... contents of file1.txt ...\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaB03x'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(payload).to.equal({
            x: ['First', 'Second', 'Third'],
            field1: ['Joe Blow\r\nalmost tricked you!', 'Repeated name segment'],
            pics: '... contents of file1.txt ...\r'
        });
    });

    it('parses a multipart payload (ignores unknown mime type)', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'First\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Second\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Third\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Joe Blow\r\nalmost tricked you!\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Repeated name segment\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            'Content-Type: unknown/X\r\n' +
            '\r\n' +
            '... contents of file1.txt ...\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaB03x'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(payload).to.equal({
            x: ['First', 'Second', 'Third'],
            field1: ['Joe Blow\r\nalmost tricked you!', 'Repeated name segment'],
            pics: Buffer.from('... contents of file1.txt ...\r')
        });
    });

    it('parses a multipart payload (empty file)', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            '\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaB03x'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(payload.pics).to.equal({});
    });

    it('errors on disabled multipart', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            '\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaB03x'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data', multipart: false })).to.reject();
    });

    it('errors on an invalid multipart header (missing boundary)', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'First\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Second\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Third\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Joe Blow\r\nalmost tricked you!\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Repeated name segment\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            '... contents of file1.txt ...\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data' })).to.reject('Invalid content-type header: multipart missing boundary');
    });

    it('errors on an invalid multipart payload', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'First\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaB03x'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data' })).to.reject('Invalid multipart payload format');
    });

    it('parses multipart file without content-type', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            '\r\n' +
            '... contents of file1.txt ...\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary="AaB03x"'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data' });
        expect(payload.pics.toString()).to.equal('... contents of file1.txt ...\r');
    });

    it('parses multipart file with annotation', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            'Content-Type: image/jpeg\r\n' +
            '\r\n' +
            '... contents of file1.txt ...\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary="AaB03x"'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data', multipart: { output: 'annotated' } });
        expect(payload.pics).to.equal({
            payload: Buffer.from('... contents of file1.txt ...\r'),
            headers: {
                'content-disposition': 'form-data; name="pics"; filename="file1.txt"',
                'content-type': 'image/jpeg'
            },
            filename: 'file1.txt'
        });
    });

    it('errors on invalid uploads folder while processing multipart payload', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            '\r\n' +
            '... contents of file1.txt ...\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary="AaB03x"'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'file', uploads: '/no/such/folder/a/b/c' })).to.reject(/no.such.folder/);
    });

    it('cleans-up written files on error', { timeout: 5000 }, async (flags) => {

        const body =
            '--AaB03x\r\n' +
            `content-disposition: form-data; name="file1"; filename="file1.txt"\r\n` +
            '\r\n' +
            `... contents of file1.txt ...\r\r\n` +
            '--AaB03x\r\n' +
            `content-disposition: form-data; name="file2"; filename="file2.txt"\r\n` +
            '\r\n' +
            `... contents of file2.txt ...\r\r\n` +
            '--AaB03x\r\n' +
            `content-disposition: form-data; name="file3"; filename="file3.txt"\r\n` +
            '\r\n' +
            `... contents of file3.txt ...\r\r\n` +
            '--AaB03x--\r\n';

        const request = Stream.Readable.from([body.slice(0, -14), body.slice(-14)]);        // All 3 files start before the closing boundary trips the limit
        request.headers = {
            'content-type': 'multipart/form-data; boundary="AaB03x"'
        };

        const orig = Fs.createWriteStream;
        flags.onCleanup = () => Object.assign(Fs, { createWriteStream: orig });

        const files = [];
        const closed = [];
        Fs.createWriteStream = (file, ...args) => {

            files.push(file);
            const stream = orig(file, ...args);
            closed.push(new Promise((resolve) => stream.once('close', resolve)));

            if (files.length === 2) {
                // Fail one of the files once opened, for coverage, a real file can't fail before its open settles,
                // and destroying it earlier lets the pending open create the file after our unlink

                stream.once('open', () => stream.destroy(new Error('Oops!')));
            }

            return stream;
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'file', maxBytes: body.length - 1 })).to.reject('Invalid multipart payload format');

        expect(files.length).to.equal(3);

        // The cleanup runs after the rejection, a file being opened can only be removed once closed

        await Promise.all(closed);
        for (const file of files) {
            for (let i = 0; i < 300 && Fs.existsSync(file); ++i) {
                await Hoek.wait(10);
            }

            await expect(Fsp.readFile(file)).to.reject(/ENOENT/);
        }
    });

    it('parses multiple files as streams', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="files"; filename="file1.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            'one\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="files"; filename="file2.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            'two\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="files"; filename="file3.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            'three\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary="AaB03x"'
        };

        const { payload } = await Subtext.parse(request, null, { parse: true, output: 'stream' });
        expect(payload.files[0].hapi).to.equal({ filename: 'file1.txt', headers: { 'content-disposition': 'form-data; name="files"; filename="file1.txt"', 'content-type': 'text/plain' } });
        expect(payload.files[1].hapi).to.equal({ filename: 'file2.txt', headers: { 'content-disposition': 'form-data; name="files"; filename="file2.txt"', 'content-type': 'text/plain' } });
        expect(payload.files[2].hapi).to.equal({ filename: 'file3.txt', headers: { 'content-disposition': 'form-data; name="files"; filename="file3.txt"', 'content-type': 'text/plain' } });

        const payload2 = await Wreck.read(payload.files[1]);
        const payload1 = await Wreck.read(payload.files[0]);
        const payload3 = await Wreck.read(payload.files[2]);

        expect(payload1.toString()).to.equal('one');
        expect(payload2.toString()).to.equal('two');
        expect(payload3.toString()).to.equal('three');
    });

    it('parses a multipart file as file', async () => {

        const path = Path.join(__dirname, './file/image.jpg');
        const stats = Fs.statSync(path);

        const form = new FormData();
        form.append('my_file', Fs.createReadStream(path));
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'file' });
        expect(payload.my_file.bytes).to.equal(stats.size);

        const sourceContents = Fs.readFileSync(path);
        const receivedContents = Fs.readFileSync(payload.my_file.path);
        Fs.unlinkSync(payload.my_file.path);
        expect(sourceContents).to.equal(receivedContents);
    });

    it('parses a multipart file as file (multipart override)', async () => {

        const path = Path.join(__dirname, './file/image.jpg');
        const stats = Fs.statSync(path);

        const form = new FormData();
        form.append('my_file', Fs.createReadStream(path));
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'data', multipart: { output: 'file' } });
        expect(payload.my_file.bytes).to.equal(stats.size);

        const sourceContents = Fs.readFileSync(path);
        const receivedContents = Fs.readFileSync(payload.my_file.path);
        Fs.unlinkSync(payload.my_file.path);
        expect(sourceContents).to.equal(receivedContents);
    });

    it('parses multiple files as files', async () => {

        const path = Path.join(__dirname, './file/image.jpg');
        const stats = Fs.statSync(path);

        const form = new FormData();
        form.append('file1', Fs.createReadStream(path));
        form.append('file2', Fs.createReadStream(path));
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'file' });
        expect(payload.file1.bytes).to.equal(stats.size);
        expect(payload.file2.bytes).to.equal(stats.size);
        Fs.unlinkSync(payload.file1.path);
        Fs.unlinkSync(payload.file2.path);
    });

    it('parses multiple files of different sizes', async () => {

        const path = Path.join(__dirname, './file/smallimage.png');
        const path2 = Path.join(__dirname, './file/image.jpg');
        const stats = Fs.statSync(path);
        const stats2 = Fs.statSync(path2);

        const form = new FormData();
        form.append('file1', Fs.createReadStream(path));
        form.append('file2', Fs.createReadStream(path2));
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'file' });
        expect(payload.file1.bytes).to.equal(stats.size);
        expect(payload.file2.bytes).to.equal(stats2.size);
        Fs.unlinkSync(payload.file1.path);
        Fs.unlinkSync(payload.file2.path);
    });

    it('parses multiple files of different sizes', async () => {

        const path = Path.join(__dirname, './file/image.jpg');
        const path2 = Path.join(__dirname, './file/smallimage.png');
        const stats = Fs.statSync(path);
        const stats2 = Fs.statSync(path2);

        const form = new FormData();
        form.append('file1', Fs.createReadStream(path));
        form.append('file2', Fs.createReadStream(path2));
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'file' });
        expect(payload.file1.bytes).to.equal(stats.size);
        expect(payload.file2.bytes).to.equal(stats2.size);
        Fs.unlinkSync(payload.file1.path);
        Fs.unlinkSync(payload.file2.path);
    });


    it('parses multiple small files', async () => {

        const path = Path.join(__dirname, './file/smallimage.png');
        const stats = Fs.statSync(path);

        const form = new FormData();
        form.append('file1', Fs.createReadStream(path));
        form.append('file2', Fs.createReadStream(path));
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'file' });
        expect(payload.file1.bytes).to.equal(stats.size);
        expect(payload.file2.bytes).to.equal(stats.size);
        Fs.unlinkSync(payload.file1.path);
    });


    it('parses multiple larger files', async () => {

        const path = Path.join(__dirname, './file/image.jpg');
        const stats = Fs.statSync(path);

        const form = new FormData();
        form.append('file1', Fs.createReadStream(path));
        form.append('file2', Fs.createReadStream(path));
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'file' });
        expect(payload.file1.bytes).to.equal(stats.size);
        expect(payload.file2.bytes).to.equal(stats.size);
        Fs.unlinkSync(payload.file1.path);
        Fs.unlinkSync(payload.file2.path);
    });

    it('parses multiple files while waiting for last file to be written', { parallel: false }, async () => {

        const path = Path.join(__dirname, './file/image.jpg');
        const stats = Fs.statSync(path);

        const orig = Fs.createWriteStream;
        Fs.createWriteStream = function () {        // Make the first file write happen faster by bypassing the disk

            Fs.createWriteStream = orig;
            const stream = new Stream.Writable();
            stream._write = (chunk, encoding, callback) => callback();
            stream.once('finish', () => stream.emit('close'));
            return stream;
        };

        const form = new FormData();
        form.append('a', Fs.createReadStream(path));
        form.append('b', Fs.createReadStream(path));
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'file' });
        expect(payload.a.bytes).to.equal(stats.size);
        expect(payload.b.bytes).to.equal(stats.size);

        // The first file is never written due to createWriteStream() above
        Fs.unlinkSync(payload.b.path);
    });

    it('parses a multipart file as data', async () => {

        const path = Path.join(__dirname, '../package.json');

        const form = new FormData();
        form.append('my_file', Fs.createReadStream(path));
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'data' });
        expect(payload.my_file.name).to.equal('@hapi/subtext');
    });

    it('peeks at multipart in stream mode', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'First\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Second\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Third\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Joe Blow\r\nalmost tricked you!\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Repeated name segment\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            '... contents of file1.txt ...\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaB03x'
        };

        let raw = '';
        const tap = new Stream.Transform();
        tap._transform = function (chunk, encoding, callback) {

            raw = raw + chunk.toString();
            this.push(chunk, encoding);
            callback();
        };

        const { payload } = await Subtext.parse(request, tap, { parse: true, output: 'stream' });
        expect(payload.x).to.equal(['First', 'Second', 'Third']);
        expect(payload.field1).to.equal(['Joe Blow\r\nalmost tricked you!', 'Repeated name segment']);
        expect(payload.pics.hapi.filename).to.equal('file1.txt');
        expect(raw).to.equal(body);
    });

    it('parses a multipart file correctly on stream mode', async () => {

        const path = Path.join(__dirname, './file/image.jpg');
        const fileStream = Fs.createReadStream(path);
        const fileContents = Fs.readFileSync(path);

        const form = new FormData();
        form.append('my_file', fileStream);
        form.headers = form.getHeaders();

        const { payload } = await Subtext.parse(form, null, { parse: true, output: 'stream' });

        expect(payload.my_file.hapi).to.equal({
            filename: 'image.jpg',
            headers: {
                'content-disposition': 'form-data; name="my_file"; filename="image.jpg"',
                'content-type': 'image/jpeg'
            }
        });

        const buffer = await Wreck.read(payload.my_file);
        expect(fileContents.length).to.equal(buffer.length);
        expect(fileContents.toString('binary') === buffer.toString('binary')).to.equal(true);
    });

    it('cleans file when stream is aborted', async () => {

        const path = Path.join(__dirname, 'file');
        const count = Fs.readdirSync(path).length;

        const server = Http.createServer();
        await new Promise((resolve) => server.listen(0, resolve));
        const receive = new Promise((resolve) => server.once('request', (req, res) => resolve(req)));

        const options = {
            hostname: 'localhost',
            port: server.address().port,
            path: '/',
            method: 'POST',
            headers: { 'content-length': 1000000 }
        };

        const req = Http.request(options, (res) => { });
        const random = Buffer.alloc(100000);
        req.write(random);
        req.write(random);

        await Hoek.wait(500);
        req.destroy();

        let error;
        req.once('error', (err) => (error = err));

        const incoming = await receive;
        await expect(Subtext.parse(incoming, null, { parse: false, output: 'file', uploads: path })).to.reject(/Client connection aborted/);

        if (error) {
            // For some reason the stream can error _after_ being destroyed...

            expect(error).to.contain({ code: 'ECONNRESET' }).and.be.an.error();
        }

        expect(Fs.readdirSync(path).length).to.equal(count);
    });

    it('will timeout correctly for a multipart payload with output as stream', async () => {

        // The closing boundary is never sent, so only the timeout can end the parse

        const request = internals.multipartRequest();
        request.write(internals.filePart('doc'));

        const err = await expect(Subtext.parse(request, null, { parse: true, output: 'stream', timeout: 1 })).to.reject('Request Time-out');
        expect(err.output.statusCode).to.equal(408);
    });

    it('will timeout correctly for a multipart payload with output file', async (flags) => {

        const uploads = await internals.uploads(flags);
        const request = internals.multipartRequest();
        request.write(internals.filePart('doc'));

        const err = await expect(Subtext.parse(request, null, { parse: true, output: 'file', timeout: 1, uploads })).to.reject('Request Time-out');
        expect(err.output.statusCode).to.equal(408);
    });

    it('cleans-up written files when a multipart payload times out', { timeout: 5000 }, async (flags) => {

        const uploads = await internals.uploads(flags);
        const request = internals.multipartRequest();
        const parse = Subtext.parse(request, null, { parse: true, output: 'data', timeout: 50, multipart: { output: 'file' }, uploads });

        // The 1st part is still being written when the timeout fires, the 2nd one and the closing boundary arrive after it

        request.write(internals.filePart('doc'));
        const err = await expect(parse).to.reject('Request Time-out');
        expect(err.output.statusCode).to.equal(408);

        request.end(internals.filePart('doc2') + '--AaBb--\r\n');
        await Hoek.wait(100);                                   // Let the late parts arrive

        expect(await internals.emptied(uploads)).to.equal([]);
    });

    it('cleans-up written files when a multipart payload times out and the request never ends', { timeout: 5000 }, async (flags) => {

        const uploads = await internals.uploads(flags);
        const request = internals.multipartRequest();

        // The 2nd part's boundary completes the 1st file, the 2nd one is still being written when the body stalls for good

        request.write(internals.filePart('doc') + internals.filePart('doc2'));
        const err = await expect(Subtext.parse(request, null, { parse: true, output: 'data', timeout: 50, multipart: { output: 'file' }, uploads })).to.reject('Request Time-out');
        expect(err.output.statusCode).to.equal(408);


        expect(await internals.emptied(uploads)).to.equal([]);
    });

    it('cleans-up written files when the client disconnects before a multipart payload times out', { timeout: 5000 }, async (flags) => {

        const uploads = await internals.uploads(flags);

        const server = Http.createServer();
        await new Promise((resolve) => server.listen(0, resolve));
        const cleanupUploads = flags.onCleanup;
        flags.onCleanup = () => {

            server.close();
            return cleanupUploads();
        };

        const receive = new Promise((resolve) => server.once('request', (req, res) => resolve(req)));

        const req = Http.request({
            port: server.address().port,
            method: 'POST',
            headers: { 'content-type': 'multipart/form-data; boundary=AaBb' }
        });

        req.on('error', Hoek.ignore);

        // The 2nd part's boundary completes the 1st file, the 2nd one is still being written when the client goes away

        req.write(internals.filePart('doc') + internals.filePart('doc2'));

        const incoming = await receive;
        const parse = Subtext.parse(incoming, null, { parse: true, output: 'data', timeout: 100, multipart: { output: 'file' }, uploads });

        await Hoek.wait(20);
        req.destroy();

        await expect(parse).to.reject('Invalid multipart payload format');
        await Hoek.wait(200);                                   // Past the timeout

        expect(await internals.emptied(uploads)).to.equal([]);
    });

    it('does not crash when a multipart payload times out after a file failed to be written', async () => {

        const request = internals.multipartRequest();
        request.write(internals.filePart('doc'));

        const err = await expect(Subtext.parse(request, null, { parse: true, output: 'file', timeout: 50, uploads: '/no/such/folder/a/b/c' })).to.reject('Request Time-out');
        expect(err.output.statusCode).to.equal(408);
        await Hoek.wait(50);
    });

    it('cleans-up written files when a multipart payload goes over maxBytes with a file being written', { timeout: 5000 }, async (flags) => {

        const uploads = await internals.uploads(flags);
        const request = internals.multipartRequest();
        const parse = Subtext.parse(request, null, { parse: true, output: 'data', maxBytes: 1000, multipart: { output: 'file' }, uploads });

        // The first 2 files are complete, the 3rd one is still being written when the limit is reached

        request.write(internals.filePart('doc') + internals.filePart('doc2'));
        await Hoek.wait(20);
        request.write(internals.filePart('doc3', 600));

        await expect(parse).to.reject('Invalid multipart payload format');

        expect(await internals.emptied(uploads)).to.equal([]);
    });

    it('cleans-up written files when a multipart payload goes over maxParts', { timeout: 5000 }, async (flags) => {

        const uploads = await internals.uploads(flags);
        const request = internals.multipartRequest();
        const parse = Subtext.parse(request, null, { parse: true, output: 'data', maxParts: 2, multipart: { output: 'file' }, uploads });

        // The closing boundary trips the limit while the 3rd file is still being written

        request.write(internals.filePart('doc') + internals.filePart('doc2'));
        await Hoek.wait(20);
        request.end(internals.filePart('doc3') + '--AaBb--\r\n');

        await expect(parse).to.reject('Invalid multipart payload format');

        expect(await internals.emptied(uploads)).to.equal([]);
    });

    it('cleans-up written files when a multipart payload times out and the body ends without its closing boundary', { timeout: 5000 }, async (flags) => {

        const uploads = await internals.uploads(flags);
        const request = internals.multipartRequest();
        const parse = Subtext.parse(request, null, { parse: true, output: 'data', timeout: 50, multipart: { output: 'file' }, uploads });

        // The parser fails on the truncated body once the timeout already aborted the file being written

        request.write(internals.filePart('doc'));
        await expect(parse).to.reject('Request Time-out');

        request.end();
        await Hoek.wait(50);                                    // Let the parser fail on the truncated body

        expect(await internals.emptied(uploads)).to.equal([]);
    });

    it('cleans-up written files when another file fails to be written', { timeout: 5000 }, async (flags) => {

        const uploads = await internals.uploads(flags);
        const uniqueFilename = File.uniqueFilename;
        let count = 0;
        File.uniqueFilename = (path) => (++count === 2 ? Path.join(uploads, 'missing', 'file') : uniqueFilename(path));
        const cleanupUploads = flags.onCleanup;
        flags.onCleanup = () => {

            File.uniqueFilename = uniqueFilename;
            return cleanupUploads();
        };

        const request = internals.multipartRequest();
        request.end(internals.filePart('doc') + internals.filePart('doc2') + '--AaBb--\r\n');

        const err = await expect(Subtext.parse(request, null, { parse: true, output: 'data', multipart: { output: 'file' }, uploads })).to.reject();
        expect(err.code).to.equal('ENOENT');

        expect(await internals.emptied(uploads)).to.equal([]);
    });

    it('errors if the payload size exceeds the byte limit', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'First\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Second\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Third\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Joe Blow\r\nalmost tricked you!\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Repeated name segment\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            '... contents of file1.txt ...\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaB03x'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'stream', maxBytes: 10 })).to.reject();
    });

    it('handles __proto__ in multipart param', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"; __proto__="y"\r\n' +
            '\r\n' +
            'First\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Second\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="x"\r\n' +
            '\r\n' +
            'Third\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Joe Blow\r\nalmost tricked you!\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="field1"\r\n' +
            '\r\n' +
            'Repeated name segment\r\n' +
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="pics"; filename="file1.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            '... contents of file1.txt ...\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaB03x'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data' })).to.reject('Invalid multipart payload format');
    });

    it('handles __proto__ in multipart name', async () => {

        const body =
            '--AaB03x\r\n' +
            'content-disposition: form-data; name="__proto__"; filename="test"\r\n' +
            'Content-Type: application/json\r\n' +
            '\r\n' +
            '{"a":1}\r\r\n' +
            '--AaB03x--\r\n';

        const request = Wreck.toReadableStream(body);
        request.headers = {
            'content-type': 'multipart/form-data; boundary=AaB03x'
        };

        await expect(Subtext.parse(request, null, { parse: true, output: 'data' })).to.reject('Invalid multipart payload format');
    });

    it('handles hasOwnProperty in multipart name', async () => {

        const body =
            '--X\r\n' +
            'Content-Disposition: form-data; name="hasOwnProperty"\r\n' +
            '\r\n' +
            'v\r\n' +
            '--X\r\n' +
            'Content-Disposition: form-data; name="f"; filename="a.txt"\r\n' +
            'Content-Type: text/plain\r\n' +
            '\r\n' +
            'hello\r\n' +
            '--X--\r\n';

        for (const output of ['data', 'stream', 'annotated', 'file']) {
            const request = Wreck.toReadableStream(body);
            request.headers = {
                'content-type': 'multipart/form-data; boundary=X'
            };

            const { payload } = await Subtext.parse(request, null, { parse: true, output: 'data', multipart: { output } });
            expect(payload.hasOwnProperty).to.equal('v');
            expect(payload.f).to.exist();

            if (output === 'file') {
                await Fs.promises.unlink(payload.f.path);
            }
        }
    });
});


// The cleanup runs after the rejection, give slow file systems (Windows CI) up to 3s to remove the files

internals.emptied = async function (path) {

    let files = await Fsp.readdir(path);
    for (let i = 0; i < 300 && files.length; ++i) {
        await Hoek.wait(10);
        files = await Fsp.readdir(path);
    }

    return files;
};


internals.uploads = async function (flags) {

    const uploads = await Fsp.mkdtemp(Path.join(Os.tmpdir(), 'subtext-'));
    flags.onCleanup = () => Fsp.rm(uploads, { recursive: true });
    return uploads;
};


internals.multipartRequest = function () {

    const request = new Stream.PassThrough();
    request.headers = {
        'content-type': 'multipart/form-data; boundary=AaBb'
    };

    return request;
};


internals.filePart = function (name, size = 300) {

    return `--AaBb\r\nContent-Disposition: form-data; name="${name}"; filename="${name}.txt"\r\nContent-Type: text/plain\r\n\r\n${'A'.repeat(size)}\r\n`;
};


internals.piped = function (request) {

    // Record each stream that receives the request data: the content decoder, or the tap if there is no decoder

    const piped = [];
    const pipe = request.pipe;
    request.pipe = function (destination, ...args) {

        piped.push(destination);
        return pipe.call(this, destination, ...args);
    };

    return piped;
};


internals.drain = function (request) {

    // Read the remaining request data after the parse fails, as hapi does

    request.on('error', Hoek.ignore);
    request.on('readable', () => {

        while (request.read()) { }
    });
};


internals.closed = function (stream) {

    // An error without a listener throws before the 'close' event. Thus, the test fails and does not resolve.

    return new Promise((resolve) => stream.once('close', resolve));
};


internals.compress = function (encoder, value) {

    return new Promise((resolve) => Zlib[encoder](value, (ignoreErr, compressed) => resolve(compressed)));
};
