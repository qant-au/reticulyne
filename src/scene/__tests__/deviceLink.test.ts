// A node's link to a device on the bus survives a save and a reload: from the
// scene into the editor's model, edited there, saved, written to a file,
// read back and opened again.

import { parseScene, serializeScene, type Scene } from 'src/core';
import { readScene, sceneFromModel, sceneToModel } from 'src/scene';
import type { Model } from 'src/types';

const opened: Scene = {
  format: 'reticulyne-scene',
  version: 2,
  id: 'boat',
  objects: [
    { id: 'gps', name: 'GPS', device: { name: 'c0788c00e7e04312' } },
    { id: 'depth', name: 'Depth', device: { source: 'simulator.sounder' } },
    { id: 'wind', name: 'Wind' }
  ],
  views: [
    {
      id: 'v',
      kind: 'iso',
      name: 'Bus',
      placements: [
        { object: 'gps', tile: { x: 0, y: 0 } },
        { object: 'depth', tile: { x: 2, y: 0 } },
        { object: 'wind', tile: { x: 4, y: 0 } }
      ]
    }
  ]
};

const reopen = (scene: Scene) => {
  const parsed = parseScene(serializeScene(scene));
  if (!parsed.ok) throw new Error(parsed.errors.join('\n'));
  const read = readScene(parsed.scene);
  if (!read.ok) throw new Error('refused on open');
  return sceneToModel(read.scene);
};

const devices = (model: Model) => {
  return Object.fromEntries(
    model.items.map((i) => {
      return [i.id, i.device];
    })
  );
};

test('a link survives a save and a reload', () => {
  const { model, context } = reopen(opened);
  expect(devices(model)).toEqual({
    gps: { name: 'c0788c00e7e04312' },
    depth: { source: 'simulator.sounder' },
    wind: undefined
  });

  // link the wind node, unlink the depth node
  const edited: Model = {
    ...model,
    items: model.items.map((i) => {
      if (i.id === 'wind') return { ...i, device: { source: 'can0.12' } };
      if (i.id === 'depth') return { ...i, device: undefined };
      return i;
    })
  };
  const saved = sceneFromModel(edited, context);
  const file = serializeScene(saved);
  const parsed = parseScene(file);
  expect(parsed.ok).toBe(true);
  expect(
    saved.objects.map((o) => {
      return [o.id, o.device];
    })
  ).toEqual([
    ['gps', { name: 'c0788c00e7e04312' }],
    ['depth', undefined],
    ['wind', { source: 'can0.12' }]
  ]);
  expect(file).not.toContain('simulator.sounder');

  const again = reopen(saved);
  expect(devices(again.model)).toEqual({
    gps: { name: 'c0788c00e7e04312' },
    depth: undefined,
    wind: { source: 'can0.12' }
  });
});
