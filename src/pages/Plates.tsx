import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { plates, usePlates, type Plate } from '../store';

const LABEL: Record<Plate['status'], string> = { awaiting: 'Waiting for payment', committed: 'Waiting six blocks', revealed: 'Etching sent', etched: 'Etched', failed: 'Stopped' };
export default function Plates() {
  const all = usePlates(), file = useRef<HTMLInputElement>(null), [err, setErr] = useState('');
  const restore = async (f?: File) => { if (!f) return; setErr(''); try { const j = JSON.parse(await f.text()); plates.import(j.plate || j); } catch (e) { setErr((e as Error).message || 'Could not read that file.'); } };
  return (
    <div className="wrap page">
      <header className="ph"><span className="eyebrow">This browser</span><h1>Your plates</h1>
        <p>Etchings made on this device. They are stored here and nowhere else, so keep the backup file for any that are not finished.</p></header>
      <div className="acts" style={{ marginBottom: 22 }}><Link className="btn primary" to="/etch">New plate</Link><button className="btn" onClick={() => file.current?.click()}>Restore from backup</button>
        <input ref={file} type="file" accept="application/json" hidden onChange={(e) => restore(e.target.files?.[0])} /></div>
      {err && <p className="msg bad">{err}</p>}
      {!all.length && <div className="sheet empty"><p>Nothing here yet.</p></div>}
      <div className="plist">{all.map((p) => (
        <Link key={p.id} to={`/plate/${p.id}`} className={`prow ${p.status}`}>
          <b>{p.name}</b><span>{p.net === 'mainnet' ? 'Bitcoin' : 'Signet'}</span><span>{new Date(p.createdAt).toLocaleDateString()}</span><em>{p.error ? 'Needs attention' : LABEL[p.status]}</em>
        </Link>))}</div>
    </div>
  );
}
