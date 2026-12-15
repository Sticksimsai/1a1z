import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import Home from './pages/Home';
import Etch from './pages/Etch';
import PlatePage from './pages/PlatePage';
import Plates from './pages/Plates';
import Runes from './pages/Runes';
import How from './pages/How';
import Sealed, { SealedJoin } from './pages/Sealed';
import SealedChat from './pages/SealedChat';
import SealedVerify from './pages/SealedVerify';
import { usePlates } from './store';
import '@fontsource/jetbrains-mono/400.css'; import '@fontsource/jetbrains-mono/500.css'; import '@fontsource/jetbrains-mono/700.css';
import '@fontsource-variable/onest';
import { Glyph, Toaster, useSpot } from './fx';
import { plates } from './store';
import { wallApi } from './api';
import './styles.css';

function Top() { const { pathname, hash } = useLocation(); useEffect(() => { if (!hash) window.scrollTo(0, 0); }, [pathname, hash]); return null; }
function Shell() {
  useSpot();
  useEffect(() => { for (const p of plates.all()) if (p.revealTxid && p.listed !== false) wallApi.add(p.net, p.revealTxid); }, []);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => { const f = () => setScrolled(scrollY > 40); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f); }, []);
  const open = usePlates().filter((p) => p.status !== 'etched').length;
  return (
    <>
      <Top /><Toaster />
      <header className={`top ${scrolled ? 'scrolled' : ''}`}><div className="navpill">
        <Link to="/" className="brand"><img src="/mark.svg" alt="" width="30" height="30" /><span>John Doe</span></Link>
        <nav><NavLink to="/how"><Glyph text="How it works" /></NavLink><NavLink to="/plates"><Glyph text="Plates" />{open ? <i>{open}</i> : null}</NavLink><NavLink to="/sealed"><Glyph text="Sealed" /></NavLink><NavLink to="/runes"><Glyph text="Latest" /></NavLink></nav>
        <a className="doechip" href="/#doe">$DOE</a>
        <a className="xlink" href="https://x.com/JohnDoeEtchy" target="_blank" rel="noreferrer" aria-label="John Doe on X"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3l-4.9-6.4L6.4 22H3.3l7.3-8.3L1 2h6.4l4.4 5.9zm-1.1 18h1.7L6.5 3.9H4.6z" /></svg></a>
        <NavLink to="/etch" className="cta"><span>Etch<em> a rune</em></span><b>→</b></NavLink>
      </div></header>
      <main><Routes>
        <Route path="/" element={<Home />} /><Route path="/etch" element={<Etch />} /><Route path="/plate/:id" element={<PlatePage />} />
        <Route path="/plates" element={<Plates />} /><Route path="/runes" element={<Runes />} /><Route path="/how" element={<How />} /><Route path="/sealed" element={<Sealed />} /><Route path="/sealed/join" element={<SealedJoin />} /><Route path="/sealed/c/:id" element={<SealedChat />} /><Route path="/sealed/verify" element={<SealedVerify />} /><Route path="*" element={<Home />} />
      </Routes></main>
      <footer className="wrap foot2"><span>John Doe · 1A1z is how Bitcoin's first address begins. Nobody knows who holds it.</span>
        <span>Not a mixer. Not anonymous. Not financial advice. You hold the keys, so you carry the risk. · <a href="https://x.com/JohnDoeEtchy" target="_blank" rel="noreferrer">@JohnDoeEtchy</a> · $DOE <a href="https://etchy.fun/rune/2gMHfetw6MKcZoPuHSwanSD7syQtCdS4oh1NiqucETCH" target="_blank" rel="noreferrer">2gMH…ETCH</a></span></footer>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><Shell /></BrowserRouter></StrictMode>);
