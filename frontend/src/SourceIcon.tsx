// Small icons for the source tabs. Decorative: each tab's text already names the source.

export type SourceIconName = 'youtube' | 'file' | 'mic'

export default function SourceIcon({ name }: { name: SourceIconName }) {
  const common = {
    width: 16,
    height: 16,
    viewBox: '0 0 24 24',
    'aria-hidden': true,
    focusable: false,
    className: 'source-icon',
  } as const
  if (name === 'youtube') {
    return (
      <svg {...common}>
        <rect x="1" y="4.5" width="22" height="15" rx="4.5" fill="#ff0000" />
        <path d="M10 8.75v6.5L15.5 12z" fill="#fff" />
      </svg>
    )
  }
  const stroke = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const
  if (name === 'file') {
    return (
      <svg {...common}>
        <path d="M14 2.5H6.5a2 2 0 0 0-2 2v15a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V8z" {...stroke} />
        <path d="M14 2.5V8h5.5" {...stroke} />
        <path d="M11 17.5V11l4-1v5.5" {...stroke} />
        <circle cx="9.6" cy="17.5" r="1.4" fill="currentColor" />
        <circle cx="13.6" cy="15.5" r="1.4" fill="currentColor" />
      </svg>
    )
  }
  return (
    <svg {...common}>
      <rect x="8.5" y="2.5" width="7" height="12" rx="3.5" {...stroke} />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3.5M8.5 21.5h7" {...stroke} />
    </svg>
  )
}
