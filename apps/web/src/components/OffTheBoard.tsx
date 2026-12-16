const SQUARE = 88
const COLUMNS = 6
const ROWS = 3
const WIDTH = COLUMNS * SQUARE
const HEIGHT = ROWS * SQUARE

const squares = Array.from({ length: COLUMNS * ROWS }, (_, index) => {
  const column = index % COLUMNS
  const row = Math.floor(index / COLUMNS)
  return { column, row, dark: (column + row) % 2 === 1 }
})

export default function OffTheBoard() {
  return (
    <div className="off-the-board">
      <svg viewBox={`-2 -2 ${WIDTH + SQUARE + 4} ${HEIGHT + 4}`} aria-hidden="true">
        <defs>
          <linearGradient id="fade-left">
            <stop offset="0" stop-color="#000" />
            <stop offset="0.62" stop-color="#fff" />
          </linearGradient>
          <linearGradient id="fade-down" x2="0" y2="1">
            <stop offset="0.45" stop-color="#fff" />
            <stop offset="1" stop-color="#000" />
          </linearGradient>
          <mask id="mask-left">
            <rect width={WIDTH} height={HEIGHT} fill="url(#fade-left)" />
          </mask>
          <mask id="mask-down">
            <rect width={WIDTH} height={HEIGHT} fill="url(#fade-down)" />
          </mask>
          <clipPath id="board-edge">
            <path d={`M0 0H${WIDTH - 12}a12 12 0 0 1 12 12V${HEIGHT}H0Z`} />
          </clipPath>
        </defs>
        <g mask="url(#mask-down)">
          <g mask="url(#mask-left)">
            <g clip-path="url(#board-edge)">
              {squares.map(({ column, row, dark }) => (
                <rect
                  key={`${column}-${row}`}
                  className={dark ? 'square-dark' : 'square-light'}
                  x={column * SQUARE}
                  y={row * SQUARE}
                  width={SQUARE}
                  height={SQUARE}
                />
              ))}
            </g>
          </g>
        </g>
        <rect className="missing-square" x="535" y="7" width="74" height="74" rx="10" />
        <text x="572" y="45">
          404
        </text>
        <path className="arrow-line" d="M430 132H572V103" />
        <path className="arrow-head" d="M557 106L572 86L587 106Z" />
        <image href="/logo-128.webp" x="363" y="99" width="66" height="66" />
      </svg>
    </div>
  )
}
