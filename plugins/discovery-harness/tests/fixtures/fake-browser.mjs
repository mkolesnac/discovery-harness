#!/usr/bin/env node
/**
 * A stand-in for Chrome in the tests: it starts as a browser does, prints its debugging
 * address, and answers the debugging protocol over a WebSocket (written here with
 * node:http alone) the way a browser would for the commands `changes shoot` sends. Each
 * command it gets, and the arguments it was started with, go to FAKE_BROWSER_LOG as
 * one JSON line each. FAKE_BROWSER_MISSING names a selector no page has.
 */
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';

const log = (v) => process.env.FAKE_BROWSER_LOG && appendFileSync(process.env.FAKE_BROWSER_LOG, `${JSON.stringify(v)}\n`);
const profile = process.argv.find((a) => a.startsWith('--user-data-dir='))?.slice('--user-data-dir='.length);
log({ args: process.argv.slice(2), profileEmpty: !!profile && existsSync(profile) && readdirSync(profile).length === 0 });

// A 1×1 PNG.
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

function frame(text) {
  const data = Buffer.from(text);
  const head = data.length < 126 ? Buffer.from([0x81, data.length]) : data.length < 65536 ? Buffer.from([0x81, 126, data.length >> 8, data.length & 255]) : Buffer.concat([Buffer.from([0x81, 127]), (() => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(data.length)); return b; })()]);
  return Buffer.concat([head, data]);
}

const server = createServer((req, res) => res.end());
server.on('upgrade', (req, socket) => {
  const accept = createHash('sha1').update(`${req.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
  let buf = Buffer.alloc(0);
  const send = (v) => socket.write(frame(JSON.stringify(v)));
  socket.on('data', (chunk) => {
    buf = Buffer.concat([buf, chunk]);
    for (;;) {
      if (buf.length < 2) return;
      const op = buf[0] & 15;
      let len = buf[1] & 127;
      let off = 2;
      if (len === 126) [len, off] = [buf.readUInt16BE(2), 4];
      else if (len === 127) [len, off] = [Number(buf.readBigUInt64BE(2)), 10];
      const masked = buf[1] & 128;
      const need = off + (masked ? 4 : 0) + len;
      if (buf.length < need) return;
      const mask = masked ? buf.subarray(off, off + 4) : null;
      const data = Buffer.from(buf.subarray(off + (masked ? 4 : 0), need));
      if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i % 4];
      buf = buf.subarray(need);
      if (op === 8) {
        socket.end();
        return;
      }
      if (op !== 1) continue;
      const msg = JSON.parse(data.toString('utf8'));
      log({ method: msg.method, params: msg.params, sessionId: msg.sessionId ?? null });
      const reply = (result) => send({ id: msg.id, result, ...(msg.sessionId ? { sessionId: msg.sessionId } : {}) });
      switch (msg.method) {
        case 'Target.createTarget':
          reply({ targetId: 'target-1' });
          break;
        case 'Target.attachToTarget':
          reply({ sessionId: 'session-1' });
          break;
        case 'Page.navigate':
          reply({ frameId: 'frame-1', loaderId: 'l' });
          setTimeout(() => send({ method: 'Page.loadEventFired', params: { timestamp: 1 }, sessionId: msg.sessionId }), 10);
          break;
        case 'Runtime.evaluate': {
          if (msg.params.expression.includes('discovery-harness page checks')) {
            reply({ result: { type: 'object', value: { language: 'en', title: 'Invoice', h1: 1, images: 0, imagesWithoutAlt: 0, fields: 0, fieldsWithoutLabel: 0, linksWithoutText: 0, textCharacters: 120 } } });
            break;
          }
          const missing = process.env.FAKE_BROWSER_MISSING;
          reply({ result: { type: 'boolean', value: !(missing && msg.params.expression.includes(JSON.stringify(missing))) } });
          break;
        }
        case 'Page.captureScreenshot':
          reply({ data: PNG });
          break;
        case 'Browser.close':
          reply({});
          setTimeout(() => process.exit(0), 10);
          break;
        default:
          reply({});
      }
    }
  });
});

server.listen(0, '127.0.0.1', () => {
  process.stderr.write(`\nDevTools listening on ws://127.0.0.1:${server.address().port}/devtools/browser/fake\n`);
});
