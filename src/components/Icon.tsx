/** Inline stroke icons. Inline keeps them in the offline app shell with no extra requests. */
const PATHS = {
  search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4.35-4.35',
  plus: 'M12 5v14M5 12h14',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
  back: 'M15 18l-6-6 6-6',
  play: 'M7 4.5v15l12-7.5z',
  edit: 'M4 20h4L19 9l-4-4L4 16v4Z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  barcode: 'M4 6v12M7.5 6v12M11 6v12M14 6v12M17 6v12M20 6v12',
  heart:
    'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20Z',
  bag: 'M5 8h14l-1 12H6L5 8ZM9 8V7a3 3 0 0 1 6 0v1',
  link: 'M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17',
  stack: 'M4 8l8-4 8 4-8 4-8-4ZM4 12l8 4 8-4M4 16l8 4 8-4',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4v-9Z',
  shelf: 'M4 4v16M20 4v16M4 20h16M8 6v14M12 6v14M15 7l2 13',
  disc: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18ZM12 10a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  filter: 'M4 6h16M7 12h10M10 18h4',
  settings:
    'M4 7h9M17 7h3M4 17h3M11 17h9M15 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM9 15a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z',
  close: 'M6 6l12 12M18 6 6 18',
  share: 'M12 15V3M8 6.5 12 3l4 3.5M8 10H6v11h12V10h-2',
  addsquare: 'M5 4h14v16H5zM12 8.5v7M8.5 12h7',
} as const

export type IconName = keyof typeof PATHS

export default function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={name === 'play' ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={name === 'play' ? 0 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}

/** The Spindex mark: a record seen from above. */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <circle cx="16" cy="16" r="15" fill="currentColor" />
      <circle cx="16" cy="16" r="11" fill="none" stroke="var(--bg)" strokeOpacity=".25" />
      <circle cx="16" cy="16" r="8" fill="none" stroke="var(--bg)" strokeOpacity=".25" />
      <circle cx="16" cy="16" r="5" fill="var(--accent)" />
      <circle cx="16" cy="16" r="1.4" fill="var(--bg)" />
    </svg>
  )
}
