import { z } from "zod";

// Validation rules for creating a paste:
// - content: must be a string that is non-empty after trimming. The ORIGINAL
//   (untrimmed) content is preserved for storage; only the emptiness check trims.
// - ttl_seconds / max_views: optional positive integers.
//
// This rejects: content "" or whitespace-only, content that is not a string
// (null, true, numbers); ttl_seconds / max_views given as "5" (string), 1.5
// (non-integer), 0 (below min), null, or true.
export const createPasteSchema = z
  .object({
    content: z
      .string({ required_error: "content is required", invalid_type_error: "content must be a string" })
      .refine((s) => s.trim().length > 0, { message: "content must be a non-empty string" }),
    ttl_seconds: z.number().int().min(1).optional(),
    max_views: z.number().int().min(1).optional(),
  })
  .strict();

export type CreatePasteInput = z.infer<typeof createPasteSchema>;
