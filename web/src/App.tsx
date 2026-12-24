import { Suspense, lazy, useEffect } from "react";
import { syncFontsStylesheet } from "./lib/backend";

const OperatorPage = lazy(() =>
  import("./pages/OperatorPage").then((m) => ({ default: m.OperatorPage }))
);
const ProjectorPage = lazy(() =>
  import("./pages/ProjectorPage").then((m) => ({ default: m.ProjectorPage }))
);
const StageViewPage = lazy(() =>
  import("./pages/StageViewPage").then((m) => ({ default: m.StageViewPage }))
);
const AuxPage = lazy(() =>
  import("./pages/AuxPage").then((m) => ({ default: m.AuxPage }))
);
const ObsOverlayPage = lazy(() =>
  import("./pages/ObsOverlayPage").then((m) => ({ default: m.ObsOverlayPage }))
);
const PhoneRemotePage = lazy(() =>
  import("./pages/PhoneRemotePage").then((m) => ({ default: m.PhoneRemotePage }))
);
const BroadcastOverlayPage = lazy(() =>
  import("./broadcast/overlays/OverlayRoot").then((m) => ({ default: m.OverlayRoot }))
);
const BroadcastStudioPage = lazy(() =>
  import("./broadcast/studio/StudioApp").then((m) => ({ default: m.StudioApp }))
);

export default function App() {
  useEffect(() => {
    syncFontsStylesheet();
  }, []);

  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const isTransparentOverlay =
    path === "/obs" || path === "/overlay" || path.startsWith("/overlay/");
  const fallback = isTransparentOverlay ? (
    <div className="w-screen h-screen bg-transparent" />
  ) : (
    <div className="min-vh-100 bg-black" />
  );

  return (
    <Suspense fallback={fallback}>
      {path === "/projector" ? (
        <ProjectorPage />
      ) : path === "/stageview" ? (
        <StageViewPage />
      ) : path === "/aux" ? (
        <AuxPage />
      ) : path === "/obs" ? (
        <ObsOverlayPage />
      ) : path === "/overlay" ? (
        <BroadcastOverlayPage layerMode="master" />
      ) : path === "/overlay/ticker" ? (
        <BroadcastOverlayPage layerMode="ticker" />
      ) : path === "/overlay/lower-third" ? (
        <BroadcastOverlayPage layerMode="lower-third" />
      ) : path === "/overlay/contact" ? (
        <BroadcastOverlayPage layerMode="contact" />
      ) : path === "/overlay/banner" ? (
        <BroadcastOverlayPage layerMode="banner" />
      ) : path === "/broadcast" ? (
        <BroadcastStudioPage />
      ) : path === "/remote" ? (
        <PhoneRemotePage />
      ) : (
        <OperatorPage />
      )}
    </Suspense>
  );
}
