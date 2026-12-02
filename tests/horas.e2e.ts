import { expect, test, type Page, type TestInfo } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import AxeBuilder from '@axe-core/playwright'

const workbook = 'Registro_de_horas_actualizado.xlsx'
const date = '2026-11-24'
async function setClock(page: Page) {
  await page.clock.setFixedTime(new Date(date + 'T15:00:00Z'))
}
async function start(page: Page) {
  await setClock(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Empezar de cero' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'Guardar período' }).click()
  await expect(page.getByRole('heading', { name: 'Jornadas' })).toBeVisible()
}
const nav = (page: Page, name: string) =>
  page.getByRole('navigation').filter({ visible: true }).getByRole('button', { name, exact: true })
const close = (page: Page) =>
  page.getByRole('dialog').getByRole('button', { name: 'Cerrar', exact: true }).click()
const download = async (page: Page, label: string) => {
  const pending = page.waitForEvent('download')
  await page.getByRole('button', { name: label, exact: true }).click()
  return pending
}
async function capture(page: Page, info: TestInfo, name: string) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  )
  await page.screenshot({ path: info.outputPath(name + '.png'), animations: 'disabled' })
}
test('al abrir lleva a la jornada actual y la marca como Hoy', async ({ page }) => {
  await start(page)
  await page.clock.setFixedTime(new Date('2026-12-12T15:00:00Z'))
  await page.reload()

  const currentDay = page
    .getByRole('region', { name: 'Jornadas' })
    .locator('[aria-current="date"]:visible')
  await expect(currentDay).toContainText('12')
  await expect(currentDay.getByText('Hoy', { exact: true })).toBeVisible()
  await expect(currentDay).toBeInViewport({ ratio: 1 })
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Chrome puede restaurar la página desde su caché de navegación.
  await page.evaluate(() => {
    window.scrollTo(0, 0)
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }))
  })
  await expect(currentDay).toBeInViewport({ ratio: 1 })
})
test('importa el Excel de referencia y lo vuelve a importar sin duplicar', async ({ page }) => {
  test.skip(!existsSync(workbook), 'La planilla original se guarda fuera de Git.')
  await setClock(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Importar mi Excel' }).click()
  await page.getByLabel('Planilla de registro').setInputFiles(workbook)
  await expect(page.getByText(/2 períodos · 49 jornadas con datos/)).toBeVisible()
  await expect(page.getByRole('row', { name: /Pago nov 26/ })).toContainText(
    '160 / 10,42 / 1 / 171,42',
  )
  await expect(page.getByRole('row', { name: /Pago dic 26/ })).toContainText(
    '40 / 9,66 / 13 / 62,66',
  )
  await page.getByRole('button', { name: 'Confirmar importación' }).click()
  await expect(page.getByRole('region', { name: 'Totales del período' })).toContainText('22,66 h')
  await expect(
    page.getByRole('combobox', { name: 'Seleccionar período' }).locator('option'),
  ).toHaveCount(2)
  await nav(page, 'Más').click()
  await page.getByRole('button', { name: 'Importar mi Excel' }).click()
  await page.getByLabel('Planilla de registro').setInputFiles(workbook)
  await page.getByRole('button', { name: 'Confirmar importación' }).click()
  await expect(
    page.getByRole('combobox', { name: 'Seleccionar período' }).locator('option'),
  ).toHaveCount(2)
})
test('carga jornadas, guardia y ausencias, descarga XLSX/PDF/JSON y restaura', async ({
  page,
}, info) => {
  const mobile = info.project.name === 'celular'
  await start(page)
  await page.getByRole('button', { name: 'Cargar hoy' }).click()
  await page.getByRole('button', { name: 'Horario estándar' }).click()
  await page.getByRole('dialog').getByLabel('Guardia').check()
  await page.getByRole('button', { name: 'Guardar jornada' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  if (mobile) {
    await page.getByRole('button', { name: 'Editar jornada ' + date }).click()
    await page.getByLabel('Salida', { exact: true }).fill('1720')
    await page.getByLabel('Notas', { exact: true }).fill('Prueba de jornada')
    await page.getByRole('button', { name: 'Guardar jornada' }).click()
  } else {
    await page.getByLabel('Salida ' + date).fill('1720')
    await page.getByLabel('Salida ' + date).press('Tab')
    await page.getByLabel('Notas ' + date).fill('Prueba de jornada')
    await page.getByLabel('Notas ' + date).press('Tab')
  }
  const totals = page.getByRole('region', { name: 'Totales del período' })
  await expect(totals).toContainText('Horas extra')
  await expect(totals).toContainText('0:35')
  await expect(totals).not.toContainText('Normales')
  await expect(totals).toContainText(/días? trabajados?/)
  await nav(page, 'Más').click()
  await page.getByRole('button', { name: 'Compensatorio', exact: true }).click()
  await page.getByRole('button', { name: 'Agregar compensatorio' }).click()
  await page.getByLabel('Fecha ganada').fill('2026-11-23')
  await page.getByLabel('Motivo').fill('Prueba de compensatorio')
  await page.getByLabel('Tomado', { exact: true }).check()
  await page.getByLabel('Fecha tomado').fill(date)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('ya tiene horas')
  await page.getByLabel('Fecha tomado').fill('2026-11-25')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Prueba de compensatorio')).toBeVisible()
  await nav(page, 'Período').click()
  await expect(page.getByText('Comp', { exact: true }).filter({ visible: true })).toHaveCount(1)
  await nav(page, 'Más').click()
  await page.getByRole('button', { name: 'Vacaciones', exact: true }).click()
  await page.getByRole('button', { name: 'Agregar vacaciones' }).click()
  await page.getByLabel('Desde', { exact: true }).fill('2026-11-26')
  await page.getByLabel('Hasta', { exact: true }).fill('2026-11-27')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await nav(page, 'Período').click()
  await expect(page.getByText('Vac', { exact: true }).filter({ visible: true })).toHaveCount(2)
  await nav(page, mobile ? 'Resumen' : 'Resumen anual').click()
  await expect(page.getByText('Horas extra del año')).toBeVisible()
  const absences = page.getByRole('region', { name: 'Ausencias del año' })
  const absence = (label: string) =>
    absences.getByRole('listitem').filter({ hasText: label }).locator('strong')
  // Las vacaciones futuras del año cuentan; el franco del 2026-11-25 es posterior a hoy (24/11).
  await expect(absence('Vacaciones')).toHaveText('2 días')
  await expect(absence('Francos tomados')).toHaveText('0')
  await nav(page, 'Período').click()
  await page.getByRole('button', { name: 'Conciliar recibo' }).click()
  await page.getByLabel('Horas al 50% pagadas').fill('2')
  await expect(page.getByRole('dialog').getByRole('status')).toContainText('1,42')
  await page.getByRole('button', { name: 'Guardar conciliación' }).click()
  await page.getByRole('button', { name: 'Resumen para RRHH' }).click()
  const pdf = await download(page, 'PDF de extras')
  expect(
    readFileSync((await pdf.path())!)
      .subarray(0, 4)
      .toString(),
  ).toBe('%PDF')
  await close(page)
  await nav(page, 'Más').click()
  const xlsx = await download(page, 'Exportar XLSX')
  expect(
    readFileSync((await xlsx.path())!)
      .subarray(0, 2)
      .toString(),
  ).toBe('PK')
  const json = await download(page, 'Backup JSON')
  const path = (await json.path())!
  const snapshot = JSON.parse(readFileSync(path, 'utf8'))
  expect(snapshot.ledger.entries[0].guard).toBe(true)
  expect(snapshot.privateData).toBeUndefined()
  await page.getByLabel('Restaurar backup').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: readFileSync(path),
  })
  await expect(page.getByRole('dialog', { name: 'Restaurar backup' })).toBeVisible()
  await download(page, 'Descargar backup y restaurar')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await nav(page, 'Período').click()
  const restored = page.getByRole('region', { name: 'Totales del período' })
  await expect(restored).toContainText('0:35')
  await expect(restored).toContainText('1 día trabajado')
  await expect(restored).not.toContainText('0 días trabajados')
})
test('carga licencias por tipo', async ({ page }) => {
  await start(page)
  await nav(page, 'Más').click()
  await page.getByRole('button', { name: 'Licencias', exact: true }).click()
  await page.getByRole('button', { name: 'Agregar licencia' }).click()
  await page.getByLabel('Tipo', { exact: true }).selectOption({ label: 'Otra licencia' })
  await page.getByLabel('Desde', { exact: true }).fill('2026-11-26')
  await page.getByLabel('Hasta', { exact: true }).fill('2026-11-26')
  await page.getByLabel('Notas', { exact: true }).fill('')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Contá el motivo en las notas.')).toBeVisible()
  await page.getByLabel('Notas', { exact: true }).fill('Trámite')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByText('Otra licencia', { exact: true })).toBeVisible()
  for (const theme of ['light', 'dark'] as const) {
    await nav(page, 'Más').click()
    await page.getByRole('button', { name: 'Ajustes', exact: true }).click()
    await page.getByLabel('Tema').selectOption(theme)
    await page.getByRole('button', { name: 'Guardar ajustes' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await nav(page, 'Período').click()
    await expect(page.getByText('Lic', { exact: true }).filter({ visible: true })).toHaveCount(1)
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
  }
})
for (const orientation of ['vertical', 'horizontal'] as const) {
  test(`mantiene visible el editor con el teclado móvil en ${orientation}`, async ({
    page,
  }, info) => {
    test.skip(info.project.name !== 'celular')
    const horizontal = orientation === 'horizontal'
    if (horizontal) await page.setViewportSize({ width: 844, height: 390 })
    const height = horizontal ? 212 : 320
    const top = 36
    await start(page)
    await page.getByRole('button', { name: 'Cargar hoy' }).click()
    const dialog = page.getByRole('dialog')
    const entrada = dialog.getByRole('textbox', { name: 'Entrada' })
    await entrada.fill('0800')
    await page.evaluate(
      ({ height, top }) => {
        const viewport = window.visualViewport!
        Object.defineProperties(viewport, {
          height: { configurable: true, value: height },
          offsetTop: { configurable: true, value: top },
        })
        viewport.dispatchEvent(new Event('resize'))
      },
      { height, top },
    )
    await expect
      .poll(() => dialog.evaluate((element) => element.getBoundingClientRect().bottom))
      .toBeLessThanOrEqual(height + top + 1)
    const salida = dialog.getByRole('textbox', { name: 'Salida' })
    await salida.fill('1000')
    const descanso = dialog.getByLabel('Descanso (min)')
    await descanso.fill('0')
    await expect
      .poll(() =>
        descanso.evaluate((input, visibleBottom) => {
          const label = input.closest('label')!.getBoundingClientRect()
          const header = input.closest('dialog')!.querySelector('header')!.getBoundingClientRect()
          return label.top >= header.bottom && label.bottom <= visibleBottom
        }, height + top),
      )
      .toBe(true)
    await dialog.getByRole('button', { name: 'Guardar jornada' }).click()
    await expect(dialog).toHaveCount(0)
    await page.evaluate(() => {
      const viewport = window.visualViewport!
      Reflect.deleteProperty(viewport, 'height')
      Reflect.deleteProperty(viewport, 'offsetTop')
    })
    await page.getByRole('button', { name: 'Cargar hoy' }).click()
    await expect(dialog.getByRole('textbox', { name: 'Entrada' })).toHaveValue('08:00')
    await expect(dialog.getByRole('textbox', { name: 'Salida' })).toHaveValue('10:00')
  })
}
test('el calendario angosto contiene las horas y mantiene el desplazamiento táctil', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'celular')
  await page.setViewportSize({ width: 320, height: 700 })
  await start(page)
  await page.getByRole('button', { name: 'Cargar hoy' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Entrada', { exact: true }).fill('0800')
  await dialog.getByLabel('Salida', { exact: true }).fill('1815')
  await dialog.getByLabel('Descanso (min)').fill('0')
  await dialog.getByLabel('Guardia').check()
  await dialog.getByRole('button', { name: 'Guardar jornada' }).click()
  await expect(dialog).toHaveCount(0)
  await nav(page, 'Calendario').click()
  const today = page.getByRole('button', { name: /24\/11\/2026 · 10:15 horas/ })
  await expect(today).toHaveAttribute('aria-current', 'date')
  await expect(today.getByText('Guardia', { exact: true })).toBeVisible()
  const geometry = await today.evaluate((cell) => {
    const { left, right } = cell.getBoundingClientRect()
    return [...cell.querySelectorAll('strong, .hours, .badge')].every((child) => {
      const bounds = child.getBoundingClientRect()
      return bounds.left >= left + 1 && bounds.right <= right - 1
    })
  })
  expect(geometry).toBe(true)
  await expect(page.locator('html')).toHaveCSS('touch-action', 'pan-x pan-y')
  await today.click()
  await expect(dialog).toHaveCSS('touch-action', 'pan-x pan-y')
})
test('muestra saldos de francos y vacaciones', async ({ page }) => {
  await start(page)
  await nav(page, 'Saldos').click()
  const comps = page.getByRole('region', { name: 'Francos compensatorios' })
  await expect(comps).toContainText('0 francos disponibles')
  await nav(page, 'Más').click()
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click()
  const opening = page.getByLabel('Saldo inicial (horas decimales)')
  // Es una carga única: viene plegado.
  await expect(opening).toBeHidden()
  await page.getByText('Saldo inicial de compensatorios').click()
  await opening.fill('25:51')
  await page.getByRole('button', { name: 'Guardar ajustes' }).click()
  await expect(page.getByText('Ingresá las horas con hasta dos decimales.')).toBeVisible()
  await opening.fill('25,51')
  await expect(page.getByText('3 francos completos · 1,51 h restantes')).toBeVisible()
  await page.getByRole('button', { name: 'Guardar ajustes' }).click()
  await expect(page.getByText('Elegí la fecha del saldo inicial.')).toBeVisible()
  await page.getByLabel('Fecha del saldo inicial').fill('2026-11-22')
  await page.getByRole('button', { name: 'Guardar ajustes' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await nav(page, 'Calendario').click()
  await page.getByRole('button', { name: '22/11/2026', exact: true }).click()
  await page.getByLabel('Entrada', { exact: true }).fill('0800')
  await page.getByLabel('Salida', { exact: true }).fill('1000')
  await page.getByLabel('Salida', { exact: true }).press('Tab')
  await page.getByLabel('Descanso (min)').fill('0')
  await page.getByRole('button', { name: 'Guardar jornada' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await nav(page, 'Saldos').click()
  await expect(comps).toContainText('3 francos disponibles')
  await expect(comps).toContainText('Saldo actual 27,51 h')
  await expect(comps).toContainText('faltan 4,49 h')
  await expect(comps.locator('dl')).toBeHidden()
  await comps.getByRole('tab', { name: 'Detalle' }).click()
  await expect(
    comps.locator('dl > div').filter({ hasText: 'Saldo inicial' }).locator('dd'),
  ).toHaveText('25,51 h')
  await expect(comps.locator('dl > div').filter({ hasText: 'Ganadas' }).locator('dd')).toHaveText(
    '+2 h',
  )
  await comps.getByRole('tab', { name: 'Resumen' }).click()
  await expect(
    page.getByRole('progressbar', { name: 'Progreso hacia el próximo franco' }),
  ).toHaveAttribute('value', '210.6')
  await page.getByRole('button', { name: 'Registrar franco tomado' }).click()
  await expect(page.getByLabel('Tomado', { exact: true })).toBeChecked()
  await expect(page.getByLabel('Fecha ganada')).toHaveValue('2026-11-22')
  await page.getByLabel('Fecha tomado').fill('2026-11-23')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(comps).toContainText('2 francos disponibles')
  await expect(comps).toContainText('Saldo actual 19,51 h')
  await comps.getByRole('tab', { name: 'Detalle' }).click()
  await expect(comps.locator('dl > div').filter({ hasText: 'Tomadas' }).locator('dd')).toHaveText(
    '−8 h',
  )
  const leaves = page.getByRole('region', { name: 'Vacaciones', exact: true })
  await expect(leaves.getByLabel('Año de vacaciones')).toHaveValue('2026')
  await expect(leaves).toContainText('14 días disponibles')
  await expect(leaves).toContainText('0 días tomados')
  await page.getByRole('button', { name: 'Ajustar saldo inicial' }).click()
  await expect(opening).toBeVisible()
  await expect(opening).toHaveValue('25,51')
  await close(page)
  await nav(page, 'Más').click()
  await page.getByRole('button', { name: 'Compensatorio', exact: true }).click()
  await page.getByRole('button', { name: 'Ver saldo' }).click()
  await expect(page.getByRole('heading', { name: 'Saldos', level: 1 })).toBeVisible()
  await comps.getByRole('tab', { name: 'Detalle' }).click()
  await page.getByRole('button', { name: 'Ajustar saldo inicial' }).click()
  await opening.fill('0')
  await page.getByRole('button', { name: 'Guardar ajustes' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(comps).toContainText(/Saldo actual [-−]6 h/)
  await expect(comps).toContainText('Tomaste más francos de los ganados.')
})
test('calcula el valor de las extras', async ({ page }, info) => {
  await start(page)
  await nav(page, 'Más').click()
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click()
  await page.getByLabel('Valor hora para calcular extras').check()
  await page.getByLabel('Valor hora (ARS)').fill('5000')
  await page.getByRole('button', { name: 'Guardar ajustes' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Cargar hoy' }).click()
  await page.getByRole('button', { name: 'Horario estándar' }).click()
  await page.getByLabel('Salida', { exact: true }).fill('1720')
  await page.getByLabel('Salida', { exact: true }).press('Tab')
  await page.getByRole('button', { name: 'Guardar jornada' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await nav(page, 'Período').click()
  await page.getByRole('button', { name: 'Conciliar recibo' }).click()
  await expect(page.getByRole('dialog')).toContainText('Extras estimadas del período')
  await expect(page.getByRole('dialog')).toContainText('$ 4.350,00')
  await close(page)
  await page.getByRole('button', { name: '¿Cuánto valen?' }).click()
  await expect(page.getByRole('heading', { name: 'Calculadora de extras', level: 1 })).toBeVisible()
  await expect(page.getByRole('combobox', { name: 'Período' })).toContainText('Diciembre de 2026')
  const calc = page.getByRole('region', { name: 'Resultado' })
  await expect(page.getByLabel('Valor hora', { exact: true })).toHaveValue('5000')
  await expect(page.getByText('De Ajustes · No se guarda si lo cambiás')).toBeVisible()
  await expect(calc).toContainText('0,58 h')
  await expect(calc).toContainText('$ 7.500,00')
  await expect(calc.getByRole('status')).toContainText('$ 4.350,00')
  for (const theme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: theme })
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await capture(page, info, 'calculadora-' + theme)
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
  }
  await page.getByLabel('Valor hora', { exact: true }).fill('0')
  await expect(calc.getByRole('status')).toContainText('$ 0,00')
  await expect(calc).not.toContainText('NaN')
  await page.getByLabel('Valor hora', { exact: true }).fill('')
  await expect(calc.getByRole('status')).toContainText('$ 0,00')
  await expect(calc).not.toContainText('NaN')
  await nav(page, 'Más').click()
  await page.getByRole('button', { name: 'Calculadora de extras' }).click()
  await expect(page.getByLabel('Valor hora', { exact: true })).toHaveValue('5000')
  await nav(page, 'Más').click()
  await page.getByRole('button', { name: 'Ajustes', exact: true }).click()
  await expect(page.getByLabel('Valor hora (ARS)')).toHaveValue('5000')
})
test('instalabilidad, acceso directo y recarga de producción sin conexión', async ({
  page,
  context,
}) => {
  await start(page)
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller)
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), {
          once: true,
        }),
      )
  })
  const manifest = await page.request.get('/manifest.webmanifest')
  expect((await manifest.json()).shortcuts[0].url).toBe('/?hoy=1')
  const cdp = await context.newCDPSession(page)
  const install = await cdp.send('Page.getInstallabilityErrors')
  expect(install.installabilityErrors).toEqual([])
  await context.setOffline(true)
  await page.goto('/?hoy=1')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Horario estándar' }).click()
  await page.getByRole('button', { name: 'Guardar jornada' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('region', { name: 'Totales del período' })).toContainText(
    '1 día trabajado',
  )
  await nav(page, 'Más').click()
  expect((await download(page, 'Exportar XLSX')).suggestedFilename()).toBe('Horas.xlsx')
})
test('revisa pantallas a su ancho real en ambos temas y detecta problemas de accesibilidad', async ({
  page,
}, info) => {
  await setClock(page)
  await page.goto('/')
  await capture(page, info, 'bienvenida-claro')
  await page.getByRole('button', { name: 'Empezar de cero' }).click()
  await page.getByRole('button', { name: 'Continuar' }).click()
  await page.getByRole('button', { name: 'Guardar período' }).click()
  for (const theme of ['light', 'dark'] as const) {
    await nav(page, 'Más').click()
    await page.getByRole('button', { name: 'Ajustes', exact: true }).click()
    await page.getByLabel('Tema').selectOption(theme)
    await page.getByRole('button', { name: 'Guardar ajustes' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme)
    await capture(page, info, 'mas-' + theme)
    await nav(page, 'Período').click()
    await capture(page, info, 'periodo-' + theme)
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
    await page.getByRole('button', { name: 'Cargar hoy' }).click()
    await capture(page, info, 'hoy-' + theme)
    await close(page)
    await nav(page, 'Calendario').click()
    await capture(page, info, 'calendario-' + theme)
    await nav(page, info.project.name === 'celular' ? 'Resumen' : 'Resumen anual').click()
    await expect(page.getByText('Horas extra del año')).toBeVisible()
    await expect(page.getByText('Promedio semanal de extras')).toBeVisible()
    await expect(page.getByText('Acumulado del año')).toHaveCount(0)
    const absences = page.getByRole('region', { name: 'Ausencias del año' })
    await expect(absences).toBeVisible()
    await expect(absences.getByRole('listitem')).toHaveCount(6)
    await expect(absences).toContainText('Francos ganados')
    await expect(absences).toContainText('Francos tomados')
    await expect(page.locator('.legend')).not.toContainText('Normales')
    await capture(page, info, 'anual-' + theme)
    const annual = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(annual.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
    await nav(page, 'Saldos').click()
    await expect(page.getByRole('heading', { name: 'Saldos', level: 1 })).toBeVisible()
    await expect(page.getByRole('progressbar')).toBeVisible()
    await capture(page, info, 'saldos-' + theme)
    const balances = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze()
    expect(balances.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
    for (const [label, name] of [
      ['Compensatorio', 'comp'],
      ['Vacaciones', 'vac'],
      ['Licencias', 'licencias'],
      ['Feriados', 'feriados'],
    ]) {
      await nav(page, 'Más').click()
      await page.getByRole('button', { name: label, exact: true }).click()
      await capture(page, info, name + '-' + theme)
    }
  }
})

test('solo local: la bienvenida no ofrece la nube y un enlace con clave se descarta', async ({
  page,
}) => {
  await setClock(page)
  await page.goto('/#clave=algo')
  await expect(page.getByRole('button', { name: 'Empezar de cero' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ya tengo mis datos en la nube' })).toHaveCount(0)
  expect(await page.evaluate(() => location.hash)).toBe('')
  await expect(page.getByRole('status')).toHaveCount(0)
})
