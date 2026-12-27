import type { ReactNode } from "react";

const icons = {
  play: (
    <path
      d="M7 4.8a1 1 0 0 1 1.5-.86l11.1 7.2a1 1 0 0 1 0 1.72l-11.1 7.2A1 1 0 0 1 7 19.2Z"
      fill="currentColor"
    />
  ),
  pause: <path d="M8 5V19M16 5V19" strokeWidth="4" />,
  audio: <path d="M3 14V12A9 9 0 0 1 21 12V14M3 14H7V21H5Q3 21 3 19ZM21 14H17V21H19Q21 21 21 19Z" />,
  book: <path d="M12 6Q7 3 2 5V20Q7 18 12 21Q17 18 22 20V5Q17 3 12 6V21" />,
  bible: <path d="M6 3H19V21H6A2 2 0 0 1 4 19V5A2 2 0 0 1 6 3M4 18H19M12 6V15M9 9H15" />,
  home: <path d="m3 10 9-7 9 7v11h-6v-7H9v7H3z" />,
  video: <path d="M21 19H3V5H21ZM10 9L15 12L10 15Z" />,
  mic: <path d="M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3M9 22h6" />,
  search: (
    <>
      <circle cx="10.5" cy="10.5" r="7.2" />
      <path d="m16 16 5 5" />
    </>
  ),
  mark: <path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-4-7 4z" />,
  marked: <path d="M5 4a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v17l-7-4-7 4z" fill="currentColor" />,
  menu: <path d="M3 5h18M3 12h18M3 19h18" />,
  list: <path d="M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13" />,
  right: <path d="m9 5 7 7-7 7" />,
  arrow: <path d="M4 12h16M14 6l6 6-6 6" />,
  back: <path d="M20 12H4m6 6-6-6 6-6" />,
  close: <path d="M6 6l12 12M6 18 18 6" />,
  up: <path d="m5 15 7-7 7 7" />,
  down: <path d="m5 9 7 7 7-7" />,
  check: <path d="M4 12l5 5L20 6" />,
  plus: <path d="M4 12h16M12 4v16" />,
  share: <path d="M12 3v12M7 8l5-5 5 5M5 11H3v10h18V11h-2" />,
  download: <path d="M12 3v12M7 10l5 5 5-5M4 15v6h16v-6" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 6v6l4 2" />
    </>
  ),
  filter: <path d="M3 7h5m4 0h9M8 5h4v4H8zM3 17h10m4 0h4m-8-2h4v4h-4z" />,
  library: <path d="M4 4h3v16H4zM10 4h3v16h-3zM16 5l3-1 3 15-3 1z" />,
  more: (
    <>
      <circle cx="4" cy="12" r="1" fill="currentColor" />
      <circle cx="12" cy="12" r="1" fill="currentColor" />
      <circle cx="20" cy="12" r="1" fill="currentColor" />
    </>
  ),
  next: <path d="M18 5v14M5 5l10 7-10 7z" fill="currentColor" />,
  prev: <path d="M6 5v14M19 5 9 12l10 7z" fill="currentColor" />,
  forward: <path d="m16 1 4 4-4 4M20 5h-8a8 8 0 1 0 8 9" />,
  reverse: <path d="m8 1-4 4 4 4M4 5h8a8 8 0 1 1-8 9" />,
  link: <path d="M7 17 18 6M8 6h10v10" />,
  copy: <path d="M8 8h12v13H8ZM15 8V3H3v13h5" />,
  pencil: <path d="m4 16 12-12 4 4L8 20l-5 1Z M13 7l4 4" />,
  layout: <path d="M2 5h20v14H2ZM12 5v14" />,
  qr: <path d="M3 3H10V10H3ZM14 3H21V10H14ZM3 14H10V21H3ZM14 14H17V17H14ZM21 14V18M14 21H17M21 21H20" />,
} satisfies Record<string, ReactNode>;
export type IconName = keyof typeof icons;
export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      stroke="currentColor"
      fill="none"
      strokeWidth="1.85"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {icons[name]}
    </svg>
  );
}
