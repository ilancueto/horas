import { z } from 'zod'

export const day = z.iso.date()
const id = z.uuid()
const minute = z.number().int().min(0).max(1439)
const duration = z.number().int().min(0).max(1440)
const compSince = day.nullable()
const compOpeningDays = z.number().int().min(0).max(999)
const compOpeningMinutes = z.number().int().min(0).max(479)
export const compOpeningCentihours = z.number().int().min(0).max(799_999).nullable()
// Horario de verano: modo por fechas (por defecto), siempre verano o siempre normal.
export const scheduleModes = ['dates', 'summer', 'normal'] as const
export const settingsSchema = z.object({
  start: minute,
  end: minute,
  breakMinutes: duration,
  saturday: minute,
  early: z.enum(['extra', 'normal', 'double']),
  nonWorking: z.boolean(),
  closing: z.number().int().min(1).max(28),
  annualLeave: z.number().int().min(0).max(366),
  lockClosed: z.boolean(),
  theme: z.enum(['auto', 'light', 'dark']),
  format: z.enum(['clock', 'decimal', 'both']),
  onboarded: z.boolean(),
  dailyReminder: z.boolean(),
  reminderTime: minute,
  closingReminder: z.number().int().min(0).max(14),
  compSince: compSince.default(null),
  compOpeningDays: compOpeningDays.default(0),
  compOpeningMinutes: compOpeningMinutes.default(0),
  compOpeningCentihours: compOpeningCentihours.default(null),
  // `start` y `end` son la franja de horas normales del horario normal (07:45 a 16:45).
  // Los datos guardados antes del verano no traen estos campos y toman estos valores.
  scheduleMode: z.enum(scheduleModes).default('dates'),
  summerFrom: day.default('2026-12-02'),
  summerTo: day.nullable().default(null),
  summerStart: minute.default(420),
  summerEnd: minute.default(960),
})
export const defaults: Settings = {
  start: 465,
  end: 1005,
  breakMinutes: 60,
  saturday: 780,
  early: 'extra',
  nonWorking: false,
  closing: 14,
  annualLeave: 14,
  lockClosed: true,
  theme: 'auto',
  format: 'both',
  onboarded: false,
  dailyReminder: false,
  reminderTime: 1080,
  closingReminder: 0,
  compSince: null,
  compOpeningDays: 0,
  compOpeningMinutes: 0,
  compOpeningCentihours: null,
  scheduleMode: 'dates',
  summerFrom: '2026-12-02',
  summerTo: null,
  summerStart: 420,
  summerEnd: 960,
}
export type Settings = z.infer<typeof settingsSchema>
export const rulesId = '30000000-0000-4000-8000-000000000001'
// El saldo inicial es opcional y sin default en las reglas sincronizadas: un registro
// escrito por una versión vieja no lo trae y así no pisa el valor local en readSettings.
export const rulesSchema = settingsSchema
  .pick({
    start: true,
    end: true,
    breakMinutes: true,
    saturday: true,
    early: true,
    nonWorking: true,
    closing: true,
    annualLeave: true,
    lockClosed: true,
  })
  .extend({
    compSince: compSince.optional(),
    compOpeningDays: compOpeningDays.optional(),
    compOpeningMinutes: compOpeningMinutes.optional(),
    compOpeningCentihours: compOpeningCentihours.optional(),
    // Opcionales por lo mismo: una versión vieja no los trae y no debe pisar los locales.
    scheduleMode: z.enum(scheduleModes).optional(),
    summerFrom: day.optional(),
    summerTo: day.nullable().optional(),
    summerStart: minute.optional(),
    summerEnd: minute.optional(),
  })
export const rulesRecordSchema = rulesSchema
  .extend({ id })
  .refine(
    (rules) =>
      rules.start < rules.end &&
      (rules.summerStart === undefined ||
        rules.summerEnd === undefined ||
        rules.summerStart < rules.summerEnd) &&
      (!rules.summerFrom || !rules.summerTo || rules.summerTo >= rules.summerFrom),
  )
/** Motivo por el que unos ajustes completos no se pueden guardar, o null si están bien. */
export function settingsProblem(s: Settings) {
  if (s.start >= s.end) return 'La salida habitual tiene que ser posterior a la entrada.'
  if (s.summerStart >= s.summerEnd)
    return 'La salida del horario de verano tiene que ser posterior a la entrada.'
  if (s.summerTo !== null && s.summerTo < s.summerFrom)
    return 'El verano no puede terminar antes de empezar. Revisá las fechas.'
  return null
}
export type RulesRecord = z.infer<typeof rulesRecordSchema>
export const periodSchema = z
  .object({
    id,
    from: day,
    to: day,
    status: z.enum(['Abierto', 'Enviado a RRHH', 'Pagado']),
    excel: z
      .object({ normal: z.number(), extra: z.number(), double: z.number(), total: z.number() })
      .optional(),
  })
  .refine((p) => p.from <= p.to)
  .refine((p) => p.from.slice(0, 4) >= '1900' && p.to.slice(0, 4) <= '2199')
export const entrySchema = z.object({
  id,
  date: day,
  start: minute.nullable(),
  end: minute.nullable(),
  breakMinutes: duration,
  guard: z.boolean(),
  notes: z.string(),
})
export const compSchema = z.object({ id, earned: day, reason: z.string(), taken: day.nullable() })
export const leaveKinds = ['vacaciones', 'enfermedad', 'mudanza', 'otra'] as const
export type LeaveKind = (typeof leaveKinds)[number]
export const leaveLabels: Record<LeaveKind, { label: string; short: string }> = {
  vacaciones: { label: 'Vacaciones', short: 'Vac' },
  enfermedad: { label: 'Licencia por enfermedad', short: 'Enf' },
  mudanza: { label: 'Licencia por mudanza', short: 'Mud' },
  otra: { label: 'Otra licencia', short: 'Lic' },
}
export const leaveSchema = z
  .object({
    id,
    kind: z.enum(leaveKinds).default('vacaciones'),
    from: day,
    to: day,
    notes: z.string(),
  })
  .refine((p) => p.from <= p.to)
export const holidaySchema = z.object({
  id,
  date: day,
  name: z.string().min(1),
  kind: z.enum(['feriado', 'no laborable', 'puente']),
})
export const collections = {
  periods: periodSchema,
  entries: entrySchema,
  comps: compSchema,
  leaves: leaveSchema,
  holidays: holidaySchema,
}
export type Collection = keyof typeof collections
export type Item<C extends Collection = Collection> = z.infer<(typeof collections)[C]>
export type Period = Item<'periods'>
export type Entry = Item<'entries'>
export type Holiday = Item<'holidays'>
export const ledgerSchema = z.object({
  periods: z.array(periodSchema),
  entries: z.array(entrySchema),
  comps: z.array(compSchema),
  leaves: z.array(leaveSchema),
  holidays: z.array(holidaySchema),
})
export type Ledger = z.infer<typeof ledgerSchema>
export const emptyLedger: Ledger = { periods: [], entries: [], comps: [], leaves: [], holidays: [] }
export const privateSchema = z.object({
  rate: z.number().nonnegative().nullable(),
  receipt: z.record(
    z.string(),
    z.object({
      extra: z.number().nonnegative().nullable(),
      double: z.number().nonnegative().nullable(),
    }),
  ),
})
export type PrivateData = z.infer<typeof privateSchema>
export const emptyPrivate: PrivateData = { rate: null, receipt: {} }
export const periodId = (date: string) => '20000000-0000-4000-8000-0000' + date.replaceAll('-', '')
export function blankEntry(date: string, settings: Settings): Entry {
  return {
    id: '10000000-0000-4000-8000-0000' + date.replaceAll('-', ''),
    date,
    start: null,
    end: null,
    notes: '',
    guard: false,
    breakMinutes: settings.breakMinutes,
  }
}
