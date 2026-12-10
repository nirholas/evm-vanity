import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const read = (p) => readFileSync(root(p), 'utf8');

const SITE = 'https://evm-vanity.nirholas.workers.dev';
const DEAD_HOSTS = ['evm-vanity.dev', 'gold-cornucopia.workers.dev'];

test('the CLI and the MCP server default to the live API host', () => {
	for (const file of ['cli/evm-vanity.js', 'mcp/index.js']) {
		const match = read(file).match(/const DEFAULT_API = process\.env\.EVM_VANITY_API \|\| '([^']+)'/);
		assert.ok(match, `${file} declares DEFAULT_API`);
		assert.equal(match[1], SITE, `${file} default API`);
	}
});

test('every page canonical and og:url is on the live site, with an absolute og:image', () => {
	const pages = readdirSync(root('.')).filter((f) => f.endsWith('.html'));
	assert.ok(pages.length >= 5);
	for (const page of pages) {
		const html = read(page);
		const canonical = html.match(/<link rel="canonical" href="([^"]+)">/)?.[1];
		assert.ok(canonical?.startsWith(`${SITE}/`), `${page} canonical: ${canonical}`);
		assert.equal(html.match(/<meta property="og:url" content="([^"]+)">/)?.[1], canonical, `${page} og:url`);
		assert.equal(html.match(/<meta property="og:image" content="([^"]+)">/)?.[1], `${SITE}/og.png`, `${page} og:image`);
	}
});

test('no shipped file points at a host that does not resolve', () => {
	const files = [
		'README.md', 'AGENTS.md', 'llms.txt', 'package.json', 'cli/evm-vanity.js', 'mcp/index.js', 'index.html', 'docs.html',
		'plugins/evm-vanity/.claude-plugin/plugin.json',
		'plugins/evm-vanity/skills/inspect-evm-vanity-address/SKILL.md',
		'plugins/evm-vanity/skills/grind-evm-vanity-address/SKILL.md',
	];
	for (const file of files) {
		const text = read(file);
		for (const host of DEAD_HOSTS) assert.ok(!text.includes(host), `${file} mentions ${host}`);
	}
});
