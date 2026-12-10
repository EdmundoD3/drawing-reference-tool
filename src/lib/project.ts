// project.ts
import { APP_NAME } from './constants';
import {
  drawGoldenRatio,
  drawGrid,
  drawMeasurements,
  drawReferenceObjects,
  drawVanishingPoint,
} from './draw';
import {
  loadImageFromDataUrl,
  rebuildOriented,
} from './state/image.svelte';
import {
  DEFAULT_REF_COLOR,
  freshTypeCounters,
  toolState,
} from './state/state.svelte';
import { saveScale } from './state/scale.svelte';
import { cleanTransform, transformState } from './state/transform.svelte';
import { LINE_TYPE_LABEL } from './types';
import type { ProjectFile, ProjectMeta, RefObjectType } from './types';


export function buildProjectMeta(): ProjectMeta {
  return {
    version: 1,
    imageName: toolState.file.originalFileName,

    scaleDim: toolState.scale.scaleDim,
    scaleValue: toolState.scale.scaleValue,
    unit: toolState.scale.unit,

    gridRows: toolState.tools.gridRows,
    gridCols: toolState.tools.gridCols,
    showGrid: toolState.tools.showGrid,
    showRulerTop: toolState.tools.showRulerTop,
    showRulerLeft: toolState.tools.showRulerLeft,
    goldenMode: toolState.tools.goldenMode,

    measurements: toolState.tools.measurements.map((m) => ({ ...m })),
    refObjects: toolState.tools.refObjects.map((o) => ({ ...o })),

    vanishingPoint: toolState.tools.vanishingPoint
      ? { ...toolState.tools.vanishingPoint }
      : null,
    vpRays: toolState.tools.vpRays.map((r) => ({ ...r })),

    nextId: toolState.tools.nextId,

    view: {
      zoom: toolState.view.zoom,
      panX: toolState.view.panX,
      panY: toolState.view.panY,
    },
    transform: {
      rotation: transformState.rotation,
      scaleX: transformState.scaleX,
      scaleY: transformState.scaleY,
    },
  };
}


function projectFileName(imageName: string): string {
  const dot = imageName.lastIndexOf('.');
  const baseName =
    dot > 0
      ? imageName.slice(0, dot)
      : imageName;

  return `${baseName}.json`;
}

export function saveProject() {
  if (!toolState.file.image) {
    alert('Carga una imagen primero.');
    return;
  }

  const tmp = document.createElement('canvas');
  tmp.width = toolState.file.naturalW;
  tmp.height = toolState.file.naturalH;
  tmp.getContext('2d')!.drawImage(toolState.file.image, 0, 0);

  const project: ProjectFile = {
    ...buildProjectMeta(),
    image: tmp.toDataURL('image/png'),
  };

  const blob = new Blob(
    [JSON.stringify(project)],
    { type: 'application/json' },
  );

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');

  a.href = url;
  a.download = projectFileName(
    toolState.file.originalFileName
  );
  a.click();

  URL.revokeObjectURL(url);
}

export function loadProject(file: File, onDone: () => void) {
  const reader = new FileReader();

  reader.onload = () => {
    let p: ProjectFile;

    try {
      p = JSON.parse(reader.result as string);
    } catch {
      alert('No se pudo abrir el proyecto: archivo inválido.');
      return;
    }

    if (
      !p ||
      typeof p !== 'object' ||
      p.version !== 1 ||
      typeof p.image !== 'string' ||
      typeof p.imageName !== 'string'
    ) {
      alert('El archivo no es un proyecto compatible.');
      return;
    }


    loadImageFromDataUrl(
      p.image,
      p.imageName,
      () => applyProjectData(p, onDone),
    );
  };

  reader.readAsText(file);
}

/**
 * Applies project metadata to the current state. The image itself must have
 * been loaded already (loadImageFromDataUrl / loadImageFromBlob).
 */
export function applyProjectData(p: ProjectMeta, onDone: () => void) {
  toolState.scale.scaleDim =
    p.scaleDim === 'height' ? 'height' : 'width';
  toolState.scale.scaleValue =
    typeof p.scaleValue === 'number' && p.scaleValue > 0
      ? p.scaleValue
      : 14.5;
  toolState.scale.unit = p.unit === 'mm' ? 'mm' : 'cm';

  toolState.tools.gridRows = p.gridRows || 10;
  toolState.tools.gridCols = p.gridCols || 10;
  toolState.tools.showGrid = p.showGrid !== false;
  toolState.tools.showRulerTop = p.showRulerTop !== false;
  toolState.tools.showRulerLeft = p.showRulerLeft !== false;
  toolState.tools.goldenMode = p.goldenMode || 'none';

  toolState.tools.measurements = p.measurements || [];

  const counters: Record<RefObjectType, number> = {
    h: 0,
    v: 0,
    edge: 0,
    custom: 0,
    point: 0,
  };

  toolState.tools.refObjects =
    (p.refObjects || []).map((o) => {
      counters[o.type] =
        (counters[o.type] || 0) + 1;

      return {
        ...o,
        name:
          o.name ||
          `${LINE_TYPE_LABEL[o.type]} ${counters[o.type]}`,
        locked: o.locked ?? false,
        color: o.color ?? DEFAULT_REF_COLOR,
      };
    });

  toolState.tools.typeCounters = counters;

  toolState.tools.vanishingPoint =
    p.vanishingPoint || null;

  toolState.tools.vpRays =
    p.vpRays || [];

  const maxId = Math.max(
    0,
    ...toolState.tools.measurements.map((m) => m.id),
    ...toolState.tools.refObjects.map((o) => o.id),
    ...toolState.tools.vpRays.map((r) => r.id),
  );

  toolState.tools.nextId = Math.max(
    p.nextId ?? 1,
    maxId + 1,
  );

  toolState.view.realSizeActive = false;
  toolState.tools.pendingPoint = null;
  toolState.tools.hoverPoint = null;
  toolState.tools.activeTool = null;

  const t = p.transform;
  if (
    t &&
    Number.isFinite(t.rotation) &&
    Number.isFinite(t.scaleX) &&
    Number.isFinite(t.scaleY)
  ) {
    transformState.rotation = t.rotation;
    transformState.scaleX = t.scaleX || 1;
    transformState.scaleY = t.scaleY || 1;
  }

  rebuildOriented();
  saveScale();

  const v = p.view;
  if (
    v &&
    Number.isFinite(v.zoom) &&
    v.zoom > 0 &&
    Number.isFinite(v.panX) &&
    Number.isFinite(v.panY)
  ) {
    toolState.view.zoom = v.zoom;
    toolState.view.panX = v.panX;
    toolState.view.panY = v.panY;
  }

  onDone();
}

/** Closes the current project and leaves the app in a fresh state. */
export function clearCurrentProject() {
  toolState.file.image = null;
  toolState.file.naturalW = 0;
  toolState.file.naturalH = 0;
  toolState.file.fileName = '';
  toolState.file.originalFileName = '';
  toolState.file.sourceBlob = null;

  toolState.tools.measurements = [];
  toolState.tools.refObjects = [];
  toolState.tools.typeCounters = freshTypeCounters();
  toolState.tools.vanishingPoint = null;
  toolState.tools.vpRays = [];
  toolState.tools.pendingPoint = null;
  toolState.tools.hoverPoint = null;
  toolState.tools.activeTool = null;
  toolState.tools.nextId = 1;

  toolState.view.zoom = 1;
  toolState.view.panX = 0;
  toolState.view.panY = 0;
  toolState.view.realSizeActive = false;
  toolState.view.savedZoom = 1;
  toolState.view.savedPanX = 0;
  toolState.view.savedPanY = 0;

  cleanTransform();
}

/** Flattens the image plus every active overlay into a single PNG at full resolution. */
export function exportPng() {
  if (!transformState.oriented) {
    alert('Carga una imagen primero.');
    return;
  }

  const W = transformState.orientedW;
  const H = transformState.orientedH;

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;

  const ctx = canvas.getContext('2d')!;

  ctx.drawImage(
    transformState.oriented,
    0,
    0,
  );

  if (toolState.tools.showGrid) {
    drawGrid(
      ctx,
      W,
      H,
      W,
      H,
      1,
      0,
      0,
      toolState.tools.gridRows,
      toolState.tools.gridCols,
    );
  }

  drawGoldenRatio(
    ctx,
    toolState.tools.goldenMode,
    W,
    H,
    1,
    0,
    0,
  );

  drawReferenceObjects(
    ctx,
    toolState.tools.refObjects,
    toolState.file.naturalW,
    toolState.file.naturalH,
    1,
    0,
    0,
    false,
  );

  drawVanishingPoint(
    ctx,
    toolState.tools.vanishingPoint,
    toolState.tools.vpRays,
    W,
    H,
    1,
    0,
    0,
  );

  drawMeasurements(
    ctx,
    toolState.tools.measurements,
    toolState.scale.pxPerUnit,
    toolState.scale.unit,
    1,
    0,
    0,
    null,
    null,
    false,
  );

  // Scale caption
  // Rulers aren't baked in, but the reference measurement is.
  const label =
    `Escala — ${toolState.scale.scaleDim === 'width'
      ? 'ancho'
      : 'alto'
    }: ${toolState.scale.scaleValue
    } ${toolState.scale.unit
    }`;

  ctx.font =
    `600 ${Math.max(14, Math.round(W * 0.014))}px sans-serif`;

  const pad =
    Math.max(8, Math.round(W * 0.006));

  const tw =
    ctx.measureText(label).width;

  ctx.fillStyle =
    'rgba(11,18,28,0.75)';

  ctx.fillRect(
    pad,
    H - pad * 3 - 18,
    tw + pad * 2,
    pad * 2 + 18,
  );

  ctx.fillStyle = '#E9E4D8';
  ctx.textBaseline = 'top';

  ctx.fillText(
    label,
    pad * 2,
    H - pad * 3 + pad - 4,
  );

  canvas.toBlob((blob) => {
    if (!blob) return;

    const url =
      URL.createObjectURL(blob);

    const a =
      document.createElement('a');

    a.href = url;

    const dot =
      toolState.file.originalFileName.lastIndexOf('.');

    const baseName =
      dot > 0
        ? toolState.file.originalFileName.slice(0, dot)
        : toolState.file.originalFileName;

    a.download =
      `${baseName} · ${APP_NAME}.png`;

    a.click();

    URL.revokeObjectURL(url);
  });
}
