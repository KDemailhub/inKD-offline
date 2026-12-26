import { describe, expect, it } from 'vitest';
import { scriptFromPage } from '../pageScript';
import { parseSentences } from '../sentences';

describe('scriptFromPage', () => {
  it('reads every line as its own sentence', () => {
    const s = scriptFromPage('<h2>Long-span problem</h2><p>This span is vulnerable to:</p><ul><li>Loss of arch form</li><li><p>Soft tissue trauma.</p></li></ul><p>&nbsp;</p>');
    expect(parseSentences(s)).toEqual(['Long-span problem.', 'This span is vulnerable to.', 'Loss of arch form.', 'Soft tissue trauma.']);
  });
  it('leaves pictures and tables out and copes with bare text', () => {
    expect(scriptFromPage('<p><img src="x"></p><table><tr><td>1</td></tr></table>')).toBe('');
    expect(scriptFromPage('just words')).toBe('<p>just words.</p>');
    expect(scriptFromPage('<p>a &lt;b&gt; c</p>')).toBe('<p>a &lt;b&gt; c.</p>');
  });
});
