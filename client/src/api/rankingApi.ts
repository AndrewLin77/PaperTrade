// rankingApi — trending, investors, investor.
import { investorQueryString, type InvestorPage, type InvestorProfile, type InvestorQuery, type Trending } from '@wolfiehood/shared';
import { api } from './ApiClient';

export const rankingApi = {
  trending: () => api.get<Trending>('/trending'),
  investors: (q: InvestorQuery) => api.get<InvestorPage>('/investors' + investorQueryString(q)),
  investor: (id: string | number) => api.get<InvestorProfile>('/investors/' + encodeURIComponent(String(id))),
};
