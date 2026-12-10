import { MAX_PASSWORD_LENGTH, isValidSignUp, normalizeEmail } from './auth-rules';

describe('account rules', () => {
  it('treats an email the same however it was typed', () => {
    expect(normalizeEmail(' Dana@Example.com ')).toBe('dana@example.com');
  });

  it('accepts a sensible email and password', () => {
    expect(isValidSignUp('dana@example.com', 'sandwich-42')).toBe(true);
  });

  it.each([
    ['a malformed email', 'not-an-email', 'sandwich-42'],
    ['a control character', 'a\u0000@example.com', 'sandwich-42'],
    ['an endless email', `${'a'.repeat(300)}@example.com`, 'sandwich-42'],
    ['a short password', 'dana@example.com', '12345'],
    ['an endless password', 'dana@example.com', 'x'.repeat(MAX_PASSWORD_LENGTH + 1)],
  ])('rejects %s', (_name, email, password) => {
    expect(isValidSignUp(email, password)).toBe(false);
  });
});
