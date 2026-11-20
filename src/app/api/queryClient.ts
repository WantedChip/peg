/**
 * src/app/api/queryClient.ts
 *
 * Configures the TanStack Query client instance with caching policies:
 * - staleTime: 5 minutes default
 * - gcTime: 24 hours retention
 * - retry: 2 retries (disabled for 404 and client errors)
 * - refetchOnWindowFocus: false (preserves battery and mobile data)
 */

import { QueryClient, type QueryClientConfig } from '@tanstack/react-query';

export const DEFAULT_STALE_TIME = 5 * 60 * 1000; // 5 minutes
export const DEFAULT_GC_TIME = 24 * 60 * 60 * 1000; // 24 hours

export function createQueryClient(config?: QueryClientConfig): QueryClient {
  return new QueryClient({
    ...config,
    defaultOptions: {
      ...config?.defaultOptions,
      queries: {
        staleTime: DEFAULT_STALE_TIME,
        gcTime: DEFAULT_GC_TIME,
        retry: (failureCount, error) => {
          // Do not retry 404 Not Found or explicit client errors
          if (
            error &&
            typeof error === 'object' &&
            'status' in error &&
            typeof (error as { status: unknown }).status === 'number'
          ) {
            const status = (error as { status: number }).status;
            if (status === 404 || (status >= 400 && status < 500)) {
              return false;
            }
          }
          return failureCount < 2;
        },
        refetchOnWindowFocus: false,
        ...config?.defaultOptions?.queries,
      },
    },
  });
}

export const queryClient = createQueryClient();

export default queryClient;
