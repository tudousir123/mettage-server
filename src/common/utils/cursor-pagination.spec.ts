import { BadRequestException } from '@nestjs/common';
import {
  buildCursorPage,
  decodeCursor,
  encodeCursor,
} from './cursor-pagination';

describe('cursor-pagination', () => {
  it('should encode and decode cursor round-trip accurately', () => {
    const now = new Date('2026-11-29T12:00:00.123Z');
    const id = 'a8b7c6d5-0000-4000-8000-000000000001';
    const token = encodeCursor(now, id);
    const decoded = decodeCursor(token);

    expect(decoded.createdAt.toISOString()).toBe(now.toISOString());
    expect(decoded.id).toBe(id);
  });

  it('should throw BadRequestException on invalid cursor strings', () => {
    expect(() => decodeCursor('not-valid-base64-json!')).toThrow(
      BadRequestException,
    );
    expect(() =>
      decodeCursor(Buffer.from('{"id":"1"}').toString('base64url')),
    ).toThrow(BadRequestException);
  });

  it('should slice to limit and compute hasMore and nextCursor properly', () => {
    const items = [
      { id: '1', createdAt: new Date('2026-11-29T12:03:00Z') },
      { id: '2', createdAt: new Date('2026-11-29T12:02:00Z') },
      { id: '3', createdAt: new Date('2026-11-29T12:01:00Z') },
    ];

    const page1 = buildCursorPage(items, 2);
    expect(page1.data).toHaveLength(2);
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).not.toBeNull();
    expect(decodeCursor(page1.nextCursor!).id).toBe('2');

    const page2 = buildCursorPage(items.slice(2), 2);
    expect(page2.data).toHaveLength(1);
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();
  });
});
