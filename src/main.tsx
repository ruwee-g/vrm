import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { initUiLanguage } from "./uiLanguage";
import "./index.css";

initUiLanguage();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
