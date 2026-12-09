# API reference

The contract every consumer of `@reticulyne/editor` can rely on: every prop, every callback,
the `useReticulyne` imperative hook, and the supporting type shapes.

For deeper notes on editor modes, container sizing, and the security model, see
[embedding.md](embedding.md).

## Imports

```tsx
import Reticulyne, { useReticulyne } from '@reticulyne/editor';
import type { ReticulyneProps, InitialData, Model, Scene } from '@reticulyne/editor';
```

`Reticulyne` is the default React component. `useReticulyne` is the imperative hook (only
callable inside `<Reticulyne>`'s subtree). The package also re-exports the schemas and
reducers from `src/standaloneExports.ts`.

To show a diagram read only without React, use the viewer entry instead:

```ts
import { renderDiagram, ViewerError } from '@reticulyne/editor/viewer';
import type { Viewer, ViewerOptions, ViewerView } from '@reticulyne/editor/viewer';
```

Its options and the `Viewer` it returns are in [Read-only viewer](viewer.md).

To follow the devices on a boat's bus from a Signal K server, again without React, use the
[Signal K source](#signal-k-source):

```ts
import { createSignalKSource } from '@reticulyne/editor/signalk';
```

## `<Reticulyne>` props

Every prop is optional.

| Prop | Type | Default | Description |
|---|---|---|---|
| `initialData` | `Scene \| InitialData` | empty diagram | Diagram to open on mount: a [scene](#the-file-format-scenes), or a legacy Reticulyne model (`InitialData`), which is converted to a scene on load. A scene is validated against the scene schema, a model against `initialDataSchema` (Zod), and either is refused whole. On rejection the editor renders empty and the failure is routed to `onValidationError` (or `console.error` if that prop is omitted). |
| `legacyConnections` | `boolean` | `false` | When a legacy Reticulyne model is opened (by `initialData`, `loadModel` or Open), give each pair of items a connector joins a logical connection, drawn by every connector between them: one per pair, whatever views, reusing one the model already has. Off by default because two connectors between the same pair are not necessarily two cables. A scene is opened as it is either way. |
| `mainMenuOptions` | `MainMenuOptions` | full menu | Whitelist of main-menu entries. Pass `[]` to hide the main menu entirely. |
| `showTitleBar` | `boolean` | `undefined` (follows editorMode) | Override title-bar visibility. `false` = always hidden; `true` = always shown; omitted = controlled by editor mode (`EDITABLE` / `EXPLORABLE_READONLY` show it, `NON_INTERACTIVE` hides it). |
| `showAlignmentGuides` | `boolean` | `true` | While dragging, draw a guide to the nearest other item on the same tile X or Y line. Items already sit on whole tiles, so there is no separate snap setting. |
| `showMiniMap` | `boolean` | `undefined` (shown in `EDITABLE`) | The overview map, bottom-right: the whole diagram with the visible area outlined; click or drag in it to move the view. `true` / `false` force it on or off in any mode. |
| `onIconUpload` | `(file: File) => Promise<{ url: string; name?: string }>` | `undefined` | Adds **Upload icon** to the icon picker (editable diagrams only). Receives the chosen SVG, PNG, JPEG, GIF or WebP file (at most 200 KB), stores it, and resolves with its URL; the icon joins a **My icons** collection saved in the diagram and is armed for placing. Reject with an `Error` to show its message in the picker. The same URL uploaded twice is one icon. Pass the exported `readIconAsDataUrl` to embed the file in the diagram JSON with no server (files up to about 48 KB). Sanitising SVG is the host's job (see SECURITY.md). An `iconCollections` allow-list keeps My icons; only a `deny` entry drops it. |
| `deviceSource` | `DeviceSource` | `undefined` | The devices on a boat's bus, live: a [Signal K source](#signal-k-source), or anything with its `devices()` and `subscribe()`. Nodes can then be linked to devices, and show them [live](#live-devices), and an empty diagram drawn as a starting layout of the bus; see [Devices on the bus](#devices-on-the-bus). The editor reads it and never starts or stops it. |
| `onDiagramReplaced` | `() => void` | `undefined` | Called after the user replaces the whole diagram from inside the editor (**New from template** or **Clear**). A host that stores diagrams by id should treat what follows as a new diagram, or its next save overwrites the one that was open. |
| `iconPacks` | `{ pack: IconPack; removable?: boolean; origin?: 'app' \| 'user' }[]` | `[]` | Icon packs to load: each pack's icons join the library, its devices with ports join the palette and its own media join the catalogue's. `removable: false` locks a pack (no Remove, no install over it). `origin: 'user'` marks a pack the user installed and the host kept. See [Icon packs](icon-packs.md#loading-packs-in-code). |
| `onIconPackInstall` | `(pack: IconPack) => void \| Promise<void>` | — | The user installed a pack in the **Icon packs** dialog (already validated and loaded). Keep it and pass it back in `iconPacks` as `origin: 'user'` if installs should outlast the page. A rejection is shown in the dialog. |
| `onIconPackRemove` | `(id: string) => void \| Promise<void>` | — | The user removed a pack in the **Icon packs** dialog. |
| `iconPackUsage` | `(packId, iconIds) => IconPackUsage[] \| Promise<IconPackUsage[]>` | — | Your other diagrams that place objects drawn with these icons, so the dialog can refuse a removal and name them. The editor checks the open diagram itself. |
| `onShowIconPackUsage` | `(diagramId, objectIds) => void` | — | **Show** was chosen on one of your other diagrams in that refusal: open it with these objects selected. |
| `templates` | `DiagramTemplate[]` | the bundled `TEMPLATES` | What **New from template** offers: blank, three-tier web app, AWS web application, Kubernetes service and office network by default. A template holds items and views only; it opens with the editor's own icons and colours, and a node whose icon the editor lacks opens without one. Pass your own list to replace them (`TEMPLATES` and `templateToInitialData` are exported), or `[]` to hide the entry. |
| `onNodeClick` | `(id: string) => void` | `undefined` | A node was clicked (press and release without dragging). Fires in `EDITABLE` and `EXPLORABLE_READONLY`, whether or not the click also changed the selection. |
| `onConnectorClick` | `(id: string) => void` | `undefined` | As `onNodeClick`, for a connector. |
| `onSelectionChange` | `(selection: SelectedRef[]) => void` | `undefined` | The selection changed, from any source (click, marquee, keyboard, `select()`). Receives `{ type, id }` copies; not called on mount. |
| `onViewportChange` | `(viewport: Viewport) => void` | `undefined` | Zoom, pan or the current view changed: `{ zoom, scroll: { x, y }, viewId }`. Fires on every step of a pan or pinch, so throttle in the host if the handler is expensive. Not called on mount. |
| `iconCollections` | `{ allow?: string[]; deny?: string[] }` | `undefined` (no filtering) | Filter icon collections by name (case-insensitive). `allow` keeps only matched collections; `deny` removes matched collections. Both can be combined. When omitted, all icons from `initialData.icons` pass through. |
| `onModelUpdated` | `(model: Model) => void` | `undefined` | Called whenever the model changes. Callback identity does **not** need to be memoised — the component stores it in a ref. |
| `width` | `number \| string` | `'100%'` | Forwarded to the root `<Box>`'s `sx`. Numbers are treated as px; strings pass through verbatim. |
| `height` | `number \| string` | `'100%'` | Same semantics as `width`. |
| `enableDebugTools` | `boolean` | `false` | Toggles the in-editor debug overlay. |
| `editorMode` | `'EDITABLE' \| 'EXPLORABLE_READONLY' \| 'NON_INTERACTIVE'` | `'EDITABLE'` | See [editor modes](embedding.md#editor-modes). |
| `renderer` | `RendererProps` | `undefined` | Forwarded to the internal `Renderer`. Currently `{ showGrid?: boolean; backgroundColor?: string }`. |
| `onError` | `(error: Error, info: ErrorInfo) => void` | `undefined` | Invoked by the internal `ReticulyneErrorBoundary` when a render error escapes. Pipe to your telemetry. |
| `errorFallback` | `ReactNode` | default fallback box | Override the "Editor failed to load" fallback rendered when the error boundary catches. |
| `onValidationError` | `(issues: ZodIssue[], context?: { fileName?: string }) => void` | `undefined` | Invoked when `initialData` (or a `useReticulyne().loadModel(...)` payload) fails schema validation. Receives the array of Zod issues, and, for a file opened through Main menu > Open, `{ fileName }`. When omitted, the failure is logged to `console.error` instead. Earlier versions popped a `window.alert`; that has been replaced by this contract. Callback identity does **not** need to be memoised — the hook stores it in a ref. |
| `enableAnimation` | `boolean` | `false` | Opt-in for the connector animation feature (FEA5-06). When `true`, a connector whose `animated` schema field is `true` renders its glyph travelling along the line on a continuous loop, and the **Animate** toggle appears in ConnectorControls. When `false`, the toggle is hidden and `animated: true` connectors render statically. |
| `enableGlobalDragHandlers` | `boolean` | `true` | When `false`, pointer event listeners attach to the renderer element rather than `window`, preventing drag events from leaking into host-page sibling widgets (FEA10-01). Defaults to `true` for backwards compatibility. |
| `enableGlobalKeyboardShortcuts` | `boolean` | `true` | When `false`, the keyboard-shortcut listener attaches to the canvas rather than `window`, so the shortcuts fire only while the canvas has focus and an embedded editor does not take the host page's keystrokes (FEA-07). Defaults to `true` for backwards compatibility. |
| `nodeIndicatorComponent` | `(args: { item: ModelItem, view: ViewItem }) => ReactNode` | `undefined` | Per-node decorator (FEA5-07). Rendered inside every Node at its tile, receiving the `ModelItem` + `ViewItem`. Use it to overlay live indicators — status pips, gauges, badges — driven by host state outside the model. Never drawn into an export or the mini-map ([details](embedding.md#indicators-in-exports-and-the-mini-map)). |
| `connectorIndicatorComponent` | `(args: { connector: Connector, view: View }) => ReactNode` | `undefined` | Per-connector decorator (FEA7-03). Rendered at every connector's midpoint, receiving the connector's schema-level model and the parent `View`. Mirrors `nodeIndicatorComponent` for link-level telemetry. Never drawn into an export or the mini-map. |
| `highlightedItemId` | `string` | `undefined` | When set, highlights the item with this ID and dims all others to `opacity: 0.2` with a CSS transition (FEA12-01). Drives focus from host-side navigation without touching interaction state. When omitted, the `Alt+I` keyboard shortcut controls dimming based on the current selection instead. |
| `tour` | `TourStep[]` | `undefined` | A presentation tour. When set, a **Start tour** button shows in every mode but `NON_INTERACTIVE`. Each step is `{ nodeId, viewId?, zoom?, title?, narration? }`; see [Presentation tours](embedding.md#presentation-tours). |
| `onTourStepChange` | `(state: TourState \| null) => void` | `undefined` | Called with `{ index, total, step }` each time the tour moves to a step, and with `null` when it ends. |
| `themeMode` | `'light' \| 'dark' \| 'auto'` | `'auto'` | Controls the editor colour scheme. `'light'` / `'dark'` force the respective palette. `'auto'` (the default) mirrors the OS/browser `prefers-color-scheme` and switches live. **Breaking change (FEA9-01):** this previously defaulted to `'light'` — see the note below the table. |
| `exportTheme` | `'light' \| 'dark'` | `'light'` | Controls the initial background colour in the export dialog (PNG / PDF). `'light'` seeds the light-mode background (`#f6faff`); `'dark'` seeds the dark-mode background (`#1a1d24`). The user can still change it inside the dialog. |
| `children` | `ReactNode` | `undefined` | Children rendered inside the Reticulyne provider tree. Intended use is a "driver" child that calls `useReticulyne()` to drive the editor from outside — pulse connectors on a timer, update colours from a poller, etc. Driver components typically return `null`. |
| `onSave` | `(scene: Scene) => void \| Promise<unknown>` | `undefined` | Invoked when the user clicks the **Save** menu entry (or by auto-save, below). Return a Promise to get an accurate status pill: "Saving…" while pending, "Saved" on resolve, "Save failed" with Retry on reject. Receives the diagram as a validated [scene](#the-file-format-scenes): the editor's model merged into the scene it opened, so plan views, connections and anything else Reticulyne does not show are kept. The host persists it however it wants (`serializeScene(scene)` gives the file text). The Save entry only renders when (a) `'ACTION.SAVE'` appears in `mainMenuOptions` AND (b) `onSave` is supplied; listing `'ACTION.SAVE'` without `onSave` logs a one-shot `console.warn` so the misconfiguration is visible in dev. |
| `autoSaveDebounce` | `number \| false` | `false` | Save through `onSave` this many milliseconds after the last edit. Off by default, so a host that wired `onSave` for an explicit Save is not saved on every edit. A failed auto-save pauses until the user presses Retry. No effect without `onSave`. |

> **Breaking change (FEA9-01):** Prior to this release `themeMode` defaulted to `'light'`. The default is now `'auto'`, which follows the user's OS colour-scheme preference. Embedders that relied on the implicit light theme must now pass `themeMode="light"` explicitly to preserve the previous behaviour.

## `editorMode`

`editorMode` controls three things at once: which mouse interactions are wired up, which UI
affordances are visible, and whether model mutations are accepted at the data layer.

| Mode | Pointer | UI affordances | Model-mutation API |
|---|---|---|---|
| `EDITABLE` | All (pan, zoom, drag items, draw connectors, place icons, transform) | Main menu, item controls, context menu | Accepted |
| `EXPLORABLE_READONLY` | Pan, zoom, selection | Selection-inspector still rendered; no add/edit controls | Rejected — `setTitle` and `loadModel` log a dev-mode warning and return; `applyPatch` and `Connector.update` are accepted, for live data |
| `NON_INTERACTIVE` | None | None | Rejected |

The data-layer guard lives inside `useReticulyne`. Calling `useReticulyne().setTitle(...)` or
`useReticulyne().loadModel(...)` from outside `EDITABLE` mode is a silent no-op in production
(with a `console.warn` in dev). Read access via `getModel()` is always allowed.

## `mainMenuOptions`

Pass an array of identifiers — only the listed entries appear in the main menu. Pass `[]`
to hide the menu entirely. Default: every option marked **default-on** below.

| Identifier | Default? | What it does |
|---|---|---|
| `'ACTION.OPEN'` | on | Open a JSON file: a scene, or a legacy Reticulyne model (converted to a scene). |
| `'ACTION.IMPORT_MERMAID'` | on | Paste or open a Mermaid flowchart (`.mmd`, or a `.md` with a mermaid block); every error is listed at its line and column, and the flowchart replaces the diagram, laid out on tiles. See [mermaid.md](mermaid.md). (Menu label: "Import Mermaid".) |
| `'ACTION.NEW_FROM_TEMPLATE'` | on | Replace the diagram with a starter from `templates`. Hidden when `templates` is empty. |
| `'ACTION.SAVE'` | off | Render a **Save** menu entry that fires the `onSave` prop with the diagram as a scene. Only appears when both `'ACTION.SAVE'` is listed AND the `onSave` prop is supplied. Off-by-default because there's no useful behaviour without a host callback. Added in v4.1.0. |
| `'ACTION.ICON_PACKS'` | on | Open **Icon packs**: the packs loaded, with their source; install one from a file; remove one (refused while a diagram uses it). Shown when the diagram is editable. See [icon-packs.md](icon-packs.md). |
| `'ACTION.RENAME'` | on | Open a dialog to rename the diagram; the title shows in the title bar and names the JSON export. (Menu label: "Rename diagram".) |
| `'EXPORT.JSON'` | on | Download the diagram as a scene file (JSON), named after the diagram title (`Site-network.json`), or `reticulyne-export-<timestamp>.json` while it is `'Untitled'`. |
| `'EXPORT.PNG'` | on | Render the current view to PNG and download. (Menu label: "Export as Image".) |
| `'EXPORT.PDF'` | on | Render the current view to PNG and embed it in a single-page A4 PDF, then download. All client-side via jsPDF — no network call. Added in v4.0.0. |
| `'EXPORT.SVG'` | on | Open the SVG export dialog: a flat vector SVG (for Illustrator, Inkscape and Figma) or a full-fidelity browser SVG. |
| `'EXPORT.MERMAID'` | on | Show the current view as Mermaid flowchart text, to copy or download as `.mmd` or `.md`; lists what did not carry across. See [mermaid.md](mermaid.md). (Menu label: "Export as Mermaid".) |
| `'ACTION.CLEAR_CANVAS'` | on | Wipe items + views back to an empty scene. (Menu label: "Clear".) |
| `'LINK.GITHUB'` | on | External link button — opens this fork's GitHub repo (`https://github.com/qant-au/reticulyne`). |
| `'VERSION'` | on | Shows the running package version. |

The `'LINK.DISCORD'` identifier from earlier versions has been removed in v4.0.0.
Consumers that previously opted in with
`mainMenuOptions: ['LINK.DISCORD', ...]` will see a TypeScript error and should drop the
identifier.

## The file format: scenes

Reticulyne's file format is the [scene format](scene-format.md): one JSON document with a
list of **objects** (each thing, once) and **views** that place them. Reticulyne draws the
`iso` and `schematic` views; `plan` views, which a floor planner draws, are kept. Everything Reticulyne writes is a
scene: `onSave`, Export as JSON, `getScene()` and the Docker editor's saved diagrams.

- **Opening** a scene shows its `iso` and `schematic` views and the objects placed in
  them. Object `name`, `description` and `icon` are edited; everything else is kept.
- **Saving** merges the edited diagram back into the scene that was opened, so plan
  views, objects no diagram view places, connections, object `props`, `ports` and
  `links`, layers and the `connection` a connector draws all survive. A view saves as
  the kind it is drawn as now; a view added in Reticulyne is drawn as the view on show was. A connector whose
  end is moved to another object stops drawing its connection.
- **Isometric or flat.** A view's kind is its `kind`: `'iso'` (also when absent) or
  `'schematic'`, on the scene view and on the Reticulyne `View`. Both draw the same tile
  grid, so switching loses nothing. In an editable diagram the buttons beside the zoom
  controls switch the current view, as an undoable edit. The flat view draws each node
  with its icon's flat drawing (`flatUrl`), or its main image (`url`) when it has none
  (see [icon packs](icon-packs.md)).
- **Legacy models** (`InitialData`, below) are read, never written. Opening one converts
  it to a scene with one `iso` view per Reticulyne view. Ids the scene format does not
  allow (`/^[A-Za-z0-9_-]{1,64}$/`) are rewritten, and a colour that is not `#rrggbb`
  is expanded (`#rgb`) or dropped. Saving then writes the scene.
- Files are parsed with `parseJson`, which drops `__proto__`, `constructor` and
  `prototype` keys, and validated whole before anything is loaded.

`Scene`, `validateScene`, `parseScene`, `serializeScene` and `legacyModelToScene` are
exported for hosts that store or check diagrams themselves.
`legacyModelToScene(model, id?, { connections: true })` makes the connections the
`legacyConnections` prop does.

## `InitialData`

A legacy Reticulyne model, accepted as input only (see above). Equal to the `Model`
shape, with `title` optional (it defaults to `'Untitled'`), plus two optional view hints:

```ts
type InitialData = Omit<Model, 'title'> & {
  title?: string;      // defaults to 'Untitled'
  fitToView?: boolean; // recompute zoom on mount to fit the diagram
  view?: string;       // id of the view to activate
};
```

The `Model` shape (all arrays default to empty):

```ts
type Model = {
  title: string;
  description?: string;
  version?: string; // optional, max 10 chars; free-form, not validated as semver
  icons: Icons;
  colors: Colors;
  items: ModelItems;
  views: Views; // floor order, lowest first
  layers?: Layer[];
  connections?: Connection[]; // { id, from, to, description? }
};
```

A connection joins two different items of `items`, whatever views they are placed in;
one whose items are on different views is drawn on each as a transition stub. It is
the scene format's `connections` entry, less the ports, kind, props and links, which
are kept from the opened scene on save while the ends are unchanged.

A view may also carry `groups: { id, name?, color?, parentGroupId?, collapsed? }[]`; nodes,
rectangles, text boxes and groups join one through `parentGroupId`. See
[embedding.md](embedding.md) for how grouping behaves.

The full Zod schemas live in `src/schemas/` and are re-exported from the package. If validation
fails, the editor renders the empty default and the issue array is routed to
`onValidationError` (or to `console.error` when that prop is omitted).

## `useReticulyne()` — imperative hook

Callable from any component rendered **inside** `<Reticulyne>`. Returns:

| Member | Signature | Notes |
|---|---|---|
| `getModel()` | `() => Model` | The editor's current model (live state; not a file). |
| `getScene()` | `() => Scene` | The diagram as a scene, the file format: what a save hands to `onSave`. Use this to persist the diagram. |
| `getTitle()` | `() => string` | The diagram title. |
| `setTitle(title)` | `(title: string) => void` | Rename the diagram. Gated on `editorMode === 'EDITABLE'`; schema-validated (over 100 characters goes to `onValidationError`); a blank title becomes `'Untitled'`. Not recorded in undo history. |
| `loadModel(data, options?)` | `(data: Scene \| InitialData, { fitToView?, view? }?) => Promise<boolean>` | Validate and open a scene, or a legacy model (converted to a scene). `options` fits the diagram to the screen or opens a view; a legacy model's own `fitToView` / `view` still work. Gated on `editorMode === 'EDITABLE'`. Resolves `true` once the diagram has rendered, `false` if refused (wrong mode, or invalid); never rejects. |
| `installIconPack(value, opts?)` | `(value: unknown, { removable? }?) => IconPackResult` | Load an icon pack from code, as the `iconPacks` prop does; `removable: false` locks it. See [icon-packs.md](icon-packs.md#loading-packs-in-code). |
| `removeIconPack(id)` | `(id: string) => { ok } \| { ok: false, errors }` | Remove a loaded pack; refused for a locked one. |
| `getIconPacks()` | `() => LoadedPackInfo[]` | The loaded packs, in load order: id, name, version, source, icon count, origin, removable. |
| `exportMermaid(options?)` | `(MermaidExportOptions & { includeRedacted? }) => MermaidExport` | The current view as Mermaid flowchart text: `{ text, warnings, stats }`. The Redacted layer is left out unless `includeRedacted`. Options as `sceneToMermaid` ([mermaid.md](mermaid.md#from-code)). Allowed in every editor mode. |
| `importMermaid(text, options?)` | `(text: string, MermaidImportOptions?) => Promise<{ ok, issues }>` | Replace the diagram with a Mermaid flowchart (or Markdown holding one), laid out and fitted to the screen. `ok` is `false` when the text has errors (each issue carries a `code`, `line`, `column` and `message`) or the load is refused as `loadModel` is. Warnings come back in `issues` either way. |
| `setEditorMode(mode)` | `(mode) => void` | Switch between `EDITABLE` / `EXPLORABLE_READONLY` / `NON_INTERACTIVE`. |
| `setView(viewId)` | `(viewId: string) => void` | Show another view (floor). Allowed in every editor mode; clears the selection; warns and no-ops on an unknown id. |
| `getLayers()` | `() => Layer[]` | The diagram's layers, `{ id, name, visible? }` (absent `visible` is shown). The base layer and the reserved Redacted layer are never listed. |
| `setLayerVisible(layerId, visible)` | `(layerId: string, visible: boolean) => void` | Show or hide a layer, so one diagram serves several audiences. Allowed in every editor mode; saved with the diagram; not recorded in undo; warns and does nothing for an unknown id. |
| `setZoom(z)` | `(z: number) => void` | Set absolute zoom, clamped to 0.2 to 1. |
| `incrementZoom()` | `() => void` | Step zoom up by `ZOOM_INCREMENT` (0.2). |
| `decrementZoom()` | `() => void` | Step zoom down by `ZOOM_INCREMENT`. |
| `rendererEl` | `HTMLDivElement \| null` | The renderer's outer DOM node — useful for export-to-image or programmatic focus. |
| `Connector.get(id)` | `(id: string) => Connector \| undefined` | Returns the connector (defaults merged) for the given id, or `undefined` if no view contains it. |
| `Connector.update(id, patch)` | `(id, patch) => void` | Mutate `color` / `width` / `style` / `direction` / `glyph` / `animated` from the host. **Bypasses the undo stack** so a live-data poller doesn't fill Ctrl+Z. Gated on `editorMode !== 'NON_INTERACTIVE'` — warns and no-ops otherwise. |
| `Connector.pulse(id, opts?)` | `(id, { durationMs?, glyph? }?) => void` | Fire a one-shot signal pulse — the chosen glyph travels the connector once over `durationMs` (default 1500). Runtime-only: writes to the scene-store overlay, never persisted to the model, never recorded in history. Each call supersedes any pulse already in-flight on that connector. |
| `applyPatch(patch, opts?)` | `(patch: DiagramPatch, { pushToUndo? }?) => void` | Live update by id: node `name` / `description` / `icon` / `tile`; connector, rectangle and text-box styling; group `name` / `color` / `collapsed`. Never touches the selection, zoom or pan. Ids that no longer exist are skipped. During a drag, a marquee or a connector or rectangle being drawn, the patch waits and lands when the gesture ends. Validated first (a bad patch goes to `onValidationError`, nothing changes). Not on the undo stack unless `pushToUndo: true`. A colour it changes fades in over about 200 ms (none under `prefers-reduced-motion`). Refused in `NON_INTERACTIVE`. |
| `updateNode(id, patch, opts?)` | `(id, NodePatch, opts?) => void` | `applyPatch` for one node. |
| `setConnectorRate(id, rate, opts?)` | `(id, rate: number, opts?) => void` | Connector animation rate, 0 (stopped) to 1. Shows only with `enableAnimation`. |
| `getNode(id)` | `(id) => NodeInfo \| undefined` | `{ id, name, description?, icon?, tile }`, a copy; `tile` is `null` when the node is not on the current view. |
| `getViewport()` | `() => Viewport` | `{ zoom, scroll: { x, y }, viewId }`. |
| `getSelection()` | `() => SelectedRef[]` | `{ type, id }` copies, oldest first. |
| `focusNode(id, opts?)` | `(id, { zoom? }?) => void` | Centre the view on a node, optionally at a new zoom (clamped). Allowed in every mode; warns and does nothing if the node is not on the current view. |
| `fitToView()` | `() => void` | Zoom and pan so the whole current view fits. Allowed in every mode. |
| `select(ids)` | `(ids: string \| string[]) => void` | Replace the selection with these nodes, connectors, rectangles or text boxes on the current view; unknown ids are skipped. `EDITABLE` only. |
| `clearSelection()` | `() => void` | Clear the selection. |
| `startTour(steps?)` | `(steps?: TourStep[]) => boolean` | Start a presentation tour: these steps, else the `tour` prop's, else every node on the current view in reading order. Validated (a bad step goes to `onValidationError`); a step whose node is on no view is skipped. Returns `false` if nothing could be started. Allowed in every mode. |
| `nextTourStep()` / `previousTourStep()` | `() => void` | Step the tour; does nothing past either end. |
| `goToTourStep(index)` | `(index: number) => void` | Jump to a step (from 0); out of range does nothing. |
| `endTour()` | `() => void` | End the tour and restore the highlight it replaced. |
| `getTourState()` | `() => TourState \| null` | `{ index, total, step }`, or `null` when no tour is running. |

The `Model` and `uiState` escape hatches were removed in 0.4.0 (breaking; see the CHANGELOG).
Model writes go through `applyPatch`, `setTitle` or `loadModel`; view and selection through the
methods above. There is no `setNodeStatus`: node status is host state, drawn with
`nodeIndicatorComponent` (see Live dashboards).

Worked examples, including why `setEditorMode('EDITABLE')` followed by `loadModel()` in the
same tick is refused, are in [embedding.md](embedding.md#imperative-api-usereticulyne).

### Failure modes

`useReticulyne()` reads from the same Zustand stores (`ModelProvider`, `SceneProvider`,
`UiStateProvider`) that the `<Reticulyne>` component installs. Calling it from a component
**outside** the `<Reticulyne>` subtree throws synchronously:

```
Missing Model provider in the tree. Wrap your component in <ModelProvider>.
```

(The exact provider name depends on which store is reached first — `Model`, `Scene`, or
`UiState`.) This is a programming error rather than a runtime condition you can catch
gracefully: ensure every `useReticulyne()` consumer is rendered as a descendant of an
`<Reticulyne>` element. React's error-boundary path will catch the throw, but it's
clearer to keep the call sites inside the subtree.

## Re-exported helpers

The package also re-exports from `src/standaloneExports.ts`:

- `version` — the published package version string.
- `reducers` — namespace of every model reducer (useful for unit-testing model mutations).
- `INITIAL_DATA`, `INITIAL_SCENE_STATE` — the default-empty model and scene state.
- Schemas from `src/schemas/` — `modelSchema`, plus item / view / connector schemas.
- Types — `ReticulyneProps`, `InitialData`, and the full `Model` tree from `src/types/model.ts`.
- Icon upload and templates: `readIconAsDataUrl`, `CUSTOM_ICON_COLLECTION`, `MAX_ICON_UPLOAD_BYTES`, `TEMPLATES` and `templateToInitialData`.
- The [catalogue](catalogue.md): `CATALOGUE`, `validateCatalogue`, `expandPorts`, `itemToSceneObject`, `pickPorts`, `topologyWarnings`, `catalogueItemDrawing`, `schematicIcons` and the rest of `src/catalogue/`, with its types.
- [Icon packs](icon-packs.md): `BUILTIN_PACK`, `builtinIcons`, `BUILTIN_ICON_COLLECTION`, `validateIconPack`, `iconPackSchema`, `packIcons`, `flattenPacks`, `fillFlatUrls` and the `IconPack` type.
- The [scene format](scene-format.md) — the `Scene` and `SceneResult` types, `SCENE_FORMAT`,
  `SCENE_VERSION`, `SCENE_SCHEMA_URL`, `validateScene`, `parseScene`, `serializeScene`,
  `redactScene`, and `legacyModelToScene` to convert a stored model.
- [Mermaid](mermaid.md): `sceneToMermaid`, `mermaidToScene`, `flowchartToScene`, `parseMermaid`, `formatIssue`, `isMermaidError`, `MERMAID_SHAPES`, `MERMAID_SHAPE_PROP`, `MERMAID_ERRORS`, `MERMAID_WARNINGS`, and the `MermaidIssue`, `MermaidExport`, `MermaidImport` and option types.
- Option maps, as **runtime values** (FEA-05): `EditorModeEnum`, `MainMenuOptionsEnum`,
  `ProjectionOrientationEnum`, `AnchorPositionOptions`, `DialogTypeEnum`,
  `LayerOrderingActionOptions`, `tileOriginOptions`, `ItemReferenceTypeOptions`. Each is an
  `as const` object whose keys equal its values, e.g.
  `editorMode={EditorModeEnum.EDITABLE}`.
- Their union types, **type-only**: `MainMenuOptions`, `AnchorPosition`, `LayerOrderingAction`,
  `TileOrigin`, `ItemReferenceType`. Use `import type` for these.

- [Devices on the bus](#devices-on-the-bus): `startingLayout`, `STARTING_LAYOUT_NOTE`, `catalogueItemFor`, `itemForPath`, `linkTo`, `linkMatches`, `deviceFor`, `deviceFromProps`, `autoLinks`, `busReport`, `deviceTitle`, `deviceLinkSchema`, and the `DeviceSource`, `DeviceLink` and result types.
- [Live devices](#live-devices): `keyReadings`, `READINGS`, `MAX_READINGS`, `LIVE_LOOK`, `DROP_STATES`, `liveState`, `nodeCatalogueItem`, `dropConnectors`, `pulseReversed`, `createPulseLimiter`, `PULSE_GAP_MS`, `PULSE_MS`.

These can be imported either from the main entry (`@reticulyne/editor`) or from the standalone
subpath (`@reticulyne/editor/standalone`). The standalone subpath omits the component itself
and is safe to import in Node environments (server-side validation, scripts).

## Signal K source

`@reticulyne/editor/signalk` connects to a [Signal K](https://signalk.org) server and keeps the
devices on the boat's bus with their identity, latest values, when each was last heard and its
state. It draws nothing. It has no dependencies and does not need React, and it is a separate
entry (under 8 KB gzipped, checked in CI), so it adds nothing for those who do not import it.

```ts
import { createSignalKSource } from '@reticulyne/editor/signalk';
import type { SignalKDevice, SignalKSource } from '@reticulyne/editor/signalk';

const source = createSignalKSource({
  url: 'http://boat.local:3000',
  username: 'reticulyne',
  password: '...'
});
const unsubscribe = source.subscribe(() => {
  for (const device of source.devices()) console.log(device.id, device.state);
});
source.start();
```

What the stream looks like, and why the states are worked out as they are, is in
[Signal K simulator data](signal-k-simulator.md).

### Options

| Option | Default | |
|---|---|---|
| `url` | (required) | The server, such as `http://boat.local:3000`. `ws:` or `wss:` is used for the stream to match. |
| `username`, `password` | | Logged in with (`POST /signalk/v1/auth/login`) when the server has security on, and again whenever the token stops being accepted. |
| `token` | | A token the host already holds, such as a device token, used instead of logging in. |
| `quietAfterIntervals` | `10` | A device is quiet after this many of its own intervals without news... |
| `quietMinMs` | `10000` | ...and never sooner than this. |
| `sourcesEveryMs` | `10000` | How often the sources tree is read again. |
| `reconnectMinMs`, `reconnectMaxMs` | `1000`, `30000` | The wait before reconnecting, doubling from the first to the second. |
| `WebSocket`, `fetch` | the globals | For a runtime without them, or for tests. |

### `SignalKSource`

| Member | |
|---|---|
| `start()` | Reads the sources tree, opens the stream and keeps it open, reconnecting after a drop, until `stop()`. |
| `stop()` | Closes the connection. What the source knows is kept, and `start()` carries on from it. |
| `connection` | `'idle'`, `'connecting'`, `'connected'`, `'reconnecting'`, `'unauthorized'` or `'stopped'`. |
| `error` | Why it is `unauthorized`, or why the last connection failed. |
| `devices()` | Every device seen, in the order first seen. Each is a copy. |
| `device(id)` | One device by its `id`. |
| `subscribe(listener)` | Calls `listener` (no arguments) after any change to the devices or the connection, at most once per tick of the event loop. Returns the function that unsubscribes it. |

`unauthorized` is final: the server has security on and no credentials were given, or it refused
them. The source stops trying until `start()` is called again. Any other failure (the server down,
the network gone) is `reconnecting`, retried with the wait above.

On connecting it reads `/signalk/v1/api/sources` and `/signalk/v1/api/vessels/self/notifications`,
then opens `/signalk/v1/stream` without cached values and subscribes to every path of the self
vessel. The vessel's position (`navigation.position`) counts as the device that sent it being
heard, and is never kept.

### `SignalKDevice`

| Field | |
|---|---|
| `id` | Stable for as long as the source runs: the first source reference the device was seen by, such as `can0.43` or `simulator.sounder`. |
| `label`, `type` | The source's label and type as the server gives them (`can0`, `NMEA2000`; `simulator`, `plugin`). |
| `name` | The device's NMEA 2000 NAME (its `canName`, 16 hex digits), when the server gives it. |
| `address` | Its current address on the bus (0 to 253). |
| `manufacturer`, `product`, `productCode`, `serialNumber`, `softwareVersion` | From its product information (PGN 126996) and address claim, when given. |
| `deviceInstance`, `deviceFunction`, `deviceClass` | From its address claim, when given. |
| `sourceRefs` | Every source reference it has been seen by, such as `can0.43` and later `can0.51`. |
| `values` | Its latest value on each path: `{ value, timestamp, receivedAt }`. `timestamp` is the server's; `receivedAt` is when it arrived, on the stream's clock. |
| `notifications` | Notifications on the paths it sends (or that it raised): `{ state, message, method, timestamp }`, keyed by the path under `notifications.`. |
| `lastHeard` | When it last sent a value with a current timestamp, on the stream's clock (milliseconds). |
| `intervalMs` | The usual gap between its updates, learnt from their timestamps. |
| `quietAfterMs` | How long without news makes it quiet: `quietAfterIntervals` times `intervalMs`, and at least `quietMinMs`. |
| `state` | See below. |
| `faults` | What makes it faulting: `{ kind: 'notification', path, state, message }` or `{ kind: 'stale', path, timestamp }`. |

A device's identity is its NAME where the server gives one, and its source label otherwise. A
device that moves to a new address keeps its `id`, NAME and product details, and gains the new
reference in `sourceRefs`. If another device takes the old address, that one is a new device.
The server's own sources (`defaults`, `courseApi`, `signalk-server` and the like) are not devices.

### States

| State | |
|---|---|
| `live` | Heard within `quietAfterMs`, with no fault. |
| `quiet` | Not heard for `quietAfterMs`. A device in the sources tree that has not been heard since the source connected starts quiet. |
| `back` | Heard again after being quiet, for `quietAfterMs` after it came back; then `live`. |
| `faulting` | Heard, and either a notification on one of its paths is in any state but `normal` or `nominal`, or one of its values keeps arriving with the same old timestamp (a stale sensor). It outranks `back`; a device that is not heard at all is `quiet` instead. |

Time is the stream's own clock: the server's timestamps, carried forward by the local clock between
messages, so a server whose clock differs from the viewer's does not make every device quiet. The
clock stops while the connection is down, and on reconnecting each device that was not quiet is
given a fresh `quietAfterMs`, so a dropped connection does not make devices quiet, or `back` once
it returns.

## Devices on the bus

Given a [Signal K source](#signal-k-source) as its `deviceSource`, the editor ties the diagram to
the devices on the boat's bus. The source stays the host's: the editor reads it and never starts
or stops it.

```tsx
import Reticulyne from '@reticulyne/editor';
import { createSignalKSource } from '@reticulyne/editor/signalk';

const source = createSignalKSource({ url: 'http://boat.local:3000' });
source.start();

<Reticulyne initialData={scene} deviceSource={source} />;
```

Anything with the source's `devices()` and `subscribe(listener)` will do (the `DeviceSource`
type), so a host can feed the editor from somewhere other than Signal K.

### Linking a node to a device

A node's link is saved with the diagram, in the object's [`device`](scene-format.md#objects)
field: `{ name }`, the device's NMEA 2000 NAME, where the server gives one, so the link holds
when the device moves to another address; else `{ source }`, its Signal K source reference
(`can0.43`, `simulator.sounder`).

- **From the inspector.** A selected node's **Device on the bus** section shows the device it is
  linked to (its product or source, its state, its address and when it was last heard, and any
  fault), with **Unlink**; an unlinked node has **Link to a device**, listing every device the
  source has found, with the node any of them is already linked to.
- **Automatically.** A node with no link whose props carry a device's identity is linked to that
  device as soon as the device is found: a NAME in `n2kName`, `canName` or `nmea2000Name`, a serial
  number in `serialNumber` or `serial`, or a source reference in `signalkSource`. The identity
  must match exactly one device that no other node links to. A node the user unlinks is not
  linked again this session.
- A copied node is not linked (it is a second thing); a cut and pasted one keeps its link.

### The Devices on the bus button

With a `deviceSource`, a **Devices on the bus** button joins the zoom row. Its badge counts what
needs a look, and it opens a dialog listing:

- **Not linked to a node**: each device no node links to, with its state, when it was last
  heard, and the catalogue item it would be drawn as.
- **Linked but not heard**: each linked node whose device is not on the bus, or has gone
  `quiet`, with **Select**.

### A starting layout

For a boat with no diagram yet, the dialog offers **Draw a starting layout** while the diagram is
empty. It replaces the diagram (as **New from template** does) with one NMEA 2000 backbone: a
terminator, a tee for each device with the device on its drop, a power injector on a tee in the
middle, and a terminator. Each device is drawn as its catalogue item, linked, with what the
server said about it (`signalkSource`, `n2kName`, `address`, `manufacturer`, `product`,
`serialNumber`) in its props. The data says nothing about how the bus is really cabled, so the
diagram says it is a starting layout, in its description and in a note on the drawing.

A device's catalogue item comes from the paths it sends, by the mapping in
[Signal K simulator data](signal-k-simulator.md#matching-them-to-the-catalogue). A device no item
matches is drawn as the closest general one, described as such, and listed in the dialog with why:

| When | Drawn as |
|---|---|
| Its paths point to more than one kind of device (one source sending for several, as the simulator's `simulator` source does) | an `n2k-gateway` for an NMEA 2000 source, a `signalk-server` for a source inside the server (a plugin) |
| Its one kind of device has no NMEA 2000 port in the catalogue (a thruster, an inverter charger) | an `n2k-gateway`, the gateway it reaches the bus through |
| It sends only inside temperature or humidity, which has no catalogue item | a `weather-station` |
| It sends nothing that matches, or nothing yet | as for several kinds |

No new drawings are added for them.

`startingLayout(devices)` does the same from code, returning `{ scene, devices, unmatched }`.
The rest is exported too, from the main entry and from `/standalone`: `catalogueItemFor(device)`
and `itemForPath(path)` (the mapping), and `linkTo`, `linkMatches`, `deviceFor`,
`deviceFromProps`, `autoLinks`, `busReport` and `deviceTitle` (linking).

### Live devices

While the source runs, each linked node shows its device live, in the isometric view and the
flat one. It is drawn with the editor's [live dashboard](embedding.md#live-dashboards) parts, not
a new kind of drawing: the node and connector indicator slots (beside any indicator the host
passes) and the connector pulse overlay. So none of it is saved with the diagram, put on the
undo stack or drawn into an export, and the diagram stays editable under it (it takes no
pointer).

- **The device's state** under the node, as a word and a shape as well as a colour, so it reads
  without colour: `● Live`, `▲ Faulting`, `○ Quiet` (dashed), `↻ Back`, and `? Not heard`
  (dashed) for a link no device on the bus answers. Hovering it says when the device was last
  heard.
- **On the node's drop to the backbone**, the same mark while the device is quiet or back, and
  nothing otherwise. A node's drop is the connector from it, or, where the diagram says what its
  connectors carry, its NMEA 2000 one. A device that comes back reads as back for one of its
  quiet thresholds (at least ten seconds), then live.
- **A pulse along the drop**, away from the node, when the device is heard: at most one every two
  seconds per drop, so a device sending ten times a second reads as activity, and one sending
  every five seconds pulses each time. None while it is quiet.
- **A few values** under the state, at most three, picked by the node's catalogue item: depth
  for a depth transducer, wind speed and angle for a wind instrument, engine speed, coolant and
  oil for an engine gateway, battery voltage, current and charge, speed and course over ground,
  heading, tank level and so on (`READINGS` has them all). A node drawn as a general item for a
  source that sends for several kinds of device shows one value of each kind in turn. **Never
  the position.**

A frozen instrument (values that stop changing while their timestamps move on) reads as live:
the stream gives nothing to tell it from a calm day (see
[Signal K simulator data](signal-k-simulator.md#gone-quiet-or-faulting)), and its values simply
stop moving.

The parts are exported for a host that draws devices its own way: `keyReadings(item, device)`,
`READINGS`, `LIVE_LOOK`, `liveState`, `nodeCatalogueItem`, `dropConnectors`, `pulseReversed`
and `createPulseLimiter`.
