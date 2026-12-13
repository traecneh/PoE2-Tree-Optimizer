import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AtlasShell } from "../atlas/AtlasShell";
import { Lore } from "./Lore";
import "../styles.css";
import "../atlas/atlas.css";
import "./lore.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode><AtlasShell page="lore"><Lore /></AtlasShell></StrictMode>,
);
