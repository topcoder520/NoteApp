/**
 * Verify 16 KB page compatibility of an Android APK.
 *
 * Checks:
 *  - Every bundled .so has PT_LOAD segments aligned to at least 16 KB.
 *  - The APK passes zipalign's 16 KB page-size alignment check.
 *
 * Usage:
 *   node scripts/android/verify-apk-16kb.mjs [--apk=path] [--skip-zipalign]
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { unzipSync } from 'fflate';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SIXTEEN_KB = 16 * 1024;

function readArg(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function fail(message) {
  console.error(`APK 16 KB verification failed: ${message}`);
  process.exit(1);
}

function readElfLoadAlignments(data, name) {
  if (data.length < 52) throw new Error(`${name}: file too small for ELF header`);
  if (data[0] !== 0x7f || data[1] !== 0x45 || data[2] !== 0x4c || data[3] !== 0x46) {
    throw new Error(`${name}: not an ELF file`);
  }
  const elfClass = data[4];
  const encoding = data[5];
  if (encoding !== 1) throw new Error(`${name}: only little-endian ELF is supported`);

  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let programHeaderOffset;
  let programHeaderSize;
  let programHeaderCount;
  let alignmentOffset;

  if (elfClass === 2) {
    programHeaderOffset = Number(view.getBigUint64(0x20, true));
    programHeaderSize = view.getUint16(0x36, true);
    programHeaderCount = view.getUint16(0x38, true);
    alignmentOffset = 48;
  } else if (elfClass === 1) {
    programHeaderOffset = view.getUint32(0x1c, true);
    programHeaderSize = view.getUint16(0x2a, true);
    programHeaderCount = view.getUint16(0x2c, true);
    alignmentOffset = 28;
  } else {
    throw new Error(`${name}: unsupported ELF class ${elfClass}`);
  }

  const alignments = [];
  for (let index = 0; index < programHeaderCount; index += 1) {
    const offset = programHeaderOffset + index * programHeaderSize;
    if (offset + programHeaderSize > data.length) {
      throw new Error(`${name}: program header outside file`);
    }
    if (view.getUint32(offset, true) !== 1) continue;
    const alignment = elfClass === 2
      ? Number(view.getBigUint64(offset + alignmentOffset, true))
      : view.getUint32(offset + alignmentOffset, true);
    alignments.push(alignment);
  }
  if (alignments.length === 0) throw new Error(`${name}: no PT_LOAD segments`);
  return alignments;
}

function findZipalign() {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT;
  if (!sdk) return null;
  const buildTools = path.join(sdk, 'build-tools');
  if (!fs.existsSync(buildTools)) return null;
  const executable = process.platform === 'win32' ? 'zipalign.exe' : 'zipalign';
  const versions = fs.readdirSync(buildTools).sort((a, b) => (
    b.localeCompare(a, undefined, { numeric: true })
  ));
  for (const version of versions) {
    const candidate = path.join(buildTools, version, executable);
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function verifyNativeLibraries(apk) {
  const entries = unzipSync(new Uint8Array(fs.readFileSync(apk)));
  const libraries = Object.keys(entries)
    .filter((name) => name.startsWith('lib/') && name.endsWith('.so'))
    .sort();
  if (libraries.length === 0) {
    console.log('No bundled .so files found; no ELF page-size check needed.');
    return;
  }

  let failed = 0;
  for (const name of libraries) {
    const alignments = readElfLoadAlignments(entries[name], name);
    const minimum = Math.min(...alignments);
    const ok = minimum >= SIXTEEN_KB;
    console.log(`${ok ? 'OK' : 'FAIL'} ${name} PT_LOAD min align ${minimum}`);
    if (!ok) failed += 1;
  }
  if (failed > 0) fail(`${failed} native library(ies) not 16 KB aligned`);
  console.log(`OK ${libraries.length} native libraries are 16 KB aligned.`);
}

function verifyZipAlignment(apk) {
  if (process.argv.includes('--skip-zipalign')) {
    console.warn('Skipping zipalign 16 KB APK alignment check.');
    return;
  }
  const zipalign = findZipalign();
  if (!zipalign) {
    fail('zipalign not found. Set ANDROID_HOME/ANDROID_SDK_ROOT or pass --skip-zipalign.');
  }
  const result = spawnSync(zipalign, ['-c', '-P', '16', '-v', '4', apk], {
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    if (result.stdout) console.error(result.stdout.split('\n').slice(-20).join('\n'));
    if (result.stderr) console.error(result.stderr);
    fail('zipalign -P 16 check failed');
  }
  console.log('OK zipalign -P 16 APK alignment check passed.');
}

const apkPath = path.resolve(
  readArg('apk')
    || process.argv.slice(2).find((arg) => !arg.startsWith('--'))
    || path.join(root, 'platforms/android/app/build/outputs/apk/debug/app-debug.apk'),
);
if (!fs.existsSync(apkPath)) fail(`APK not found: ${apkPath}`);

console.log(`Checking ${apkPath}`);
verifyNativeLibraries(apkPath);
verifyZipAlignment(apkPath);
console.log('16 KB APK verification finished.');
