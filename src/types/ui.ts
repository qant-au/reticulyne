// QUA-03: the UI-state runtime shapes (`UiState`, `UiStateActions`,
// `UiStateStore`, `Mouse`, `Scroll`, the `Mode` variants, `ItemControls`,
// `ContextMenu`, `IconCollectionState`, `ClipboardEntry`, …) moved to
// `./internal` so the zustand-store types stay off the published public
// surface. What remains here are the const option-maps and their derived
// union types, which are safe (and intended) to expose — see FEA-05.

export const AnchorPositionOptions = {
  BOTTOM_LEFT: 'BOTTOM_LEFT',
  BOTTOM_RIGHT: 'BOTTOM_RIGHT',
  TOP_RIGHT: 'TOP_RIGHT',
  TOP_LEFT: 'TOP_LEFT'
} as const;

export type AnchorPosition = keyof typeof AnchorPositionOptions;

export const DialogTypeEnum = {
  EXPORT_IMAGE: 'EXPORT_IMAGE',
  EXPORT_SVG: 'EXPORT_SVG',
  // The Redacted opt-in for the two exports with no dialog.
  EXPORT_JSON: 'EXPORT_JSON',
  EXPORT_PDF: 'EXPORT_PDF',
  KEYBOARD_SHORTCUTS: 'KEYBOARD_SHORTCUTS',
  RENAME_DIAGRAM: 'RENAME_DIAGRAM',
  NEW_FROM_TEMPLATE: 'NEW_FROM_TEMPLATE',
  // Connect the selected node to another, chosen by name.
  CONNECT_TO: 'CONNECT_TO',
  // Mermaid flowchart text out (with a preview) and in (pasted or opened).
  EXPORT_MERMAID: 'EXPORT_MERMAID',
  IMPORT_MERMAID: 'IMPORT_MERMAID',
  // The icon packs loaded: install from a file, remove.
  ICON_PACKS: 'ICON_PACKS',
  // The devices on the bus: those nobody has linked, the linked nodes not
  // heard from, and a starting layout for an empty diagram.
  BUS_DEVICES: 'BUS_DEVICES'
} as const;

export const LayerOrderingActionOptions = {
  BRING_TO_FRONT: 'BRING_TO_FRONT',
  SEND_TO_BACK: 'SEND_TO_BACK',
  BRING_FORWARD: 'BRING_FORWARD',
  SEND_BACKWARD: 'SEND_BACKWARD'
} as const;

export type LayerOrderingAction = keyof typeof LayerOrderingActionOptions;
