import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import Home from './pages/Home';
import Etch from './pages/Etch';
import PlatePage from './pages/PlatePage';
import Plates from './pages/Plates';
import Runes from './pages/Runes';
import { usePlates } from './store';
import './styles.css';

function Top() { const { pathname, hash } = useLocation(); useEffect(() => { if (!hash) window.scrollTo(0, 0); }, [pathname, hash]); return null; }
function Shell() {
  const open = usePlates().filter((p) => p.status !== 'etched').length;
  return (
    <>
      <Top />
      <header className="top"><div className="wrap bar">
        <Link to="/" className="brand"><img src="/mark.svg" alt="" width="28" height="28" /><span>Bitumen</span></Link>
        <nav><NavLink to="/etch">Etch</NavLink><NavLink to="/plates">Plates{open ? <i>{open}</i> : null}</NavLink><NavLink to="/runes">Latest</NavLink></nav>
      </div></header>
      <main><Routes>
        <Route path="/" element={<Home />} /><Route path="/etch" element={<Etch />} /><Route path="/plate/:id" element={<PlatePage />} />
        <Route path="/plates" element={<Plates />} /><Route path="/runes" element={<Runes />} /><Route path="*" element={<Home />} />
      </Routes></main>
      <footer className="wrap foot2"><span>Bitumen. The black ground an etcher lays over copper before the first line.</span>
        <span>Not a mixer. Not anonymous. Not financial advice. You hold the keys, so you carry the risk.</span></footer>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<StrictMode><BrowserRouter><Shell /></BrowserRouter></StrictMode>);
