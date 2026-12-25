import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { loadPublicTreeGraph } from "../tree/loadPublicTreeGraph";
import { createPassiveSearchIndex, searchPassiveTree, type PassiveSearchIndex } from "../tree/passiveSearch";
import { atlasPages, passiveHref } from "./atlasContent";

type SearchHit = { href: string; title: string; detail: string; nodeId?: string };

export function AtlasSearch({ onLocatePassive, loadTree = loadPublicTreeGraph }: {
  onLocatePassive?: (id: string) => void; loadTree?: typeof loadPublicTreeGraph;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loadRequested, setLoadRequested] = useState(false);
  const [index, setIndex] = useState<PassiveSearchIndex>();
  const [loadFailed, setLoadFailed] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const term = query.trim().toLowerCase();
  const results = useMemo<SearchHit[]>(() => {
    if (term.length < 2) return [];
    const pages = atlasPages.filter(page => term.split(/\s+/).every(word =>
      `${page.title} ${page.terms}`.toLowerCase().includes(word)));
    const passives = index ? searchPassiveTree(index, term)
      .filter(({ node }) => !node.visibility && !node.flags.classStart && !node.ascendancy?.disabled)
      .map(({ node, matchedText }) => ({
        title: node.name || `Passive ${node.id}`,
        href: passiveHref(node.id),
        detail: matchedText && matchedText !== node.name ? matchedText : "Passive skill",
        nodeId: node.id,
      }))
      .sort((a, b) => Number(b.title.toLowerCase() === term) - Number(a.title.toLowerCase() === term))
      .slice(0, 6) : [];
    return [
      ...pages.map(page => ({ title: page.title, href: page.href, detail: "Atlas page" })),
      ...passives,
    ];
  }, [index, term]);

  useEffect(() => {
    if (!loadRequested) return;
    let active = true;
    loadTree().then(createPassiveSearchIndex).then(loaded => {
      if (active) setIndex(loaded);
    }).catch(() => {
      if (active) setLoadFailed(true);
    });
    return () => { active = false; };
  }, [loadRequested, loadTree]);

  function locate(result: SearchHit) {
    if (!result.nodeId || !onLocatePassive) return false;
    onLocatePassive(result.nodeId);
    return true;
  }

  function chooseResult(event: MouseEvent<HTMLAnchorElement>, result: SearchHit) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (locate(result)) event.preventDefault();
    setOpen(false);
    setQuery("");
  }

  const showResults = open && term.length >= 2;
  return <form className="atlas-search" role="search" aria-label="Search the Path of Exile 2 Atlas"
    onSubmit={event => {
      event.preventDefault();
      if (!results.length) {
        inputRef.current?.focus();
        return;
      }
      const result = results[0];
      if (!locate(result)) window.location.assign(result.href);
      setOpen(false);
      setQuery("");
    }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
    onKeyDown={event => {
      if (event.key !== "Escape" || !showResults) return;
      inputRef.current?.focus();
      setOpen(false);
    }}>
    <input ref={inputRef} type="search" aria-label="Search Atlas pages and passives" autoComplete="off"
      aria-controls={showResults ? "atlas-search-results" : undefined} value={query}
      placeholder="Search passives and pages" onFocus={() => setOpen(true)}
      onChange={event => {
        const value = event.currentTarget.value;
        setQuery(value);
        setOpen(true);
        if (value.trim().length >= 2) setLoadRequested(true);
      }} />
    <button type="submit" aria-label="Search">
      <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13Zm0-2a8.5 8.5 0 1 1 0 17a8.5 8.5 0 0 1 0-17Zm8.91 16.5l2.8 2.8l-1.41 1.41l-2.8-2.8l1.41-1.41Z" fill="currentColor" />
      </svg>
    </button>
    {showResults ? <div className="atlas-search-results" id="atlas-search-results">
      {results.length > 0 ? <ul aria-label="Atlas search results">
        {results.map(result => <li key={result.href}>
          <a href={result.href} onClick={event => chooseResult(event, result)}>
            <strong>{result.title}</strong><span>{result.detail}</span>
          </a>
        </li>)}
      </ul> : null}
      {!index ? <p role="status">{loadFailed ? "Passive search is unavailable." : "Loading passives…"}</p> :
        results.length === 0 ? <p role="status">No matches for “{query.trim()}”.</p> : null}
    </div> : null}
  </form>;
}
