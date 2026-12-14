import { RequestWithUser } from '@/interfaces/auth.interface';
import ApiService from '@/services/api.service';
import { CustomerRelation, Customer } from '@/data-contracts/customer/data-contracts';
import { getRepresentingPartyId } from '@utils/getRepresentingPartyId';
import { MUNICIPALITY_ID } from '@/config';
import { HttpException } from '@/exceptions/HttpException';
import { logger } from '@/utils/logger';
import { User } from '@/interfaces/users.interface';
import getDelegatedFacilities from '@/services/delegation.service';
import { getPersonEngagements } from '@services/legal-entity.service';

export async function populateRepresentingCache(req: RequestWithUser, user: User): Promise<void> {
  if (!user?.partyId) return;

  req.session.cache ??= {};

  if (user.personNumber) {
    req.session.representingBusinessChoices = await getPersonEngagements(user).catch(err => {
      logger.error('Error fetching business engagements:', err);
      return [];
    });
  }

  req.session.cache.delegations = await getDelegatedFacilities(user.partyId).catch(err => {
    logger.error('Error fetching delegated facilities:', err);
    return [];
  });
}

type CachedRelations = { customerNumber: string[]; customerRelations: CustomerRelation[] };

export class SessionCacheService {
  private readonly apiService = new ApiService();
  private readonly relationRequests = new Map<string, Promise<CachedRelations>>();

  private handleCustomerRelationsError(error: any): void {
    if (error.status === 404) {
      logger.info('User has no relations');
    } else {
      throw new HttpException(500, 'Could not fetch customer relations');
    }
  }

  private readonly whitelistedOrgs = new Set(
    (process.env.WHITELISTED_ORGS ?? '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
  );

  public async cacheRelations(req: RequestWithUser): Promise<void> {
    req.session.cache ??= {};
    const { representing } = req.session ?? {};

    if (req.session.cache.relations?.customerRelations.length > 0) return;

    const partyId = getRepresentingPartyId(representing);
    if (!partyId) throw new HttpException(400, 'Representing partyId not available');

    // Keyed on party too, so a switch never gets the previous party's relations
    const key = `${req.sessionID}:${partyId}`;
    let request = this.relationRequests.get(key);
    if (!request) {
      request = this.fetchRelations(req, partyId).finally(() => this.relationRequests.delete(key));
      this.relationRequests.set(key, request);
    }

    req.session.cache.relations = await request;
  }

  private async fetchRelations(req: RequestWithUser, partyId: string): Promise<CachedRelations> {
    const delegations = req.session.cache.delegations ?? [];
    const allRelations: CustomerRelation[] = [];
    const allCustomerNumbers = new Set<string>();

    try {
      const url = `/customer/${MUNICIPALITY_ID}/relations/${partyId}`;
      const res = await this.apiService.get<Customer>({ url }, req.user);

      const relations = res.data?.customerRelations ?? [];

      relations.forEach(r => {
        if (this.whitelistedOrgs.has(r.organizationNumber)) {
          allCustomerNumbers.add(r.customerNumber);
          allRelations.push({
            ...r,
            organizationName: r.organizationName.replace(/\s*(AB)\s*$/g, ''),
          });
        }
      });
    } catch (error) {
      this.handleCustomerRelationsError(error);
    }

    for (const delegation of delegations) {
      try {
        const url = `/customer/${MUNICIPALITY_ID}/relations/${delegation.owner}`;
        const res = await this.apiService.get<Customer>({ url }, req.user);

        const relations = res.data?.customerRelations ?? [];

        relations.forEach(r => {
          if (this.whitelistedOrgs.has(r.organizationNumber)) {
            allCustomerNumbers.add(r.customerNumber);
            if (!allRelations.some(existing => existing.organizationNumber === r.organizationNumber)) {
              allRelations.push({
                customerNumber: r.customerNumber,
                organizationNumber: r.organizationNumber,
                organizationName: r.organizationName.replace(/\s*(AB)\s*$/g, ''),
              });
            }
          }
        });
      } catch (error) {
        this.handleCustomerRelationsError(error);
      }
    }

    return {
      customerRelations: allRelations,
      customerNumber: Array.from(allCustomerNumbers),
    };
  }
}

export const sessionCacheService = new SessionCacheService();
