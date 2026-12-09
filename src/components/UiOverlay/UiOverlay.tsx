// Top-level overlay container.
//
// Reads every piece of editor state that any overlay block needs,
// derives the `availableTools` allowlist from the current editor
// mode, and threads concrete props down to four focused children:
//
//   * ToolbarSlots — the four corner-positioned controls (MainMenu,
//     ToolMenu, ZoomControls, ItemControlsManager).
//   * TitleBar — the bottom-center title + current-view-name strip.
//   * DebugPanel — the optional bottom-left debug overlay.
//   * DialogLayer — the place-icon ghost, the export-image dialog,
//     and the context-menu anchor + manager.
//
// Split out under QUA4-10. EDITOR_MODE_MAPPING + getEditorModeMapping
// have moved to src/utils/editorModeMapping.ts.

import { DeviceAutoLink } from 'src/components/BusDevices/DeviceAutoLink';
import { DevicePulses } from 'src/components/DeviceLive/DevicePulses';
import { OpenNotice } from 'src/components/OpenNotice/OpenNotice';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Box, useTheme } from '@mui/material';
import { getEditorModeMapping } from 'src/utils';
import { useUiStateStore } from 'src/stores/uiStateStore';
import { useModelStore } from 'src/stores/modelStore';
import { useResizeObserver } from 'src/hooks/useResizeObserver';
import { ToolbarSlots } from './ToolbarSlots';
import { TitleBar, titleBarRaised } from './TitleBar';
import { DebugPanel } from './DebugPanel';
import { HoverTooltip } from './HoverTooltip';
import { SearchBar } from 'src/components/SearchBar/SearchBar';
import { MiniMap } from 'src/components/MiniMap/MiniMap';
import { IconPalette } from 'src/components/IconPalette/IconPalette';
import { DialogLayer } from './DialogLayer';

export const UiOverlay = () => {
  const theme = useTheme();
  const { appPadding } = theme.customVars;
  const spacing = useCallback(
    (multiplier: number) => {
      return parseInt(theme.spacing(multiplier), 10);
    },
    [theme]
  );

  const uiStateActions = useUiStateStore((state) => {
    return state.actions;
  });
  const enableDebugTools = useUiStateStore((state) => {
    return state.enableDebugTools;
  });
  const mode = useUiStateStore((state) => {
    return state.mode;
  });
  const mouse = useUiStateStore((state) => {
    return state.mouse;
  });
  const dialog = useUiStateStore((state) => {
    return state.dialog;
  });
  const itemControls = useUiStateStore((state) => {
    return state.itemControls;
  });
  const editorMode = useUiStateStore((state) => {
    return state.editorMode;
  });
  const showTitleBar = useUiStateStore((state) => {
    return state.showTitleBar;
  });
  const rendererEl = useUiStateStore((state) => {
    return state.rendererEl;
  });

  const title = useModelStore((state) => {
    return state.title;
  });
  const { size: rendererSize } = useResizeObserver(rendererEl);
  // The zoom row grows with what the editor offers (the 2D toggle, Layers,
  // ?), so the title bar measures it rather than reserving a fixed width.
  const [bottomRow, setBottomRow] = useState<HTMLDivElement | null>(null);
  const { size: bottomRowSize } = useResizeObserver(bottomRow);

  const availableTools = useMemo(() => {
    return getEditorModeMapping(editorMode);
  }, [editorMode]);

  // The tour panel, outside this overlay, keeps above a raised title bar.
  const raised =
    (showTitleBar ?? availableTools.includes('VIEW_TITLE')) &&
    titleBarRaised(rendererSize.width, appPadding, bottomRowSize.width);
  useEffect(() => {
    uiStateActions.setTitleBarRaised(raised);
  }, [raised, uiStateActions]);

  const onCloseDialog = useCallback(() => {
    uiStateActions.setDialog(null);
  }, [uiStateActions]);

  return (
    <>
      <Box
        sx={{
          position: 'absolute',
          width: 0,
          height: 0,
          top: 0,
          left: 0
        }}
      >
        <ToolbarSlots
          availableTools={availableTools}
          appPadding={appPadding}
          spacing={spacing}
          rendererSize={rendererSize}
          itemControls={itemControls}
          bottomRowRef={setBottomRow}
          bottomRowWidth={bottomRowSize.width}
        />
        <TitleBar
          visible={showTitleBar ?? availableTools.includes('VIEW_TITLE')}
          appPadding={appPadding}
          rendererSize={rendererSize}
          title={title}
          bottomRowWidth={bottomRowSize.width}
        />
        <DebugPanel
          visible={enableDebugTools}
          appPadding={appPadding}
          spacing={spacing}
          rendererSize={rendererSize}
          bottomRowWidth={bottomRowSize.width}
        />
        <HoverTooltip />
      </Box>
      <Box
        sx={{
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          '& > *': { pointerEvents: 'auto' }
        }}
      >
        <SearchBar />
        <MiniMap />
        <IconPalette />
        <OpenNotice />
        <DeviceAutoLink />
        <DevicePulses />
      </Box>
      <DialogLayer
        mode={mode}
        mouseTile={mouse.position.tile}
        dialog={dialog}
        onCloseDialog={onCloseDialog}
      />
    </>
  );
};
