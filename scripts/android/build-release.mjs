/**
 * Release signing wrapper. Secrets come only from environment variables and
 * are written to a short-lived build config in the OS temp directory so they
 * are never stored in the repository.
 *
 * Usage:
 *   node scripts/android/build-release.mjs --type=apk
 *   node scripts/android/build-release.mjs --type=aab
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

function readArg(name) {
  const prefix = `--${name}=`;
  const inline = process.argv.slice(2).find((arg) => arg.startsWith(prefix));
  if (inline) return inline.slice(prefix.length);
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function fail(message) {
  console.error(`Release build failed: ${message}`);
  process.exit(1);
}

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) fail(`missing environment variable ${name}`);
  return value;
}

function nodeScript(relativePath, args) {
  const scriptPath = path.join(root, relativePath);
  if (!fs.existsSync(scriptPath)) {
    throw new Error(`missing local CLI: ${relativePath}. Run npm install first.`);
  }
  console.log(`> node ${relativePath} ${args.join(' ')}`);
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: root,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    const error = new Error(`command failed with exit code ${result.status ?? 1}`);
    error.exitCode = result.status ?? 1;
    throw error;
  }
}

const type = String(readArg('type') || 'apk').toLowerCase();
if (type !== 'apk' && type !== 'aab') {
  fail('--type must be apk or aab');
}

const keystore = path.resolve(requiredEnv('NOTEAPP_KEYSTORE_PATH'));
if (!fs.existsSync(keystore) || !fs.statSync(keystore).isFile()) {
  fail(`keystore file does not exist: ${keystore}`);
}
const storePassword = requiredEnv('NOTEAPP_KEYSTORE_PASSWORD');
const alias = requiredEnv('NOTEAPP_KEY_ALIAS');
const keyPassword = requiredEnv('NOTEAPP_KEY_PASSWORD');
const keystoreType = process.env.NOTEAPP_KEYSTORE_TYPE || '';

const buildConfig = {
  android: {
    release: {
      packageType: type === 'aab' ? 'bundle' : 'apk',
      keystore,
      storePassword,
      alias,
      password: keyPassword,
      keystoreType,
    },
  },
};

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'noteapp-release-'));
const configPath = path.join(tempDir, `build-${type}.json`);
fs.writeFileSync(configPath, JSON.stringify(buildConfig, null, 2), { mode: 0o600 });

try {
  nodeScript('node_modules/vite/bin/vite.js', ['build']);
  nodeScript('node_modules/cordova/bin/cordova', ['clean', 'android']);
  nodeScript('node_modules/cordova/bin/cordova', ['prepare', 'android']);
  nodeScript('node_modules/cordova/bin/cordova', [
    'build',
    'android',
    '--release',
    `--buildConfig=${configPath}`,
  ]);

  const output = type === 'aab'
    ? path.join(root, 'platforms/android/app/build/outputs/bundle/release/app-release.aab')
    : path.join(root, 'platforms/android/app/build/outputs/apk/release/app-release.apk');
  if (fs.existsSync(output)) {
    console.log(`Release ${type.toUpperCase()} created: ${output}`);
  }
} catch (error) {
  console.error(`Release build failed: ${error?.message || error}`);
  process.exitCode = error?.exitCode || 1;
} finally {
  try {
    fs.rmSync(tempDir, { recursive: true, force: true });
  } catch {
    // The temporary signing config is mode 600 and contains no key material.
  }
  // Cordova materializes signing credentials into the platform directory for
  // Gradle. Remove it so passwords are not left on disk and later debug
  // builds do not fail on a deleted temporary keystore.
  try {
    fs.rmSync(path.join(root, 'platforms/android/release-signing.properties'), { force: true });
  } catch {
    // Best-effort cleanup; the file lives in a generated, ignored directory.
  }
}
