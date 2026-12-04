import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { MetaSaude } from '@/types/api';

export function useMetaSaude() {
  return useQuery({
    queryKey: ['meta-saude'],
    queryFn: async () => (await api.get<MetaSaude>('/meta/saude')).data,
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
}
