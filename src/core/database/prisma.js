import { AsyncLocalStorage } from 'node:async_hooks';
import { PrismaClient } from '@prisma/client';

const isDev = process.env.NODE_ENV !== 'production';

const logLevels =
  process.env.PRISMA_LOG_QUERIES === 'true'
    ? ['query', 'error', 'warn']
    : ['error', 'warn'];

const basePrisma = new PrismaClient({
  log: logLevels,
});

const requestMetricsStorage = new AsyncLocalStorage();

export function runWithRequestMetrics(fn) {
  if (!isDev) {
    return fn();
  }
  return requestMetricsStorage.run({ queryCount: 0 }, fn);
}

export function getRequestQueryCount() {
  if (!isDev) return null;
  const store = requestMetricsStorage.getStore();
  return store ? store.queryCount : 0;
}

function incrementRequestQueryCount() {
  const store = requestMetricsStorage.getStore();
  if (store) {
    store.queryCount += 1;
  }
}

const trackRawQuery = ({ args, query }) => {
  incrementRequestQueryCount();
  return query(args);
};

export const prisma = isDev
  ? basePrisma.$extends({
      query: {
        $allModels: {
          $allOperations({ args, query }) {
            incrementRequestQueryCount();
            return query(args);
          },
        },
        $queryRaw: trackRawQuery,
        $queryRawUnsafe: trackRawQuery,
        $executeRaw: trackRawQuery,
        $executeRawUnsafe: trackRawQuery,
      },
    })
  : basePrisma;
