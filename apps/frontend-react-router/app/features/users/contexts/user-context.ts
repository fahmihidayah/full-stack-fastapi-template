import { createContext } from 'react-router'
import type { AppUser } from '~/features/users/types'

export interface UserContextValue {
  user: AppUser | null
}

export const userContext = createContext<UserContextValue>({
  user: null,
})
