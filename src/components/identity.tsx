/**
 * Nyxcalidraw identity assets: the three-stroke spark mark and the full
 * wordmark lockup. Both render via currentColor so callers pick the color
 * (in-app always the iris token — never a hardcoded hex).
 */

export function Mark({
  className,
  style,
}: {
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <svg
      viewBox="0 0 22 25"
      fill="none"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <path
        d="M1.10614 16.3305C0.382001 16.5374 -0.342137 16.0202 0.175104 14.7788L1.83028 7.33052C2.45097 5.67535 4.62338 6.19259 4.20959 7.84776L2.03717 15.5029C1.93373 16.0202 1.51993 16.3305 1.10614 16.3305Z"
        fill="currentColor"
      />
      <path
        d="M6.79573 19.3305C5.76125 20.1581 4.31297 19.0202 5.14056 17.7788L17.1406 0.813272C18.5888 -1.0488 21.0716 0.606376 19.9337 2.57189L6.79573 19.3305Z"
        fill="currentColor"
      />
      <path
        d="M10.4165 24.0891C9.27854 23.9857 8.7613 22.5374 10.0027 22.0202L19.1061 17.6753C21.0716 16.8478 22.2096 19.3305 20.3475 20.0547L10.4165 24.0891Z"
        fill="currentColor"
      />
    </svg>
  )
}

export function Lockup({
  className,
  style,
}: {
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <svg
      viewBox="0 0 165 24"
      fill="none"
      className={className}
      style={style}
      aria-hidden="true"
    >
      <path
        d="M2.70001 15.9C2.00001 16.1 1.3 15.6 1.8 14.4L3.40001 7.2C4.00001 5.6 6.1 6.1 5.7 7.7L3.6 15.1C3.5 15.6 3.10001 15.9 2.70001 15.9Z"
        fill="currentColor"
      />
      <path
        d="M8.19997 18.8C7.19997 19.6 5.79997 18.5 6.59997 17.3L18.2 0.899994C19.6 -0.900006 22 0.699994 20.9 2.59999L8.19997 18.8Z"
        fill="currentColor"
      />
      <path
        d="M11.7 23.4C10.6 23.3 10.1 21.9 11.3 21.4L20.1 17.2C22 16.4 23.1 18.8 21.3 19.5L11.7 23.4Z"
        fill="currentColor"
      />
      <text
        x="34"
        y="19"
        fill="currentColor"
        fontFamily="Inter, ui-sans-serif, system-ui, sans-serif"
        fontSize="19"
        fontWeight="600"
        letterSpacing="-0.02em"
      >
        Nyxcalidraw
      </text>
    </svg>
  )
}
