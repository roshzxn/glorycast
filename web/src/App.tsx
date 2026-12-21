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

export default function App() {
  useEffect(() => {
    syncFontsStylesheet();
  }, []);

  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const fallback =
    path === "/obs" ? (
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
      ) : path === "/remote" ? (
        <PhoneRemotePage />
      ) : (
        <OperatorPage />
      )}
    </Suspense>
  );
}
