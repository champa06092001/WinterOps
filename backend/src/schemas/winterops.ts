import { z } from 'zod';

export const UrgentNeedSchema = z.enum(['blankets', 'shelter', 'food', 'medical']);
export const IncidentStatusSchema = z.enum(['open', 'assigned', 'resolved']);
export const SeverityLevelSchema = z.enum(['low', 'medium', 'high', 'critical']);
export const HazardTypeSchema = z.enum(['cold_wave', 'dense_fog', 'winter_storm']);
export const PlanStatusSchema = z.enum([
  'AWAITING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'EXECUTED',
]);

export const IncidentCreateSchema = z.object({
  districtId: z.string().min(1),
  reportedBy: z.enum(['citizen', 'volunteer', 'authority']),
  reporterName: z.string().max(120).optional().default('Anonymous Field Reporter'),
  locationNote: z.string().min(3).max(500),
  peopleAffected: z.coerce.number().int().min(1).max(100000),
  urgentNeeds: z.array(UrgentNeedSchema).min(1).default(['blankets']),
});

export const IncidentStatusUpdateSchema = z.object({
  status: IncidentStatusSchema,
});

export const StockAdjustSchema = z.object({
  shelterId: z.string().min(1),
  blanketsDelta: z.coerce.number().int().default(0),
  foodDelta: z.coerce.number().int().default(0),
  occupancyDelta: z.coerce.number().int().default(0),
  volunteersDelta: z.coerce.number().int().default(0),
});

export const SimulatePipelineSchema = z.object({
  districtId: z.string().min(1),
});

export const StatePipelineSchema = z.object({
  simulateColdWave: z.boolean().optional().default(false),
});

export const AddDistrictSchema = z.object({
  name: z.string().min(2).max(120),
});

export const ApprovePlanSchema = z.object({
  approverName: z.string().min(1).max(120).optional().default('Cmdr. S. Mukherjee'),
  recipientEmail: z.string().email().optional(),
});

export const RejectPlanSchema = z.object({
  reason: z.string().min(1).max(300).optional().default('Manual override by duty commander'),
});

export const CleanupPlansSchema = z.object({
  scope: z.enum(['rejected', 'completed', 'all']).default('completed'),
  districtIds: z.array(z.string().min(1)).optional(),
});

export type UrgentNeed = z.infer<typeof UrgentNeedSchema>;
export type IncidentStatus = z.infer<typeof IncidentStatusSchema>;
export type SeverityLevel = z.infer<typeof SeverityLevelSchema>;
export type HazardType = z.infer<typeof HazardTypeSchema>;
export type PlanStatus = z.infer<typeof PlanStatusSchema>;

export const AuthLoginSchema = z.discriminatedUnion('role', [
  z.object({
    role: z.literal('admin'),
    username: z.string().trim().min(1),
    password: z.string().min(1),
  }),
  z.object({
    role: z.literal('volunteer'),
    username: z.string().trim().min(1),
    password: z.string().min(1),
  }),
  z.object({
    role: z.literal('user'),
    name: z.string().trim().min(2),
    phone: z.string().trim().optional(),
    email: z.string().trim().optional(),
    locationName: z.string().trim().optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
  }),
]);

export const UserChatSchema = z.object({
  message: z.string().trim().min(1).max(1000),
  locationName: z.string().trim().optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
});
