import { Component as ReactComponent } from 'react'
import { Routes, Route, useLocation, Navigate, Link } from 'react-router-dom'
import { lazy, Suspense, useState, useEffect } from 'react'
import { Helmet } from 'react-helmet-async'
import Navbar from './components/Navbar'
import Footer from './components/Footer'
import MeshBackground from './components/MeshBackground'
import GameAdSlot from './components/GameAdSlot'
import { AD_SLOTS } from './config/ads'
import HomePage from './pages/HomePage'
import AllToolsPage from './pages/AllToolsPage'

class ErrorBoundary extends ReactComponent {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  render() {
    if (this.state.error) return (
      <div className="glass max-w-lg mx-auto text-center py-16 px-6 my-10">
        <div className="text-4xl mb-3">⚠️</div>
        <h1 className="text-xl font-bold text-white mb-2">Something went wrong</h1>
        <p className="text-xs text-slate-400 mb-6 font-mono">{String(this.state.error)}</p>
        <a href="/" className="glow-btn text-xs px-5 py-2.5 rounded-xl no-underline inline-block">← Back to Home</a>
      </div>
    )
    return this.props.children
  }
}

const GamesPage = lazy(() => import('./pages/GamesPage'))
const HnckerPage = lazy(() => import('./pages/HnckerPage'))
const HackolutionPage = lazy(() => import('./pages/HackolutionPage'))
const HackolutionApps = lazy(() => import('./pages/HackolutionApps'))
const AimakerichPage = lazy(() => import('./pages/AimakerichPage'))
const AiforrichPage = lazy(() => import('./pages/AiforrichPage'))
const AboutPage = lazy(() => import('./pages/AboutPage'))
const PrivacyPolicyPage = lazy(() => import('./pages/PrivacyPolicyPage'))
const BlogsPage = lazy(() => import('./pages/BlogsPage'))
const BlogPostPage = lazy(() => import('./pages/BlogPostPage'))
const LearningPage = lazy(() => import('./pages/LearningPage'))
const LearningAIPage = lazy(() => import('./pages/LearningAIPage'))
const HowAIWorksPage = lazy(() => import('./pages/HowAIWorksPage'))
const PromptingPage = lazy(() => import('./pages/PromptingPage'))
const ContextMemoryPage = lazy(() => import('./pages/ContextMemoryPage'))
const HallucinationsPage = lazy(() => import('./pages/HallucinationsPage'))
const EmbeddingsPage = lazy(() => import('./pages/EmbeddingsPage'))
const RagPage = lazy(() => import('./pages/RagPage'))
const AgentsPage = lazy(() => import('./pages/AgentsPage'))
const ImageGenPage = lazy(() => import('./pages/ImageGenPage'))
const VoiceVideoPage = lazy(() => import('./pages/VoiceVideoPage'))
const ResumesPage = lazy(() => import('./pages/ResumesPage'))
const SmallBizPage = lazy(() => import('./pages/SmallBizPage'))
const CostsPage = lazy(() => import('./pages/CostsPage'))
const SafetyPage = lazy(() => import('./pages/SafetyPage'))
const ApisPage = lazy(() => import('./pages/ApisPage'))
const FinetunePage = lazy(() => import('./pages/FinetunePage'))
const QualityPage = lazy(() => import('./pages/QualityPage'))
const LearningDSAPage = lazy(() => import('./pages/LearningDSAPage'))
const QuickselectPage = lazy(() => import('./pages/QuickselectPage'))

// Duplicate hackolution/* guides consolidated on hncker/* (same tool, one canonical URL).
// Worker 301s cover production; this covers SPA client-side navigation.
const HNCKER_CANONICAL = new Set([
  'aircrack', 'apkleaks', 'burp', 'ddos', 'exif', 'ffuf', 'hashcat', 'holehe',
  'hping3', 'hydra', 'metasploit', 'mosint', 'nmap', 'phunter', 'seeker',
  'sherlock', 'sqlmap', 'subfinder', 'theharvester', 'whatsosint', 'wireshark',
])

const CANONICAL_TOOL_REDIRECTS = {
  'random-password-generator': '/password-generator/',
  'facebook-video-downloader-hd': '/facebook-video-downloader/',
  'calorie-intake-calculator': '/calorie-calculator/',
  'character-counter': '/word-counter/',
  'home-loan-prepayment-calculator': '/home-loan-prepay-calculator/',
  'chat-export-analyzer': '/whatsapp-chat-analyzer/',
  'regex-tester': '/regex-visualizer/',
}

// Dynamic tool component loader
function ToolRoute() {
  const location = useLocation()
  const slug = location.pathname.replace(/^\//, '').replace(/\/$/, '')
  const [Component, setComponent] = useState(null)
  const [notFound, setNotFound] = useState(false)

  const twin = slug.match(/^hackolution\/([^/]+)$/)
  const canonicalTool = CANONICAL_TOOL_REDIRECTS[slug]
  const isCanonicalRedirect = !!((twin && HNCKER_CANONICAL.has(twin[1])) || canonicalTool)

  useEffect(() => {
    if (isCanonicalRedirect) return
    if (!slug || slug === 'games' || slug === 'hncker' || slug === 'hackolution' || slug === 'hackolution/apps' || slug === 'aimakerich' || slug === 'aiforrich' || slug === 'learning' || slug.startsWith('learning/')) {
      setNotFound(true)
      return
    }
    const compName = slug.replace(/\//g, '_').replace(/-/g, '_')

    import(`./tools/${compName}.jsx`)
      .then(mod => setComponent(() => mod.default))
      .catch(() => setNotFound(true))
  }, [slug, isCanonicalRedirect])

  if (twin && HNCKER_CANONICAL.has(twin[1])) {
    return <Navigate to={`/hncker/${twin[1]}/`} replace />
  }
  if (canonicalTool) return <Navigate to={canonicalTool} replace />

  if (notFound) {
    return (
      <div className="glass max-w-xl mx-auto text-center py-16 px-6 my-8">
        <Helmet>
          <title>Page Not Found | UpTools</title>
          <meta name="robots" content="noindex, follow" />
        </Helmet>
        <div className="text-4xl mb-3">🧭</div>
        <h1 className="text-2xl font-extrabold text-white mb-2">Page Not Found</h1>
        <p className="text-sm text-slate-400 mb-6">
          The page you’re looking for may have moved or doesn’t exist. Explore our popular tools below:
        </p>
        <div className="flex flex-wrap justify-center gap-2 mb-6">
          <Link to="/income-tax-tool/" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-slate-300 hover:text-white no-underline">Income Tax Calculator</Link>
          <Link to="/gst-calculator/" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-slate-300 hover:text-white no-underline">GST Calculator</Link>
          <Link to="/emi-calculator/" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-slate-300 hover:text-white no-underline">EMI Calculator</Link>
          <Link to="/all-tools/" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-slate-300 hover:text-white no-underline">All Tools A–Z</Link>
          <Link to="/games/" className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/5 border border-white/10 text-slate-300 hover:text-white no-underline">Free Games</Link>
        </div>
        <Link to="/" className="glow-btn text-sm px-6 py-2.5 rounded-xl no-underline inline-block">← Back to Home</Link>
      </div>
    )
  }

  if (!Component) {
    return (
      <div className="flex items-center justify-center min-h-[50vh]">
        <div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" />
      </div>
    )
  }

  return <ErrorBoundary><Component /></ErrorBoundary>
}

function Loading() {
  return (
    <div className="flex items-center justify-center min-h-[50vh]">
      <div className="w-8 h-8 border-2 border-brand border-t-transparent rounded-full animate-spin" />
    </div>
  )
}

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])
  return null
}

function SidebarLayout({ children }) {
  const location = useLocation()
  // Only individual games (/games/<name>[/]) are full-page (they carry their own aside ads).
  // The /games landing is a catalog and must keep the outer sidebar + aside ads like other pages.
  // (Fix: startsWith('/games/') wrongly stripped the sidebar for /games/ with a trailing slash.)
  const isGame = /^\/games\/[^/]+\/?$/.test(location.pathname)
  if (isGame) return children

  return (
    <div className="flex gap-4">
      {/* Rail slots keep STATIC keys (no pathname): remounting 600px rails on
          every SPA navigation collapses/re-expands the layout = desktop CLS.
          Slots persist across navigations; the ad simply stays. */}
      <div className="hidden lg:block w-[160px] shrink-0 sticky top-24 self-start">
        <GameAdSlot key="rail-left" slot={AD_SLOTS.railLeft} format="vertical" width={160} height={600} className="mt-2" />
      </div>
      <div className="flex-1 min-w-0">
        {children}
      </div>
      <div className="hidden lg:block w-[160px] shrink-0 sticky top-24 self-start">
        <GameAdSlot key="rail-right" slot={AD_SLOTS.railRight} format="vertical" width={160} height={600} className="mt-2" />
      </div>
    </div>
  )
}

export default function App() {
  return (
    <div className="relative min-h-screen">
      <MeshBackground />
      <div className="relative z-10">
        <Navbar />
        <ScrollToTop />
        <main className="max-w-6xl xl:max-w-7xl 2xl:max-w-screen-2xl mx-auto px-5 py-8">
          <Suspense fallback={<Loading />}>
            <SidebarLayout>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/games" element={<GamesPage />} />
                <Route path="/hncker" element={<HnckerPage />} />
                <Route path="/hackolution" element={<HackolutionPage />} />
                <Route path="/hackolution/apps" element={<HackolutionApps />} />
                <Route path="/aimakerich" element={<AimakerichPage />} />
                <Route path="/aiforrich" element={<AiforrichPage />} />
                <Route path="/about" element={<AboutPage />} />
                <Route path="/privacy-policy" element={<PrivacyPolicyPage />} />
                <Route path="/all-tools" element={<AllToolsPage />} />
                <Route path="/blogs" element={<BlogsPage />} />
                <Route path="/blogs/:slug" element={<BlogPostPage />} />
                <Route path="/learning" element={<LearningPage />} />
                <Route path="/learning/ai" element={<LearningAIPage />} />
                <Route path="/learning/ai/how-ai-works" element={<HowAIWorksPage />} />
                <Route path="/learning/ai/prompting-that-gets-results" element={<PromptingPage />} />
                <Route path="/learning/ai/context-and-memory" element={<ContextMemoryPage />} />
                <Route path="/learning/ai/hallucinations-and-verifying" element={<HallucinationsPage />} />
                <Route path="/learning/ai/embeddings-and-search" element={<EmbeddingsPage />} />
                <Route path="/learning/ai/rag-chat-with-documents" element={<RagPage />} />
                <Route path="/learning/ai/ai-agents-that-do-tasks" element={<AgentsPage />} />
                <Route path="/learning/ai/image-generation-basics" element={<ImageGenPage />} />
                <Route path="/learning/ai/voice-and-video-ai" element={<VoiceVideoPage />} />
                <Route path="/learning/ai/ai-for-resumes-interviews" element={<ResumesPage />} />
                <Route path="/learning/ai/ai-for-small-business" element={<SmallBizPage />} />
                <Route path="/learning/ai/ai-costs-and-tokens" element={<CostsPage />} />
                <Route path="/learning/ai/privacy-and-safety" element={<SafetyPage />} />
                <Route path="/learning/ai/building-with-apis" element={<ApisPage />} />
                <Route path="/learning/ai/finetuning-vs-prompting" element={<FinetunePage />} />
                <Route path="/learning/ai/checking-ai-quality" element={<QualityPage />} />
                <Route path="/learning/dsa" element={<LearningDSAPage />} />
                <Route path="/learning/dsa/quickselect" element={<QuickselectPage />} />
                <Route path="*" element={<ToolRoute />} />
              </Routes>
            </SidebarLayout>
          </Suspense>
        </main>
        <Footer />
      </div>
    </div>
  )
}
