import type { Mode } from "@atlas/data";
import type { ReactNode } from "react";

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);

export const PlayIcon = () => <Icon><path d="M8 5.5v13l10.5-6.5z" fill="currentColor" /></Icon>;
export const PauseIcon = () => <Icon><path d="M8.5 6v12M15.5 6v12" strokeWidth="4" /></Icon>;
export const CloseIcon = () => <Icon><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const PlusIcon = () => <Icon><path d="M12 5v14M5 12h14" /></Icon>;
export const MoreIcon = () => <Icon><path d="M5 12h.01M12 12h.01M19 12h.01" strokeWidth="4" /></Icon>;
export const PinIcon = () => <Icon><path d="M12 21s7-6.2 7-11.5a7 7 0 10-14 0C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2" /></Icon>;

const MODE_PATHS: Partial<Record<Mode, ReactNode>> = {
  car: <><path d="M3 16v-3.5l2.5-1L8 7h7l3 4.5 3 1V16z" /><circle cx="7.5" cy="16.5" r="1.8" fill="currentColor" /><circle cx="16.5" cy="16.5" r="1.8" fill="currentColor" /></>,
  train: <><rect x="6" y="3.5" width="12" height="13" rx="3" /><path d="M6 10.5h12M8.5 20l1.5-3.5M15.5 20L14 16.5M9.5 13.5h.01M14.5 13.5h.01" /></>,
  plane: <path d="M12 3c1 0 1.5 1.200 1.5 3v3.5l7 4.200v2l-7-2v3.8l2.300 1.8v1.5L12 20l-3.8.8v-1.5l2.300-1.8v-3.8l-7 2v-2l7-4.200V6c0-1.8.5-3 1.5-3z" />,
  bus: <><rect x="3.5" y="6" width="17" height="10.5" rx="2" /><path d="M3.5 11.5h17M9 6v5.5M15 6v5.5" /><circle cx="8" cy="17.5" r="1.5" fill="currentColor" /><circle cx="16" cy="17.5" r="1.5" fill="currentColor" /></>,
  motorcycle: <><circle cx="5.5" cy="16.5" r="3" /><circle cx="18.5" cy="16.5" r="3" /><path d="M5.5 16.5L9 11h6l3.5 5.5M13.5 7H16l2.5 9.5" /></>,
  bicycle: <><circle cx="5.5" cy="16" r="3.5" /><circle cx="18.5" cy="16" r="3.5" /><path d="M5.5 16L9 9.5h6L12 16H5.5M9 9.5L8 7M18.5 16L15 7h2.5" /></>,
  ferry: <path d="M3 13h18l-2.5 5h-13zM6.5 13V8.5h9L17.5 13M9.5 8.5V5h3v3.5M3 21c1.5 0 1.5-.8 3-.8s1.5.8 3 .8 1.5-.8 3-.8 1.5.8 3 .8 1.5-.8 3-.8 1.5.8 3 .8" />,
  walk: <><circle cx="13" cy="4.5" r="1.5" fill="currentColor" /><path d="M12.5 8.5l-1 6 3 3 .5 3.5M11.5 14.5L8.5 21M8 12.5l1-3 3.5-1 2 3 2.5 1" /></>,
};
export const ModeIcon = ({ mode }: { mode: Mode }) => <Icon>{MODE_PATHS[mode] ?? <path d="M4 12h16M14 6l6 6-6 6" />}</Icon>;
