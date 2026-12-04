import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"

import type {
  Body_login_login_access_token as AccessToken,
  UserPublic,
  UserRegister,
} from "@/client"
import {
  getCurrentUserFn,
  loginFn,
  logoutFn,
  registerUserFn,
} from "@/server/functions/auth.functions"
import { handleError } from "@/utils"
import useCustomToast from "./useCustomToast"

export const currentUserQueryOptions = queryOptions<UserPublic | null, Error>({
  queryKey: ["currentUser"],
  queryFn: () => getCurrentUserFn(),
  staleTime: 1000 * 60,
})

const useAuth = () => {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showErrorToast } = useCustomToast()

  const { data: user } = useQuery(currentUserQueryOptions)

  const signUpMutation = useMutation({
    mutationFn: (data: UserRegister) => registerUserFn({ data }),
    onSuccess: () => {
      navigate({ to: "/login" })
    },
    onError: handleError.bind(showErrorToast),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] })
    },
  })

  const loginMutation = useMutation({
    mutationFn: (data: AccessToken) =>
      loginFn({
        data: {
          username: data.username,
          password: data.password,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["currentUser"] })
      navigate({ to: "/" })
    },
    onError: handleError.bind(showErrorToast),
  })

  const logout = async () => {
    await logoutFn()
    queryClient.setQueryData(["currentUser"], null)
    queryClient.clear()
    navigate({ to: "/login" })
  }

  return {
    signUpMutation,
    loginMutation,
    logout,
    user,
  }
}

export default useAuth
