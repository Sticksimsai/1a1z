import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import Home from './pages/Home';
import Etch from './pages/Etch';
import PlatePage from './pages/PlatePage';
import Plates from './pages/Plates';
import Runes from './pages/Runes';
import How from './pages/How';
import { usePlates } from './store';
import '@fontsource/cinzel/500.css'; import '@fontsource/cinzel/600.css'; import '@fontsource/cinzel/700.css'; import '@fontsource/cinzel/900.css';
import '@fontsource/spectral/400.css'; import '@fontsource/spectral/400-italic.css'; import '@fontsource/spectral/500.css'; import '@fontsource/spectral/600.css';
import '@fontsource/jetbrains-mono/400.css'; import '@fontsource/jetbrains-mono/500.css'; import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/cormorant-garamond/500-italic.css';
import { Glyph, Toaster } from './fx';
import './styles.css';

function Top() { const { pathname, hash } = useLocation(); useEffect(() => { if (!hash) window.scrollTo(0, 0); }, [pathname, hash]); return null; }
function Shell() {
  const open = usePlates().filter((p) => p.status !== 'etched').length;
  return (
    <>
      <Top /><Toaster />
      <header className="top"><div className="wrap bar">
        <Link to="/" className="brand"><img src="/mark.svg" alt="" width="30" height="30" /><span>John Doe</span></Link>
        <nav><NavLink to="/how"><Glyph text="How" /></NavLink><NavLink to="/etch"><Glyph text="Etch" /></NavLink><NavLink to="/plates"><Glyph text="Plates" />{open ? <i>{open}</i> : null}</NavLink><NavLink to="/runes"><Glyph text="Latest" /></NavLink></nav>
      </div></header>
      <main><Routes>
        <Route path="/" element={<Home />} /><Route path="/etch" element={<Etch />} /><Route path="/plate/:id" element={<PlatePage />} />
        <Route path="/plates" element={<Plates />} /><Route path="/runes" element={<Runes />} /><Route path="/how" element={<How />} /><Route path="*" element={<Home />} />
      </Routes></main>
      <footer className="wrap foot2"><span>John Doe · 1A1z is how Bitcoin's first address begins. Nobody knows who holds it.</span>
        <span>Not a mixer. Not anonymous. Not financial advice. You hold the keys, so you carry the risk.</span></footer>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><Shell /></BrowserRouter></StrictMode>);
