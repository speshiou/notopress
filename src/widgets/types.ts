export type ColorMode = 'light' | 'dark';

export type WidgetMountContext = {
  root: HTMLElement;
  props: Record<string, unknown>;
  colorMode: ColorMode;
};

export type WidgetInstance = {
  updateTheme?: (colorMode: ColorMode) => void;
  destroy?: () => void;
};

export type WidgetModule = {
  mount: (context: WidgetMountContext) => WidgetInstance | void | Promise<WidgetInstance | void>;
};
