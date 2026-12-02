import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { calculate } from '../domain/hours'
import {
  defaults,
  rulesId,
  rulesRecordSchema,
  settingsProblem,
  settingsSchema,
  blankEntry,
} from '../domain/model'
import { db, getMeta, reload, saveSettings, useHours } from './db'

beforeEach(async () => {
  await db.records.clear()
  await db.queue.clear()
  await db.meta.clear()
  useHours.setState({ settings: defaults })
  await reload()
})

describe('ajustes del horario de verano', () => {
  it('los datos viejos sin estos campos siguen andando con los valores por defecto', () => {
    const { scheduleMode, summerFrom, summerTo, summerStart, summerEnd, ...viejo } = defaults
    void [scheduleMode, summerFrom, summerTo, summerStart, summerEnd]
    expect(settingsSchema.parse(viejo)).toMatchObject({
      scheduleMode: 'dates',
      summerFrom: '2026-12-02',
      summerTo: null,
      summerStart: 420,
      summerEnd: 960,
    })
  })
  it('una regla sincronizada por una versión vieja no trae los campos y no pisa los locales', () => {
    const rules = rulesRecordSchema.parse({
      id: rulesId,
      start: 465,
      end: 1005,
      breakMinutes: 60,
      saturday: 780,
      early: 'extra',
      nonWorking: false,
      closing: 14,
      annualLeave: 14,
      lockClosed: true,
    })
    expect('summerFrom' in rules).toBe(false)
    expect('scheduleMode' in rules).toBe(false)
  })
  it('las reglas rechazan un verano que termina antes de empezar o una franja al revés', () => {
    const base = { id: rulesId, ...settingsSchema.parse(defaults) }
    expect(rulesRecordSchema.safeParse({ ...base, summerTo: '2027-03-15' }).success).toBe(true)
    expect(rulesRecordSchema.safeParse({ ...base, summerTo: '2026-12-01' }).success).toBe(false)
    expect(rulesRecordSchema.safeParse({ ...base, summerStart: 960, summerEnd: 420 }).success).toBe(
      false,
    )
  })
  it('settingsProblem avisa de cada caso y el último día del verano es válido', () => {
    expect(settingsProblem(defaults)).toBeNull()
    expect(settingsProblem({ ...defaults, summerTo: '2026-12-02' })).toBeNull()
    expect(settingsProblem({ ...defaults, summerTo: '2026-12-01' })).toMatch(/verano/i)
    expect(settingsProblem({ ...defaults, summerStart: 960, summerEnd: 960 })).toMatch(/verano/i)
    expect(settingsProblem({ ...defaults, start: 1005, end: 465 })).toMatch(/habitual/i)
  })
  it('guarda y sincroniza el horario de verano como regla', async () => {
    expect(await saveSettings({ scheduleMode: 'summer', summerTo: '2027-03-15' })).toBe(true)
    const stored = await getMeta('settings', settingsSchema, defaults)
    expect(stored).toMatchObject({ scheduleMode: 'summer', summerTo: '2027-03-15' })
    expect(await db.queue.get(rulesId)).toBeDefined()
    expect((await db.queue.get(rulesId))?.data).toMatchObject({
      scheduleMode: 'summer',
      summerTo: '2027-03-15',
    })
  })
  it('compara contra el valor ya guardado: cambiar solo "desde" no puede pasar de "hasta"', async () => {
    expect(await saveSettings({ summerTo: '2027-03-15' })).toBe(true)
    // El parche trae solo "desde"; "hasta" sale de lo guardado.
    expect(await saveSettings({ summerFrom: '2027-04-01' })).toBe(false)
    expect(useHours.getState().settings.summerFrom).toBe('2026-12-02')
    expect(useHours.getState().notice).toMatch(/verano/i)
  })
  it('compara contra el valor ya guardado: cambiar solo "hasta" no puede quedar antes de "desde"', async () => {
    expect(await saveSettings({ summerFrom: '2027-01-10' })).toBe(true)
    expect(await saveSettings({ summerTo: '2027-01-09' })).toBe(false)
    expect(useHours.getState().settings.summerTo).toBeNull()
    expect(await saveSettings({ summerTo: '2027-01-10' })).toBe(true)
  })
  it('sin fecha de fin se puede guardar y borrar una fecha de fin existente', async () => {
    expect(await saveSettings({ summerTo: '2027-03-15' })).toBe(true)
    expect(await saveSettings({ summerTo: null })).toBe(true)
    expect(useHours.getState().settings.summerTo).toBeNull()
  })
})

describe('calculate usa el horario de la fecha de cada jornada', () => {
  const jornada = (date: string, start: number, end: number) => ({
    ...blankEntry(date, defaults),
    start,
    end,
    breakMinutes: 0,
  })
  it('la misma jornada 07:00 a 17:00 se calcula con el horario de su fecha', () => {
    const verano = calculate(jornada('2026-12-02', 420, 1020), defaults, new Map())
    expect(verano).toMatchObject({ normal: 540, extra: 60, double: 0 })
    const noviembre = calculate(jornada('2026-11-25', 420, 1020), defaults, new Map())
    expect(noviembre).toMatchObject({ normal: 540, extra: 15, double: 0 })
  })
  it('no hay turnos nocturnos: la salida anterior a la entrada no suma', () => {
    const noche = calculate(jornada('2026-12-05', 1320, 120), defaults, new Map())
    expect(noche).toMatchObject({ normal: 0, extra: 0, double: 0, total: 0 })
  })
})
