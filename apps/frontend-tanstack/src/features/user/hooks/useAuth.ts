import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useNavigate } from "@tanstack/react-router"

import type {
  Body_login_login_access_token as AccessToken,
  UserRegister,
} from "@/client"
import { currentUserQueryOptions } from "@/features/user/queries"
import {
  loginFn,
  logoutFn,
  registerUserFn,
} from "@/features/user/server/auth.functions"
import useCustomToast from "@/hooks/useCustomToast"
import { handleError } from "@/utils"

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
      navigate({ to: "/admin" })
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
