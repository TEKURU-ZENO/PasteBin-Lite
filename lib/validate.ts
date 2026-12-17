import { z } from "zod";

// A generous upper bound on paste size. Large enough never to reject a
// legitimate paste, small enough to prevent a single request from storing
// an unbounded blob in Redis.
export const MAX_CONTENT_LENGTH = 400_000; // characters

// Upper bounds on the numeric options. These are well below Number.MAX_SAFE_INTEGER,
// so the .max() checks also reject unsafe-large integers that would otherwise slip
// past .int() (e.g. 2**60 is an integer but not meaningfully a view count). A year
// of TTL and a million views are far more than any real paste needs.
export const MAX_TTL_SECONDS = 31_536_000; // 365 days
export const MAX_VIEWS = 1_000_000;

// Validation rules for creating a paste:
// - content: a string, non-empty after trimming, within MAX_CONTENT_LENGTH.
//   The ORIGINAL (untrimmed) content is preserved for storage.
// - ttl_seconds / max_views: optional integers in [1, max].
// - .strict(): unknown properties are rejected.
//
// This rejects: content "" or whitespace-only, over-length content, content
// that is not a string (null, true, numbers); ttl_seconds / max_views given as
// "5" (string), 1.5 (non-integer), 0 or negative, over the cap, an unsafe-large
// integer, null, true; and any extra keys.
export const createPasteSchema = z
  .object({
    content: z
      .string({ required_error: "content is required", invalid_type_error: "content must be a string" })
      .max(MAX_CONTENT_LENGTH, { message: `content must be at most ${MAX_CONTENT_LENGTH} characters` })
      .refine((s) => s.trim().length > 0, { message: "content must be a non-empty string" }),
    ttl_seconds: z.number().int().min(1).max(MAX_TTL_SECONDS).optional(),
    max_views: z.number().int().min(1).max(MAX_VIEWS).optional(),
  })
  .strict();

export type CreatePasteInput = z.infer<typeof createPasteSchema>;
