/** Ícones de linha da tela inicial: iguais em todo aparelho (os emojis mudam de desenho e somem no fundo escuro do Windows). */
const PATHS = {
  camera: 'M4 8h3l2-3h6l2 3h3v11H4z M12 10a3.5 3.5 0 1 0 0 7a3.5 3.5 0 1 0 0-7',
  cards: 'M9 7.5h10v13H9z M6 17 3.5 5.5 12.5 3.5l.7 3',
  plus: 'M12 5v14 M5 12h14',
  bolt: 'M13 3 5 13.5h6L10 21l8.5-11H12.5z',
  eye: 'M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z M12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5',
  friends: 'M9 5a3.2 3.2 0 1 0 0 6.4A3.2 3.2 0 1 0 9 5 M3 19.5c0-3.3 2.7-5.3 6-5.3s6 2 6 5.3 M16 5.4a3 3 0 0 1 0 5.7 M18 14.6c1.9.8 3 2.5 3 4.9',
  block: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M5.7 5.7l12.6 12.6',
  bell: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z M10 20.5h4',
  bellOff: 'M6 16.5V11c0-1 .2-1.9.7-2.7 M9 5.800A6 6 0 0 1 18 11v4 M4.5 18H17 M10 20.500h4 M4 4l16 16',
  help: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18 M9.5 9.500a2.5 2.5 0 1 1 3.5 2.300c-.7.3-1 .8-1 1.7 M12 16.600v.1',
  book: 'M12 6.500C10 5 7 4.5 3.5 4.500v14C7 18.5 10 19 12 20.500c2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.500z M12 6.500v14',
  chat: 'M4 5h16v11h-8.5L7 20v-4H4z M8 9h8 M8 12h5',
  install: 'M12 4v11 M7.5 11 12 15.5 16.5 11 M5 20h14',
  learn: 'M2.5 9.5 12 5l9.5 4.500L12 14z M6.5 11.500V16c3 2.5 8 2.5 11 0v-4.5 M21.5 9.500V15',
  robot: 'M5 9h14v10H5z M12 9V5 M12 3.500v.1 M9 13v1.5 M15 13v1.5 M2.5 12.500v3 M21.5 12.500v3',
  swap: 'M4 8.500h15 M15.5 5 19 8.5 15.5 12 M20 15.500H5 M8.5 12 5 15.5 8.5 19',
  calendar: 'M4 6h16v14H4z M4 10.5h16 M8 3.500V7.500 M16 3.500V7.500',
  trophy: 'M7.5 4h9v6a4.5 4.5 0 0 1-9 0z M7.5 6H4c0 3 1.5 4.5 3.8 4.8 M16.5 6H20c0 3-1.5 4.5-3.8 4.8 M12 14.500V19 M8 20h8',
  medal: 'M12 10a5 5 0 1 0 0 10a5 5 0 1 0 0-10 M9 10.5 6 4 M15 10.5 18 4 M12 13.500v3',
  history: 'M4 5v4.500h4.5 M4.5 9.500A8.2 8.2 0 1 1 4 13 M12 8v4.500l3 2',
  target: 'M12 3.500a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17 M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8 M12 12v.1',
  puzzle: 'M4 8h4.500a2.300 2.300 0 1 1 4.500 0H17v4.500a2.300 2.300 0 1 1 0 4.500V20H4z',
  library: 'M4 4.500h4v15H4z M8 4.500h4v15H8z M13.5 6l3.8-1 3.7 14-3.8 1z',
} as const
export type IconName = keyof typeof PATHS

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
