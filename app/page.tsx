import Link from "next/link";
import { Activity, ArrowUpRight, CalendarDays, ClipboardList, CookingPot, LayoutDashboard, MapPin, Package, Settings, ShieldCheck, Users, Wallet } from "lucide-react";

const modules = [
  { icon: Users, title: "Zaposlenici", description: "Osoblje, PIN pristup i ovlasti", tag: "Temelj" },
  { icon: CalendarDays, title: "Rasporedi", description: "Smjene, dostupnost i radni sati", tag: "U pripremi" },
  { icon: ClipboardList, title: "Dokumentacija", description: "Ugovori, potvrde i atesti", tag: "U pripremi" },
  { icon: Package, title: "Skladište", description: "Zalihe, inventure i normativi", tag: "U pripremi" },
  { icon: Wallet, title: "Financije", description: "Troškovi, prihodi i izvještaji", tag: "U pripremi" },
  { icon: CookingPot, title: "Operativa", description: "Dnevne procedure i kontrolne liste", tag: "U pripremi" }
];

export default function Home() {
  return <main className="shell">
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark">G</div><div><strong>GASTRO</strong><span>MANAGER PRO</span></div></div>
      <div className="workspace-label">RADNI PROSTOR</div>
      <button className="nav-item active"><LayoutDashboard size={18}/> Pregled poslovanja</button>
      <button className="nav-item"><Users size={18}/> Zaposlenici</button>
      <button className="nav-item"><CalendarDays size={18}/> Rasporedi</button>
      <button className="nav-item"><ClipboardList size={18}/> Dokumentacija</button>
      <button className="nav-item"><Package size={18}/> Skladište</button>
      <button className="nav-item"><Wallet size={18}/> Financije</button>
      <div className="sidebar-bottom"><button className="nav-item"><Settings size={18}/> Postavke</button><div className="profile"><div className="avatar">TH</div><div><strong>Administrator</strong><span>Vlasnik tvrtke</span></div></div></div>
    </aside>
    <section className="content">
      <header className="topbar"><div className="crumb">Radni prostor <span>/</span> Pregled</div><div className="top-actions"><span className="language">HR <span>⌄</span></span><div className="avatar small">TH</div></div></header>
      <div className="page">
        <div className="welcome"><div><div className="eyebrow">PONEDJELJAK · GASTRO MANAGER PRO 2.0</div><h1>Dobro došli u kontrolni centar.</h1><p>Sve važno za vaše poslovanje, na jednom mjestu.</p></div><Link className="primary setup-link" href="/setup">Postavi tvrtku <ArrowUpRight size={14}/></Link></div>
        <div className="stats">
          <div className="stat"><span>LOKACIJE</span><strong>—</strong><small><MapPin size={14}/> Čeka postavljanje tvrtke</small></div>
          <div className="stat"><span>ZAPOSLENICI</span><strong>—</strong><small><Users size={14}/> Čeka dodavanje osoblja</small></div>
          <div className="stat"><span>AKTIVNE SMJENE</span><strong>—</strong><small><Activity size={14}/> Evidencija još nije aktivna</small></div>
        </div>
        <div className="section-heading"><div><h2>Moduli poslovanja</h2><p>Centralno upravljanje svim dijelovima ugostiteljskog poslovanja.</p></div><span className="module-count">6 MODULA</span></div>
        <div className="modules">{modules.map(({icon:Icon,title,description,tag})=><article className="module" key={title}><div className="module-top"><div className="module-icon"><Icon size={20}/></div><span className={tag==="Temelj"?"tag ready":"tag"}>{tag}</span></div><h3>{title}</h3><p>{description}</p><div className="module-footer">Otvori modul <ArrowUpRight size={15}/></div></article>)}</div>
        <div className="notice"><div className="notice-icon"><ShieldCheck size={19}/></div><div><strong>Sigurna osnova projekta</strong><p>Višelokacijska struktura, korisničke uloge i PIN autentifikacija pripremljeni su u bazi podataka. Sljedeći korak je povezivanje baze i aktivacija administratorske prijave.</p></div></div>
        <footer>GASTRO MANAGER PRO <span>VERZIJA 2.0 · RADNA OSNOVA</span></footer>
      </div>
    </section>
  </main>;
}