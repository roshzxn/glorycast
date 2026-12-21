import { useEffect } from "react";
import { syncFontsStylesheet } from "./lib/backend";
import { AuxPage } from "./pages/AuxPage";
import { ObsOverlayPage } from "./pages/ObsOverlayPage";
import { OperatorPage } from "./pages/OperatorPage";
import { PhoneRemotePage } from "./pages/PhoneRemotePage";
import { ProjectorPage } from "./pages/ProjectorPage";
import { StageViewPage } from "./pages/StageViewPage";

export default function App() {
  useEffect(() => {
    syncFontsStylesheet();
  }, []);

  const path = window.location.pathname.replace(/\/+$/, "") || "/";

  switch (path) {
    case "/projector":
      return <ProjectorPage />;
    case "/stageview":
      return <StageViewPage />;
    case "/aux":
      return <AuxPage />;
    case "/obs":
      return <ObsOverlayPage />;
    case "/remote":
      return <PhoneRemotePage />;
    case "/":
    case "/operator":
    default:
      return <OperatorPage />;
  }
}
