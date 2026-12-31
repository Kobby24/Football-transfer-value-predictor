import "@fontsource-variable/inter/wght.css";
import "@fontsource/barlow-condensed/latin-700.css";
import "@fontsource/barlow-condensed/latin-ext-700.css";
import "./index.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Route, Routes } from "react-router";
import { Layout } from "./components/Layout";
import { About } from "./pages/About";
import { Compare } from "./pages/Compare";
import { Explore } from "./pages/Explore";
import { Home } from "./pages/Home";
import { NotFound } from "./pages/NotFound";
import { PlayerPage } from "./pages/PlayerPage";

// iOS Safari only shows pressed styles if the page listens for touches.
document.addEventListener("touchstart", () => {}, { passive: true });

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Home />} />
          <Route path="player/:id" element={<PlayerPage />} />
          <Route path="compare" element={<Compare />} />
          <Route path="explore" element={<Explore />} />
          <Route path="about" element={<About />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </BrowserRouter>
  </StrictMode>,
);
