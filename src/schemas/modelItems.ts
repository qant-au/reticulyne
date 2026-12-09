import { z } from 'zod';
import { sceneObjectSchema } from 'src/core/scene/schema';
import { id, constrainedStrings, SCHEMA_LIMITS } from './common';

// An object's element, props, ports and links ride on its model
// item, so an item placed from the catalogue keeps what makes it that
// device (its ports, its catalogue link, its drawing) through a save.
// They take the scene format's own shapes. props and ports are
// edited as tables in the inspector (PropsPortsSection); element and links
// are not edited.
export const modelItemSchema = z
  .object({
    id,
    name: constrainedStrings.name,
    description: constrainedStrings.description.optional(),
    icon: id.optional(),
    // Images laid over this one item's icon (docs/scene-format.md).
    iconOverride: sceneObjectSchema.shape.iconOverride,
    element: sceneObjectSchema.shape.element,
    props: sceneObjectSchema.shape.props,
    ports: sceneObjectSchema.shape.ports,
    links: sceneObjectSchema.shape.links,
    // The device on the bus this node is (docs/scene-format.md).
    device: sceneObjectSchema.shape.device
  })
  .strict();

export const modelItemsSchema = z
  .array(modelItemSchema)
  .max(SCHEMA_LIMITS.ITEMS);
