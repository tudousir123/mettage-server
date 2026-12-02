import { UsersService } from './users.service';
import type { UserDataExportData } from './dto/user-data-export.dto';

describe('UsersService exportMyData', () => {
  const buildData = (): UserDataExportData => ({
    user: {
      id: 7,
      email: 'pixel@example.com',
      provider: 'email',
      socialId: null,
      firstName: 'A',
      lastName: 'B',
      displayName: 'A B',
      handle: '@pixel',
      region: 'CN',
      locale: 'zh-Hans',
      createdAt: new Date('2026-11-01T00:00:00Z'),
      updatedAt: new Date('2026-11-02T00:00:00Z'),
    },
    pets: [],
    posts: [],
    walks: [],
    blocks: [],
    speciesRequests: [],
  });

  it('should wraps repository data with an ISO exportedAt timestamp', async () => {
    const data = buildData();
    const repository = { exportMyData: jest.fn().mockResolvedValue(data) };
    const service = new UsersService(repository as never, {} as never);

    const before = Date.now();
    const result = await service.exportMyData(7);

    expect(repository.exportMyData).toHaveBeenCalledWith(7);
    expect(result?.user).toEqual(data.user);
    expect(result?.pets).toEqual([]);
    const exportedAtMs = Date.parse(result?.exportedAt ?? '');
    expect(Number.isNaN(exportedAtMs)).toBe(false);
    expect(exportedAtMs).toBeGreaterThanOrEqual(before);
  });

  it('should returns null when the account does not exist', async () => {
    const repository = { exportMyData: jest.fn().mockResolvedValue(null) };
    const service = new UsersService(repository as never, {} as never);

    await expect(service.exportMyData(404)).resolves.toBeNull();
    expect(repository.exportMyData).toHaveBeenCalledWith(404);
  });

  it('should never introduces sensitive keys into the serialized archive', async () => {
    const repository = {
      exportMyData: jest.fn().mockResolvedValue(buildData()),
    };
    const service = new UsersService(repository as never, {} as never);

    const result = await service.exportMyData(7);
    const serialized = JSON.stringify(result);

    expect(serialized).toContain('pixel@example.com');
    for (const forbidden of [
      'password',
      'hash',
      'session',
      'refresh',
      'token',
    ]) {
      expect(serialized.toLowerCase()).not.toContain(forbidden);
    }
  });
});
