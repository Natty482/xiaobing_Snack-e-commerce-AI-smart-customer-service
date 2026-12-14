import { z } from 'zod';

const semverSchema = z.string().regex(/^\d+\.\d+\.\d+$/, '版本必须是 x.y.z 格式');
const skillIdSchema = z.string().regex(/^[a-z0-9-]+$/, 'Skill ID 只能包含小写字母、数字和短横线');
const toolIdSchema = z.string().regex(/^[a-z0-9_]+$/, 'Tool ID 只能包含小写字母、数字和下划线');
const jsonObjectSchema = z.record(z.string(), z.unknown());

export const skillMetadataSchema = z.object({
  id: skillIdSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  enabled: z.boolean(),
  model: z.string().min(1),
  temperature: z.number().min(0).max(2),
  maxTokens: z.number().int().positive(),
  requiredTools: z.array(z.string()),
  version: semverSchema,
  filePath: z.string().min(1),
});

export const skillSchema = skillMetadataSchema.extend({
  systemPrompt: z.string().min(1),
});

export const skillUpdateSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  enabled: z.boolean().optional(),
  model: z.string().min(1).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().positive().optional(),
  requiredTools: z.array(z.string()).optional(),
  version: semverSchema.optional(),
  filePath: z.string().min(1).optional(),
  content: z.string().min(1).optional(),
  changeNote: z.string().trim().min(1).max(200).optional(),
});

export const skillPatchSchema = z.object({
  enabled: z.boolean(),
}).strict();

export const skillVersionSchema = skillMetadataSchema.extend({
  id: z.string().min(1),
  skillId: skillIdSchema,
  content: z.string(),
  createdAt: z.iso.datetime(),
  changeNote: z.string().min(1),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
});

export const toolDefinitionSchema = z.object({
  id: toolIdSchema,
  name: z.string().min(1),
  description: z.string().min(1),
  inputSchema: jsonObjectSchema,
  outputSchema: jsonObjectSchema,
  outputExample: z.json(),
  enabled: z.boolean(),
  testable: z.boolean(),
  source: z.string().min(1),
  version: semverSchema,
});

export type SkillMetadata = z.infer<typeof skillMetadataSchema>;
export type Skill = z.infer<typeof skillSchema>;
export type SkillVersion = z.infer<typeof skillVersionSchema>;
export type ToolDefinition = z.infer<typeof toolDefinitionSchema>;

export class RegistryInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RegistryInputError';
  }
}

export const skillMetadataListSchema = z.array(skillMetadataSchema);
export const skillVersionListSchema = z.array(skillVersionSchema);
export const toolDefinitionListSchema = z.array(toolDefinitionSchema);

export function isCursorPageParams(value: string): boolean {
  return value === 'current' || /^version-/.test(value);
}
