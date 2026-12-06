import "@fontsource/young-serif/400.css";
import "@fontsource-variable/schibsted-grotesk";
import "./lists.css";
import "./gifts.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ListsApp } from "./app";

// Gift list: one of three tools on the Lists engine.
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ListsApp kind="gifts" />
  </StrictMode>,
);
