import assert from 'node:assert/strict';
import { test } from 'node:test';
import { analysisPath, maxPhotoBytes } from '../shared/packaged-food.ts';
import { boundedBody } from '../worker/bounded-body.ts';
import { inspectUploadImage } from '../worker/image-validation.ts';
import { maxUploadBytes, readImages } from '../worker/image-upload.ts';
import { handleRequest } from '../worker/index.ts';
import { extendedWebpBytes, jpegBytes, losslessWebpBytes, pngBytes, pngPixelsOnly, progressiveJpegBytes, webpBytes } from './image-fixtures.mjs';

const origin = 'http://127.0.0.1:8787';
const supported = [
  ['image/jpeg', jpegBytes], ['image/jpeg', progressiveJpegBytes], ['image/png', pngBytes],
  ['image/webp', webpBytes], ['image/webp', losslessWebpBytes],
];
function formRequest(files) {
  const body = new FormData();
  for (const [type, bytes] of files) body.append('images', new Blob([bytes], { type }), 'synthetic');
  return new Request(origin + analysisPath, { method: 'POST', body });
}
const boundary = 'synthetic-boundary';
function streamRequest(stream, headers, signal) {
  return new Request(origin + analysisPath, {
    method: 'POST', body: stream, duplex: 'half', signal,
    headers: { 'Content-Type': 'multipart/form-data; boundary=' + boundary, ...headers },
  });
}
function multipart(bytes, closing = true) {
  const start = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="images"; filename="synthetic.jpg"\r\nContent-Type: image/jpeg\r\n\r\n`);
  return Buffer.concat([start, bytes, Buffer.from(closing ? `\r\n--${boundary}--\r\n` : '\r\n')]);
}

test('valid JPEGs, PNG and both WebP encodings retain their pixel data, MIME and five-photo limit', async () => {
  const images = await readImages(formRequest(supported));
  assert.deepEqual(images.map(({ mimeType }) => mimeType), supported.map(([mimeType]) => mimeType));
  for (const [index, { bytes }] of images.entries()) assert.deepEqual(Buffer.from(bytes), index === 2 ? pngPixelsOnly : supported[index][1]);
  await assert.rejects(readImages(formRequest([...supported, supported[0]])), { status: 400 });
});

test('recognized signatures do not pass on their own, and truncated, appended, and damaged images fail', async () => {
  for (const [type, bytes] of supported) {
    const damaged = Buffer.from(bytes);
    if (type === 'image/png') damaged[damaged.length - 1] ^= 1; // Bad IEND CRC.
    if (type === 'image/jpeg') damaged.writeUInt16BE(0xffff, 4); // Segment runs past EOF.
    if (type === 'image/webp') damaged.writeUInt32LE(0xffffffff, 16); // Chunk runs past RIFF bounds.
    for (const candidate of [bytes.subarray(0, 16), bytes.subarray(0, -1), Buffer.concat([bytes, Buffer.of(65)]), damaged]) {
      assert.equal(inspectUploadImage(candidate, type, () => {}).status, 'invalid', type);
    }
  }
  const badScan = Buffer.from(jpegBytes);
  const scan = badScan.indexOf(Buffer.of(255, 218));
  badScan[scan+6] = 0x44; // Undefined DC and AC table selectors.
  assert.equal(inspectUploadImage(badScan, 'image/jpeg', () => {}).status, 'invalid');
  await assert.rejects(readImages(formRequest([['image/webp', jpegBytes]])), { status: 415 });
  await assert.rejects(readImages(formRequest([['image/gif', Buffer.from('GIF89a')]])), { status: 415 });
});

test('extended WebP must have a matching canvas and frame and contain a single still image', () => {
  assert.equal(inspectUploadImage(extendedWebpBytes, 'image/webp', () => {}).status, 'ok');
  const mismatched = Buffer.from(extendedWebpBytes);
  mismatched[24] += 1; // Width field of VP8X, leaving the actual VP8 frame unchanged.
  assert.equal(inspectUploadImage(mismatched, 'image/webp', () => {}).status, 'invalid');
  const animated = Buffer.from(extendedWebpBytes);
  animated[20] |= 2; // VP8X animation flag.
  assert.equal(inspectUploadImage(animated, 'image/webp', () => {}).status, 'invalid');
});

test('dimension, individual pixel and aggregate pixel ceilings are independent', async () => {
  const excessivePng = Buffer.from(pngBytes);
  excessivePng.writeUInt32BE(4097, 16);
  assert.equal(inspectUploadImage(excessivePng, 'image/png', () => {}).status, 'dimensions');
  const resizeHeader = (pixels) => {
    const jpeg = Buffer.from(jpegBytes);
    const frame = jpeg.indexOf(Buffer.of(255, 192));
    jpeg.writeUInt16BE(pixels, frame + 5);
    jpeg.writeUInt16BE(pixels, frame + 7);
    return jpeg;
  };
  const photo = (side) => ['image/jpeg', resizeHeader(side)];
  await assert.rejects(readImages(formRequest([photo(3000)])), { status: 413 });
  await assert.rejects(readImages(formRequest(Array.from({ length: 5 }, () => photo(2600)))), { status: 413 });
  assert.equal((await readImages(formRequest(Array.from({ length: 5 }, () => photo(2400))))).length, 5);
});

test('declared and streamed total bytes, then individual photo bytes, are bounded', async () => {
  await assert.rejects(readImages(streamRequest(new ReadableStream(), { 'Content-Length': String(maxUploadBytes + 1) })), { status: 413 });
  const oversized = new ReadableStream({ start(controller) {
    controller.enqueue(new Uint8Array(maxUploadBytes));
    controller.enqueue(Uint8Array.of(1));
    controller.close();
  } });
  await assert.rejects(readImages(streamRequest(oversized, { 'Content-Length': '1' })), { status: 413 });
  await assert.rejects(readImages(formRequest([['image/jpeg', Buffer.alloc(maxPhotoBytes + 1)]])), { status: 413 });
});

test('interrupted stream, incomplete multipart ending, and read deadline never reach Gemini', async () => {
  const send = async () => assert.fail('invalid input must not dispatch');
  const broken = new ReadableStream({
    start(controller) { controller.enqueue(multipart(jpegBytes, false)); },
    pull(controller) { controller.error(new Error('private transport detail')); },
  });
  const result = await handleRequest(streamRequest(broken), { GEMINI_API_KEY: 'synthetic' }, send);
  assert.equal(result.status, 400);
  assert.doesNotMatch(await result.text(), /private transport detail/);

  const incomplete = new ReadableStream({ start(controller) {
    controller.enqueue(multipart(jpegBytes, false));
    controller.close();
  } });
  assert.equal((await handleRequest(streamRequest(incomplete), { GEMINI_API_KEY: 'synthetic' }, send)).status, 400);

  const deadline = new AbortController();
  let cancelled = false;
  const stalled = new ReadableStream({ cancel() { cancelled = true; } });
  const pending = readImages(streamRequest(stalled), deadline.signal);
  deadline.abort();
  await assert.rejects(pending, { status: 408 });
  assert.equal(cancelled, true);
});

test('request abort immediately terminates a stalled read without awaiting producer cancellation', async () => {
  const client = new AbortController();
  let cancelled = false;
  const stalled = new ReadableStream({ cancel() { cancelled = true; return new Promise(() => {}); } });
  const wait = new Response(boundedBody(stalled, 1024, client.signal)).text();
  client.abort();
  await assert.rejects(wait, { name: 'AbortError' });
  assert.equal(cancelled, true);

  const body = new ReadableStream();
  const send = async () => assert.fail('aborted input must not dispatch');
  const controller = new AbortController();
  const result = handleRequest(streamRequest(body, undefined, controller.signal), { GEMINI_API_KEY: 'synthetic' }, send);
  controller.abort();
  assert.equal((await result).status, 499);
});
