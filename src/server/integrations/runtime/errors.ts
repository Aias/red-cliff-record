import { SQL } from 'bun';
import { DrizzleQueryError } from 'drizzle-orm';
import { Data, type Cause, type Config } from 'effect';
import type { HttpClientError } from 'effect/http';
import type { RateLimiter } from 'effect/persistence';
import type { z } from 'zod';

export class ApiRequestError extends Data.TaggedError('ApiRequestError')<{
  readonly resource: string;
  readonly cause: unknown;
}> {}

export class ApiValidationError extends Data.TaggedError('ApiValidationError')<{
  readonly resource: string;
  readonly issues: ReadonlyArray<z.core.$ZodIssue>;
}> {}

export class DbError extends Data.TaggedError('DbError')<{
  readonly operation: string;
  readonly cause: unknown;
}> {}

export class SyncPreconditionError extends Data.TaggedError('SyncPreconditionError')<{
  readonly message: string;
}> {}

export type IntegrationError =
  | ApiRequestError
  | ApiValidationError
  | DbError
  | SyncPreconditionError
  | Cause.TimeoutError
  | HttpClientError.HttpClientError
  | Config.ConfigError
  | RateLimiter.RateLimiterError;

export const describeError = (error: unknown): string => {
  if (error instanceof ApiRequestError) {
    return `API request failed (${error.resource}): ${describeError(error.cause)}`;
  }
  if (error instanceof ApiValidationError) {
    const details = error.issues
      .slice(0, 3)
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    return `API response validation failed (${error.resource}): ${details}`;
  }
  if (error instanceof DbError) {
    return `Database operation failed (${error.operation}): ${describeError(error.cause)}`;
  }
  if (error instanceof DrizzleQueryError && error.cause) return describeError(error.cause);
  if (error instanceof SQL.PostgresError && error.detail) {
    return `${error.message}: ${error.detail}`;
  }
  return error instanceof Error ? error.message : String(error);
};
