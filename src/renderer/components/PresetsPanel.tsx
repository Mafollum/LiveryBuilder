import { useEffect, useRef } from 'react';
import type React from 'react';
import { PRESET_GROUPS, PRESETS, presetDefaults, type PresetDef } from '@shared/presets';
import { drawPresetPreview } from '../canvas/presetDraw';

/** Drag-and-drop data type for a preset tile (the value is the preset id). */
export const PRESET_DRAG_TYPE = 'application/x-livery-preset';

const THUMB_W = 200;
const THUMB_H = 112;
/** light grey so both dark and bright pieces show */
const THUMB_BACKGROUND = '#eceef1';

/** A tile's picture: the piece with its default look. */
function Thumb({ def }: { def: PresetDef }): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const d = presetDefaults(def, 4096);
    drawPresetPreview(ref.current!, def.id, d.width, d.height, d.settings, d.colours, THUMB_BACKGROUND);
  }, [def]);
  return <canvas ref={ref} width={THUMB_W} height={THUMB_H} aria-hidden />;
}

/** The library of ready-made design pieces: click one to add it, or drag it onto the car. */
export function PresetsPanel({ onPlace, onClose }: { onPlace(def: PresetDef): void; onClose(): void }): React.JSX.Element {
  return (
    <div className="presets-panel" aria-label="Presets">
      <div className="presets-head">
        <h3>Presets</h3>
        <button type="button" className="close" aria-label="Close presets" onClick={onClose}>×</button>
      </div>
      <p className="hint small">Click one to add it, or drag it onto the car. Stretch, recolour and stack them to make your own design.</p>
      {PRESET_GROUPS.map((group) => (
        <section key={group} className="preset-group">
          <h4>{group}</h4>
          <div className="preset-grid">
            {PRESETS.filter((p) => p.group === group).map((def) => (
              <button
                key={def.id}
                type="button"
                className="preset-tile"
                title={`${def.name}: click to add, or drag onto the car`}
                draggable
                onDragStart={(e) => {
                  e.dataTransfer.setData(PRESET_DRAG_TYPE, def.id);
                  e.dataTransfer.effectAllowed = 'copy';
                  const canvas = e.currentTarget.querySelector('canvas');
                  if (canvas) e.dataTransfer.setDragImage(canvas, THUMB_W / 4, THUMB_H / 4);
                }}
                onClick={() => onPlace(def)}
              >
                <Thumb def={def} />
                <span>{def.name}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
