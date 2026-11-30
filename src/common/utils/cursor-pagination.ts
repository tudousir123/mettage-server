import { BadRequestException } from '@nestjs/common';
import { Brackets, ObjectLiteral, SelectQueryBuilder } from 'typeorm';

export interface CursorPayload {
  createdAt: string;
  id: string;
}

export function encodeCursor(createdAt: Date, id: string): string {
  const payload: CursorPayload = {
    createdAt: createdAt.toISOString(),
    id,
  };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): { createdAt: Date; id: string } {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as Partial<CursorPayload>;
    if (!parsed.createdAt || !parsed.id) {
      throw new Error('Missing fields');
    }
    const date = new Date(parsed.createdAt);
    if (Number.isNaN(date.getTime())) {
      throw new Error('Invalid date');
    }
    return { createdAt: date, id: parsed.id };
  } catch {
    throw new BadRequestException('Invalid pagination cursor');
  }
}

export function applyKeysetCursor<T extends ObjectLiteral>(
  qb: SelectQueryBuilder<T>,
  alias: string,
  cursor: string | undefined,
  direction: 'DESC' | 'ASC' = 'DESC',
): void {
  if (!cursor) return;

  const { createdAt: cursorDate, id: cursorId } = decodeCursor(cursor);
  const operator = direction === 'DESC' ? '<' : '>';
  qb.andWhere(
    new Brackets((sub) => {
      sub
        .where(`${alias}.createdAt ${operator} :cursorDate`, { cursorDate })
        .orWhere(
          `${alias}.createdAt = :cursorDate AND ${alias}.id ${operator} :cursorId`,
          { cursorDate, cursorId },
        );
    }),
  );
}

export function buildCursorPage<T extends { createdAt: Date; id: string }>(
  items: T[],
  limit: number,
): { data: T[]; nextCursor: string | null; hasMore: boolean } {
  const hasMore = items.length > limit;
  const data = hasMore ? items.slice(0, limit) : items;
  const last = data[data.length - 1];
  const nextCursor =
    hasMore && last ? encodeCursor(last.createdAt, last.id) : null;
  return { data, nextCursor, hasMore };
}
