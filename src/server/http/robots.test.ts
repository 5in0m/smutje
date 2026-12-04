// Guards the crawler lock: robots.txt, agents.txt, the robots meta tag and the header (ADR-042).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { securityHeaders } from './headers.ts';

const read = (path: string): string => readFileSync(new URL(path, import.meta.url), 'utf8');
const robots = read('../../../public/robots.txt');
const values = ['noindex', 'nofollow', 'noarchive', 'noimageindex', 'noai', 'noimageai'];
const agents = [
  'GPTBot',
  'OAI-SearchBot',
  'ChatGPT-User',
  'ClaudeBot',
  'Claude-Web',
  'anthropic-ai',
  'Google-Extended',
  'Applebot-Extended',
  'PerplexityBot',
  'CCBot',
  'Bytespider',
  'Amazonbot',
  'Meta-ExternalAgent',
  'cohere-ai',
  'Diffbot',
];

describe('crawler lock', () => {
  it('robots.txt starts by closing everything for everyone', () => {
    expect(robots.startsWith('User-agent: *\nDisallow: /\n')).toBe(true);
  });

  it('robots.txt allows nothing and has no comments', () => {
    expect(robots).not.toMatch(/Allow:/);
    expect(robots.split('\n').some((line) => line.startsWith('#'))).toBe(false);
  });

  it('names every known AI crawler once, closed', () => {
    for (const agent of agents) {
      expect(robots.split(`User-agent: ${agent}\nDisallow: /\n`)).toHaveLength(2);
    }
  });

  it('agents.txt is the same file', () => {
    expect(read('../../../public/agents.txt')).toBe(robots);
  });

  it('the header carries every value', () => {
    for (const value of values) expect(securityHeaders['X-Robots-Tag']).toContain(value);
  });

  it('the page carries the meta tag', () => {
    expect(read('../../../index.html')).toContain(
      `<meta name="robots" content="${values.join(', ')}" />`,
    );
  });
});
