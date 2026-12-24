import { raw } from 'hono/html';
import type { FC } from 'hono/jsx';
import type { CompiledSiteHook, HookSlotName } from '../domain/hooks';
import { resolveSlotHooks, type HookRenderContext } from '../lib/hooks';

export type SlotProps = {
  hooks: readonly CompiledSiteHook[];
  name: HookSlotName;
  context: HookRenderContext;
};

export const Slot: FC<SlotProps> = ({ hooks, name, context }) => {
  const matched = resolveSlotHooks({ hooks, slot: name, context });
  if (matched.length === 0) return null;
  return <>{matched.map((hook) => raw(hook.html))}</>;
};
