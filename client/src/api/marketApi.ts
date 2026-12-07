// marketApi — overview, sectors, searchStocks, stock.
import {
  stockQueryString,
  type MarketOverview,
  type Page,
  type StockDetail,
  type StockQuery,
  type StockRow,
} from '@wolfiehood/shared';
import { api } from './ApiClient';

export const marketApi = {
  overview: () => api.get<MarketOverview>('/market/overview'),
  sectors: () => api.get<{ sectors: string[] }>('/market/sectors').then((r) => r.sectors),
  searchStocks: (q: StockQuery) => api.get<Page<StockRow>>('/stocks' + stockQueryString(q)),
  stock: (symbol: string) => api.get<StockDetail>('/stocks/' + encodeURIComponent(symbol)),
};
