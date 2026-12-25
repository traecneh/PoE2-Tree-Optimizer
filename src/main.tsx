/// <reference types="vite/client" />

import React, { useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AtlasShell } from "./atlas/AtlasShell";
import { passiveHref } from "./atlas/atlasContent";
import { sharedTreeLoader } from "./tree/loadPublicTreeGraph";
import "./styles.css";
import "./atlas/atlas.css";

function OptimizerPage() {
  const [loadTree] = useState(() => sharedTreeLoader());
  const [requestedPassive, setRequestedPassive] = useState(() => {
    const id = new URLSearchParams(window.location.search).get("passive");
    return id ? { id } : undefined;
  });

  return <AtlasShell page="optimizer" loadTree={loadTree} onLocatePassive={id => {
    window.history.replaceState(window.history.state, "", passiveHref(id));
    setRequestedPassive({ id });
    document.getElementById("skill-tree")?.scrollIntoView({ block: "start" });
  }}>
    <App requestedPassive={requestedPassive} loadTree={loadTree} loadingView={
      <main className="app-shell" aria-busy="true">
        <div className="optimizer-heading">
          <h1>Skill Tree Optimizer</h1>
          <span className="tree-data-version" role="status">Loading tree…</span>
        </div>
      </main>
    } />
  </AtlasShell>;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <OptimizerPage />
  </React.StrictMode>,
);
