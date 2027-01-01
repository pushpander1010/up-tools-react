import { useState } from 'react'
import ToolLayout from '../components/ToolLayout'

const COMMANDS = [
  ['WEI', 'World equity indices in points — S&P 500, Nasdaq-100, Nikkei 225, KOSPI 200 and Nifty 50 — with each exchange open/closed'],
  ['MON', 'Your watchlist of any symbols'],
  ['GP', 'Price chart with candles, volume, SMA, EMA, Bollinger Bands, RSI and MACD (15-minute to weekly)'],
  ['HP', 'Daily historical prices with daily change, exportable to CSV'],
  ['IMAP', 'Market heat map of stocks or crypto, sized by 24-hour volume'],
  ['MOST', 'Most active, top gainers and top losers'],
  ['FXC', 'Live FX majors with bid/ask, a cross-rate grid, 166 currencies and a converter'],
  ['CMDTY', 'WTI and Brent oil, natural gas, gold, silver, copper, platinum, palladium with units'],
  ['BTMM', 'SOFR, EFFR and repo rates, 40+ central-bank policy rates, Treasury auctions, US debt'],
  ['YCRV', 'US Treasury curve today, a month ago and a year ago, plus 2s10s and 3m10y spreads'],
  ['WIRP', 'Odds of each Fed decision and of economy events'],
  ['ECST', 'Any country\u2019s economy — GDP growth, inflation, unemployment, debt — with IMF forecasts'],
  ['ECO', 'Economic calendar: FOMC, ECB, BoE, BLS and BEA releases, Treasury auctions, holidays'],
  ['DES', 'Company profile, industry, headquarters, Wikipedia summary, latest 10-K and 10-Q links'],
  ['EQS', 'Screener with a filter language, e.g. chg > 3% and vol > 5e6'],
  ['CF', 'A company\u2019s SEC filings, filterable by form (10-K, 10-Q, 8-K, Form 4, S-1, 13D/13G)'],
  ['SI', 'Short-sale volume ratio for the latest trading day (FINRA)'],
  ['ECDR', 'IPO and pre-IPO markets with per-share price, volume and open interest'],
  ['OMON', 'BTC, ETH, SOL and XRP option chains with bid, ask, implied volatility and delta'],
  ['CRYPTO', 'Market cap and dominance, Fear & Greed, funding rates, DeFi TVL, stablecoins'],
  ['N', 'Market news, central-bank and regulator press releases, world news'],
]

const faq = [
  { q: 'Is Terminal Zero really free?', a: 'Yes. It is an open-source (MIT) Bloomberg Terminal alternative with 30 Bloomberg-style commands and 46 free data sources. No signup, no API key and no payment. The page itself fetches every source directly from your browser.' },
  { q: 'Does it need an account or API key?', a: 'No. There is no login wall and no key to paste. Where a free source is a tracking price rather than an official exchange quote, the panel says so.' },
  { q: 'Does it cover Indian markets?', a: 'Yes. Nifty 50 sits alongside the S&P 500, Nasdaq-100, Nikkei 225 and KOSPI 200 in the WEI command, shown in index points. Dollar prices can also be displayed in rupees, and the page auto-detects the Asia/Kolkata timezone.' },
  { q: 'Where does the data come from?', a: 'Forty-six free public sources including Hyperliquid, Kraken, Binance, CoinGecko, DefiLlama, Frankfurter and the ECB, gold-api.com, the US Treasury, the New York Fed, the BIS, the World Bank, the IMF, the OECD, Eurostat, SEC EDGAR, FINRA, Kalshi, Polymarket and GDELT. Twelve slower sources arrive as snapshots refreshed on a schedule.' },
  { q: 'Is this financial advice?', a: 'No. It is a data terminal. Prices from free sources can be delayed or indicative, so check the source named on each panel before you trade.' },
  { q: 'Who made it?', a: 'Terminal Zero is an open-source project by RitOnchain, published under the MIT licence. UpTools hosts an unmodified copy of the page and credits the original project here.' },
]

export default function terminal_zero() {
  const [full, setFull] = useState(false)
  return (
    <ToolLayout
      title="Terminal Zero \u2014 Free Bloomberg Terminal Alternative"
      desc="Free, open-source Bloomberg Terminal alternative: 30 Bloomberg-style commands, 46 free data sources, world indices, FX, commodities, rates, macro, crypto and SEC filings. No signup, no API key."
      icon="\ud83d\udcca"
      iconBg="rgba(245,165,36,0.10)"
      category="finance"
      slug="terminal-zero"
      faq={faq}
      schema={{
        '@context': 'https://schema.org',
        '@type': 'SoftwareApplication',
        name: 'Terminal Zero',
        applicationCategory: 'FinanceApplication',
        operatingSystem: 'Web',
        url: 'https://www.uptools.in/terminal-zero/',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        description: 'Free open-source Bloomberg Terminal alternative with 30 commands and 46 keyless market data sources.',
      }}
    >
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold text-white">Terminal Zero</div>
              <div className="text-xs text-slate-400">30 commands &middot; 46 free sources &middot; no signup &middot; no API keys &middot; $0</div>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => setFull(!full)}
                className="px-4 py-2 rounded-xl bg-amber-500 text-black font-bold text-xs hover:bg-amber-400 transition-all"
              >
                {full ? 'Exit full screen' : 'Full screen'}
              </button>
              <a
                href="/terminal-zero/app.html"
                target="_blank"
                rel="noopener noreferrer"
                className="px-4 py-2 rounded-xl border border-white/15 text-slate-200 font-semibold text-xs hover:bg-white/5 transition-all"
              >
                Open in new tab
              </a>
            </div>
          </div>
        </div>

        <div className={full ? 'fixed inset-0 z-[999] bg-black' : 'rounded-2xl overflow-hidden border border-white/10 bg-black'}>
          <iframe
            title="Terminal Zero \u2014 free Bloomberg Terminal alternative"
            src="/terminal-zero/app.html"
            className="w-full block"
            style={{ height: full ? '100vh' : '78vh', minHeight: '560px', border: 0 }}
            allow="clipboard-write"
          />
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5">
          <h2 className="text-lg font-bold text-white mb-1">How to drive it</h2>
          <p className="text-sm text-slate-400 mb-4">
            Type a command in the bar at the top (press <code className="text-amber-300">/</code> to jump there) and hit Enter.
            Examples: <code className="text-amber-300">NIFTY GP</code>, <code className="text-amber-300">NVDA DES</code>,{' '}
            <code className="text-amber-300">BTC OMON</code>, <code className="text-amber-300">ECO</code>,{' '}
            <code className="text-amber-300">EQS chg &gt; 3% and vol &gt; 5e6</code>. Panels resize, go full screen, export to CSV.
          </p>
          <div className="grid sm:grid-cols-2 gap-2">
            {COMMANDS.map(([cmd, what]) => (
              <div key={cmd} className="flex gap-3 rounded-xl border border-white/8 bg-black/30 p-3">
                <code className="text-amber-300 font-bold text-xs shrink-0 w-14">{cmd}</code>
                <span className="text-xs text-slate-300 leading-relaxed">{what}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-5 space-y-3">
          <h2 className="text-lg font-bold text-white">Why it is on UpTools</h2>
          <p className="text-sm text-slate-300 leading-relaxed">
            A Bloomberg Terminal seat costs roughly $27,000 a year. Terminal Zero is an MIT-licensed open-source project
            that puts world indices, FX, commodities, rates, macro, crypto and SEC filings on one page that costs nothing
            and asks for no account. UpTools hosts an unmodified copy so you can open it on a phone or a laptop without
            hunting for the link. Credit and thanks to the original author, RitOnchain.
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Not financial advice. Free-source prices can be delayed or indicative; every panel names its source.
            Original project: <a className="text-amber-300 underline" href="https://github.com/RitOnchain/terminal-zero" target="_blank" rel="noopener noreferrer">github.com/RitOnchain/terminal-zero</a> (MIT).
          </p>
        </div>
      </div>
    </ToolLayout>
  )
}
