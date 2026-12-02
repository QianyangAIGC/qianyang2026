/** Shared public probe limits, containing no credentials or provider configuration. */
export const verificationLimits = {
  objectBytes: 1024,
  minimumSseSeconds: 1,
  maximumSseSeconds: 120,
} as const;
