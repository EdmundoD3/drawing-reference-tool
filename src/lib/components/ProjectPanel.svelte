<script lang="ts">
// ProjectPanel.svelte
  import {
    clearCurrentProject,
    exportPng,
    saveProject,
  } from "../project";
  import { clearProjectCache } from "../state/projectCache";
  import { fileInput } from "../shared/stageCanvas.svelte";
  import { toolState } from "../state/state.svelte";
  import { transformState } from "../state/transform.svelte";
  import { uiState } from "../state/ui.svelte";

  async function forgetLastProject() {
    const confirmed = confirm(
      "¿Olvidar el último proyecto guardado? También se cerrará el proyecto actual.",
    );

    if (!confirmed) return;

    await clearProjectCache();
    clearCurrentProject();
    uiState.projectRestored = false;
  }
</script>

<section class="panel">
  <h2>Archivo</h2>

  <div class="btnrow">
    <button
      class="small"
      onclick={() => {
        fileInput.value?.click();
        uiState.sidebarOpen = false;
      }}
    >
      Abrir
    </button>
  </div>

  <div class="btnrow miniTop">
    <button
      class="small"
      disabled={!toolState.file.image}
      onclick={saveProject}
    >
      Guardar proyecto
    </button>
  </div>

  <div class="btnrow miniTop">
    <button
      class="small primary all-width"
      disabled={!transformState.oriented}
      onclick={exportPng}
    >
      Exportar PNG
    </button>
  </div>
  {#if toolState.file.fileName}
    <div class="filename">
      {toolState.file.fileName}
    </div>
  {/if}

  {#if uiState.projectRestored}
    <div class="restored-note">
      <span class="restored-mark">✓</span>
      <span class="restored-text">Proyecto restaurado</span>
      <button
        class="restored-close"
        title="Ocultar aviso"
        aria-label="Ocultar aviso"
        onclick={() => (uiState.projectRestored = false)}
      >
        ×
      </button>
    </div>
  {/if}

  <div class="btnrow miniTop">
    <button
      class="small ghost all-width"
      onclick={forgetLastProject}
    >
      Olvidar último proyecto
    </button>
  </div>
</section>

<style>
  .miniTop {
    margin-top: 10px;
  }
  .all-width {
    width: 100%;
  }

  .restored-note {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 10px;
    padding: 5px 7px;
    border: 1px solid var(--cyan);
    border-radius: 3px;
    background: rgba(111, 183, 201, 0.12);
    color: var(--text);
    font-size: 11.5px;
    line-height: 1.3;
  }

  .restored-mark {
    flex: 0 0 auto;
    color: var(--cyan);
    font-weight: 600;
  }

  .restored-text {
    flex: 1 1 auto;
  }

  .restored-close {
    flex: 0 0 auto;
    padding: 0 2px;
    border: none;
    background: transparent;
    color: var(--text-dim);
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
  }

  .restored-close:hover {
    border: none;
    color: var(--text);
  }
</style>
