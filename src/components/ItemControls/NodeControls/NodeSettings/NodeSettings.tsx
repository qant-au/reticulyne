import { Slider, Box, TextField } from '@mui/material';
import { ModelItem, ViewItem } from 'src/types';
import { NAME_MAX } from 'src/schemas/common';
import { MarkdownEditor } from 'src/components/MarkdownEditor/MarkdownEditorLazy';
import { useModelItem } from 'src/hooks/useModelItem';
import { DeleteButton } from '../../components/DeleteButton';
import { LayerSection } from '../../components/LayerSection';
import { FloorLinksSection } from '../../components/FloorLinksSection';
import { FloorPlanSection } from '../../components/FloorPlanSection';
import { PropsPortsSection } from '../../components/PropsPortsSection';
import { IconOverrideSection } from '../../components/IconOverrideSection';
import { DeviceSection } from '../../components/DeviceSection';
import { PanelSection } from 'src/kit';

export type NodeUpdates = {
  model: Partial<ModelItem>;
  view: Partial<ViewItem>;
};

interface Props {
  node: ViewItem;
  onModelItemUpdated: (updates: Partial<ModelItem>) => void;
  onViewItemUpdated: (updates: Partial<ViewItem>) => void;
  onDeleted: () => void;
}

export const NodeSettings = ({
  node,
  onModelItemUpdated,
  onViewItemUpdated,
  onDeleted
}: Props) => {
  const modelItem = useModelItem(node.id);
  if (!modelItem) return null;

  return (
    <>
      <PanelSection title="Name">
        <TextField
          value={modelItem.name}
          slotProps={{ htmlInput: { maxLength: NAME_MAX } }}
          onChange={(e) => {
            const text = e.target.value as string;
            if (modelItem.name !== text) onModelItemUpdated({ name: text });
          }}
        />
      </PanelSection>
      <PanelSection title="Description">
        <MarkdownEditor
          value={modelItem.description}
          onChange={(text) => {
            if (modelItem.description !== text)
              onModelItemUpdated({ description: text });
          }}
        />
      </PanelSection>
      {modelItem.name && (
        <PanelSection title="Label distance">
          <Slider
            marks
            step={20}
            min={60}
            max={280}
            value={node.labelHeight}
            onChange={(_e, newHeight) => {
              const labelHeight = newHeight as number;
              onViewItemUpdated({ labelHeight });
            }}
          />
        </PanelSection>
      )}
      <IconOverrideSection
        item={modelItem}
        onChange={(iconOverride) => {
          onModelItemUpdated({ iconOverride });
        }}
      />
      <DeviceSection
        item={modelItem}
        onChange={(device) => {
          onModelItemUpdated({ device });
        }}
      />
      <PropsPortsSection itemId={node.id} />
      <LayerSection targets={[{ type: 'ITEM', id: node.id }]} />
      <FloorLinksSection itemId={node.id} />
      <FloorPlanSection itemId={node.id} />
      <PanelSection>
        <Box>
          <DeleteButton onClick={onDeleted} />
        </Box>
      </PanelSection>
    </>
  );
};
