import { readFileSync, readdirSync, existsSync } from 'fs'
import { join, dirname, relative } from 'path'
import { fileURLToPath } from 'url'
import { isBoilerplateFaq } from '../src/data/faq-quality.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const SITE = 'https://www.uptools.in'
const failures = []
const fail = (message, examples = []) => failures.push(`${message}${examples.length ? ': ' + examples.slice(0, 8).join(', ') : ''}`)
const decode = s => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
const text = s => decode(s.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
function attr(tag, name) {
  let m = tag.match(new RegExp('\\b' + name + '="([^"]*)"', 'i'))
  if (!m) m = tag.match(new RegExp("\\b" + name + "='([^']*)'", 'i'))
  return m ? decode(m[1]) : ''
}
function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const path = join(dir, entry.name)
    return entry.isDirectory() ? walk(path) : [path]
  })
}
const files = walk(dist).filter(f => f.endsWith('index.html'))
const pages = new Map()
const links = new Map()
for (const file of files) {
  const rel = relative(dist, file).replace(/index\.html$/, '').replace(/\\/g, '/')
  const path = '/' + rel
  const html = readFileSync(file, 'utf8')
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)
  const title = titleMatch ? text(titleMatch[1]) : ''
  const descTag = html.match(/<meta\b[^>]*name=["']description["'][^>]*>/i)
  const desc = descTag ? attr(descTag[0], 'content') : ''
  const h1s = [...html.matchAll(/<h1\b[^>]*>/gi)]
  const anchors = [...html.matchAll(/<a\b[^>]*href=["']([^"']+)["']/gi)].map(m => decode(m[1]))
  const internal = anchors.filter(a => a.startsWith('/')).map(a => {
    let p = a.split('#')[0].split('?')[0]
    if (!p.endsWith('/') && !/\.[a-z0-9]+$/i.test(p)) p += '/'
    return p
  })
  const answers = [...html.matchAll(/<dd>([\s\S]*?)<\/dd>/gi)].map(m => text(m[1])).filter(a => a.length >= 40)
  const repeated = new Set(answers.filter((a, i) => answers.indexOf(a) !== i))
  pages.set(path, { title, desc, h1s: h1s.length, html })
  links.set(path, internal)
  if (!title) fail('Missing title', [path])
  if (title.length > 60) fail('Title exceeds 60 characters', [`${path} (${title.length})`])
  if (desc.length < 50 || desc.length > 160) fail('Description outside 50–160 characters', [`${path} (${desc.length})`])
  if (/,,|,\s*online free|online free\.\s*Free online/i.test(desc)) fail('Broken or stuffed description', [path])
  if (h1s.length !== 1) fail('Expected one static H1', [`${path} (${h1s.length})`])
  if (html.includes('id="seo-guide"')) fail('Legacy duplicate SEO guide remains', [path])
  if (html.includes('Cost, Privacy and Devices')) fail('Generated trust-copy section remains', [path])
  if (repeated.size) fail('Repeated visible FAQ answers', [path])
  if (answers.some(answer => isBoilerplateFaq({ a: answer }))) fail('Site-wide boilerplate FAQ answer remains', [path])
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { JSON.parse(decode(match[1])) } catch { fail('Invalid JSON-LD', [path]) }
  }
}
const titlePaths = new Map()
for (const [path, page] of pages) {
  const list = titlePaths.get(page.title) || []
  list.push(path)
  titlePaths.set(page.title, list)
}
for (const [title, paths] of titlePaths) if (title && paths.length > 1) fail('Duplicate title', [`${title} (${paths.join(', ')})`])

const sitemap = readFileSync(join(root, 'public/sitemap.xml'), 'utf8')
const sitemapPaths = [...sitemap.matchAll(/<loc>(.*?)<\/loc>/g)].map(m => decode(m[1]).replace(SITE, '') || '/')
if (new Set(sitemapPaths).size !== sitemapPaths.length) fail('Duplicate sitemap URLs')
for (const path of sitemapPaths) if (!pages.has(path)) fail('Sitemap URL has no prerendered file', [path])
const redirectSources = new Set(readFileSync(join(root, 'public/_redirects'), 'utf8').split(/\r?\n/).map(line => line.trim().split(/\s+/)[0]).filter(Boolean).map(p => p.endsWith('/') ? p : p + '/'))
for (const path of pages.keys()) {
  if (!sitemapPaths.includes(path) && !redirectSources.has(path) && path !== '/recoverypro-privacy/') fail('Prerendered page missing from sitemap without a redirect', [path])
}
for (const match of sitemap.matchAll(/<url><loc>(.*?)<\/loc>(?:<lastmod>(.*?)<\/lastmod>)?/g)) {
  const path = decode(match[1]).replace(SITE, '') || '/'
  if (match[2] && !(path.startsWith('/blogs/') && path !== '/blogs/')) fail('Non-blog URL has a generated lastmod', [path])
}
if (sitemap !== readFileSync(join(dist, 'sitemap.xml'), 'utf8')) fail('dist sitemap differs from public sitemap')

const inlinks = new Map([...pages.keys()].map(p => [p, 0]))
for (const [source, targets] of links) {
  for (const target of new Set(targets)) {
    if (target !== source && pages.has(target)) inlinks.set(target, (inlinks.get(target) || 0) + 1)
  }
}
const orphans = sitemapPaths.filter(path => (inlinks.get(path) || 0) === 0)
if (orphans.length) fail('Sitemap pages with zero internal inlinks', orphans)
const blogPosts = [...pages.keys()].filter(path => path.startsWith('/blogs/') && path !== '/blogs/')
for (const path of blogPosts) if (!pages.get(path).html.includes('Related Reading')) fail('Blog missing related-reading links', [path])

const one = sitemapPaths.filter(path => (inlinks.get(path) || 0) <= 1).length
const two = sitemapPaths.filter(path => (inlinks.get(path) || 0) <= 2).length
console.log(`SEO quality audit: ${pages.size} pages, ${sitemapPaths.length} sitemap URLs, ${one} with ≤1 inlink, ${two} with ≤2 inlinks`)
if (failures.length) {
  console.error(failures.slice(0, 60).join('\n'))
  if (failures.length > 60) console.error(`...and ${failures.length - 60} more`)
  process.exit(1)
}
console.log('✅ SEO quality audit passed')
