// The text of the global stylesheet: jsdom does no layout, so the narrow-screen rule is checked as written.
import css from '../styles.css' with { loader: 'text' };

describe('global styles on a narrow screen', () => {
  it('stacks the host answers in one column, so the page is not wider than the screen', () => {
    const narrow = css.slice(css.indexOf('@media (max-width: 800px)'));
    expect(narrow).toContain('.grid4 { grid-template-columns: minmax(0, 1fr); }');
  });
});
