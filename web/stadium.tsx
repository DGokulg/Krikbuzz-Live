export function Stadium() {
  return (
    <svg
      className="stadium"
      viewBox="0 0 660 260"
      preserveAspectRatio="xMaxYMax slice"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="light">
          <stop stopColor="#eaffbd" stopOpacity=".65" />
          <stop offset="1" stopColor="#a8f1ba" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="grass" x2="0" y2="1">
          <stop stopColor="#638e49" />
          <stop offset="1" stopColor="#184f39" />
        </linearGradient>
        <pattern id="fans" width="21" height="9" patternUnits="userSpaceOnUse">
          <path
            fill="#acf386"
            opacity=".48"
            d="M0 2h2v2H0zM8 4h2v2H8zM16 0h3v2h-3zM4 6h2v2H4z"
          />
          <path fill="#fafec0" d="M12 4h1v1h-1zM19 7h2v1h-2z" />
        </pattern>
        <pattern id="bulbs" width="8" height="8" patternUnits="userSpaceOnUse">
          <circle cx="4" cy="4" r="3" fill="#f5ffda" />
        </pattern>
      </defs>
      {Array.from({ length: 50 }, (_, i) => (
        <rect
          key={i}
          x={i * 14}
          y={174 - ((i * 179) % 37)}
          width="13"
          height="55"
          fill="#123f35"
        />
      ))}
      {[
        [280, 112, 0.5],
        [435, 87, 0.75],
        [590, 45, 1.15],
      ].map(([x, y, k]) => (
        <g
          key={x}
          transform={
            "translate(" + x + " " + y + ") scale(" + k + ") rotate(10)"
          }
        >
          <path
            d="M-5 12L-10 160H10L5 12ZM-6 30L6 50L-7 70L7 90L-8 110L8 130"
            stroke="#81ae8a"
            strokeWidth="2"
            fill="none"
          />
          <circle r="94" fill="url(#light)" />
          <rect x="-32" y="-16" width="64" height="32" fill="url(#bulbs)" />
        </g>
      ))}
      <path d="M0 138Q385 245 680 110V260H0" fill="#092e27" />
      <path d="M0 146Q385 253 680 118V207Q335 274 0 201Z" fill="url(#fans)" />
      {[0, 6, 33, 38].map((i) => (
        <path
          key={i}
          transform={"translate(0 " + i + ")"}
          d="M0 138Q385 245 680 110"
          fill="none"
          stroke={i % 2 ? "#608474" : "#93c68e"}
          strokeWidth={i === 33 ? 6 : 2}
        />
      ))}
      <ellipse
        cx="433"
        cy="297"
        rx="410"
        ry="78"
        fill="url(#grass)"
        stroke="#bcdb83"
        strokeWidth="3"
      />
      <ellipse
        cx="433"
        cy="297"
        rx="370"
        ry="68"
        fill="none"
        stroke="#bdd694"
      />
      <path d="M365 260L408 244H451L487 260" fill="#b4b973" opacity=".7" />
    </svg>
  );
}
