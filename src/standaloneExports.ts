// This file will be exported as it's own bundle (separate to the main bundle).  This is because the main
// bundle requires `window` to be present and so can't be imported into a Node environment.
export const version = PACKAGE_VERSION;
export * as reducers from 'src/stores/reducers';
export { INITIAL_DATA, INITIAL_SCENE_STATE } from 'src/config';
export * from 'src/schemas';
export type {
  ReticulyneProps,
  InitialData,
  IconUploadHandler,
  ValidationErrorHandler
} from 'src/types';
export type * from 'src/types/model';
export type * from 'src/types/imperative';
export {
  readIconAsDataUrl,
  CUSTOM_ICON_COLLECTION,
  MAX_ICON_UPLOAD_BYTES
} from 'src/utils/iconUpload';
export { TEMPLATES, templateToInitialData } from 'src/templates';
export type { DiagramTemplate } from 'src/templates';

// FEA-05: the const option-maps behind the string-union props, as
// runtime values, so a host can write `EditorModeEnum.EDITABLE` rather
// than a bare string. Pure `as const` objects with type-only imports, so
// this subpath stays safe to load without `window`.
export {
  EditorModeEnum,
  MainMenuOptionsEnum,
  ProjectionOrientationEnum
} from 'src/types/common';
export type { MainMenuOptions } from 'src/types/common';
export {
  AnchorPositionOptions,
  DialogTypeEnum,
  LayerOrderingActionOptions
} from 'src/types/ui';
export type { AnchorPosition, LayerOrderingAction } from 'src/types/ui';
export { tileOriginOptions, ItemReferenceTypeOptions } from 'src/types/scene';
export type { TileOrigin, ItemReferenceType } from 'src/types/scene';

// The scene format, Reticulyne's file format (docs/scene-format.md): its
// type, and validation, parsing and writing for hosts that store or check
// diagrams themselves. legacyModelToScene converts a model saved by an older
// Reticulyne. Framework-free, so safe to load without `window`.
export {
  SCENE_FORMAT,
  SCENE_SCHEMA_URL,
  SCENE_VERSION,
  validateScene,
  parseScene,
  redactScene,
  serializeScene
} from 'src/core';
export type { Scene, SceneResult } from 'src/core';

// The catalogue (docs/catalogue.md): media, protocols and items with
// ports, validation, the scene object a placed item becomes, and the
// built-in icon pack: the isometric and flat drawings items draw with.
// Plain data and functions, so safe to load without `window`.
export {
  CATALOGUE,
  FAMILIES,
  FAMILY_NAMES,
  SCHEMATIC_ICON_COLLECTION,
  catalogueItemDrawing,
  catalogueItemIcon,
  catalogueItemSymbol,
  expandPorts,
  itemToSceneObject,
  pickPorts,
  portCapacity,
  portRole,
  schematicIcons,
  topologyWarnings,
  validateCatalogue
} from 'src/catalogue';
export {
  BUILTIN_ICON_COLLECTION,
  BUILTIN_PACK,
  builtinIcons
} from 'src/icons/builtin';
export {
  fillFlatUrls,
  flattenPacks,
  ICON_PACK_SCHEMA_URL,
  iconPackSchema,
  packCatalogueItems,
  packIcons,
  packIconSchema,
  packMedia,
  validateIconPack,
  type PackIcon,
  type IconPack,
  type IconPackResult
} from 'src/icons/pack';
export type {
  Capability,
  Catalogue,
  CatalogueIssue,
  CatalogueItem,
  CatalogueLink,
  CatalogueResult,
  ExpandedPort,
  Family,
  Medium,
  PortRole,
  PortTemplate,
  Protocol,
  Topology,
  TopologyConnection,
  TopologyItem,
  TopologyWarning
} from 'src/catalogue';
export { legacyModelToScene, type LegacyModelOptions } from 'src/scene/legacy';

// Mermaid flowcharts in and out (docs/mermaid.md): export a diagram view as
// flowchart text, import flowchart text as a scene, and the parser with its
// located, coded issues. Framework-free, so safe to load without `window`.
export {
  MERMAID_ERRORS,
  MERMAID_SHAPES,
  MERMAID_SHAPE_PROP,
  MERMAID_WARNINGS,
  flowchartToScene,
  formatIssue,
  isMermaidError,
  mermaidToScene,
  parseMermaid,
  sceneToMermaid
} from 'src/mermaid';
export type {
  Flowchart,
  MermaidExport,
  MermaidExportOptions,
  MermaidImport,
  MermaidImportOptions,
  MermaidIssue,
  MermaidIssueCode,
  MermaidShape
} from 'src/mermaid';

// Devices on a boat's bus (docs/api.md, Devices on the bus): linking nodes to
// the devices a Signal K source finds, the catalogue item each device is, and
// a starting layout of the bus for a boat with no diagram yet. The source
// itself is @reticulyne/editor/signalk.
export {
  STARTING_LAYOUT_NOTE,
  startingLayout,
  type StartingDevice,
  type StartingLayout,
  type UnmatchedDevice
} from 'src/devices/starting';
export {
  catalogueItemFor,
  itemForPath,
  type CatalogueMatch
} from 'src/devices/catalogue';
export {
  autoLinks,
  busReport,
  deviceFor,
  deviceFromProps,
  deviceTitle,
  linkMatches,
  linkTo,
  type BusReport,
  type LinkedNode
} from 'src/devices/link';
export type { DeviceSource } from 'src/devices/types';
export { deviceLinkSchema, type DeviceLink } from 'src/core';
// Linked devices live on the diagram (docs/api.md, Live devices): the values
// shown with each node by catalogue item, how each state reads, which
// connectors are a node's drop, and the pulse limit.
export {
  MAX_READINGS,
  READINGS,
  keyReadings,
  type Reading
} from 'src/devices/readings';
export {
  DROP_STATES,
  LIVE_LOOK,
  PULSE_GAP_MS,
  PULSE_MS,
  createPulseLimiter,
  dropConnectors,
  liveState,
  nodeCatalogueItem,
  pulseReversed,
  type LiveLook,
  type LiveState
} from 'src/devices/live';
