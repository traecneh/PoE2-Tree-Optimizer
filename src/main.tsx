/// <reference types="vite/client" />

import React, { useState } from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AtlasShell } from "./atlas/AtlasShell";
import { passiveHref } from "./atlas/atlasContent";
import "./styles.css";
import "./atlas/atlas.css";

function OptimizerPage() {
  const [requestedPassive, setRequestedPassive] = useState(() => {
    const id = new URLSearchParams(window.location.search).get("passive");
    return id ? { id } : undefined;
  });

  return <AtlasShell page="optimizer" onLocatePassive={id => {
    window.history.replaceState(window.history.state, "", passiveHref(id));
    setRequestedPassive({ id });
    document.getElementById("skill-tree")?.scrollIntoView({ block: "start" });
  }}>
    <App requestedPassive={requestedPassive} />
  </AtlasShell>;
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <OptimizerPage />
  </React.StrictMode>,
);
