// portfolioApi — portfolio, trades, account (for the Trade Modal), placeOrder, startOver, downloadTrades.
import type {
  ExportFormat, ExportLink, OrderRequest, OrderResult, Page, PortfolioView, TradeAccount, TradeRow,
} from '@papertrade/shared';
import { api } from './ApiClient';

export const portfolioApi = {
  portfolio: () => api.get<PortfolioView>('/portfolio'),
  trades: (page: number) => api.get<Page<TradeRow>>(`/portfolio/trades${page > 1 ? `?page=${page}` : ''}`),
  account: (symbol: string) => api.get<TradeAccount>('/portfolio/account/' + encodeURIComponent(symbol)),
  placeOrder: (order: OrderRequest) => api.post<OrderResult>('/portfolio/orders', order),
  startOver: () => api.post<void>('/portfolio/reset'),
  downloadTrades: (format: ExportFormat) => api.post<ExportLink>('/portfolio/trades/export', { format }),
};
