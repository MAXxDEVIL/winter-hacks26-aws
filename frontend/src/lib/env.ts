import { z } from 'zod'

const envSchema = z.object({
  VITE_API_BASE_URL: z.string().trim().default(''),
  VITE_USE_MOCK_API: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  VITE_MAX_UPLOAD_MB: z.coerce.number().int().positive().default(100),
})

const parsed = envSchema.safeParse(import.meta.env)

if (!parsed.success) {
  const issues = parsed.error.issues
    .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
    .join('; ')
  throw new Error(`Invalid environment configuration: ${issues}`)
}

export const env = parsed.data

export function assertApiBaseUrl(): string {
  if (!env.VITE_API_BASE_URL) {
    throw new Error(
      'VITE_API_BASE_URL is required when VITE_USE_MOCK_API is false.',
    )
  }
  return env.VITE_API_BASE_URL
}
