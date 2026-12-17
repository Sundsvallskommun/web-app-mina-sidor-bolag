import 'reflect-metadata';
import { RepresentingMode } from '@interfaces/representing.interface';

const apiGet = jest.fn();

jest.mock('@config', () => ({ MUNICIPALITY_ID: '2281' }));
jest.mock('@utils/logger', () => ({
  logger: { warn: jest.fn(), info: jest.fn(), error: jest.fn() },
  stream: { write: jest.fn() },
}));
jest.mock('@/services/delegation.service', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@services/legal-entity.service', () => ({ getPersonEngagements: jest.fn() }));
jest.mock('@/services/api.service', () => ({
  __esModule: true,
  default: class MockApiService {
    get = apiGet;
  },
}));

process.env.WHITELISTED_ORGS = '5565027223';

import type { SessionCacheService } from '@/services/session-cache.service';

let service: SessionCacheService;

beforeAll(async () => {
  service = (await import('@/services/session-cache.service')).sessionCacheService;
});

beforeEach(() => {
  apiGet.mockReset();
  apiGet.mockImplementation(async ({ url }: { url: string }) => answerFor(url));
});

function answerFor(url: string) {
  const partyId = url.split('/').pop();
  return {
    data: {
      customerRelations: [
        { customerNumber: `customer-${partyId}`, organizationNumber: '5565027223', organizationName: 'Elnat AB' },
      ],
    },
  };
}

function request(sessionID: string, partyId: string, cache: Record<string, unknown> = {}): any {
  return {
    sessionID,
    user: { username: 'me' },
    session: { representing: { mode: RepresentingMode.PRIVATE, PRIVATE: { partyId } }, cache },
  };
}

describe('cacheRelations', () => {
  it('fetches once for parallel requests in the same session and fills the cache of each', async () => {
    const requests = [request('s1', 'p1'), request('s1', 'p1'), request('s1', 'p1')];

    await Promise.all(requests.map(req => service.cacheRelations(req)));

    expect(apiGet).toHaveBeenCalledTimes(1);
    requests.forEach(req =>
      expect(req.session.cache.relations).toEqual({
        customerNumber: ['customer-p1'],
        customerRelations: [
          { customerNumber: 'customer-p1', organizationNumber: '5565027223', organizationName: 'Elnat' },
        ],
      }),
    );
  });

  it('keeps parties apart when the same session switches while a fetch is running', async () => {
    const before = request('s1', 'p1');
    const after = request('s1', 'p2');

    await Promise.all([service.cacheRelations(before), service.cacheRelations(after)]);

    expect(apiGet).toHaveBeenCalledTimes(2);
    expect(before.session.cache.relations.customerNumber).toEqual(['customer-p1']);
    expect(after.session.cache.relations.customerNumber).toEqual(['customer-p2']);
  });

  it('does not share a fetch between sessions', async () => {
    await Promise.all([service.cacheRelations(request('s1', 'p1')), service.cacheRelations(request('s2', 'p1'))]);

    expect(apiGet).toHaveBeenCalledTimes(2);
  });

  it('fetches again once the first fetch is done and the cache has been cleared', async () => {
    const req = request('s1', 'p1');
    await service.cacheRelations(req);
    await service.cacheRelations(req);
    expect(apiGet).toHaveBeenCalledTimes(1);

    req.session.cache.relations = null;
    await service.cacheRelations(req);
    expect(apiGet).toHaveBeenCalledTimes(2);
  });

  it('fails every waiting request when the fetch fails and tries again on the next one', async () => {
    apiGet.mockRejectedValueOnce({ status: 500 });

    const results = await Promise.allSettled([
      service.cacheRelations(request('s1', 'p1')),
      service.cacheRelations(request('s1', 'p1')),
    ]);
    expect(results.map(r => r.status)).toEqual(['rejected', 'rejected']);
    expect(apiGet).toHaveBeenCalledTimes(1);

    const retry = request('s1', 'p1');
    await service.cacheRelations(retry);
    expect(retry.session.cache.relations.customerNumber).toEqual(['customer-p1']);
  });
});
