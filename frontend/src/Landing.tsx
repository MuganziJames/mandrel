import { lazy, Suspense, useState } from 'react';
import { ArrowRight, ArrowUpRight, Box, Check, FileDown, Move, Scan, Scissors, RotateCcw } from 'lucide-react';
import './landing.css';

const Cage = lazy(() => import('./LandingCage'));

function Section() {
  return <svg className="absolute inset-0 h-full w-full" viewBox="0 0 500 400" role="img" aria-label="Beam section with three top bars, three bottom bars and a closed link">
    <rect x="153" y="40" width="194" height="312" fill="#e6e5df" stroke="#343738" strokeWidth="2"/>
    <rect x="174" y="61" width="152" height="270" rx="16" stroke="#e75418" strokeWidth="7" fill="none"/>
    {[79,313].map(y => [192,250,308].map(x => <circle key={x} cx={x} cy={y} r="12" fill="#272d30"/>))}
    <path d="M192 79L119 116H45 M326 210L373 165H456" fill="none" stroke="#424849"/>
    <g fontSize="14" fontFamily="monospace"><text x="45" y="106">Main bars</text><text x="374" y="155">Link</text></g>
  </svg>;
}

function Preview() {
  const [section, setSection] = useState(false);
  const [available, setAvailable] = useState(true);
  const [reset, setReset] = useState(0);
  const flat = section || !available;
  return <figure className="md-preview">
    <div className="md-cap"><span>FIG. 01 &nbsp; / &nbsp; BEAM B1</span>
      <div className="md-switch">
        {available && <button aria-pressed={!flat} onClick={() => setSection(false)}><Box size={15}/>3D</button>}
        <button aria-pressed={flat} onClick={() => setSection(true)}><Scan size={15}/>Section</button>
      </div>
    </div>
    <div className="md-model">
      {flat ? <Section/> : <Suspense fallback={<Section/>}>
        <Cage key={reset} onUnavailable={setAvailable}/>
      </Suspense>}
    </div>
    <figcaption className="md-cap">
      {flat ? 'CROSS SECTION / A–A' : <><span className="inline-flex gap-2 items-center"><Move size={15}/> DRAG TO ROTATE</span>
        <button title="Reset view" aria-label="Reset view" onClick={() => setReset(v=>v+1)}><RotateCcw size={16}/></button></>}
    </figcaption>
  </figure>;
}

export function Landing() {
  return <div className="md-home">
    <header className="md-top">
      <div className="md-brand">
        <div className="w-10 h-10 overflow-hidden mix-blend-multiply">
          <img alt="" src="/logo.jpg" width="88" className="max-w-none -ml-6 -mt-4"/>
        </div>Mandrel
      </div>
      <a className="md-link" href="/workspace">Open workspace <ArrowUpRight size={17}/></a>
    </header>
    <main>
      <section className="md-hero">
        <div>
          <div className="md-kicker"><i/> Reinforcement engineering</div>
          <h1>Professional<br/>rebar detailing.<br/><em>Free for everyone.</em></h1>
          <p>Model beams and columns, inspect reinforcement in 3D and plan every cut. Take your design from the first bar to a supplier quote request in one workspace.</p>
          <a className="md-start" href="/workspace">Open Mandrel <ArrowRight size={20}/></a>
          <div className="md-promises">{['No subscriptions','No watermarks','No export limits'].map(t=>
            <span key={t}><Check size={14}/>{t}</span>)}</div>
        </div>
        <Preview/>
      </section>
      <section className="md-tools">
        {([
          [Box, 'Detail the cage', 'Inspect beam and column joints alongside Eurocode checks and clash warnings.'],
          [Scissors, 'Reduce steel waste', 'Compare cutting plans, reuse offcuts and see how each choice affects cost.'],
          [FileDown, 'Export your work', 'Download DXF, PDF, Excel and BVBS files. No account or quote request required.'],
        ] as const).map(([Icon,title,copy],i) => <article key={title}>
          <div><Icon size={25} strokeWidth={1.6}/><span>0{i+1}</span></div>
          <h2>{title}</h2><p>{copy}</p>
        </article>)}
      </section>
    </main>
    <footer>Mandrel &nbsp; / &nbsp; Free reinforcement detailing, optimization and steel procurement.</footer>
  </div>;
}
