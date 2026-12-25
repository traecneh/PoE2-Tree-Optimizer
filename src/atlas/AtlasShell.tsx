import { useState, type ReactNode } from "react";
import { ChevronDown, Menu } from "lucide-react";
import gameAtlasMark from "../assets/game-atlas-mark.png";
import paypalMark from "../assets/game-atlas-paypal-mark.png";
import poe2Logo from "../assets/path-of-exile-2-logo.png";
import { atlasPages, gameVersion, overviewHref } from "./atlasContent";
import { AtlasSearch } from "./AtlasSearch";

type Props = {
  page: "overview" | "optimizer" | "monsters" | "puzzles" | "lore";
  onLocatePassive?: (id: string) => void;
  loadTree?: typeof import("../tree/loadPublicTreeGraph").loadPublicTreeGraph;
  children: ReactNode;
};

const navPages = atlasPages.filter(item =>
  item.id === "optimizer" || item.id === "monsters" || item.id === "puzzles" || item.id === "lore");
const supportUrl = "https://www.paypal.com/donate/?hosted_button_id=3TL24G7JQPK7E";
const gameAtlasUrl = "https://gameatlas.games/";

export function AtlasShell({ page, onLocatePassive, loadTree, children }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const toolPage = page === "optimizer";
  const pageTitle = atlasPages.find(item => item.id === page)?.title;
  return <div className={`atlas-frame ${toolPage ? "atlas-frame-tool" : ""}`}>
    <aside className="atlas-sidebar">
      <div className="atlas-sidebar-header">
        <a className="atlas-wordmark" href={overviewHref} aria-label="Path of Exile 2 Game Atlas overview">
          <img src={poe2Logo} alt="" width="230" height="184" />
        </a>
        <button className="atlas-menu-toggle" type="button" aria-expanded={menuOpen}
          aria-controls="atlas-sidebar-menu" onClick={() => setMenuOpen(open => !open)}>
          <Menu size={17} aria-hidden="true" /> Sections
          <ChevronDown className="atlas-menu-chevron" size={15} aria-hidden="true" />
        </button>
      </div>
      <div className="atlas-sidebar-menu" id="atlas-sidebar-menu" data-open={menuOpen}>
        <nav className="atlas-sidebar-nav" aria-label="Atlas sections">
          <div className="atlas-sidebar-site-links">
            <a href={supportUrl} target="_blank" rel="noopener noreferrer" aria-label="Support Game Atlas"
              aria-description="Opens PayPal in a new tab.">
              <img src={paypalMark} alt="" width="18" height="18" />
              Support
            </a>
            <a href={gameAtlasUrl}>
              <img src={gameAtlasMark} alt="" width="18" height="18" />
              Game Atlas home
            </a>
          </div>
          {navPages.map(item => <a key={item.id} href={item.href}
            aria-current={item.id === page ? "page" : undefined} onClick={() => setMenuOpen(false)}>
            {item.title}
          </a>)}
        </nav>
        <div className="atlas-sidebar-data">
          <span>Game Version</span>
          <strong>{gameVersion}</strong>
        </div>
        <nav className="atlas-sidebar-data" aria-label="Other Games">
          <span>Other Games</span>
          <div className="atlas-sidebar-game-links">
            <a href="https://olden-era.gameatlas.games/">Olden Era</a>
            <a href="https://palworld.gameatlas.games/">Palworld</a>
          </div>
        </nav>
      </div>
    </aside>
    <div className="atlas-main-column">
      <header className="atlas-topbar">
        <nav className="atlas-breadcrumbs" aria-label="Breadcrumb">
          <a href={overviewHref}>Path of Exile 2</a>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{pageTitle}</span>
        </nav>
        <div className="atlas-topbar-actions">
          <a className="atlas-support-link" href={supportUrl}
            target="_blank" rel="noopener noreferrer" aria-label="Support Game Atlas" aria-description="Opens PayPal in a new tab.">
            <img src={paypalMark} alt="" width="22" height="22" />
            <span>Support</span>
          </a>
          <a className="atlas-network-link" href={gameAtlasUrl} aria-label="Game Atlas home" title="Game Atlas home">
            <img src={gameAtlasMark} alt="" width="26" height="36" />
          </a>
        </div>
        <AtlasSearch onLocatePassive={onLocatePassive} loadTree={loadTree} />
      </header>
      {children}
    </div>
  </div>;
}
