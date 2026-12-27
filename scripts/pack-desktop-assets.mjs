import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function derivePakAesKey() {
  const p1 = Buffer.from([0x54, 0x44, 0x4f, 0x43, 0x55, 0x54, 0x5f, 0x32]);
  const p2 = Buffer.from([0x30, 0x32, 0x36, 0x5f, 0x41, 0x45, 0x53, 0x5f]);
  const p3 = Buffer.from([0x47, 0x43, 0x4d, 0x5f, 0x50, 0x41, 0x4b, 0x5f]);
  const p4 = Buffer.from([0x56, 0x32, 0x5f, 0x4b, 0x45, 0x59, 0x21, 0x23]);
  return crypto.createHash('sha256').update(Buffer.concat([p1, p3, p2, p4])).digest();
}

const distDir = path.resolve(process.argv[2] || 'dist');
const outPak = path.resolve(process.argv[3] || 'app.pak');

if (!fs.existsSync(distDir)) {
  throw new Error(`dist directory not found: ${distDir}`);
}

const files = [];
function walk(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walk(abs);
    } else if (ent.isFile()) {
      const rel = `/${path.relative(distDir, abs).replace(/\\/g, '/')}`;
      files.push({ rel, data: fs.readFileSync(abs) });
    }
  }
}
walk(distDir);

const chunks = [];
const countBuf = Buffer.allocUnsafe(4);
countBuf.writeUInt32LE(files.length, 0);
chunks.push(countBuf);

for (const f of files) {
  const nameBuf = Buffer.from(f.rel, 'utf8');
  const lenBuf = Buffer.allocUnsafe(6);
  lenBuf.writeUInt16LE(nameBuf.length, 0);
  lenBuf.writeUInt32LE(f.data.length, 2);
  chunks.push(lenBuf, nameBuf, f.data);
}

const rawPayload = Buffer.concat(chunks);
const compressed = zlib.deflateSync(rawPayload, { level: 6 });

const key = derivePakAesKey();
const iv = crypto.randomBytes(12);
const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
const encrypted = Buffer.concat([cipher.update(compressed), cipher.final()]);
const authTag = cipher.getAuthTag();

const header = Buffer.from('TDPK2\0\0\0', 'ascii');
fs.mkdirSync(path.dirname(outPak), { recursive: true });
fs.writeFileSync(outPak, Buffer.concat([header, iv, authTag, encrypted]));
console.log(
  `Packed ${files.length} dist assets (AES-256-GCM) -> ${outPak} (${(encrypted.length / (1024 * 1024)).toFixed(2)} MB)`
);
