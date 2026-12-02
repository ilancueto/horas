import { describe, expect, it } from 'vitest'
import { clasificarJornada, horarioVigente, type HorarioConfig } from './schedule'

const h = (hours: number, minutes = 0) => hours * 60 + minutes
// 02/12/2026 es miércoles, 05/12 es sábado y 06/12 es domingo.
const MIE_VERANO = '2026-12-02'
const SAB = '2026-12-05'
const DOM = '2026-12-06'
const MIE_NORMAL = '2026-11-25'
const porFechas: HorarioConfig = { scheduleMode: 'dates', summerFrom: '2026-12-02', summerTo: null }

describe('horarioVigente', () => {
  it('el verano arranca el 02/12 y el 01/12 todavía es horario normal', () => {
    expect(horarioVigente(porFechas, '2026-12-01')).toMatchObject({
      verano: false,
      ini: h(7, 45),
      fin: h(16, 45),
    })
    expect(horarioVigente(porFechas, '2026-12-02')).toMatchObject({
      verano: true,
      ini: h(7),
      fin: h(16),
    })
  })
  it('sin fecha de fin, el verano sigue', () => {
    expect(horarioVigente(porFechas, '2027-02-20').verano).toBe(true)
  })
  it('con fecha de fin, el último día todavía es verano y el siguiente es normal', () => {
    const config = { ...porFechas, summerTo: '2027-03-15' }
    expect(horarioVigente(config, '2027-03-15').verano).toBe(true)
    expect(horarioVigente(config, '2027-03-16').verano).toBe(false)
  })
  it('"siempre verano" y "siempre normal" ignoran las fechas', () => {
    const verano = { ...porFechas, scheduleMode: 'summer' as const }
    const normal = { ...porFechas, scheduleMode: 'normal' as const, summerTo: '2027-03-15' }
    expect(horarioVigente(verano, '2020-01-01').verano).toBe(true)
    expect(horarioVigente(normal, '2026-12-20').verano).toBe(false)
    expect(horarioVigente(normal, '2026-12-20')).toMatchObject({ ini: h(7, 45), fin: h(16, 45) })
  })
  it('decide por la fecha de la jornada, no por la de hoy', () => {
    // Una jornada de noviembre es normal aunque se mire en pleno verano.
    expect(horarioVigente(porFechas, MIE_NORMAL).verano).toBe(false)
  })
  it('usa la franja editada y, si falta una hora, la de por defecto', () => {
    const config = { ...porFechas, summerStart: h(6, 30), summerEnd: undefined, start: h(8) }
    expect(horarioVigente(config, MIE_VERANO)).toMatchObject({ ini: h(6, 30), fin: h(16) })
    expect(horarioVigente(config, MIE_NORMAL)).toMatchObject({ ini: h(8), fin: h(16, 45) })
  })
  it('sin ningún dato usa los valores por defecto (datos viejos)', () => {
    expect(horarioVigente({}, '2026-12-02')).toMatchObject({ verano: true, ini: h(7), fin: h(16) })
    expect(horarioVigente({}, '2026-12-01').verano).toBe(false)
  })
  it('el texto describe la franja y las reglas del día', () => {
    const { texto } = horarioVigente(porFechas, MIE_VERANO)
    expect(texto).toContain('07:00 a 16:00')
    expect(texto).toContain('al 50 %')
    expect(texto).toContain('13:00')
    expect(texto).toContain('al 100 %')
  })
})

describe('clasificarJornada', () => {
  it('miércoles de verano 07:00 a 16:00: todo normal', () => {
    expect(clasificarJornada(MIE_VERANO, h(7), h(16), porFechas)).toEqual({
      normal: 540,
      r50: 0,
      r100: 0,
    })
  })
  it('miércoles de verano 07:00 a 18:00: 540 normales y 120 al 50 %', () => {
    expect(clasificarJornada(MIE_VERANO, h(7), h(18), porFechas)).toEqual({
      normal: 540,
      r50: 120,
      r100: 0,
    })
  })
  it('miércoles de verano 06:00 a 16:00: lo anterior a la entrada no se paga', () => {
    expect(clasificarJornada(MIE_VERANO, h(6), h(16), porFechas)).toEqual({
      normal: 540,
      r50: 0,
      r100: 0,
    })
  })
  it('miércoles fuera de verano 07:45 a 16:45: todo normal', () => {
    expect(clasificarJornada(MIE_NORMAL, h(7, 45), h(16, 45), porFechas)).toEqual({
      normal: 540,
      r50: 0,
      r100: 0,
    })
  })
  it('la misma jornada se clasifica distinto según el horario de su fecha', () => {
    expect(clasificarJornada(MIE_VERANO, h(7), h(17), porFechas)).toEqual({
      normal: 540,
      r50: 60,
      r100: 0,
    })
    expect(clasificarJornada(MIE_NORMAL, h(7), h(17), porFechas)).toEqual({
      normal: 540,
      r50: 15,
      r100: 0,
    })
  })
  it('sábado 08:00 a 13:00: 300 al 50 %', () => {
    expect(clasificarJornada(SAB, h(8), h(13), porFechas)).toEqual({ normal: 0, r50: 300, r100: 0 })
  })
  it('sábado 08:00 a 15:00: 300 al 50 % y 120 al 100 %', () => {
    expect(clasificarJornada(SAB, h(8), h(15), porFechas)).toEqual({
      normal: 0,
      r50: 300,
      r100: 120,
    })
  })
  it('domingo 08:00 a 12:00: 240 al 100 %', () => {
    expect(clasificarJornada(DOM, h(8), h(12), porFechas)).toEqual({ normal: 0, r50: 0, r100: 240 })
  })
  it('salida anterior a la entrada: todo en cero', () => {
    const cero = { normal: 0, r50: 0, r100: 0 }
    expect(clasificarJornada(MIE_VERANO, h(16), h(7), porFechas)).toEqual(cero)
    expect(clasificarJornada(MIE_VERANO, h(9), h(9), porFechas)).toEqual(cero)
  })
  it('el día de la semana sale de la fecha en UTC, sin depender de la zona horaria', () => {
    const zona = process.env.TZ
    try {
      for (const tz of ['Pacific/Kiritimati', 'Pacific/Pago_Pago']) {
        process.env.TZ = tz
        expect(clasificarJornada(SAB, h(8), h(15), porFechas).r100).toBe(120)
        expect(clasificarJornada(DOM, h(8), h(12), porFechas).r100).toBe(240)
      }
    } finally {
      if (zona === undefined) delete process.env.TZ
      else process.env.TZ = zona
    }
  })
})
