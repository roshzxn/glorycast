import type React from "react";

export interface ObsSubPagerPillsProps {
  subCount: number;
  subIndex: number;
  linesPer: number;
  prefix?: string;
  onSelect: (subIndex: number) => void;
}

/** Shared clickable chunk selector (`L1-2`, `L3-4`) for OBS 2-line song sub-paging. */
export function ObsSubPagerPills({
  subCount,
  subIndex,
  linesPer,
  prefix = "",
  onSelect,
}: ObsSubPagerPillsProps) {
  return (
    <>
      {Array.from({ length: subCount }, (_, idx) => {
        const active = subIndex === idx;
        const startLine = idx * linesPer + 1;
        const endLine = (idx + 1) * linesPer;
        return (
          <button
            key={idx}
            type="button"
            aria-pressed={active}
            className={`btn btn-sm py-0 px-1.5 gc-tabular ${
              active ? "btn-info" : "btn-outline-secondary"
            }`}
            style={{ fontSize: "0.66rem" }}
            onClick={() => onSelect(idx)}
          >
            {prefix}
            {linesPer === 1 ? `${startLine}` : `${startLine}-${endLine}`}
          </button>
        );
      })}
    </>
  );
}

export interface ObsSubPagerBarProps {
  id?: string;
  subCount: number;
  subIndex: number;
  linesPer: number;
  onSelectSub: (subIndex: number) => void;
  onPrevStanza?: () => void;
  onNextStanza?: () => void;
  className?: string;
  children?: React.ReactNode;
}

/** Shared toolbar bar for stepping OBS 2-line sub-pages and whole stanzas. */
export function ObsSubPagerBar({
  id = "obs-sub-pager",
  subCount,
  subIndex,
  linesPer,
  onSelectSub,
  onPrevStanza,
  onNextStanza,
  className = "gc-elevated p-1.5 mt-1.5 d-flex flex-wrap align-items-center justify-content-between gap-1",
}: ObsSubPagerBarProps) {
  if (subCount <= 1) return null;
  return (
    <div id={id} className={className}>
      <div className="d-flex flex-wrap align-items-center gap-1">
        <span className="text-info fw-semibold text-uppercase" style={{ fontSize: "0.66rem" }}>
          OBS 2-Line
        </span>
        <ObsSubPagerPills
          subCount={subCount}
          subIndex={subIndex}
          linesPer={linesPer}
          onSelect={onSelectSub}
        />
      </div>
      {(onPrevStanza || onNextStanza) && (
        <div className="btn-group btn-group-sm">
          {onPrevStanza && (
            <button
              id={`${id}-prev-stanza`}
              type="button"
              className="btn btn-outline-secondary py-0 px-1.5"
              style={{ fontSize: "0.66rem" }}
              title="Jump Previous Stanza (Shift+Left)"
              onClick={onPrevStanza}
            >
              « Stanza
            </button>
          )}
          {onNextStanza && (
            <button
              id={`${id}-next-stanza`}
              type="button"
              className="btn btn-outline-secondary py-0 px-1.5"
              style={{ fontSize: "0.66rem" }}
              title="Jump Next Stanza (Shift+Right)"
              onClick={onNextStanza}
            >
              Stanza »
            </button>
          )}
        </div>
      )}
    </div>
  );
}
