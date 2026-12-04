import { describe, test, expect } from 'bun:test';
import pluginFactory from '../src';

// Minimal mocks for vite hook contexts
const mockBundle = (names: string[]) =>
  Object.fromEntries(names.map((n) => [n, { fileName: n, type: 'asset' as const }]));

describe('plugin', () => {
  test('01/transform injects comment at html start', () => {
    const plugin = pluginFactory() as any;
    const html = '<!DOCTYPE html><html><head></head></html>';
    const out = plugin.transformIndexHtml(html, { path: '/index.html' });
    expect(out.startsWith('<!--\n * name:')).toBe(true);
  });

  test('02/generateBundle derives build_hash from bundle filenames', () => {
    const plugin = pluginFactory() as any;
    const ctx = { bundle: mockBundle(['index-a1b2c3d4.js', 'style-5e6f7a8b.css', 'logo.svg']) };
    plugin.generateBundle.call(plugin, ctx as any, ctx.bundle as any, {} as any);
    const out = plugin.transformIndexHtml('<html></html>', { path: '/index.html' });
    expect(out).toMatch(/build_hash: [0-9a-f]{8}/);
  });

  test('03/disabled when enable=false', () => {
    const plugin = pluginFactory({ enable: false }) as any;
    const out = plugin.transformIndexHtml('<html></html>', { path: '/index.html' });
    expect(out).toBe('<html></html>');
  });

  test('04/fields whitelist filters lines', () => {
    const plugin = pluginFactory({ fields: ['name', 'version'] }) as any;
    const out = plugin.transformIndexHtml('<html></html>', { path: '/index.html' });
    expect(out).toContain(' * name:');
    expect(out).not.toContain('git_commit');
  });

  test('05/types exported', async () => {
    const mod = await import('../src');
    expect(typeof mod.default).toBe('function');
  });
});

describe('comment shape', () => {
  test('06/whitelist keeps fixed order and exact lines', () => {
    const plugin = pluginFactory({ fields: ['name', 'version'] }) as any;
    const out = plugin.transformIndexHtml('<html></html>', { path: '/index.html' });
    const lines = out.split('\n');
    expect(lines[0]).toBe('<!--');
    expect(lines[1]).toBe(' * name: @jswork/vite-plugin-html-build-stamp');
    expect(lines[2]).toBe(' * version: 1.1.0');
    expect(lines[3]).toBe('-->');
  });

  test('07/bundle without hashed names falls back to content hash', () => {
    const plugin = pluginFactory() as any;
    const ctx = { bundle: mockBundle(['index.js', 'style.css']) };
    plugin.generateBundle.call(plugin, ctx as any, ctx.bundle as any, {} as any);
    const out = plugin.transformIndexHtml('<html></html>', { path: '/index.html' });
    const [first] = out.match(/build_hash: [0-9a-f]{8}/) || [];
    expect(first).toBeTruthy();
    // 同一份字段内容重复算应完全一致
    const plugin2 = pluginFactory() as any;
    plugin2.generateBundle.call(plugin2, ctx as any, ctx.bundle as any, {} as any);
    expect(plugin2.transformIndexHtml('<html></html>', { path: '/index.html' })).toContain(first as string);
  });
});
