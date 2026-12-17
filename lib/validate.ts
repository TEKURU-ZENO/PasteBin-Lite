import { z } from "zod";

// A generous upper bound on paste size. Large enough never to reject a
// legitimate paste, small enough to prevent a single request from storing
// an unbounded blob in Redis.
export const MAX_CONTENT_LENGTH = 400_000; // characters

// Validation rules for creating a paste:
// - content: a string, non-empty after trimming, within MAX_CONTENT_LENGTH.
//   The ORIGINAL (untrimmed) content is preserved for storage.
// - ttl_seconds / max_views: optional positive integers.
// - .strict(): unknown properties are rejected.
//
// This rejects: content "" or whitespace-only, over-length content, content
// that is not a string (null, true, numbers); ttl_seconds / max_views given as
// "5" (string), 1.5 (non-integer), 0 or negative, null, true; and any extra keys.
export const createPasteSchema = z
  .object({
    content: z
      .string({ required_error: "content is required", invalid_type_error: "content must be a string" })
      .max(MAX_CONTENT_LENGTH, { message: `content must be at most ${MAX_CONTENT_LENGTH} characters` })
      .refine((s) => s.trim().length > 0, { message: "content must be a non-empty string" }),
    ttl_seconds: z.number().int().min(1).optional(),
    max_views: z.number().int().min(1).optional(),
  })
  .strict();

export type CreatePasteInput = z.infer<typeof createPasteSchema>;
