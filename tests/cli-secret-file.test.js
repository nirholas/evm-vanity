import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CLI = fileURLToPath(new URL('../cli/evm-vanity.js', import.meta.url));

function grindTo(file) {
	return spawnSync(process.execPath, [CLI, 'grind', '--prefix', 'a', '--cores', '1', '--out', file, '--json'], {
		encoding: 'utf8',
		timeout: 60_000,
	});
}

test('grind --out writes the plaintext private key readable by the owner only', { skip: process.platform === 'win32' }, () => {
	const dir = mkdtempSync(join(tmpdir(), 'evm-vanity-'));
	try {
		const file = join(dir, 'wallet.json');
		const run = grindTo(file);
		assert.equal(run.status, 0, run.stderr);
		const saved = JSON.parse(readFileSync(file, 'utf8'));
		assert.match(saved.privateKey, /^0x[0-9a-f]{64}$/);
		assert.equal(statSync(file).mode & 0o077, 0, 'group and other have no access to the key file');
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test('grind --out tightens a pre-existing world-readable file before writing the key', { skip: process.platform === 'win32' }, () => {
	const dir = mkdtempSync(join(tmpdir(), 'evm-vanity-'));
	try {
		const file = join(dir, 'wallet.json');
		writeFileSync(file, '{}');
		chmodSync(file, 0o644);
		const run = grindTo(file);
		assert.equal(run.status, 0, run.stderr);
		assert.equal(statSync(file).mode & 0o077, 0);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});
