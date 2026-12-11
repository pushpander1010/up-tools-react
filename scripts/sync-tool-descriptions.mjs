// Keep catalog cards and related-link snippets in sync with each tool's real
// ToolLayout/GameShell description. The JSX prop is the source of truth.
import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dataPath = join(root, 'src/data/tools.json')
const data = JSON.parse(readFileSync(dataPath, 'utf8'))
let changed = 0
const skipped = []

for (const tool of data.tools) {
  const file = join(root, 'src/tools', tool.slug.replace(/\//g, '_').replace(/-/g, '_') + '.jsx')
  if (!existsSync(file)) { skipped.push(tool.slug); continue }
  const source = readFileSync(file, 'utf8')
  const match = source.match(/<(?:ToolLayout|GameShell)[\s\S]*?\bdesc\s*=\s*"([^"]+)"/) ||
    source.match(/<(?:ToolLayout|GameShell)[\s\S]*?\bdesc\s*=\s*'([^']+)'/)
  if (!match) { skipped.push(tool.slug); continue }
  const desc = match[1].trim()
  if (desc && tool.desc !== desc) {
    tool.desc = desc
    changed++
  }
}

if (changed) {
  const json = JSON.stringify(data, null, 2)
    .replace(/[\u007f-\uffff]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'))
  writeFileSync(dataPath, json + '\n')
}
console.log(`✅ Synced ${changed} tool descriptions from JSX (${skipped.length} dynamic/unmatched skipped)`)
if (skipped.length) console.log('   Skipped:', skipped.join(', '))
