// Tests turning foreign HTML fragments into plain text.
import { describe, expect, it } from 'vitest';
import { decodeEntities, stripTags } from './html-text.ts';

describe('decodeEntities', () => {
  it('decodes named, decimal and hexadecimal entities', () => {
    expect(
      decodeEntities('a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39; &apos;f&apos; g&nbsp;h'),
    ).toBe("a & b <c> \"d\" 'e' 'f' g h");
    expect(decodeEntities('&#65;&#x42;&#x1F600;')).toBe('AB😀');
  });

  it('decodes only once', () => {
    expect(decodeEntities('&amp;lt;')).toBe('&lt;');
  });

  it('leaves unknown and invalid entities alone', () => {
    expect(decodeEntities('&foo; &#0; &#xD800; &#99999999;')).toBe(
      '&foo; &#0; &#xD800; &#99999999;',
    );
  });
});

describe('stripTags', () => {
  it('removes scripts and styles with their content', () => {
    expect(stripTags('<script>alert(1)</script>Brot<style>p{}</style>')).toBe('Brot');
  });

  it('removes an unclosed script to the end', () => {
    expect(stripTags('Brot<script>alert(1)')).toBe('Brot');
  });

  it('removes tags and comments, decodes and collapses white space', () => {
    expect(stripTags('<p>500 g</p>\n <b>Mehl</b><!-- x --> &amp; Salz')).toBe('500 g Mehl & Salz');
  });

  it('removes the doctype', () => {
    expect(stripTags('<!doctype html>\n<html><title>Suppe</title></html>')).toBe('Suppe');
  });

  it('keeps a lone angle bracket', () => {
    expect(stripTags('1 < 2')).toBe('1 < 2');
  });
});
