import { useQuery } from '@tanstack/react-query'
import { api } from '../api'

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => api<{ username: string; vault: string; must_change_password: boolean; totp_enabled: boolean }>('/api/me'),
    retry: false,
  })
}
