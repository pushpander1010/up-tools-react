import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'
import { relatedBlogs } from '../src/data/blog-links.mjs'
import { withoutBoilerplateFaqs } from '../src/data/faq-quality.mjs'

const __dirname = dirname(fileURLToPath(import.meta.url))
const dist = join(__dirname, '..', 'dist')
const toolsDir = join(__dirname, '..', 'src', 'tools')
const publicOgDir = join(__dirname, '..', 'public', 'assets', 'og')
const SITE = 'https://www.uptools.in'
const SCHEMA = 'https://' + 'schema' + '.org'

function esc(s) { return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;') }
function escAttr(s) { return s.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;') }

// Extract { q, a } FAQ pairs
function extractFaq(content) {
  let m = content.match(/const faq = \[(.*?)\n\]/s)
  if (!m) m = content.match(/faq=\{\[(.*?)\]\s*\}/s)
  if (!m) return []
  const block = m[1]
  const pairs = []
  const re = /\{\s*q\s*:\s*(['"])((?:(?!\1).|\\.)*)\1\s*,\s*a\s*:\s*(['"])((?:(?!\3).|\\.)*)\3\s*\}/g
  let om
  while ((om = re.exec(block)) !== null) {
    const unq = (s) => s.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\\\/g, '\\')
    pairs.push({ q: unq(om[2]), a: unq(om[4]) })
  }
  return pairs
}
function hasFaqPageSchema(content) { return /["']@type["']\s*:\s*["']FAQPage["']/.test(content) }
function faqJsonLd(pairs) {
  const mainEntity = pairs.map(p => ({ '@type':'Question', name:p.q, acceptedAnswer:{'@type':'Answer', text:p.a}}))
  return `<script type="application/ld+json" data-prerender-schema="true">${JSON.stringify({ '@context':'https://schema.org','@type':'FAQPage', mainEntity})}</script>`
}
function breadcrumbJsonLd(slug, title) {
  const parts = slug.split('/')
  const section = parts.length>1 ? parts[0] : null
  const sectionName = section==='hncker'?'HNCKER':section==='hackolution'?'HACKOLUTION':section==='aiforrich'?'AIFORRICH':section==='aimakerich'?'AIMakeRich':section==='games'?'Games':section?section.charAt(0).toUpperCase()+section.slice(1):null
  const items = [
    { '@type':'ListItem', position:1, name:'Home', item: SITE+'/' },
    ...(section?[{ '@type':'ListItem', position:2, name:sectionName, item: SITE+'/'+section+'/' }]:[]),
    { '@type':'ListItem', position:section?3:2, name:title, item: SITE+'/'+slug+'/' },
  ]
  return `<script type="application/ld+json" data-prerender-schema="true">${JSON.stringify({ '@context':'https://schema.org','@type':'BreadcrumbList', itemListElement:items })}</script>`
}

// howItWorks strings — handles 'Toggle "quoted" text' correctly (mixed quotes)
function extractHowItWorks(content) {
  const m = content.match(/howItWorks=\{\[([\s\S]*?)\]\s*\}/)
  if (!m) return []
  const block = m[1]
  const out=[]
  const re = /'((?:\\'|[^'])*)'|"((?:\\"|[^"])*)"/g
  let mm
  while((mm=re.exec(block))!==null){
    const raw = mm[1] !== undefined ? mm[1] : mm[2]
    const val = raw.replace(/\\'/g,"'").replace(/\\"/g,'"').replace(/\\\\/g,'\\').trim()
    if(val.length>8) out.push(val)
  }
  return out
}

// Try to pull applicationCategory from the tool's SoftwareApplication schema prop
function extractCategory(content) {
  const m = content.match(/"applicationCategory"\s*:\s*"([^"]+)"/)
  return m ? m[1] : 'UtilitiesApplication'
}
// HowTo schema for interactive pages (games especially): the static page now
// carries the same step list a crawler sees in the noscript block.
function howToJsonLd(title, steps, slug) {
  if (!steps || !steps.length) return ''
  const data = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: 'How to use ' + title,
    description: 'Step-by-step instructions for ' + title + ' on UpTools.',
    step: steps.map((s, i) => ({ '@type': 'HowToStep', position: i + 1, name: 'Step ' + (i + 1), text: s })),
  }
  return '<script type="application/ld+json" data-prerender-schema="true">' + JSON.stringify(data) + '</script>'
}

function softwareJsonLd(title, desc, slug, category, appType = 'SoftwareApplication') {
  const schema = {
    '@context':'https://schema.org',
    '@type': appType,
    name: title,
    description: desc,
    url: SITE+'/'+slug+'/',
    applicationCategory: category,
    operatingSystem: 'Web',
    offers: { '@type':'Offer', price:'0', priceCurrency:'INR' }
  }
  return `<script type="application/ld+json" data-prerender-schema="true">${JSON.stringify(schema)}</script>`
}
function hasSoftwareSchema(content){ return /["']@type["']\s*:\s*["']SoftwareApplication["']/.test(content) }

// og:image resolver — prefers slug.png, else default.png
const ogFiles = new Set(readdirSync(publicOgDir).filter(f=>f.endsWith('.png')).map(f=>f.slice(0,-4)))
function ogImageForSlug(slug){
  if (ogFiles.has(slug)) return `/assets/og/${slug}.png`
  // also try short alias: e.g. gst.png for gst-calculator slug — prefer exact, else default
  const short = slug.split('/').pop()
  if (ogFiles.has(short)) return `/assets/og/${short}.png`
  // try mapping without suffix like income-tax -> income-tax.png exists
  return '/assets/og/default.png'
}

const toolFiles = readdirSync(toolsDir).filter(f=>f.endsWith('.jsx')||f.endsWith('.tsx'))
const template = readFileSync(join(dist,'index.html'),'utf-8')
const SKIP_SLUGS = new Set([
  'games', 'hncker', 'hackolution', 'hackolution/apps', 'aimakerich', 'aiforrich', 'privacy-policy',
  // Consolidated duplicates; public/_redirects sends these to one canonical page.
  'random-password-generator', 'facebook-video-downloader-hd', 'calorie-intake-calculator',
  'character-counter', 'home-loan-prepayment-calculator', 'chat-export-analyzer', 'regex-tester',
])

function injectRootSeo(html, innerHtml) {
  // Prerender only real page content. React replaces this block on mount, so users
  // and rendered crawlers see one H1/FAQ set rather than a second injected guide.
  const body = String(innerHtml).replace(/^\s*<h1>/i, '<h1 class="sp-title">')
  const css = `<style>.seo-prerender{max-width:860px;margin:0 auto;padding:24px 18px;color:#cbd5e1;font-size:15px;line-height:1.7}` +
    `.seo-prerender h1,.seo-prerender h2{color:#f1f5f9;line-height:1.25}` +
    `.seo-prerender h1{font-size:26px}.seo-prerender h2{font-size:20px;margin:26px 0 8px}` +
    `.seo-prerender a{color:#a5b4fc;text-decoration:underline}` +
    `.seo-prerender ul,.seo-prerender ol{padding-left:20px;margin:8px 0}` +
    `.seo-prerender li{margin:4px 0}.seo-prerender dt{color:#f1f5f9;font-weight:600;margin-top:10px}</style>`
  const block = `${css}\n    <div id="root"><div class="seo-prerender">\n${body}\n    </div></div>`
  let out = html
  const pre = /<div id="root">[\s\S]*?<div class="seo-prerender">[\s\S]*?<\/div>\s*<\/div>/
  if (pre.test(html)) out = html.replace(pre, block)
  else if (/<div id="root">\s*<\/div>/.test(html)) out = html.replace(/<div id="root">\s*<\/div>/, block)
  else throw new Error('Prerender root replacement failed')
  out = out.replace(/<noscript>[\s\S]*?<\/noscript>\s*/g, '')
  if (!out.includes('<div class="seo-prerender">')) throw new Error('Prerender body injection failed')
  return out
}
// ---------- Internal-linking helpers (added Oct 2026) ----------
// Every prerendered tool page links to 10 topical siblings so crawlers have a
// real path into all 570 tools (avg static links/page was 3.1 before this).
const ALL_TOOLS = (() => {
  try { return JSON.parse(readFileSync(join(__dirname, '..', 'src/data/tools.json'), 'utf8')).tools }
  catch { return [] }
})()
const normSlug = (t) => (t.href || '/' + t.slug + '/').replace(/^\/+|\/+$/g, '')
const hrefOf = (t) => t.href || '/' + t.slug + '/'

// Games live in GamesPage's GAMES array, not tools.json — parse them so game
// pages get sibling links too (they previously shipped with zero related links).
const ALL_GAMES = (() => {
  try {
    const src = readFileSync(join(__dirname, '..', 'src', 'pages', 'GamesPage.jsx'), 'utf8')
    const out = []
    const re = /\{\s*slug:\s*'([^']+)'[\s\S]*?title:\s*'([^']+)'[\s\S]*?desc:\s*'([^']+)'[\s\S]*?cat:\s*'([^']+)'/g
    let m
    while ((m = re.exec(src)) !== null) out.push({ slug: 'games/' + m[1], title: m[2], desc: m[3], cat: m[4], href: '/games/' + m[1] + '/', cats: ['games', m[4].toLowerCase()], tags: [m[4].toLowerCase()] })
    return out
  } catch { return [] }
})()

const LEARNING_LINKS = (() => {
  try {
    const data = JSON.parse(readFileSync(join(__dirname, '..', 'src/data/learning.json'), 'utf8'))
    return {
      ai: (data.ai || []).map(a => [`/learning/ai/${a.slug}/`, a.title]),
      dsa: (data.dsa || []).map(a => [`/learning/dsa/${a.slug}/`, a.title]),
    }
  } catch { return { ai: [], dsa: [] } }
})()

function relatedGames(slug) {
  const me = ALL_GAMES.find(g => normSlug(g) === slug)
  if (!me) return []
  const same = ALL_GAMES.filter(g => g.cat === me.cat && g.slug !== slug)
  const rest = ALL_GAMES.filter(g => g.cat !== me.cat && g.slug !== slug)
  return [...same, ...rest].slice(0, 10)
}

function relatedFor(slug) {
  if (slug.startsWith('games/')) {
    const g = relatedGames(slug)
    if (g.length) {
      const out = [...g]
      const seen = new Set(out.map(x => x.slug))
      const index = ALL_GAMES.findIndex(x => x.slug === slug)
      for (const neighbor of [ALL_GAMES[index - 1], ALL_GAMES[index + 1]]) {
        if (neighbor && !seen.has(neighbor.slug)) { out.push(neighbor); seen.add(neighbor.slug) }
      }
      return out.slice(0, 12)
    }
  }
  const me = ALL_TOOLS.find(t => normSlug(t) === slug)
  const pool = ALL_TOOLS.filter(t => normSlug(t) !== slug)
  if (!me) return pool.slice(0, 10)
  const myTags = new Set(me.tags || [])
  const primaryCat = (me.cats || []).find(c => c !== 'all') || null
  const scored = pool.map(t => {
    let sc = 0
    for (const g of (t.tags || [])) if (myTags.has(g)) sc += 3
    const cats = (t.cats || []).filter(c => c !== 'all')
    if (primaryCat && cats.includes(primaryCat)) sc += 5
    // keep editorial sections (guides) out of tool-page related lists unless
    // the source page is in the same section — otherwise algo-trading guides
    // leak into currency/calculator pages and dilute topical relevance.
    const sec = (x) => (normSlug(x).split('/').length > 1 ? normSlug(x).split('/')[0] : '')
    if (sec(t) && sec(t) !== sec(me)) sc -= 6
    return { t, sc }
  })
  const pairTie = (t) => hashOf([slug, normSlug(t)].sort().join('|'))
  scored.sort((a, b) => (b.sc - a.sc) || (pairTie(a.t) - pairTie(b.t)) || a.t.title.localeCompare(b.t.title))
  const seen = new Set(), out = []
  for (const { t } of scored) {
    if (out.length >= 10) break
    if (seen.has(normSlug(t))) continue
    seen.add(normSlug(t)); out.push(t)
  }
  if (primaryCat) {
    const siblings = ALL_TOOLS
      .filter(t => (t.cats || []).includes(primaryCat))
      .sort((a, b) => a.title.localeCompare(b.title))
    const index = siblings.findIndex(t => normSlug(t) === slug)
    for (const neighbor of [siblings[index - 1], siblings[index + 1]]) {
      if (neighbor && !seen.has(normSlug(neighbor))) {
        seen.add(normSlug(neighbor))
        out.push(neighbor)
      }
    }
  }
  return out.slice(0, 12)
}

// SERP-safe titles/descriptions: brand suffix only when it fits in ~60 chars.
function serpTitle(t) {
  let x = (t || '').trim()
  if (x.length > 60) {
    const dash = x.split('\u2014')[0].trim().length >= 20 ? x.split('\u2014')[0].trim() : null
    if (dash && dash.length <= 60) x = dash
    else if (x.includes(' - ') && x.split(' - ')[0].trim().length >= 18 && x.split(' - ')[0].trim().length <= 60) x = x.split(' - ')[0].trim()
  }
  if (x.length > 60) { const cut = x.slice(0, 57); x = cut.slice(0, cut.lastIndexOf(' ')) + '\u2026' }
  return x
}
function serpDesc(d) {
  let x = (d || '').replace(/\s+/g, ' ').trim()
  if (x.length > 158) { const cut = x.slice(0, 155); x = cut.slice(0, cut.lastIndexOf(' ')) + '\u2026' }
  return x
}


// Deterministic pair hash used only to diversify related-link ordering.
function hashOf(s) { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h) }

let count=0
for(const file of toolFiles){
  let slug = file.replace(/\.(jsx|tsx)$/,'').replace(/_/g,'-').replace(/^tool-/,'')
  if(slug.startsWith('hncker-')) slug='hncker/'+slug.slice('hncker-'.length)
  if(slug.startsWith('hackolution-')) slug='hackolution/'+slug.slice('hackolution-'.length)
  if(slug.startsWith('aimakerich-')) slug='aimakerich/'+slug.slice('aimakerich-'.length)
  if(slug.startsWith('aiforrich-')) slug='aiforrich/'+slug.slice('aiforrich-'.length)
  if(slug.startsWith('games-')) slug='games/'+slug.slice('games-'.length)
  if(SKIP_SLUGS.has(slug)) continue

  const content = readFileSync(join(toolsDir,file),'utf-8')
  // Prefer the page title on the layout wrapper (ToolLayout/GameShell title="...").
  // A naive first-match would grab canvas/game-state strings like `Level ${nl}`
  // or share-sheet titles ('Friendship Test Result') appearing earlier in file.
  const shellTitle = content.match(/<(?:ToolLayout|GameShell)[\s\S]*?\btitle\s*=\s*"([^"]+)"/)
  const titleMatch = shellTitle || content.match(/\btitle\s*=\s*['"`]([^'"`]+)['"`]/)
  let descMatch = content.match(/<(?:ToolLayout|GameShell)[\s\S]*?\bdesc\s*=\s*"([^"]+)"/)
  if (!descMatch) descMatch = content.match(/\bdesc\s*=\s*['"`]([^'"`]+)['"`]/)
  // Dynamic desc={`...${X}...`} — resolve known interpolations instead of
  // falling back to "Free online tool by UpTools" (weak meta, found Sep 2026)
  let rawDescDyn = null
  if (!descMatch) {
    const dynM = content.match(/<(?:ToolLayout|GameShell)[\s\S]*?\bdesc\s*=\s*\{`([\s\S]*?)`\}/)
    if (dynM) {
      rawDescDyn = dynM[1]
        .replace(/\$\{GAMES\.length\}/g, '40+')
        .replace(/\$\{PROMPTS\.length\}/g, '100+')
        .replace(/\$\{STOCKS\.india\.length\}/g, '200+')
        .replace(/\$\{STOCKS\.us\.length\}/g, '300+')
        .replace(/\$\{[^}]*\}/g, '')
        .replace(/\s+/g, ' ').trim()
    }
  }
  const rawTitle = titleMatch?titleMatch[1]:slug.replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase())
  // Helmet-only pages (no ToolLayout title/desc): use their <title> + meta description
  let helmetTitle = null, helmetDesc = null
  if (!titleMatch || (!descMatch && !rawDescDyn)) {
    const ht = content.match(/<title>([^<]{10,120})<\/title>/)
    if (ht) helmetTitle = ht[1].replace(/\s*\|\s*UpTools\s*$/,'').trim()
    const hd = content.match(/<meta name="description"\s*\n?\s*content="([^"]{60,300})"/)
    if (hd) helmetDesc = hd[1].trim()
  }
  const finalTitle = (!titleMatch && helmetTitle) ? helmetTitle : rawTitle
  const rawDesc = descMatch?descMatch[1]:(rawDescDyn && rawDescDyn.length>60 ? rawDescDyn : (helmetDesc || `${finalTitle}. Free online tool by UpTools.`))
  const title = finalTitle.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  const desc = rawDesc.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
  const ogImage = ogImageForSlug(slug)

  let html = template
  // title / desc / canonical
  const serp = serpTitle(rawTitle)
  const titleWithBrand = (serp.length + 10) <= 60 ? `${serp} | UpTools` : serp
  html = html.replace(/<title[^>]*>.*?<\/title>/, `<title data-rh="true">${escAttr(titleWithBrand)}</title>`)
  const descTag = `<meta data-rh="true" name="description" content="${escAttr(serpDesc(rawDesc))}" />`
  if(/<meta[^>]*name="description"/.test(html)) html = html.replace(/<meta[^>]*name="description"[^>]*\/>/, descTag)
  else html = html.replace(/<\/title>/, `</title>\n    ${descTag}`)
  html = html.replace(/<link[^>]*rel="canonical"[^>]*\/>/, `<link data-rh="true" rel="canonical" href="${SITE}/${slug}/" />`)

  // og/twitter — replace if present, else inject
  function upsertMeta(property, value){
    const tag = `<meta data-rh="true" property="${property}" content="${escAttr(value)}" />`
    const re = new RegExp(`<meta[^>]*property="${property}"[^>]*\\/?>`)
    if(re.test(html)) html = html.replace(re, tag)
    else html = html.replace('</head>', `    ${tag}\n  </head>`)
  }
  function upsertName(name, value){
    const tag = `<meta data-rh="true" name="${name}" content="${escAttr(value)}" />`
    const re = new RegExp(`<meta[^>]*name="${name}"[^>]*\\/?>`)
    if(re.test(html)) html = html.replace(re, tag)
    else html = html.replace('</head>', `    ${tag}\n  </head>`)
  }
  upsertMeta('og:title', titleWithBrand)
  upsertMeta('og:description', serpDesc(rawDesc))
  upsertMeta('og:url', `${SITE}/${slug}/`)
  upsertMeta('og:type', 'website')
  upsertMeta('og:site_name', 'UpTools')
  // og:image (+ dimensions)
  upsertMeta('og:image', `${SITE}${ogImage}`)
  if(!/og:image:width/.test(html)) html = html.replace('</head>', `    <meta property="og:image:width" content="1200" />\n  </head>`)
  else html = html.replace(/<meta property="og:image:width"[^>]*>/, `<meta property="og:image:width" content="1200" />`)
  if(!/og:image:height/.test(html)) html = html.replace('</head>', `    <meta property="og:image:height" content="630" />\n  </head>`)
  else html = html.replace(/<meta property="og:image:height"[^>]*>/, `<meta property="og:image:height" content="630" />`)
  upsertName('twitter:card', 'summary_large_image')
  upsertName('twitter:title', titleWithBrand)
  upsertName('twitter:description', serpDesc(rawDesc))
  // twitter:image
  const twImgTag = `<meta data-rh="true" name="twitter:image" content="${SITE}${ogImage}" />`
  if(/twitter:image/.test(html)) html = html.replace(/<meta[^>]*name="twitter:image"[^>]*\/?>/, twImgTag)
  else html = html.replace('</head>', `    ${twImgTag}\n  </head>`)

  // Inject static JSON-LD
  const pairs = withoutBoilerplateFaqs(extractFaq(content))
  if(pairs.length>0 && !hasFaqPageSchema(content)){
    html = html.replace('</head>', '    '+faqJsonLd(pairs)+'\n  </head>')
  }
  const hasSchemaType = (type) => new RegExp(`["']@type["']\\s*:\\s*["']${type}["']`).test(content)
  if (!hasSchemaType('BreadcrumbList')) html = html.replace('</head>', '    '+breadcrumbJsonLd(slug, rawTitle)+'\n  </head>')
  const cat = extractCategory(content)
  const appType = hasSchemaType('VideoGame') || slug.startsWith('games/') ? 'VideoGame'
    : hasSchemaType('WebApplication') ? 'WebApplication'
    : 'SoftwareApplication'
  if (!['SoftwareApplication', 'WebApplication', 'VideoGame'].some(hasSchemaType)) {
    html = html.replace('</head>', '    '+softwareJsonLd(rawTitle, rawDesc, slug, cat, appType)+'\n  </head>')
  }
  const howTo = hasSchemaType('HowTo') ? '' : howToJsonLd(rawTitle, extractHowItWorks(content), slug)
  if (howTo) html = html.replace('</head>', '    '+howTo+'\n  </head>')

  // Prerender only content actually supplied by the tool. No invented feature
  // paragraphs, generic privacy claims, or rewritten duplicate FAQ answers.
  const steps = extractHowItWorks(content)
  let rootBody = `        <h1>${esc(rawTitle)}</h1>\n        <p>${esc(rawDesc)}</p>`
  if (steps.length) {
    rootBody += `\n        <h2>How to Use ${esc(rawTitle)}</h2>\n        <ol>`
    for (const s of steps) rootBody += `\n          <li>${esc(s)}</li>`
    rootBody += `\n        </ol>`
  }
  if (pairs.length) {
    rootBody += `\n        <h2>Frequently Asked Questions</h2>\n        <dl>`
    for (const p of pairs) rootBody += `\n          <dt>${esc(p.q)}</dt><dd>${esc(p.a)}</dd>`
    rootBody += `\n        </dl>`
  }
  const rels = relatedFor(slug)
  const editorialTargets = {
    'image-resizer': ['passport-photo-maker'],
    'youtube-thumbnail-downloader': ['youtube-income-calculator'],
  }
  for (const target of editorialTargets[slug] || []) {
    const tool = ALL_TOOLS.find(t => normSlug(t) === target)
    if (tool && !rels.some(r => normSlug(r) === target)) rels.push(tool)
  }
  if (rels.length) {
    rootBody += `\n        <h2>Related Tools &amp; Calculators</h2>\n        <ul>`
    for (const r of rels) rootBody += `\n          <li><a href="${escAttr(hrefOf(r))}">${esc(r.title)}</a> — ${esc((r.desc || '').slice(0, 120))}</li>`
    rootBody += `\n        </ul>`
  }
  html = injectRootSeo(html, rootBody)

  const outDir = join(dist, slug)
  mkdirSync(outDir, { recursive:true })
  writeFileSync(join(outDir,'index.html'), html)
  count++
}

// Hub SEO helpers: static ItemList JSON-LD + noscript links so section hubs
// expose their children to crawlers without JS (same gap as /blogs/ Sep 2026).
function hubLinksFor(section) {
  try {
    const tools = JSON.parse(readFileSync(join(__dirname, '..', 'src/data/tools.json'), 'utf8')).tools
    return tools
      .filter(t => (t.slug || '').startsWith(section + '/') || (t.slug || '').startsWith(section + '-'))
      .map(t => {
        const p = t.slug.startsWith(section + '-')
          ? section + '/' + t.slug.slice(section.length + 1)
          : t.slug
        return [`/${p}/`, t.title]
      })
  } catch { return [] }
}
function hubItemList(section, name) {
  const links = hubLinksFor(section)
  return { '@context': 'https://schema.org', '@type': 'ItemList', name, itemListElement: links.map(([href, title], i) => ({ '@type': 'ListItem', position: i + 1, name: title, url: SITE + href })) }
}
function sectionHubSeo(section, name) {
  const links = hubLinksFor(section)
  return { itemList: hubItemList(section, name), noscriptLinks: links.slice(0, 60), noscriptTitle: name }
}
function hnckerHubSeo() { return sectionHubSeo('hncker', 'HNCKER Security Tools') }
function hackolutionAppsSeo() {
  const apps = [
    ['/downloads/android/mouse-jiggler-1.0.apk', 'Mouse Jiggler 1.0 (5.6 MB) - Keeps screen awake, ad-free'],
    ['/downloads/android/scanpdf-1.0.apk', 'Scan&PDF 1.0 (22 MB) - Document scanner to PDF, ad-free'],
    ['/downloads/android/netshield-1.3.apk', 'NetShield Ad Blocker 1.3 (15 MB) - On-device ad blocking'],
    ['/downloads/android/recoverypro-1.0.apk', 'RecoveryPRO 1.0 (3.6 MB) - Phone storage cleaner'],
    ['/downloads/android/wifi-analyzer-2.1.apk', 'WiFi Analyzer 2.1 (3.5 MB) - WiFi scanner'],
    ['/downloads/android/tank-battle-1.2.apk', 'Tank Battle 1.2 (11 MB) - Battle game'],
  ]
  return {
    itemList: {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Hackolution Android Apps',
      itemListElement: apps.map(([href, title], i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: title,
        url: SITE + href
      }))
    },
    noscriptLinks: apps,
    noscriptTitle: 'Hackolution Android Apps Downloads'
  }
}
function gamesHubSeo() {
  let links = []
  try {
    const src = readFileSync(join(__dirname, '..', 'src/pages/GamesPage.jsx'), 'utf8')
    const m = src.match(/const GAMES = \[([\s\S]*?)\n\]/)
    if (m) {
      const re = /\{\s*slug:\s*'([^']+)'\s*,\s*title:\s*'([^']+)'/g
      let g
      while ((g = re.exec(m[1])) !== null) links.push([`/games/${g[1]}/`, g[2]])
    }
  } catch { links = [] }
  // Fallback to tools.json games entries if page parse fails
  if (!links.length) {
    try {
      const tools = JSON.parse(readFileSync(join(__dirname, '..', 'src/data/tools.json'), 'utf8')).tools
      links = tools
        .filter(t => (t.slug || '').startsWith('games/') || (t.slug || '').startsWith('games-'))
        .map(t => {
          const p = t.slug.startsWith('games-') ? 'games/' + t.slug.slice(6) : t.slug
          return [`/${p}/`, t.title]
        })
    } catch { links = [] }
  }
  return { itemList: { '@context': 'https://schema.org', '@type': 'ItemList', name: 'UpTools Free Online Games', itemListElement: links.map(([href, title], i) => ({ '@type': 'ListItem', position: i + 1, name: title, url: SITE + href })) }, noscriptLinks: links.slice(0, 60), noscriptTitle: 'UpTools Free Online Games' }
}

function buildHtml(slug, title, desc, opts = {}) {
  let html = template
  const hubSerp = serpTitle(title)
  const hubTitleTag = (hubSerp.length + 10) <= 60 ? `${hubSerp} | UpTools` : hubSerp
  html = html.replace(/<title[^>]*>.*?<\/title>/, `<title data-rh="true">${escAttr(hubTitleTag)}</title>`)
  const descTag = `<meta data-rh="true" name="description" content="${escAttr(serpDesc(desc))}" />`
  if (/<meta[^>]*name="description"/.test(html)) html = html.replace(/<meta[^>]*name="description"[^>]*\/>/, descTag)
  else html = html.replace(/<\/title>/, `</title>\n    ${descTag}`)
  html = html.replace(/<link[^>]*rel="canonical"[^>]*\/>/, `<link data-rh="true" rel="canonical" href="${SITE}/${slug}/" />`)
  function upsert(property, value) {
    const tag = `<meta data-rh="true" property="${property}" content="${escAttr(value)}" />`
    const re = new RegExp(`<meta[^>]*property="${property}"[^>]*\\/?>`)
    if (re.test(html)) html = html.replace(re, tag); else html = html.replace('</head>', `    ${tag}\n  </head>`)
  }
  upsert('og:title', hubTitleTag); upsert('og:description', serpDesc(desc)); upsert('og:url', SITE + '/' + slug + '/'); upsert('og:type', 'website'); upsert('og:site_name', 'UpTools')
  upsert('og:image', opts.ogImage ? SITE + opts.ogImage : SITE + '/assets/og/default.png')
  if (!/og:image:width/.test(html)) html = html.replace('</head>', `    <meta property="og:image:width" content="1200" />\n  </head>`)
  if (!/og:image:height/.test(html)) html = html.replace('</head>', `    <meta property="og:image:height" content="630" />\n  </head>`)
  const tw = `<meta data-rh="true" name="twitter:card" content="summary_large_image" />`; if (!/twitter:card/.test(html)) html = html.replace('</head>', `    ${tw}\n  </head>`)
  const twImg = `<meta data-rh="true" name="twitter:image" content="${opts.ogImage ? SITE + opts.ogImage : SITE + '/assets/og/default.png'}" />`; if (/twitter:image/.test(html)) html = html.replace(/<meta[^>]*name="twitter:image"[^>]*\/?>/, twImg); else html = html.replace('</head>', `    ${twImg}\n  </head>`)
  // WebSite JSON-LD on hubs + WebPage JSON-LD everywhere (crawlable entity without JS)
  const webPageLd = { '@context': 'https://schema.org', '@type': 'WebPage', name: title, description: desc, url: `${SITE}/${slug}/`, isPartOf: { '@type': 'WebSite', name: 'UpTools', url: SITE + '/' } }
  html = html.replace('</head>', `    <script type="application/ld+json">${JSON.stringify(webPageLd)}</script>\n  </head>`)
  if (opts.itemList) {
    html = html.replace('</head>', `    <script type="application/ld+json">${JSON.stringify(opts.itemList)}</script>\n  </head>`)
  }
  const escH = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  let hubBody = `        <h1>${escH(opts.noscriptTitle || title)}</h1>
        <p>${escH(desc)}</p>`
  if (opts.extraHtml) hubBody += `\n        ${opts.extraHtml}`
  if (opts.noscriptLinks && opts.noscriptLinks.length) {
    hubBody += `\n        <h2>Browse Included Tools &amp; Guides</h2>\n        <ul>`
    for (const [href, label] of opts.noscriptLinks) hubBody += `\n          <li><a href="${href}">${escH(label)}</a></li>`
    hubBody += `\n        </ul>`
  }
  const learningGroup = slug.startsWith('learning/ai/') ? 'ai' : slug.startsWith('learning/dsa/') ? 'dsa' : null
  if (learningGroup) {
    const lessons = LEARNING_LINKS[learningGroup]
    const index = lessons.findIndex(([href]) => href === `/${slug}/`)
    const adjacent = [lessons[index - 1], lessons[index + 1]].filter(Boolean)
    if (adjacent.length) {
      hubBody += `\n        <h2>Related Lessons</h2>\n        <ul>`
      for (const [href, label] of adjacent) hubBody += `\n          <li><a href="${href}">${escH(label)}</a></li>`
      hubBody += `\n        </ul>`
    }
  }
  hubBody += `\n        <h2>Popular UpTools Sections &amp; Calculators</h2>\n        <ul>\n          <li><a href="/">UpTools Home — 570+ Free Online Tools</a></li>\n          <li><a href="/all-tools/">All Tools A\u2013Z Directory</a></li>\n          <li><a href="/learning/">AI &amp; DSA Interactive Learning Hub</a> · <a href="/learning/ai/">AI Guides</a> · <a href="/learning/dsa/">DSA Algorithms</a></li>\n          <li><a href="/games/">50+ Free Browser Games</a></li>\n          <li><a href="/blogs/">Trending Tech, Finance &amp; AI Blogs</a></li>\n          <li><a href="/income-tax-tool/">Income Tax Calculator India</a> · <a href="/gst-calculator/">GST Calculator</a> · <a href="/emi-calculator/">EMI Calculator</a> · <a href="/sip-calculator/">SIP Calculator</a></li>\n          <li><a href="/hncker/">HNCKER Security Guides</a> · <a href="/hackolution/">HACKOLUTION</a> · <a href="/hackolution/apps/">Free Android Apps</a> · <a href="/aiforrich/">AIFORRICH</a> · <a href="/aimakerich/">AIMakeRich</a> · <a href="/recoverypro-privacy/">RecoveryPRO Privacy</a></li>\n          <li><a href="/about/">About UpTools</a> · <a href="/contact/">Contact Us</a> · <a href="/privacy-policy/">Privacy Policy</a> · <a href="/sitemap.xml">XML Sitemap</a></li>\n        </ul>`
  html = injectRootSeo(html, hubBody)
  const outDir = join(dist, slug)
  const outFile = join(outDir, 'index.html')
  if (existsSync(outFile) && !(opts.noscriptLinks && opts.noscriptLinks.length)) {
    const prev = readFileSync(outFile, 'utf8')
    if (prev.includes('Related Tools &amp; Calculators')) {
      console.warn('  ⚠ skipped hub overwrite of richer page:', slug)
      return
    }
  }
  mkdirSync(outDir, { recursive: true }); writeFileSync(outFile, html)
}
buildHtml('hncker','HNCKER - Apps, Tools, Instagram & Videos','Follow HNCKER on Instagram, browse the free security tools, watch our tech videos, and download free Android apps.', hnckerHubSeo())
buildHtml('hackolution','HACKOLUTION - Tools, Instagram & YouTube Videos','Follow HACKOLUTION on Instagram, browse the free security tools, and watch full tutorials on YouTube.', sectionHubSeo('hackolution', 'HACKOLUTION Security Tools'))
buildHtml('hackolution/apps','Hackolution Apps','Download free Android APK apps by HACKOLUTION. Fast, ad-free APK downloads for Mouse Jiggler, Scan&PDF, NetShield Ad Blocker, RecoveryPRO, WiFi Analyzer, and Tank Battle.', hackolutionAppsSeo())
buildHtml('games','UpTools - Free Online Games','Play free online arcade, puzzle, card and word games on UpTools - Snake, Tetris, 2048, Pac-Man, Wordle and many more. No downloads, play in your browser.', gamesHubSeo())
buildHtml('aimakerich','AIMakeRich - Finance, Investing & Trading Guides','AIMakeRich: practical money guides that match our Instagram reels. Learn investing, trading strategies and finance with real code, step-by-step processes, FAQs and how-tos.', sectionHubSeo('aimakerich', 'AIMakeRich Finance Guides'))
buildHtml('aiforrich','AIFORRICH - Algo Trading, Pine Script & Crypto Trading Guides','AIFORRICH: Algo trading for international markets and crypto — reels + code guides. Practical quantitative trading strategies, Pine Script indicators, and automated execution bots with copy-paste code.', sectionHubSeo('aiforrich', 'AIFORRICH Trading Guides'))
// A-Z index hub: static links to every tool so crawlers can reach all 570
// pages from one high-authority URL (homepage is client-rendered).
{
  const sorted = [...ALL_TOOLS].sort((a, b) => a.title.localeCompare(b.title))
  const idxLinks = sorted.map(t => [hrefOf(t), t.title])
  const idxItems = sorted.slice(0, 100).map((t, i) => ({ '@type': 'ListItem', position: i + 1, name: t.title, url: SITE + hrefOf(t) }))
  buildHtml('all-tools',
    `All Tools A-Z - ${sorted.length}+ Free Online Tools`,
    `Every free UpTools tool in one alphabetical index: calculators, converters, image and PDF utilities, AI writing tools, finance, health and developer tools plus browser games. No sign-up, instant results.`,
    {
      itemList: { '@context': SCHEMA, '@type': 'ItemList', name: 'All UpTools Free Online Tools', numberOfItems: sorted.length, itemListElement: idxItems },
      noscriptLinks: idxLinks,
      noscriptTitle: 'All UpTools Free Online Tools, A to Z',
    })
}

buildHtml('about','About UpTools — Free Web Tools & Games','Learn how UpTools provides 570+ free web tools and 50+ games, how browser and server-backed features handle data, and how to report corrections.', {
  extraHtml: '<section id="editorial-policy"><h2>Editorial policy</h2><p>UpTools Editorial publishes practical guides and interactive tools. Articles provide general information, not financial, legal, medical, or professional advice. Check current official sources before acting on time-sensitive information.</p><p>We distinguish local browser processing from server-backed features and do not fabricate expert reviews, citations, or user results. Report an error through the <a href="/contact/">contact page</a> so it can be corrected.</p></section>'
})
buildHtml('privacy-policy','Privacy Policy — Browser Data, Servers & Cookies','Read how UpTools browser-based and server-backed features process data, how drafts remain on your device, and how cookies and advertising work.')
buildHtml('learning','Learning — DSA & AI Guides with Animations','Learn DSA and AI on UpTools — algorithms explained with step-by-step animations, practice questions and interview prep tips. Start with Quickselect.', { itemList: { '@context': 'https://schema.org', '@type': 'ItemList', name: 'UpTools Learning Tracks', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'DSA', url: SITE + '/learning/dsa/' }, { '@type': 'ListItem', position: 2, name: 'AI', url: SITE + '/learning/ai/' }] }, noscriptLinks: [['/learning/dsa/', 'DSA — Algorithms Explained with Animation'], ['/learning/ai/', 'AI — Plain-English Guides'], ['/learning/ai/how-ai-works/', 'How AI Actually Works in Plain English with Animation'], ['/learning/dsa/quickselect/', 'Quickselect Algorithm Explained with Animation']], noscriptTitle: 'UpTools Learning Tracks' })
buildHtml('learning/dsa','DSA Algorithms Explained with Animation','Master DSA with live animations — Quickselect and more. Each algorithm: visual walkthrough, code in Python & JavaScript, practice questions and interview tips.', { itemList: { '@context': 'https://schema.org', '@type': 'ItemList', name: 'DSA Algorithms Explained with Animation', itemListElement: [{ '@type': 'ListItem', position: 1, name: 'Quickselect Algorithm', url: SITE + '/learning/dsa/quickselect/' }] }, noscriptLinks: [['/learning/dsa/quickselect/', 'Quickselect Algorithm Explained with Animation (Kth Smallest in O(n))']], noscriptTitle: 'DSA Algorithms Explained with Animation' })
{
  const learning = JSON.parse(readFileSync(join(__dirname, '..', 'src/data/learning.json'), 'utf8'))
  const links = (learning.ai || []).map(a => [`/learning/ai/${a.slug}/`, a.title])
  buildHtml('learning/ai', 'AI Guides in Plain English with Animation | UpTools',
    'Learn AI through plain-English guides and live animations covering prompts, context, hallucinations, embeddings, RAG, agents, image generation, privacy, APIs, evaluation, and more.',
    {
      itemList: { '@context': 'https://schema.org', '@type': 'ItemList', name: 'AI Guides in Plain English with Animation', itemListElement: links.map(([url, name], i) => ({ '@type': 'ListItem', position: i + 1, name, url: SITE + url })) },
      noscriptLinks: links,
      noscriptTitle: 'AI Guides in Plain English with Animation'
    })
}
buildHtml('learning/ai/checking-ai-quality','Checking AI Quality: Evaluation, Benchmarks & Automated Testing | UpTools','Learn how to test, benchmark, and monitor AI outputs in production — interactive quality scorecard with animated accuracy, tone, format, and safety gauges, plus a real-time 5-case regression test runner. Includes LLM-as-a-Judge concepts, production Python & JavaScript eval code, 5 practice questions, and 4 FAQs.')
buildHtml('learning/ai/finetuning-vs-prompting','Fine-Tuning vs Prompting: When to Train, Prompt, or Use RAG | UpTools','Learn when to use Prompt Engineering, RAG (Retrieval-Augmented Generation), or Fine-Tuning — interactive decision flowchart animator, dynamic cost vs accuracy tradeoff simulator across 5 real-world sample tasks (customer support, medical diagnosis, SQL code generation, legal drafting, brand voice), LoRA/PEFT concepts, production Python & JavaScript code, 5 practice questions, and 4 FAQs.')
buildHtml('learning/ai/building-with-apis','Building with APIs: REST Endpoints, Payloads & Error Handling | UpTools','Learn how software connects to AI models using REST APIs — interactive API call builder with endpoint picker, Bearer authentication headers, JSON request payloads, live response streaming, and HTTP status code & error simulators (200, 401, 429, 500). Includes production Python & JavaScript code, 5 practice questions, and 4 FAQs.')
buildHtml('learning/ai/privacy-and-safety','Privacy and Safety with AI: Data Flow, PII Protection & Enterprise Security | UpTools','Master AI privacy, data safety, and prompt security with an interactive data flow animator and live PII risk meter. Discover what leaves your device when prompting AI, how model training retention works, how to sanitize passwords, OTPs, customer records, and API keys, plus Python & JavaScript anonymization code, 5 practice questions, and 4 FAQs.')
buildHtml('learning/ai/ai-costs-and-tokens','AI Costs and Tokens: How AI Pricing Works & Monthly Budget Planner | UpTools','Master AI token economics and API pricing with a live token counter & cost calculator in Indian Rupees (₹) across 3 model tiers, plus an interactive monthly budget planner slider. Explore input vs output pricing, prompt caching, tiered model routing, Python & JavaScript cost estimators, 5 practice questions, and 4 FAQs.')
buildHtml('learning/ai/ai-for-small-business','AI for Small Business: Automate Daily Ops, WhatsApp & Marketing | UpTools','Master AI automation for small businesses with an interactive shop day simulator — automate morning price lists & inventory, noon WhatsApp customer replies, and evening accounts & bookkeeping. Explore real-time time-saved meters, cost comparison toggles, Python & JavaScript automation code, 5 practice questions, 4 FAQs and actionable business tips.')
buildHtml('learning/ai/ai-for-resumes-interviews','AI for Resumes & Interviews: ATS Optimization, Bullet Power & Mock Prep | UpTools','Master AI for resumes and interviews with an interactive resume bullet transformer & STAR interview simulator — watch weak bullets transform with metrics and action verbs, boost ATS match scores, practice behavioral mock questions, and explore Python & JavaScript prompt automation. Includes 5 practice questions, 4 FAQs and interview tips.')
buildHtml('learning/ai/ai-agents-that-do-tasks','AI Agents That Do Tasks: How Autonomous AI Plans, Uses Tools & Takes Action | UpTools','Learn how AI Agents work with an interactive step-by-step simulator — see an agent reason (ReAct loop), plan multi-step workflows, call search/database/email tools, and enforce human approval gates. Includes Python & JavaScript code, 5 practice questions, 4 FAQs and interview tips.')
buildHtml('learning/ai/image-generation-basics','Image Generation Basics: How Diffusion Models Turn Text into Art & Photos | UpTools','Learn how AI image generation works with an interactive diffusion simulator — explore prompt strength (CFG scale), step-by-step progressive denoising stages, text conditioning with CLIP, and latent space decoding. Includes Python & JavaScript code, 5 practice questions, 4 FAQs and interview tips.')
buildHtml('learning/ai/voice-and-video-ai','Voice & Video AI: Text-to-Speech (TTS), Voice Cloning & Talking Avatars | UpTools','Learn how AI voice synthesis and video generation work with an interactive TTS & talking-avatar simulator — explore text-to-phoneme conversion, mel-spectrogram acoustic modeling, vocoder synthesis (HiFi-GAN), pitch/speed modulation, and viseme lip-syncing. Includes Python & JavaScript code, 5 practice questions, 4 FAQs and interview tips.')
buildHtml('learning/ai/context-and-memory','Context & Memory: Why AI Forgets and How to Make It Remember | UpTools','Learn why AI forgets mid-conversation with a live sliding-context-window demo — tokens fill up, the oldest messages drop, and a memory toggle keeps key facts alive. Includes Python & JavaScript chat-memory code, 5 practice questions, 4 FAQs and interview tips.', { ogImage: '/assets/learning/ai/ai-lesson3-hero.jpg' })
buildHtml('learning/ai/embeddings-and-search','Embeddings and Search: How AI Understands Meaning with Vectors | UpTools','Learn how AI turns text into meaning with a live 2D semantic dot map — type or click any word (chai, coffee, king, queen, car, computer) to see nearest neighbours by cosine similarity distance. Includes vector search code in Python & JavaScript, 5 practice questions, 4 FAQs and interview tips.')
buildHtml('learning/ai/hallucinations-and-verifying','AI Hallucinations & How to Verify AI Answers | UpTools','Learn why AI invents confident-sounding facts with a live confident-vs-true meter — drag a slider from raw guess to source-verified answer and watch AI confidence stay pinned at 95% while the truth meter gets checked claim by claim. Includes Python & JavaScript claim-verification code, 5 practice questions, 4 FAQs and interview tips.', { ogImage: '/assets/learning/ai/ai-lesson4-hero.jpg' })
buildHtml('learning/ai/how-ai-works','How AI Actually Works in Plain English with Animation | UpTools','See how AI really works with a live next-word predictor — animated probability bars, a plain-English 5-step explanation, Python & JavaScript code, 5 practice questions, 4 FAQs and interview tips.', { ogImage: '/assets/learning/ai/ai-lesson1-hero.jpg' })
buildHtml('learning/ai/prompting-that-gets-results','Prompting That Gets Results: Write AI Prompts That Work | UpTools','Learn prompting that gets results with a live prompt improver — toggle context, examples and check rules and watch output quality bars climb. Includes a 5-step method, Python & JavaScript prompt-builder code, 5 practice questions, 4 FAQs and interview tips.', { ogImage: '/assets/learning/ai/ai-lesson2-hero.jpg' })
buildHtml('learning/ai/rag-chat-with-documents','Chat With Your Documents (RAG): How AI Answers from Your Files | UpTools','Learn Retrieval-Augmented Generation (RAG) with a live interactive simulator — ask questions across 3 sample documents, see retrieved chunks highlighted with source citations, and toggle RAG on/off to compare grounded vs hallucinated answers. Includes Python & JavaScript code, 5 practice questions, 4 FAQs and interview tips.')
buildHtml('learning/dsa/quickselect','Quickselect Algorithm Explained with Animation (Kth Smallest in O(n))','Learn Quickselect step by step with a live animation — find the kth smallest element without full sorting. Includes Python & JavaScript code, 5 practice questions and interview tips.')
// NOTE: per-game pages are generated by the tool loop above (FAQ + breadcrumb +
// related links). Do NOT re-build them here — a buildHtml() call after the loop
// overwrites the rich page with a thin template shell (snake regressed this way).

// ---- Blogs: prerender /blogs and /blogs/<slug> ----
let blogCount = 0
try {
  const rawBlogs = JSON.parse(readFileSync(join(__dirname, '..', 'src/data/blogs.json'), 'utf8'))
  const blogs = Array.isArray(rawBlogs) ? rawBlogs : (rawBlogs.blogs || [])
  for (const b of blogs) {
    const slug = `blogs/${b.slug}`
    const rawTitle = b.title
    const rawDesc = b.desc
    const blogOg = b.coverImage || '/assets/og/default.png'
    const ogImage = blogOg.startsWith('/') ? blogOg : '/' + blogOg
    let html = template
    const blogSerp = serpTitle(rawTitle)
    const blogTitleTag = (blogSerp.length + 10) <= 60 ? `${blogSerp} | UpTools` : blogSerp
    html = html.replace(/<title[^>]*>.*?<\/title>/, `<title data-rh="true">${escAttr(blogTitleTag)}</title>`)
    const descTag = `<meta data-rh="true" name="description" content="${escAttr(serpDesc(rawDesc))}" />`
    if (/<meta[^>]*name="description"/.test(html)) html = html.replace(/<meta[^>]*name="description"[^>]*\/>/, descTag)
    else html = html.replace(/<\/title>/, `</title>\n    ${descTag}`)
    html = html.replace(/<link[^>]*rel="canonical"[^>]*\/>/, `<link data-rh="true" rel="canonical" href="${SITE}/${slug}/" />`)
    const upsertBlog = (property, value) => {
      const tag = `<meta data-rh="true" property="${property}" content="${escAttr(value)}" />`
      const re = new RegExp(`<meta[^>]*property="${property}"[^>]*\\/?>`)
      if (re.test(html)) html = html.replace(re, tag)
      else html = html.replace('</head>', `    ${tag}\n  </head>`)
    }
    const upsertNameBlog = (name, value) => {
      const tag = `<meta data-rh="true" name="${name}" content="${escAttr(value)}" />`
      const re = new RegExp(`<meta[^>]*name="${name}"[^>]*\\/?>`)
      if (re.test(html)) html = html.replace(re, tag)
      else html = html.replace('</head>', `    ${tag}\n  </head>`)
    }
    upsertBlog('og:title', blogTitleTag)
    upsertBlog('og:description', serpDesc(rawDesc))
    upsertBlog('og:url', `${SITE}/${slug}/`)
    upsertBlog('og:type', 'article')
    upsertBlog('og:site_name', 'UpTools')
    upsertBlog('og:image', `${SITE}${ogImage}`)
    if (!/og:image:width/.test(html)) html = html.replace('</head>', `    <meta property="og:image:width" content="1200" />\n  </head>`)
    if (!/og:image:height/.test(html)) html = html.replace('</head>', `    <meta property="og:image:height" content="630" />\n  </head>`)
    upsertNameBlog('twitter:card', 'summary_large_image')
    upsertNameBlog('twitter:title', blogTitleTag)
    upsertNameBlog('twitter:description', serpDesc(rawDesc))
    const twBlog = `<meta data-rh="true" name="twitter:image" content="${SITE}${ogImage}" />`
    if (/twitter:image/.test(html)) html = html.replace(/<meta[^>]*name="twitter:image"[^>]*\/?>/, twBlog)
    else html = html.replace('</head>', `    ${twBlog}\n  </head>`)
    const articleLd = { '@context':'https://schema.org','@type':'BlogPosting', headline: rawTitle, description: rawDesc, image: `${SITE}${ogImage}`, datePublished: b.date, dateModified: b.date, author: { '@type':'Organization', name: 'UpTools Editorial', url: SITE+'/about/#editorial-policy' }, publisher: { '@type':'Organization', name:'UpTools', logo:{'@type':'ImageObject', url: SITE+'/assets/logo/uptools-logo.svg'}}, mainEntityOfPage:{'@type':'WebPage','@id': `${SITE}/${slug}/`}, keywords: (b.keywords||b.tags||[]).join(', '), articleSection: b.category }
    html = html.replace('</head>', `    <script type="application/ld+json" data-prerender-schema="true">${JSON.stringify(articleLd)}</script>\n  </head>`)
    const bcLd = { '@context':'https://schema.org','@type':'BreadcrumbList', itemListElement: [ { '@type':'ListItem', position:1, name:'Home', item: SITE+'/' }, { '@type':'ListItem', position:2, name:'Blogs', item: SITE+'/blogs/' }, { '@type':'ListItem', position:3, name: rawTitle, item: SITE+'/'+slug+'/' } ] }
    html = html.replace('</head>', `    <script type="application/ld+json" data-prerender-schema="true">${JSON.stringify(bcLd)}</script>\n  </head>`)
    if (b.faq && b.faq.length) {
      const faqLd = { '@context':'https://schema.org','@type':'FAQPage', mainEntity: b.faq.map(f=>({ '@type':'Question', name:f.q, acceptedAnswer:{'@type':'Answer', text:f.a}})) }
      html = html.replace('</head>', `    <script type="application/ld+json" data-prerender-schema="true">${JSON.stringify(faqLd)}</script>\n  </head>`)
    }
    const stripHtml = (s) => s.replace(/<[^>]+>/g, ' ').replace(/\s+/g,' ').trim()
    let blogBody = `        <h1>${esc(rawTitle)}</h1>\n        <p>${esc(rawDesc)}</p>`
    if (b.content) blogBody += `\n        <h2>Article Summary &amp; Analysis</h2>\n        <p>${esc(stripHtml(b.content).slice(0, 2200))}</p>`
    if (b.faq && b.faq.length) {
      blogBody += `\n        <h2>Frequently Asked Questions</h2>\n        <dl>`
      for (const f of b.faq) blogBody += `\n          <dt>${esc(f.q)}</dt><dd>${esc(f.a)}</dd>`
      blogBody += `\n        </dl>`
    }
    if (b.relatedTools && b.relatedTools.length) {
      blogBody += `\n        <h2>Related Tools on UpTools</h2>\n        <ul>`
      for (const rt of b.relatedTools) blogBody += `\n          <li><a href="/${escAttr(rt.slug)}/">${esc(rt.name)}</a> \u2014 ${esc(rt.desc || '')}</li>`
      blogBody += `\n        </ul>`
    }
    const blogIndex = blogs.findIndex(x => x.slug === b.slug)
    const relatedPosts = [...new Map([
      ...relatedBlogs(b, blogs, 3),
      blogs[blogIndex - 1],
      blogs[blogIndex + 1],
    ].filter(Boolean).map(x => [x.slug, x])).values()]
    if (relatedPosts.length) {
      blogBody += `\n        <h2>Related Reading</h2>\n        <ul>`
      for (const rb of relatedPosts) blogBody += `\n          <li><a href="/blogs/${escAttr(rb.slug)}/">${esc(rb.title)}</a></li>`
      blogBody += `\n        </ul>`
    }
    blogBody += `\n        <h2>Explore More</h2>\n        <p><a href="/blogs/">All Trending Blogs</a> · <a href="/">UpTools Home</a> · <a href="/all-tools/">All 570+ Tools A\u2013Z</a> · <a href="/games/">Free Browser Games</a> · <a href="/learning/">AI &amp; DSA Learning</a> · <a href="/sitemap.xml">Sitemap</a></p>`
    html = injectRootSeo(html, blogBody)
    const outDir = join(dist, slug)
    mkdirSync(outDir, { recursive:true })
    writeFileSync(join(outDir,'index.html'), html)
    blogCount++
  }
  {
    const rawTitle = 'Blogs - Trending Tech, Cricket, Sports & AI News'
    const rawDesc = 'Explore trending stories from India, USA & UK on iPhone 17, Asia Cup 2026, US Open tennis, Premier League, and the best AI tools — curated by UpTools.'
    const slug = 'blogs'
    let html = template
    html = html.replace(/<title[^>]*>.*?<\/title>/, `<title data-rh="true">${esc(rawTitle)} | UpTools</title>`)
    const descTag = `<meta data-rh="true" name="description" content="${escAttr(rawDesc)}" />`
    if (/<meta[^>]*name="description"/.test(html)) html = html.replace(/<meta[^>]*name="description"[^>]*\/>/, descTag)
    else html = html.replace(/<\/title>/, `</title>\n    ${descTag}`)
    html = html.replace(/<link[^>]*rel="canonical"[^>]*\/>/, `<link data-rh="true" rel="canonical" href="${SITE}/${slug}/" />`)
    const upsert2 = (property, value) => {
      const tag=`<meta data-rh="true" property="${property}" content="${escAttr(value)}" />`
      const re=new RegExp(`<meta[^>]*property="${property}"[^>]*\\/?>`)
      if(re.test(html)) html=html.replace(re,tag); else html=html.replace('</head>',`    ${tag}\n  </head>`)
    }
    upsert2('og:title', `${rawTitle} | UpTools`); upsert2('og:description', rawDesc); upsert2('og:url', SITE+'/'+slug+'/'); upsert2('og:type','website'); upsert2('og:site_name','UpTools')
    upsert2('og:image', SITE+'/assets/og/default.png')
    if(!/og:image:width/.test(html)) html=html.replace('</head>',`    <meta property="og:image:width" content="1200" />\n  </head>`)
    if(!/og:image:height/.test(html)) html=html.replace('</head>',`    <meta property="og:image:height" content="630" />\n  </head>`)
    const bc = { '@context':'https://schema.org','@type':'BreadcrumbList', itemListElement: [ { '@type':'ListItem', position:1, name:'Home', item: SITE+'/' }, { '@type':'ListItem', position:2, name:'Blogs', item: SITE+'/blogs/' } ] }
    html = html.replace('</head>', `    <script type="application/ld+json">${JSON.stringify(bc)}</script>\n  </head>`)
    const rawBlogs2 = JSON.parse(readFileSync(join(__dirname, '..', 'src/data/blogs.json'), 'utf8'))
    const blogs2 = Array.isArray(rawBlogs2) ? rawBlogs2 : (rawBlogs2.blogs || [])
    const il = { '@context':'https://schema.org','@type':'ItemList', name:'UpTools Trending Blogs', itemListElement: blogs2.map((b,i)=>({ '@type':'ListItem', position:i+1, name:b.title, url: `${SITE}/blogs/${b.slug}/` })) }
    html = html.replace('</head>', `    <script type="application/ld+json">${JSON.stringify(il)}</script>\n  </head>`)
    const escHub = (s) => s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    let hubBody = `        <h1>UpTools Trending Blogs — Tech, Cricket, Sports &amp; AI News</h1>\n        <p>${escHub(rawDesc)}</p>\n        <h2>Latest Articles &amp; Guides</h2>\n        <ul>`
    const sortedBlogs = [...blogs2].sort((a, b) => (b.date || '').localeCompare(a.date || ''))
    for (const b of sortedBlogs) {
      hubBody += `\n          <li><a href="/blogs/${b.slug}/">${escHub(b.title)}</a> \u2014 ${escHub((b.desc || '').slice(0, 120))}</li>`
    }
    hubBody += `\n        </ul>\n        <h2>Explore UpTools</h2>\n        <p><a href="/">UpTools Home</a> · <a href="/all-tools/">All 570+ Tools A\u2013Z</a> · <a href="/games/">Free Browser Games</a> · <a href="/learning/">AI &amp; DSA Learning</a> · <a href="/sitemap.xml">Sitemap</a></p>`
    html = injectRootSeo(html, hubBody)
    const outDir=join(dist,slug); mkdirSync(outDir,{recursive:true}); writeFileSync(join(outDir,'index.html'),html)
    blogCount++
  }
  console.log(`✅ Generated SEO HTML for ${blogCount} blog pages (/blogs + posts)`)
} catch (e) { console.warn('⚠️  Blogs SEO generation skipped:', e.message) }

console.log(`✅ Generated SEO HTML for ${count} tools`)
