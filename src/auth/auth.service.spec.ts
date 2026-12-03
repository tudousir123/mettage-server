import { AuthService } from './auth.service';
import { RoleEnum } from '../roles/roles.enum';
import { StatusEnum } from '../statuses/statuses.enum';
import bcrypt from 'bcryptjs';
import { AuthProvidersEnum } from './auth-providers.enum';

describe('AuthService validateLogin', () => {
  const dto = {
    email: 'existing-user@example.com',
    password: 'test-password',
  };
  const password = bcrypt.hashSync(dto.password, 4);

  function setup(
    skipEmailConfirm: boolean | undefined,
    status: StatusEnum = StatusEnum.inactive,
    uniformErrors = false,
  ) {
    const user = {
      id: 42,
      email: dto.email,
      password,
      provider: AuthProvidersEnum.email,
      role: { id: RoleEnum.user },
      status: { id: status },
    };
    const jwtService = {
      signAsync: jest
        .fn()
        .mockResolvedValueOnce('access-token')
        .mockResolvedValueOnce('refresh-token'),
    };
    const usersService = { findByEmail: jest.fn().mockResolvedValue(user) };
    const sessionService = {
      create: jest.fn().mockResolvedValue({ id: 7 }),
    };
    const configService = {
      get: jest.fn((key: string) => {
        if (key === 'auth.skipEmailConfirm') return skipEmailConfirm;
        throw new Error(`Unexpected config key: ${key}`);
      }),
      getOrThrow: jest.fn((key: string) => {
        if (key === 'auth.uniformErrors') return uniformErrors;
        if (key === 'auth.expires') return '15m';
        if (key === 'auth.secret') return 'access-secret';
        if (key === 'auth.refreshSecret') return 'refresh-secret';
        if (key === 'auth.refreshExpires') return '7d';
        throw new Error(`Unexpected config key: ${key}`);
      }),
    };
    const service = new AuthService(
      jwtService as never,
      usersService as never,
      sessionService as never,
      {} as never,
      configService as never,
    );

    return { service, user, jwtService, sessionService, configService };
  }

  it.each([false, undefined])(
    'rejects an inactive user without creating a session or tokens when the flag is %s',
    async (flag) => {
      const { service, jwtService, sessionService, configService } = setup(
        flag,
        StatusEnum.inactive,
        true,
      );

      await expect(service.validateLogin(dto)).rejects.toMatchObject({
        status: 422,
        response: { status: 422, errors: { email: 'emailNotConfirmed' } },
      });

      expect(configService.get).toHaveBeenCalledWith('auth.skipEmailConfirm', {
        infer: true,
      });
      expect(sessionService.create).not.toHaveBeenCalled();
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    },
  );

  it.each([
    [true, StatusEnum.inactive],
    [true, StatusEnum.active],
    [false, StatusEnum.active],
    [undefined, StatusEnum.active],
  ])('allows login with flag %s and status %s', async (flag, status) => {
    const { service, user, jwtService, sessionService } = setup(flag, status);

    await expect(service.validateLogin(dto)).resolves.toEqual({
      token: 'access-token',
      refreshToken: 'refresh-token',
      tokenExpires: expect.any(Number),
      user,
    });
    expect(sessionService.create).toHaveBeenCalledTimes(1);
    expect(sessionService.create).toHaveBeenCalledWith({
      user,
      hash: expect.any(String),
    });
    expect(jwtService.signAsync).toHaveBeenCalledTimes(2);
  });

  it.each([false, true])(
    'rejects an incorrect password before exposing inactive status with uniform errors %s',
    async (uniformErrors) => {
      const { service, jwtService, sessionService, configService } = setup(
        false,
        StatusEnum.inactive,
        uniformErrors,
      );

      await expect(
        service.validateLogin({ ...dto, password: 'wrong-password' }),
      ).rejects.toMatchObject({
        status: 422,
        response: {
          status: 422,
          errors: uniformErrors
            ? {
                email: 'incorrectEmailOrPassword',
                password: 'incorrectEmailOrPassword',
              }
            : { password: 'incorrectPassword' },
        },
      });

      expect(configService.get).not.toHaveBeenCalled();
      expect(sessionService.create).not.toHaveBeenCalled();
      expect(jwtService.signAsync).not.toHaveBeenCalled();
    },
  );
});

describe('AuthService register', () => {
  const dto = {
    email: 'new-user@example.com',
    password: 'test-password',
    firstName: 'New',
    lastName: 'User',
  };

  function setup(skipEmailConfirm: boolean | undefined) {
    const jwtService = {
      signAsync: jest.fn().mockResolvedValue('confirmation-token'),
    };
    const usersService = {
      create: jest.fn().mockResolvedValue({ id: 42 }),
    };
    const mailService = { userSignUp: jest.fn().mockResolvedValue(undefined) };
    const configService = {
      get: jest.fn().mockReturnValue(skipEmailConfirm),
      getOrThrow: jest.fn((key: string) => {
        if (key === 'auth.confirmEmailSecret') return 'confirmation-secret';
        if (key === 'auth.confirmEmailExpires') return '1d';
        throw new Error(`Unexpected config key: ${key}`);
      }),
    };
    const service = new AuthService(
      jwtService as never,
      usersService as never,
      {} as never,
      mailService as never,
      configService as never,
    );

    return { service, jwtService, usersService, mailService, configService };
  }

  it('should create an active user and skip confirmation JWT and email when enabled', async () => {
    const { service, usersService, jwtService, mailService, configService } =
      setup(true);

    await expect(service.register(dto)).resolves.toBeUndefined();

    expect(configService.get).toHaveBeenCalledWith('auth.skipEmailConfirm', {
      infer: true,
    });
    expect(usersService.create).toHaveBeenCalledWith({
      ...dto,
      role: { id: RoleEnum.user },
      status: { id: StatusEnum.active },
    });
    expect(jwtService.signAsync).not.toHaveBeenCalled();
    expect(mailService.userSignUp).not.toHaveBeenCalled();
    expect(configService.getOrThrow).not.toHaveBeenCalled();
  });

  it.each([false, undefined])(
    'should preserve inactive registration and confirmation email when the flag is %s',
    async (flag) => {
      const { service, usersService, jwtService, mailService } = setup(flag);

      await expect(service.register(dto)).resolves.toBeUndefined();

      expect(usersService.create).toHaveBeenCalledWith({
        ...dto,
        role: { id: RoleEnum.user },
        status: { id: StatusEnum.inactive },
      });
      expect(jwtService.signAsync).toHaveBeenCalledWith(
        { confirmEmailUserId: 42 },
        { secret: 'confirmation-secret', expiresIn: '1d' },
      );
      expect(mailService.userSignUp).toHaveBeenCalledWith({
        to: dto.email,
        data: { hash: 'confirmation-token' },
      });
    },
  );
});
