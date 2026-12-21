import { throttling } from '@octokit/plugin-throttling';
import { Octokit } from '@octokit/rest';
import { Config, Effect, Redacted } from 'effect';
import { createIntegrationLogger } from '../common/logging';

const logger = createIntegrationLogger('github', 'octokit');

const ThrottledOctokit = Octokit.plugin(throttling);

const MAX_THROTTLE_RETRIES = 2;

export const githubClient = Effect.gen(function* () {
  const token = yield* Config.Redacted('GITHUB_TOKEN');
  return new ThrottledOctokit({
    auth: Redacted.value(token),
    throttle: {
      onRateLimit: (retryAfter, options, _octokit, retryCount) => {
        logger.warn(
          `GitHub rate limit for ${options.method} ${options.url}; retrying after ${retryAfter}s`
        );
        return retryCount < MAX_THROTTLE_RETRIES;
      },
      onSecondaryRateLimit: (retryAfter, options, _octokit, retryCount) => {
        logger.warn(
          `GitHub secondary rate limit for ${options.method} ${options.url}; retrying after ${retryAfter}s`
        );
        return retryCount < MAX_THROTTLE_RETRIES;
      },
    },
  });
});
