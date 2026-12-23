// listsApi — find, get, drafts, create, save, publish, addItem, copy, remove, like, unlike, download.
import {
  listQueryString,
  type AddToListRequest,
  type DraftSummary,
  type ExportFormat,
  type ExportLink,
  type LikeState,
  type ListCardView,
  type ListContent,
  type ListDetail,
  type ListQuery,
  type Page,
} from '@papertrade/shared';
import { api } from './ApiClient';

const path = (id: number) => `/lists/${encodeURIComponent(String(id))}`;

export const listsApi = {
  find: (q: ListQuery) => api.get<Page<ListCardView>>('/lists' + listQueryString(q)),
  get: (id: number | string) => api.get<ListDetail>('/lists/' + encodeURIComponent(String(id))),
  drafts: () => api.get<DraftSummary[]>('/lists/drafts'),
  create: () => api.post<{ id: number }>('/lists'),
  save: (id: number, content: ListContent) => api.put<{ id: number }>(path(id), content),
  publish: (id: number, content: ListContent) => api.post<{ id: number }>(`${path(id)}/publish`, content),
  addItem: (req: AddToListRequest) => api.post<{ listId: number }>('/lists/drafts/items', req),
  copy: (id: number) => api.post<{ id: number }>(`${path(id)}/copy`),
  remove: (id: number) => api.delete<void>(path(id)),
  like: (id: number) => api.put<LikeState>(`${path(id)}/like`),
  unlike: (id: number) => api.delete<LikeState>(`${path(id)}/like`),
  download: (id: number, format: ExportFormat) => api.post<ExportLink>(`${path(id)}/export`, { format }),
};
