import { z } from 'zod';
export const recordSchema = z.object({ id: z.string(), name: z.string(), status: z.string().default(''), description: z.string() }).catchall(z.json());
export type DataRecord = z.infer<typeof recordSchema>;
export const collectionNames = ['products','activities','coupons','orders','users','return-policies','logistics','faq','tickets','skills','tools','tools-config','skill-versions','runs','ratings','annotations','improvements','eval_cases','eval_batches','ab-tests','llm-config','runtime-fallback'] as const;
export const collectionSchema = z.enum(collectionNames);
export type Collection = z.infer<typeof collectionSchema>;
export const runInputSchema = z.object({ question: z.string().trim().min(2).max(500) });
export const probeSchema = z.object({ count: z.number().int().nonnegative() });
