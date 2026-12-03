import { AuthService } from './auth.service';
import { RoleEnum } from '../roles/roles.enum';
import { StatusEnum } from '../statuses/statuses.enum';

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
