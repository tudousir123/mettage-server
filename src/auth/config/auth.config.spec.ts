import authConfig from './auth.config';

describe('authConfig skipEmailConfirm', () => {
  beforeEach(() => {
    jest.replaceProperty(process, 'env', {
      NODE_ENV: 'test',
      AUTH_JWT_SECRET: 'test-jwt-secret',
      AUTH_JWT_TOKEN_EXPIRES_IN: '15m',
      AUTH_REFRESH_SECRET: 'test-refresh-secret',
      AUTH_REFRESH_TOKEN_EXPIRES_IN: '30d',
      AUTH_FORGOT_SECRET: 'test-forgot-secret',
      AUTH_FORGOT_TOKEN_EXPIRES_IN: '30m',
      AUTH_CONFIRM_EMAIL_SECRET: 'test-confirm-secret',
      AUTH_CONFIRM_EMAIL_TOKEN_EXPIRES_IN: '1d',
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it.each([
    ['true', true],
    ['false', false],
    [undefined, false],
  ])('should parse %s as %s', async (value, expected) => {
    if (value !== undefined) {
      process.env.AUTH_SKIP_EMAIL_CONFIRM = value;
    }

    expect((await authConfig()).skipEmailConfirm).toBe(expected);
  });

  it('should reject an invalid boolean value', () => {
    process.env.AUTH_SKIP_EMAIL_CONFIRM = 'enabled';

    expect(() => authConfig()).toThrow('AUTH_SKIP_EMAIL_CONFIRM');
  });
});
