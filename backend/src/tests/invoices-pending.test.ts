import 'reflect-metadata';

const fetchInvoices = jest.fn();

jest.mock('@/config', () => ({ MUNICIPALITY_ID: '2281' }));
jest.mock('@/config/api-config', () => ({ getApiBase: (key: string) => key }));
jest.mock('@/middlewares/auth.middleware', () => ({ __esModule: true, default: jest.fn() }));
jest.mock('@/services/api.service', () => ({ __esModule: true, default: class MockApiService {} }));
jest.mock('@/services/ownership.service', () => ({
  assertInvoiceAccess: jest.fn(),
  rememberListedInvoices: jest.fn(),
}));
jest.mock('@/services/invoices.service', () => ({
  __esModule: true,
  getInvoicePeriodFrom: () => '2021-12-31',
  getInvoiceYearPeriod: jest.fn(),
  default: class MockInvoicesService {
    fetchInvoices = fetchInvoices;
  },
}));

import { InvoicesController } from '@/controllers/invoices.controller';

const request = (): any => ({
  query: { facilityId: ['f1'], page: '1', limit: '1' },
  session: { cache: { relations: { customerNumber: ['c1'], customerRelations: [{ organizationNumber: 'o1' }] } } },
});

beforeEach(() => fetchInvoices.mockReset());

describe('getPendingInvoices', () => {
  it('asks for every status at once and keeps the status order in the answer', async () => {
    const release: Record<string, () => void> = {};
    fetchInvoices.mockImplementation(
      (_req, { invoiceStatus }) =>
        new Promise(resolve => {
          release[invoiceStatus] = () =>
            resolve({ invoices: [{ invoiceNumber: invoiceStatus }], meta: { totalRecords: 2 } });
        }),
    );

    const pending = new InvoicesController().getPendingInvoices(request());
    expect(Object.keys(release)).toEqual(['SENT', 'DEBT_COLLECTION', 'REMINDER']);

    release.REMINDER();
    release.DEBT_COLLECTION();
    release.SENT();

    const { data } = await pending;
    expect(data.invoices.map(i => i.invoiceNumber)).toEqual(['SENT', 'DEBT_COLLECTION', 'REMINDER']);
    expect(data._meta).toEqual({ page: 1, limit: 1, count: 3, totalRecords: 6, totalPages: 6 });
  });

  it('fails when one status fails', async () => {
    fetchInvoices.mockResolvedValueOnce({ invoices: [] }).mockRejectedValueOnce(new Error('down'));
    fetchInvoices.mockResolvedValueOnce({ invoices: [] });

    await expect(new InvoicesController().getPendingInvoices(request())).rejects.toThrow('down');
  });
});
