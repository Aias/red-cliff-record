import {
  createTRPCClient,
  httpBatchLink,
  httpLink,
  loggerLink,
  routerType,
  splitLink,
  TRPCClientError,
  type TRPCLink,
} from '@trpc/client';
import { observable } from '@trpc/server/observable';
import { createTRPCContext, type TRPCOptionsProxy } from '@trpc/tanstack-react-query';
import { toast } from 'sonner';
import superjson from 'superjson';
import type { AppRouter } from '@/server/api/root';
import { PortSchema } from '@/shared/lib/env';

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

export type TRPCProxy = TRPCOptionsProxy<AppRouter>;

function getBaseUrl() {
  // 1. Running in the browser (dev or prod)
  if (typeof window !== 'undefined') {
    return window.location.origin;
  }

  // 2. Running on the server/edge (dev or prod)
  // Use standard NODE_ENV to check environment
  if (process.env.NODE_ENV === 'production') {
    // Production server/worker: Use the PUBLIC_URL from env vars
    // PUBLIC_URL MUST be set in your deployment environment
    const publicUrl = process.env.PUBLIC_URL;
    if (!publicUrl) {
      // Log a more prominent error in production if the URL is missing
      console.error(
        "\n🔴 CRITICAL ERROR: The 'PUBLIC_URL' environment variable is not set in your production environment." +
          '\n   This is required for server-side tRPC requests to function correctly.' +
          '\n   Please set it in your production environment configuration.\n'
      );
      // Throwing an error might be better to halt deployment/startup if misconfigured
      // throw new Error("PUBLIC_URL environment variable is not set in production.");
      return ''; // Fallback that will likely cause tRPC errors
    }
    return publicUrl;
  } else {
    // Development server (assume anything not 'production' is development)
    // Use localhost and the port (default 3000)
    // Ensure PORT env var matches your dev server if not 3000
    const port = PortSchema.parse(process.env.PUBLIC_DEV_PORT);
    return `http://localhost:${port}`;
  }
}

function showTRPCError(err: unknown) {
  if (!(err instanceof TRPCClientError)) {
    toast.error('Unexpected error occurred');
  } else if (err.cause instanceof TypeError) {
    toast.error('Lost the connection to the server before it responded', {
      description: err.message,
    });
  } else {
    toast.error(err.message);
  }
}

const toastLink: TRPCLink<AppRouter> = () => {
  return ({ op, next }) =>
    observable((observer) => {
      const sub = next(op).subscribe({
        next(value) {
          observer.next(value); // forward successful result
        },
        error(err) {
          if (typeof window !== 'undefined') showTRPCError(err);
          observer.error(err); // let React Query handle state
        },
        complete() {
          observer.complete();
        },
      });

      // teardown
      return () => sub.unsubscribe();
    });
};

const ENABLE_LOGGING = false;

export const trpcClient = createTRPCClient({
  router: routerType<AppRouter>(),
  links: [
    toastLink,
    loggerLink({
      enabled: () => ENABLE_LOGGING && process.env.NODE_ENV === 'development',
    }),
    splitLink({
      condition: (op) => op.context.skipBatch === true,
      false: httpBatchLink({
        url: `${getBaseUrl()}/api/trpc`,
        transformer: superjson,
        maxURLLength: 1900,
        fetch: (url, options) => {
          return fetch(url, {
            ...options,
            credentials: 'include',
          });
        },
      }),
      true: httpLink({
        url: `${getBaseUrl()}/api/trpc`,
        transformer: superjson,
        fetch: (url, options) => {
          return fetch(url, {
            ...options,
            credentials: 'include',
          });
        },
      }),
    }),
  ],
});
