import { expect, test, type Page } from '@playwright/test'
import { createUser, setUpAndSignIn } from './helpers'

test.setTimeout(180_000)

// The one that `openrouter-stand-in.mjs` accepts.
const KEY = 'kunci contoh yang diterima'

/** Every text that the server sends to the page, whole answers included. */
function textsSentTo(page: Page) {
  const texts: Promise<string>[] = []
  page.on('response', (response) => {
    // A redirect has no body, and one of a page that was left cannot be read any more.
    if (response.url().includes('/assistant')) texts.push(response.text().catch(() => ''))
  })
  return () => Promise.all(texts)
}

test('a household enters its key, picks a model, finds both again, and removes the key', async ({ page }) => {
  await setUpAndSignIn(page, await createUser())
  const sent = textsSentTo(page)
  await page.goto('/assistant')
  await expect(page.locator('nav [aria-current=page]')).toHaveText('Asisten')
  await expect(page.getByText('Rumah tangga ini belum punya asisten.')).toBeVisible()
  await expect(page.getByText('Belum ada yang dipakai.')).toBeVisible()

  const field = page.getByLabel('Kunci OpenRouter', { exact: true }).and(page.locator('input'))
  await field.fill('kunci yang salah')
  await page.getByRole('button', { name: 'Simpan kunci' }).click()
  await expect(page.getByText('OpenRouter tidak menerima kunci ini.')).toBeVisible()
  await expect(field).toHaveValue('kunci yang salah')

  await field.fill(` ${KEY} `)
  await page.getByRole('button', { name: 'Simpan kunci' }).press('Space')
  await expect(page.getByText('Kunci yang berakhiran rima dipasang oleh')).toBeVisible()
  // What was typed is gone from the page.
  await expect(field).toHaveValue('')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  await expect(page.getByText('Pilih model untuk memakai asisten.')).toBeVisible()
  const save = page.getByRole('button', { name: 'Simpan model' })
  await save.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Pilih model untuk memakai asisten.' })).toBeVisible()
  const model = page.getByRole('combobox', { name: 'Model' })
  // The third one may keep prompts, so it is not offered.
  await model.fill('Contoh')
  await expect(page.getByRole('option')).toHaveCount(2)
  await expect(page.getByRole('option', { name: 'Contoh: Jambu' })).toContainText('membaca gambar · membaca PDF')
  await model.fill('awar')
  await expect(page.getByRole('option')).toHaveCount(1)
  await expect(page.getByRole('option')).toContainText('$1,50 masuk · $6,00 keluar, per sejuta token · membaca gambar')
  await page.getByRole('option', { name: 'Contoh: Mawar' }).click()
  // A clicked option focuses the input again a frame later, which would take the Space; the list is gone only after that.
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await save.press('Space')
  await expect(page.getByText('Pilih model untuk memakai asisten.')).toHaveCount(0)

  await page.reload()
  await expect(model).toHaveValue('Contoh: Mawar')
  await expect(page.getByText('Kunci yang berakhiran rima dipasang oleh')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Ganti kunci' })).toBeVisible()

  await page.getByRole('button', { name: 'Hapus kunci' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Hapus kunci' }).click()
  await dialog.getByRole('button', { name: 'Hapus kunci' }).press('Space')
  await expect(page.getByText('Rumah tangga ini belum punya asisten.')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(model).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  const texts = await sent()
  expect(texts.some((text) => text.includes('rima'))).toBe(true)
  // Neither the key nor the row that holds it sealed.
  expect(texts.filter((text) => text.includes(KEY) || text.includes('key_sealed'))).toEqual([])
})

test('the picker follows a model that was picked elsewhere', async ({ page, context }) => {
  await setUpAndSignIn(page, await createUser())
  await page.goto('/assistant')
  const model = page.getByRole('combobox', { name: 'Model' })
  const field = page.getByLabel('Kunci OpenRouter', { exact: true }).and(page.locator('input'))
  await field.fill(KEY)
  await page.getByRole('button', { name: 'Simpan kunci' }).click()
  await expect(model).toHaveValue('')

  const other = await context.newPage()
  await other.goto('/assistant')
  await other.getByRole('combobox', { name: 'Model' }).fill('awar')
  await other.getByRole('option', { name: 'Contoh: Mawar' }).click()
  await other.getByRole('button', { name: 'Simpan model' }).click()
  await expect(other.getByText('Pilih model untuk memakai asisten.')).toHaveCount(0)

  // Replacing the key brings the page up to date without loading it again.
  await field.fill(KEY)
  await page.getByRole('button', { name: 'Ganti kunci' }).click()
  await expect(model).toHaveValue('Contoh: Mawar')
})

/** The last chat request that the stand-in got. The tests of one file run one after the other, so only this file may ask. */
async function lastRequest() {
  const response = await fetch(`${process.env.OPENROUTER_URL}/last`, { headers: { Authorization: `Bearer ${KEY}` } })
  return (await response.json()) as {
    provider: object
    messages: { role: string; content: string | object[] | null; tool_calls?: object[] }[]
    plugins?: object[]
  }
}

test('a question is answered with what the assistant read, and the conversation goes on and is deleted', async ({
  page,
}) => {
  await setUpAndSignIn(page, await createUser())
  const sent = textsSentTo(page)
  await page.goto('/assistant')
  const question = page.getByLabel('Pertanyaan Anda', { exact: true }).and(page.locator('textarea'))
  await expect(page.getByText('Belum ada percakapan.')).toBeVisible()
  await expect(question).toHaveCount(0)
  await page.getByLabel('Kunci OpenRouter', { exact: true }).and(page.locator('input')).fill(KEY)
  await page.getByRole('button', { name: 'Simpan kunci' }).click()
  await page.getByRole('combobox', { name: 'Model' }).fill('awar')
  await page.getByRole('option', { name: 'Contoh: Mawar' }).click()
  await page.getByRole('button', { name: 'Simpan model' }).click()

  // A refused question stays in the field.
  const ask = page.getByRole('button', { name: 'Tanyakan' })
  await question.fill('a'.repeat(4001))
  await ask.click()
  await expect(page.getByText('Pertanyaan paling banyak 4.000 karakter.')).toBeVisible()
  await expect(question).toHaveValue('a'.repeat(4001))
  await question.fill('Buku siapa saja yang ada?')
  await ask.press('Space')
  await expect(page).toHaveURL(/\/assistant\/[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Buku siapa saja yang ada?')
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  const answer = 'Stand-in: {"taxpayers":[]}'
  await expect(page.getByText(answer)).toHaveCount(1)
  await expect(page.getByText('Dibaca: daftar wajib pajak')).toHaveCount(1)
  await expect(question).toHaveValue('')

  const first = await lastRequest()
  expect(first.provider).toEqual({ only: ['contoh'], zdr: true, data_collection: 'deny', allow_fallbacks: false })
  expect(first.messages.map(({ role }) => role)).toEqual(['system', 'user', 'assistant', 'tool'])
  expect(first.messages.at(-1)!.content).toBe('{"taxpayers":[]}')

  await question.fill('Dan sekarang?')
  await ask.press('Space')
  await expect(page.getByText(answer)).toHaveCount(2)
  await expect(question).toHaveValue('')
  // The focus stands at the new question, with its answer below.
  await expect(page.getByRole('heading', { level: 2, name: 'Anda' }).last()).toBeFocused()
  const second = await lastRequest()
  expect(second.messages.map(({ role }) => role)).toEqual(['system', 'user', 'assistant', 'user', 'assistant', 'tool'])
  expect(second.messages.slice(1, 4).map(({ content }) => content)).toEqual([
    'Buku siapa saja yang ada?',
    answer,
    'Dan sekarang?',
  ])
  expect(second.messages.filter(({ tool_calls }) => tool_calls)).toHaveLength(1)

  await page.getByRole('link', { name: 'Asisten' }).click()
  await expect(page).toHaveURL(/\/assistant$/)
  // Four calls of a cent each.
  await expect(page.getByRole('cell', { name: '$0,04' }).first()).toBeVisible()
  await question.fill('Satu lagi?')
  await ask.click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Satu lagi?')

  // From its own page, which goes with it.
  const dialog = page.getByRole('dialog')
  await page.getByRole('button', { name: 'Hapus' }).click()
  await dialog.getByRole('button', { name: 'Hapus' }).press('Space')
  await expect(page).toHaveURL(/\/assistant$/)
  await expect(page.getByRole('link', { name: 'Satu lagi?' })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  // From the list.
  await expect(page.getByRole('link', { name: 'Buku siapa saja yang ada?' })).toBeVisible()
  // As a user who has just opened it: the heading still has the focus from the deletion before.
  await page.reload()
  await page.getByRole('button', { name: 'Hapus: Buku siapa saja yang ada?' }).click()
  await dialog.getByRole('button', { name: 'Batal' }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('button', { name: 'Hapus: Buku siapa saja yang ada?' }).click()
  await dialog.getByRole('button', { name: 'Hapus' }).press('Space')
  await expect(page.getByText('Belum ada percakapan.')).toBeVisible()
  await expect(dialog).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()

  const texts = await sent()
  expect(texts.some((text) => text.includes('Stand-in:'))).toBe(true)
  expect(texts.filter((text) => text.includes(KEY))).toEqual([])
})

/** Adds a taxpayer, opens their books, and gives the address of these. */
async function newBooks(page: Page) {
  await page.goto('/households')
  const add = page.getByRole('form', { name: 'Tambah wajib pajak' })
  await add.getByLabel('Nama').fill('Toko Contoh')
  await add.getByRole('button').click()
  await expect(page.getByRole('listitem').filter({ hasText: 'Orang pribadi' })).toContainText('Toko Contoh')
  await page.goto('/books')
  await page.getByRole('link', { name: 'Toko Contoh' }).click()
  await page.getByRole('button', { name: 'Buka', exact: true }).click()
  await expect(page.getByRole('link', { name: 'Jurnal baru' })).toBeVisible()
  return new URL(page.url()).pathname
}

async function setUpAssistant(page: Page, model: string) {
  await page.goto('/assistant')
  await page.getByLabel('Kunci OpenRouter', { exact: true }).and(page.locator('input')).fill(KEY)
  await page.getByRole('button', { name: 'Simpan kunci' }).click()
  await page.getByRole('combobox', { name: 'Model' }).fill(model)
  await page.getByRole('option', { name: model }).click()
  await page.getByRole('button', { name: 'Simpan model' }).click()
}

test('what the assistant proposes fills in the form, and is stored only once the user saves it', async ({ page }) => {
  const user = await createUser()
  await setUpAndSignIn(page, user)
  const books = await newBooks(page)
  await setUpAssistant(page, 'Contoh: Mawar')
  const proposal = {
    taxpayer: books.split('/')[2],
    date: '2026-03-01',
    description: 'Asuransi mobil',
    lines: [
      { account_code: '5000', debit: '1500000', memo: 'Polis' },
      { account_code: '1000', credit: '1500000.50' },
    ],
  }
  await page
    .getByLabel('Pertanyaan Anda', { exact: true })
    .and(page.locator('textarea'))
    .fill(`usul ${JSON.stringify(proposal)}`)
  await page.getByRole('button', { name: 'Tanyakan' }).click()
  await expect(page.getByText('Stand-in: {"shown":true,"left_empty":0}')).toBeVisible()
  const line = page.getByText('Jurnal 2026-03-01: Asuransi mobil')
  await expect(line).toBeVisible()
  await expect(page.getByText('Dibaca:')).toHaveCount(0)

  await page.getByRole('link', { name: 'Periksa dan simpan' }).click()
  await expect(page.getByText('Diisi oleh asisten.')).toBeVisible()
  const entry = page.getByRole('form', { name: 'Jurnal baru' })
  const lines = entry.getByRole('row').filter({ has: page.getByLabel('Akun') })
  await expect(entry.getByLabel('Tanggal')).toHaveValue('2026-03-01')
  await expect(entry.getByLabel('Keterangan')).toHaveValue('Asuransi mobil')
  await expect(lines.nth(0).getByLabel('Akun').locator('option:checked')).toHaveText(/^5000 /)
  await expect(lines.nth(0).getByLabel('Debit')).toHaveValue('1500000.00')
  await expect(lines.nth(1).getByLabel('Akun').locator('option:checked')).toHaveText('1000 Kas')
  await expect(entry.getByText('Selisih')).toContainText('0,50')

  // Opening the form stored nothing.
  const form = page.url()
  await page.goto(books)
  await expect(page.getByText('Belum ada jurnal.')).toBeVisible()
  await page.goto(form)
  await lines.nth(1).getByLabel('Kredit').fill('1500000')
  await entry.getByRole('button', { name: 'Simpan' }).press('Space')
  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
  await expect(page.getByText(new RegExp(`^Versi 1, ${user.username}, `))).toBeVisible()
  await page.goto(books)
  await expect(page.getByRole('row').filter({ hasText: 'Asuransi mobil' })).toContainText('1.500.000,00')
})

test('a picked file goes with one question, and what is proposed from it shows as booked once it is saved', async ({
  page,
}) => {
  await setUpAndSignIn(page, await createUser())
  const books = await newBooks(page)
  await setUpAssistant(page, 'Contoh: Jambu')
  const line = { account_code: '1000', credit: '75000' }
  const proposal = {
    taxpayer: books.split('/')[2],
    date: '2026-03-02',
    description: 'Nota contoh',
    lines: [{ account_code: '5000', debit: '75000' }, line],
  }
  const question = page.getByLabel('Pertanyaan Anda', { exact: true }).and(page.locator('textarea'))
  const field = page.getByLabel('Berkas (opsional)')
  const ask = page.getByRole('button', { name: 'Tanyakan' })
  const nota = { name: 'nota.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7 nota contoh') }
  await expect(field).toHaveAccessibleDescription(/^Berkas yang Anda pilih dikirim ke model untuk satu pertanyaan ini/)

  // More than the server would take in: the browser does not send it, and the question stays.
  await question.fill(`usul ${JSON.stringify(proposal)}`)
  await field.setInputFiles({ ...nota, buffer: Buffer.alloc(22 * 1024 * 1024) })
  await ask.click()
  await expect(page.getByText('Berkas lebih besar dari 20 MB.')).toBeVisible()
  await field.setInputFiles(nota)
  await ask.click()
  await expect(page.getByText('Dengan berkas: nota.pdf')).toBeVisible()
  const conversation = page.url()
  const { messages, plugins } = await lastRequest()
  expect(messages[1].content).toEqual([
    { type: 'text', text: `usul ${JSON.stringify(proposal)}` },
    {
      type: 'file',
      file: { filename: 'nota.pdf', file_data: `data:application/pdf;base64,${nota.buffer.toString('base64')}` },
    },
  ])
  expect(plugins).toEqual([{ id: 'file-parser', pdf: { engine: 'native' } }])

  // The next question goes without it.
  await expect(question).toHaveValue('')
  await question.fill('Terima kasih')
  await ask.click()
  await expect(page.getByText('Terima kasih')).toBeVisible()
  await expect(question).toHaveValue('')
  expect(JSON.stringify(await lastRequest())).not.toContain('nota.pdf')
  await expect(page.getByText('Tampaknya sudah dicatat')).toHaveCount(0)

  await page.getByRole('link', { name: 'Periksa dan simpan' }).click()
  await expect(page.getByText('Diisi oleh asisten.')).toBeVisible()
  await expect(page.getByText('Asisten tidak menyimpan berkasnya.')).toBeVisible()
  await page.getByRole('form', { name: 'Jurnal baru' }).getByRole('button', { name: 'Simpan' }).click()
  await expect(page).toHaveURL(/\/entries\/[0-9a-f-]{36}$/)
  const entry = new URL(page.url()).pathname
  await expect(page.getByText('nota.pdf')).toHaveCount(0)
  await page.getByLabel('Tambah foto atau berkas').and(page.locator('input')).setInputFiles(nota)
  await expect(page.getByRole('link', { name: 'nota.pdf', exact: true })).toBeVisible()

  await page.goto(conversation)
  await expect(page.getByRole('link', { name: 'Tampaknya sudah dicatat: jurnal 1' })).toHaveAttribute('href', entry)

  // The file that is kept now, and a model that reads pictures only.
  await page.goto('/assistant')
  await page.getByRole('combobox', { name: 'Model' }).fill('Contoh: Mawar')
  await page.getByRole('option', { name: 'Contoh: Mawar' }).click()
  await page.getByRole('button', { name: 'Simpan model' }).click()
  await page.goto(entry)
  await page.getByRole('link', { name: 'Tanya asisten: nota.pdf' }).click()
  await expect(page.getByText('Berkas: nota.pdf')).toBeVisible()
  await expect(field).toHaveCount(0)
  await question.fill('Apa ini?')
  await ask.click()
  await expect(page.getByText('Model yang dipilih tidak dapat membaca berkas jenis ini')).toBeVisible()
  await expect(question).toHaveValue('Apa ini?')
  await page.getByRole('link', { name: 'Tanpa berkas ini' }).click()
  await expect(field).toBeVisible()
  await expect(page).toHaveURL(/\/assistant$/)
})
