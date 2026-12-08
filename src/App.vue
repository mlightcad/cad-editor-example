<template>
  <div id="app-root">
    <!-- Upload screen when no drawing is open -->
    <div v-if="!showViewer" class="upload-screen">
      <FileUpload
        :landing-manager="landingDataSources"
        @file-select="handleFileSelect"
        @new-drawing="handleNewDrawing"
        @url-select="handleUrlSelect"
      />
    </div>

    <!-- CAD editor when a file is selected or a new drawing is created -->
    <div v-else-if="viewerPrepared">
      <MlCadViewer
        locale="default"
        :url="store.selectedUrl ?? undefined"
        :local-file="store.selectedFile ?? undefined"
        :mode="selectedMode"
        :use-main-thread-draw="useMainThreadDraw"
        :draw-no-plot-layers="drawNoPlotLayers"
        :progressive-rendering="progressiveRendering"
        :open-view-mode="openViewMode"
        :circle-sides="circleSides"
        :paper-space-background="paperSpaceBackground"
        :theme="viewerTheme"
        :disable-export="disableExport"
        @create="onViewerCreate"
        :base-url="BASE_URL"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  AcApSettingManager,
  type AcApSettings
} from '@mlightcad/cad-simple-viewer'
import {
  AcApDataSourceManager,
  AcApOpenViewMode,
  AcEdOpenMode,
  acuiAttachDataSources
} from '@mlightcad/cad-simple-viewer/file-open-panel'
import {
  ACDB_DRAW_CIRCLE_SIDES_DRAFT,
  ACGI_PAPER_SPACE_BACKGROUND,
  log
} from '@mlightcad/data-model'
import { computed, defineAsyncComponent, nextTick, ref } from 'vue'

import FileUpload from './components/FileUpload.vue'
import type { LandingOpenOptions } from './landing/openOptions'
import { initializeLocale } from './locale'
import { registerLibreDwgConverter } from './registerLibreDwg'
import { store } from './store'

const MlCadViewer = defineAsyncComponent(() =>
  import('@mlightcad/cad-editor').then(m => m.MlCadViewer)
)

initializeLocale()

/**
 * Landing-page registry used before DocManager exists.
 * Outlives the upload screen so the same cloud source instances can be
 * attached to DocManager after the viewer mounts.
 */
const landingDataSources = new AcApDataSourceManager()

let viewerRuntimeReady = false

const viewerPrepared = ref(false)

const settingsDefaults: Partial<AcApSettings> = {}

// Configure before FileUpload reads preferences for the opening screen.
AcApSettingManager.configure({
  storageKey: 'mlightcad.settings.cad-editor-example',
  defaults: settingsDefaults
})

const ensureViewerRuntime = async () => {
  if (viewerRuntimeReady) {
    viewerPrepared.value = true
    return
  }
  const { LIBREDWG_PARSER_WORKER_FILE } =
    await import('@mlightcad/cad-simple-viewer')
  registerLibreDwgConverter(`./assets/${LIBREDWG_PARSER_WORKER_FILE}`)
  viewerRuntimeReady = true
  viewerPrepared.value = true
}

const initialize = async () => {
  const { AcApDocManager, AcEdCommandStack } =
    await import('@mlightcad/cad-simple-viewer')
  const { AcApQuitCmd } = await import('./commands')
  if (import.meta.env.DEV) {
    ;(
      window as Window & { AcApDocManager?: typeof AcApDocManager }
    ).AcApDocManager = AcApDocManager
  }
  // `@create` runs on every mount. Quit→reopen can hit the same DocManager
  // before async destroy clears it; addCommand throws on duplicates.
  const register = AcApDocManager.instance.commandManager
  const group = AcEdCommandStack.SYSTEMT_COMMAND_GROUP_NAME
  if (!register.lookupGlobalCmd('quit')) {
    register.addCommand(group, 'quit', 'quit', new AcApQuitCmd())
  }
  if (!register.lookupGlobalCmd('exit')) {
    register.addCommand(group, 'exit', 'exit', new AcApQuitCmd())
  }
}

const BASE_URL = 'https://cdn.jsdelivr.net/gh/mlightcad/cad-data@main/'

const showViewer = computed(
  () =>
    store.selectedFile != null ||
    store.selectedUrl != null ||
    store.isNewDrawing
)

const selectedMode = ref<AcEdOpenMode>(AcEdOpenMode.Write)
const useMainThreadDraw = ref(true)
const drawNoPlotLayers = ref(false)
const progressiveRendering = ref(false)
const openViewMode = ref<AcApOpenViewMode | undefined>(undefined)
const circleSides = ref(ACDB_DRAW_CIRCLE_SIDES_DRAFT)
const paperSpaceBackground = ref(ACGI_PAPER_SPACE_BACKGROUND)
const disableExport = ref(false)
const viewerTheme = ref<LandingOpenOptions['theme']>('dark')

const createNewDrawing = async () => {
  const { AcApDocManager, layoutBackgroundColorFromRgb } =
    await import('@mlightcad/cad-simple-viewer')
  const success = await AcApDocManager.instance.newDocument({
    mode: selectedMode.value,
    drawNoPlotLayers: drawNoPlotLayers.value,
    progressiveRendering: progressiveRendering.value,
    circleSides: circleSides.value,
    sysVars: {
      paperbkcolor: layoutBackgroundColorFromRgb(paperSpaceBackground.value)
    },
    ...(openViewMode.value != null ? { openViewMode: openViewMode.value } : {})
  })
  if (!success) {
    log.error('Failed to create new drawing')
  }
}

const onViewerCreate = async () => {
  await initialize()
  const { AcApDocManager } = await import('@mlightcad/cad-simple-viewer')
  acuiAttachDataSources(
    landingDataSources,
    AcApDocManager.instance.dataSourceManager
  )
  if (store.isNewDrawing) {
    await nextTick()
    await createNewDrawing()
  }
}

const applyOpenOptions = (options: LandingOpenOptions) => {
  selectedMode.value = options.mode
  useMainThreadDraw.value = options.useMainThreadDraw
  drawNoPlotLayers.value = options.drawNoPlotLayers
  progressiveRendering.value = options.progressiveRendering
  openViewMode.value = options.openViewMode
  circleSides.value = options.circleSides
  paperSpaceBackground.value = options.paperSpaceBackground
  disableExport.value = options.disableExport
  viewerTheme.value = options.theme
}

const openViewer = async (apply: () => void) => {
  await ensureViewerRuntime()
  apply()
}

const handleFileSelect = (file: File, options: LandingOpenOptions) => {
  void openViewer(() => {
    store.isNewDrawing = false
    store.selectedUrl = null
    store.selectedFile = file
    applyOpenOptions(options)
  })
}

const handleUrlSelect = (url: string, options: LandingOpenOptions) => {
  void openViewer(() => {
    store.isNewDrawing = false
    store.selectedFile = null
    store.selectedUrl = url
    applyOpenOptions(options)
  })
}

const handleNewDrawing = (options: LandingOpenOptions) => {
  void openViewer(() => {
    store.selectedFile = null
    store.selectedUrl = null
    store.isNewDrawing = true
    applyOpenOptions(options)
  })
}
</script>

<style scoped>
#app-root {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  margin: 0;
  padding: 0;
  background: #070c16;
}

.upload-screen {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
  overflow-x: hidden;
  overflow-y: auto;
  margin: 0;
  padding: 0;
  box-sizing: border-box;
  background: #070c16;
  z-index: 1000;
  pointer-events: auto;
}
</style>
