import { mountPanel } from "../shared/panel.mjs";

export function mount(root, api) {
  return mountPanel(root, api, { compact: false });
}
