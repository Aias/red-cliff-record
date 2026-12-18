import { describe, expect, test } from 'bun:test';
import { SQL } from 'bun';
import { DrizzleQueryError } from 'drizzle-orm';
import { DbError, describeError } from './errors';

describe('describeError', () => {
  test('reports the Postgres message and detail behind a failed query', () => {
    const postgresError = new SQL.PostgresError(
      'violates foreign key constraint "books_author_fkey"',
      {
        code: 'ERR_POSTGRES_SERVER_ERROR',
        errno: '23503',
        detail: 'Key (author_id)=(7) is not present in table "authors".',
      }
    );
    const error = new DbError({
      operation: 'books.insert',
      cause: new DrizzleQueryError('insert into "books"', undefined, postgresError),
    });
    expect(describeError(error)).toBe(
      'Database operation failed (books.insert): violates foreign key constraint "books_author_fkey": Key (author_id)=(7) is not present in table "authors".'
    );
  });
});
