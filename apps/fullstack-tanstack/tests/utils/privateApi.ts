const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000"

export const createUser = async ({
  email,
  password,
}: {
  email: string
  password: string
}) => {
  const response = await fetch(`${baseURL}/api/auth/sign-up/email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: baseURL,
    },
    body: JSON.stringify({
      email,
      password,
      name: "Test User",
    }),
  })

  if (!response.ok) {
    const text = await response.text()
    throw new Error(`Failed to create user (${response.status}): ${text}`)
  }

  const data = (await response.json()) as {
    user: { id: string; email: string; name: string }
  }

  return {
    id: data.user.id,
    email: data.user.email,
    full_name: data.user.name,
  }
}
