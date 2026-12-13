import { z } from "zod"

export const loginInputSchema = z.object({
  username: z.email(),
  password: z.string().min(1),
})

export const registerInputSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
  full_name: z.string().nullable().optional(),
})

export const recoverPasswordInputSchema = z.object({
  email: z.email(),
})

export const resetPasswordInputSchema = z.object({
  token: z.string().min(1),
  new_password: z.string().min(8),
})

export const createUserInputSchema = z.object({
  email: z.email(),
  password: z.string().min(8),
  full_name: z.string().nullable().optional(),
  is_superuser: z.boolean().optional(),
  is_active: z.boolean().optional(),
})

export const updateUserInputSchema = z.object({
  user_id: z.string().min(1),
  email: z.email().nullable().optional(),
  password: z.string().min(8).nullable().optional(),
  full_name: z.string().nullable().optional(),
  is_superuser: z.boolean().optional(),
  is_active: z.boolean().optional(),
})

export const updateUserMeInputSchema = z.object({
  full_name: z.string().nullable().optional(),
  email: z.email().nullable().optional(),
})

export const updatePasswordMeInputSchema = z.object({
  current_password: z.string().min(1),
  new_password: z.string().min(8),
})
