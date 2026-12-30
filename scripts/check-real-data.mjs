// Fails when git tracks a path that looks like real data: the old books, exports, scans, dumps.
//   node scripts/check-real-data.mjs                          every tracked path
//   node scripts/check-real-data.mjs --commits <from>..<to>   every path the commits in the range added, changed or renamed
// It judges paths, never contents: that tests/fixtures/ holds invented data only is for people and reviews.
import { execFileSync } from 'node:child_process'

const DATA = new Set(
  [
    '.dbf .dat .ntx .mem .dez .mdb .accdb .dbt .ndx .cdx',
    '.csv .tsv .xls .xlsx .ods .doc .docx .odt .xlsm .xlsb',
    '.pdf .jpg .jpeg .heic .tif .tiff .bmp .gif',
    '.zip .7z .rar .tar .gz .tgz .bak .dump .sqlite .db .sqlite3 .db3 .xz .bz2 .zst',
  ].flatMap((extensions) => extensions.split(' '))
)
// git takes `..HEAD` for a range as well, an empty one, in which nothing would offend.
const TWO_SIDES = /[^.]\.{2,3}[^.]/
const IMAGES = new Set(['.png', '.webp', '.ico'])

/**
 * The rule a path breaks, or undefined when it may be tracked.
 * @param {string} file
 */
export function brokenRule(file) {
  /** @param {string[]} folders */
  const inside = (...folders) => folders.some((folder) => file.startsWith(folder))
  // `scan.pdf ` and `scan.pdf.` are scans too.
  const extension = /\.[^./]*$/.exec(file.replace(/[\s.]+$/, ''))?.[0].toLowerCase() ?? ''

  if (file.split('/').some((segment) => segment.toLowerCase().startsWith('newmf'))) {
    return 'the old books are never tracked'
  }
  if (DATA.has(extension) && !inside('tests/fixtures/')) {
    return `a ${extension} file may be tracked only in tests/fixtures/`
  }
  if (extension === '.sql' && !inside('db/migrations/', 'tests/fixtures/')) {
    return 'an .sql file may be tracked only in db/migrations/ and tests/fixtures/'
  }
  if (IMAGES.has(extension) && !inside('public/', 'src/app/', 'tests/fixtures/')) {
    return `a ${extension} file may be tracked only in public/, src/app/ and tests/fixtures/`
  }
}

/** @param {string[]} args */
function listedBy(...args) {
  // From the top folder: started in a subfolder, git may list that folder alone.
  const cwd = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).slice(0, -1)
  // -z: without it git quotes a path that holds a letter outside ASCII, and its extension is no longer seen.
  const output = execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 1024 ** 3 })
  return [...new Set(output.split('\0').filter(Boolean))]
}

if (import.meta.main) {
  const [option, range, ...rest] = process.argv.slice(2)
  if (option !== undefined && (option !== '--commits' || !TWO_SIDES.test(range) || rest.length > 0)) {
    console.error('usage: node scripts/check-real-data.mjs [--commits <from>..<to>]')
    process.exit(2)
  }

  const files = option
    ? // -m: without it a merge commit lists nothing. --format=: without it the first path is glued to a header.
      listedBy('log', '-m', '-z', '--format=', '--diff-filter=ACMR', '--name-only', '--end-of-options', range, '--')
    : listedBy('ls-files', '-z')

  for (const file of files) {
    const rule = brokenRule(file)
    if (rule) {
      console.error(`${file}: ${rule}`)
      process.exitCode = 1
    }
  }
}
