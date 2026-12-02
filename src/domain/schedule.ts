import { weekday } from './dates'
import { defaults, type Settings } from './model'

/**
 * Lógica pura (sin DOM ni acceso a datos) del horario de verano y de la clasificación de horas.
 * Los minutos son minutos desde la medianoche, igual que en el resto de la app.
 *
 * Supuestos fáciles de cambiar:
 * - lunes a viernes, lo que queda después de la salida va al 50 %;
 * - lo anterior a la entrada no se paga (no suma nada);
 * - sábado, después del límite (por defecto 13:00) va al 100 %.
 * No hay turnos nocturnos: una salida igual o anterior a la entrada da todo en cero.
 *
 * Feriados: esta función los trata como un día común. Hoy `calculate()` (hours.ts) los resuelve
 * antes de llamar acá y los suma al 100 %. Si cambia la regla, se toca ahí, no en esta función.
 */
export type HorarioConfig = Partial<
  Pick<
    Settings,
    | 'scheduleMode'
    | 'summerFrom'
    | 'summerTo'
    | 'summerStart'
    | 'summerEnd'
    | 'start'
    | 'end'
    | 'saturday'
  >
>
export type HorarioVigente = { verano: boolean; ini: number; fin: number; texto: string }
export type Minutos = { normal: number; r50: number; r100: number }

export const etiquetaHorario = (verano: boolean) =>
  verano ? 'Horario de verano' : 'Horario normal'

const hora = (minutes: number) =>
  String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
const overlap = (from: number, to: number, a: number, b: number) =>
  Math.max(0, Math.min(to, b) - Math.max(from, a))

/** Horario que rige en una fecha (YYYY-MM-DD). Una hora faltante toma la de por defecto. */
export function horarioVigente(config: HorarioConfig, fechaISO: string): HorarioVigente {
  const modo = config.scheduleMode ?? defaults.scheduleMode
  const desde = config.summerFrom ?? defaults.summerFrom
  const hasta = config.summerTo ?? null
  // El último día del verano todavía cuenta como verano.
  const verano =
    modo === 'summer' ||
    (modo === 'dates' && fechaISO >= desde && (hasta === null || fechaISO <= hasta))
  const ini = verano
    ? (config.summerStart ?? defaults.summerStart)
    : (config.start ?? defaults.start)
  const fin = verano ? (config.summerEnd ?? defaults.summerEnd) : (config.end ?? defaults.end)
  const sabado = hora(config.saturday ?? defaults.saturday)
  const texto =
    `Lunes a viernes: normales de ${hora(ini)} a ${hora(fin)}; después de la salida, al 50 %. ` +
    `Antes de la entrada no se paga. Sábado: hasta las ${sabado} al 50 % y después al 100 %. ` +
    'Domingo: todo al 100 %.'
  return { verano, ini, fin, texto }
}

/** Minutos normales, al 50 % y al 100 % de una jornada que empieza y termina el mismo día. */
export function clasificarJornada(
  fechaISO: string,
  entrada: number,
  salida: number,
  config: HorarioConfig = {},
): Minutos {
  const minutos: Minutos = { normal: 0, r50: 0, r100: 0 }
  if (!(salida > entrada)) return minutos
  const largo = salida - entrada
  // El día sale de la fecha en UTC: no depende de la zona horaria del navegador.
  const dia = weekday(fechaISO)
  if (dia === 0) {
    minutos.r100 = largo
    return minutos
  }
  if (dia === 6) {
    const hasta50 = overlap(entrada, salida, 0, config.saturday ?? defaults.saturday)
    minutos.r50 = hasta50
    minutos.r100 = largo - hasta50
    return minutos
  }
  const { ini, fin } = horarioVigente(config, fechaISO)
  const normal = overlap(entrada, salida, ini, fin)
  minutos.normal = normal
  // Lo anterior a la entrada no se paga; solo suma lo que pasa de la salida.
  minutos.r50 = overlap(entrada, salida, fin, 1440)
  return minutos
}
