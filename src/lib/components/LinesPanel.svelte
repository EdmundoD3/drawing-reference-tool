<script lang="ts">
  // LinesPanel.svelte
  import { onDestroy, tick } from "svelte";

  import {
    deleteRefObject,
    renameRefObject,
    setRefObjectColor,
    setTool,
  } from "../canvas/tools";
  import { toggleRefObjectLock } from "../canvas/dragging";
  import {
    formatColor,
    rgbToPaintMixChromaticGray,
    sampleColorAtOriginal,
    toCssColor,
    type ColorFormat,
    type PaintMix,
  } from "../color";
  import { refObjectInfo } from "../geometry";  import { toolState } from "../state/state.svelte";
  import { transformState } from "../state/transform.svelte";
  import type { RefObject } from "../types";
  import InfoHint from "./ui/InfoHint.svelte";

  let myInput = $state<HTMLInputElement | null>(null);

  let editingId = $state<number | null>(null);
  let editingName = $state("");

  function startRename(id: number, current: string) {
    editingId = id;
    editingName = current;
  }

  function saveRename() {
    if (editingId === null) return;

    const name = editingName.trim();

    if (name) {
      renameRefObject(editingId, name);
    }

    editingId = null;
    editingName = "";
  }

  function cancelRename() {
    editingId = null;
    editingName = "";
  }

  function redirectFocus() {
    if (myInput) {
      myInput.focus();
    }
  }

  async function handleRename(id: number, current: string) {
    startRename(id, current);

    await tick();

    redirectFocus();
  }

  // ---------------------------------------------------------------
  // Point color sampling
  // ---------------------------------------------------------------

  const colorFormats: { id: ColorFormat; label: string; title: string }[] = [
    { id: "hex", label: "Hex", title: "Copiar en hexadecimal" },
    { id: "rgb", label: "RGB", title: "Copiar en RGB" },
    { id: "hsl", label: "HSL", title: "Copiar en HSL (con porcentajes)" },
    {
      id: "ryb",
      label: "Aprox RYB",
      title: "Aproximación de mezcla con blanco, amarillo, rojo y azul",
    },
  ];

  const paintMixEntries: {
    key: keyof PaintMix;
    name: string;
    css: string;
  }[] = [
    { key: "blanco", name: "Blanco", css: "#f2ead8" },
    { key: "amarillo", name: "Amarillo", css: "#e0b53c" },
    { key: "rojo", name: "Rojo", css: "#c1442e" },
    { key: "azul", name: "Azul", css: "#2f6db0" },
  ];

  let colorFormat = $state<ColorFormat>("hex");
  let copiedKey = $state<string | null>(null);
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  interface ColorPoint {
    key: string;
    label: string;
    x: number;
    y: number;
  }

  /**
   * Every reference object that has a real point on the image gets a swatch.
   * Horizontal/vertical lines are skipped: their stored anchor sits on the
   * image border, so the sampled pixel would not be meaningful.
   */
  function colorPointsFor(o: RefObject): ColorPoint[] {
    if (o.type === "point") {
      return [{ key: "p", label: "", x: o.ax, y: o.ay }];
    }

    if (o.type === "custom" || o.type === "edge") {
      return [
        { key: "p1", label: "P1", x: o.ax, y: o.ay },
        { key: "p2", label: "P2", x: o.bx, y: o.by },
      ];
    }

    return [];
  }

  async function copyColor(key: string, text: string) {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("clipboard unavailable");
      }

      await navigator.clipboard.writeText(text);
    } catch {
      // Fallback for non-secure contexts / older browsers.
      const textarea = document.createElement("textarea");

      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";

      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      textarea.remove();
    }

    copiedKey = key;

    if (copyTimer) clearTimeout(copyTimer);

    copyTimer = setTimeout(() => {
      copiedKey = null;
      copyTimer = null;
    }, 900);
  }

  onDestroy(() => {
    if (copyTimer) clearTimeout(copyTimer);
  });
</script>

<section class="panel">
  <h2>Líneas de referencia</h2>

  <InfoHint>
    Usa Ctrl para mover ambos puntos. Usa Shift (flecha arriba) para mostrar los
    nombres. Haz clic en una muestra de color para copiarla.
  </InfoHint>

  <div class="btnrow">
    <button
      class="small toolbtn"
      class:active={toolState.tools.activeTool === "line-h"}
      disabled={!transformState.oriented}
      onclick={() => setTool("line-h")}
    >
      Horizontal
    </button>

    <button
      class="small toolbtn"
      class:active={toolState.tools.activeTool === "line-v"}
      disabled={!transformState.oriented}
      onclick={() => setTool("line-v")}
    >
      Vertical
    </button>
  </div>

  <div class="btnrow" style="margin-top:6px;">
    <button
      class="small toolbtn"
      class:active={toolState.tools.activeTool === "line-edge"}
      disabled={!transformState.oriented}
      onclick={() => setTool("line-edge")}
    >
      Extremo a extremo
    </button>

    <button
      class="small toolbtn"
      class:active={toolState.tools.activeTool === "line-custom"}
      disabled={!transformState.oriented}
      onclick={() => setTool("line-custom")}
    >
      Personalizada
    </button>
  </div>

  <div class="btnrow" style="margin-top:6px;">
    <button
      class="small toolbtn"
      style="width:100%;"
      class:active={toolState.tools.activeTool === "point"}
      disabled={!transformState.oriented}
      onclick={() => setTool("point")}
    >
      + Punto
    </button>
  </div>

  <div class="btnrow" style="margin-top:6px;">
    {#each colorFormats as format (format.id)}
      <button
        class="small toolbtn"
        class:active={colorFormat === format.id}
        title={format.title}
        onclick={() => (colorFormat = format.id)}
      >
        {format.label}
      </button>
    {/each}
  </div>

  <div class="list">
    {#if toolState.tools.refObjects.length === 0}
      <div class="empty-hint">Sin líneas ni puntos todavía.</div>
    {:else}
      {#each toolState.tools.refObjects as o (`refObj-${o.id}`)}
        <div class="list-item">
          <div class="top">
            <span class="name-area">
              <input
                class="color-picker"
                type="color"
                value={o.color}
                title="Cambiar color"
                aria-label={`Color de ${o.name}`}
                onchange={(e) =>
                  setRefObjectColor(
                    o.id,
                    (e.currentTarget as HTMLInputElement).value,
                  )}
              />

              {#if editingId === o.id}
                <input
                  class="rename-input"
                  type="text"
                  bind:value={editingName}
                  onblur={saveRename}
                  onkeydown={(e) => {
                    if (e.key === "Enter") saveRename();
                    if (e.key === "Escape") cancelRename();
                  }}
                  bind:this={myInput}
                />
              {:else}
                <button
                  class="name-button"
                  title="Clic para renombrar"
                  onclick={() => handleRename(o.id, o.name)}
                >
                  {o.name}
                </button>
              {/if}
            </span>

            <span>
              <button
                title="Renombrar"
                onclick={() => handleRename(o.id, o.name)}
              >
                ✎
              </button>

              <button
                title={o.locked ? "Desbloquear" : "Bloquear"}
                onclick={() => toggleRefObjectLock(o.id)}
              >
                {o.locked ? "🔒" : "🔓"}
              </button>

              <button
                title="Eliminar"
                onclick={() => {
                  if (editingId === o.id) {
                    return cancelRename();
                  }

                  deleteRefObject(o.id);
                }}
              >
                ×
              </button>
            </span>
          </div>

          {#each refObjectInfo(o, toolState.scale.pxPerUnit, toolState.scale.unit) as info, index (`refObjInfo-${o.id}-${index}`)}
            <span class="val">{info}</span>
          {/each}

          {#each colorPointsFor(o) as point (`refColor-${o.id}-${point.key}`)}
            {@const color = sampleColorAtOriginal(point.x, point.y)}
            {#if color}
              {@const copyKey = `${o.id}-${point.key}`}
              {@const mix =
                colorFormat === "ryb"
                  ? rgbToPaintMixChromaticGray(color.r, color.g, color.b)
                  : null}
              {@const value = formatColor(color, colorFormat)}
              <button
                type="button"
                class="color-sample"
                class:copied={copiedKey === copyKey}
                title={mix
                  ? "Copiar aproximación de mezcla RYB"
                  : `Copiar ${value}`}
                onclick={() => copyColor(copyKey, value)}
              >
                <span
                  class="swatch"
                  style:background-color={toCssColor(color)}
                ></span>
                {#if point.label}
                  <span class="sample-label">{point.label}</span>
                {/if}
                <span class="sample-hint">
                  {copiedKey === copyKey
                    ? "¡Copiado!"
                    : mix
                      ? "Clic para copiar mezcla"
                      : "Clic para copiar"}
                </span>
                <span class="sample-value">
                  {mix ? "Aprox RYB" : value}
                </span>
              </button>

              {#if mix}
                <div class="paint-mix">
                  {#each paintMixEntries as entry (entry.key)}
                    <div class="paint-mix-row">
                      <span
                        class="paint-mix-dot"
                        style:background-color={entry.css}
                      ></span>
                      <span class="paint-mix-name">{entry.name}</span>
                      <span class="paint-mix-value">
                        {mix[entry.key]}%
                      </span>
                    </div>
                  {/each}

                  <div class="paint-mix-note">
                    Aproximación para acrílicos; no es una receta exacta.
                  </div>
                </div>
              {/if}
            {/if}
          {/each}
        </div>
      {/each}
    {/if}
  </div>
</section>

<style>
  .rename-input {
    width: auto;
    min-width: 80px;
    max-width: 150px;
    padding: 2px 4px;
    margin: -2px 0;
    font-size: 12px;
    line-height: 1.2;
    border-radius: 2px;
  }
  .name-area {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .color-picker {
    width: 14px;
    height: 14px;
    padding: 0;
    border: none;
    border-radius: 50%;
    background: transparent;
    cursor: pointer;
    overflow: hidden;
  }

  .color-picker::-webkit-color-swatch-wrapper {
    padding: 0;
  }

  .color-picker::-webkit-color-swatch {
    border: none;
    border-radius: 50%;
  }

  /* Sampled point color */

  .color-sample {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    margin: 0;
    padding: 3px 6px;
    border: 1px solid var(--line);
    border-radius: 3px;
    background: var(--stage);
    color: var(--text-dim);
    font-family: var(--mono);
    font-size: 11px;
    line-height: 1.25;
    text-align: left;
    cursor: copy;
  }

  .color-sample:hover {
    border-color: var(--cyan);
    color: var(--text);
  }

  .color-sample.copied {
    border-color: var(--cyan);
    color: var(--cyan);
  }

  .swatch {
    flex: 0 0 18px;
    width: 18px;
    height: 18px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    border-radius: 50%;
  }

  .sample-label {
    flex: 0 0 auto;
    color: var(--amber);
  }

  .sample-hint {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--text-dim);
  }

  .color-sample.copied .sample-hint {
    color: var(--cyan);
  }

  .sample-value {
    flex: 0 0 auto;
    color: var(--cyan);
  }

  .paint-mix {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 6px 6px 31px;
    border-left: 2px solid var(--line);
  }

  .paint-mix-row {
    display: flex;
    align-items: center;
    gap: 6px;
    font-family: var(--mono);
    font-size: 11px;
    line-height: 1.3;
  }

  .paint-mix-dot {
    flex: 0 0 10px;
    width: 10px;
    height: 10px;
    border: 1px solid rgba(255, 255, 255, 0.28);
    border-radius: 50%;
  }

  .paint-mix-name {
    flex: 1 1 auto;
    color: var(--text-dim);
  }

  .paint-mix-value {
    color: var(--cyan);
  }

  .paint-mix-note {
    margin-top: 2px;
    color: var(--text-dim);
    font-size: 10px;
    font-style: italic;
    line-height: 1.3;
  }
</style>
