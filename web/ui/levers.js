// What the lever of page 01 looks like, see choices.js. All of them have the same parts: a body, a lamp for the code that was
// approved and one for another code, and the stick, which styles/lever.css moves. The arrows show where to pull it.
export const LEVERS = {
  // On the floor, as in a signal box: a long arm with a ball falls over to the other side.
  arm: `
    <path class="lever-hint" d="M16 4h1v1h1v1h1v1h-1v1h-1v1h-1V8h1V7h1V6h-1V5h-1zM20 4h1v1h1v1h1v1h-1v1h-1v1h-1V8h1V7h1V6h-1V5h-1z" />
    <g class="lever-stick">
      <path class="lever-rod" d="M11 7h2v11h-2z" />
      <path class="lever-knob" d="M10 0h4v1h1v1h1v4h-1v1h-1v1h-4V7H9V6H8V2h1V1h1z" />
      <path class="lever-light" d="M10 2h1V1h2v1h-2v2h-1z" />
    </g>
    <path class="lever-rim" d="M8 14h8v1h1v1h1v2h4v1h1v4h-1v1H2v-1H1v-4h1v-1h4v-2h1v-1h1z" />
    <path class="lever-face" d="M8 15h8v1h1v3h5v4H2v-4h5v-3h1z" />
    <path class="lever-slot" d="M9 16h6v2H9zM3 20h5v2H3zM16 20h5v2h-5z" />
    <path class="lever-blue" d="M4 20h3v2H4z" />
    <path class="lever-red" d="M17 20h3v2h-3z" />`,
  // On the side of a machine: pulled down from above.
  slot: `
    <path class="lever-hint" d="M20 9h1v1h1v1h1v-1h1V9h1v2h-1v1h-1v1h-1v-1h-1v-1h-1zM20 13h1v1h1v1h1v-1h1v-1h1v2h-1v1h-1v1h-1v-1h-1v-1h-1z" />
    <path class="lever-rim" d="M1 2h11v1h1v18h-1v1H1v-1H0V3h1zM13 9h4v6h-4z" />
    <path class="lever-face" d="M1 3h11v18H1zM13 10h3v4h-3z" />
    <path class="lever-slot" d="M2 6h9v9H2zM3 17h7v2H3z" />
    <path class="lever-blue" d="M4 8h5v5H4z" />
    <path class="lever-red" d="M4 8h2v1h1V8h2v2H8v1h1v2H7v-1H6v1H4v-2h1v-1H4z" />
    <g class="lever-stick">
      <path class="lever-rod" d="M15 5h2v8h-2z" />
      <path class="lever-knob" d="M14 -1h4v1h1v1h1v4h-1v1h-1v1h-4V6h-1V5h-1V1h1V0h1z" />
      <path class="lever-light" d="M14 1h1V0h2v1h-2v2h-1z" />
    </g>`,
  // A knife switch: the fork falls from the upper contacts into the lower ones.
  knife: `
    <path class="lever-hint" d="M20 9h1v1h1v1h1v-1h1V9h1v2h-1v1h-1v1h-1v-1h-1v-1h-1zM20 13h1v1h1v1h1v-1h1v-1h1v2h-1v1h-1v1h-1v-1h-1v-1h-1z" />
    <path class="lever-rim" d="M4 1h14v1h1v20h-1v1H4v-1H3V2h1z" />
    <path class="lever-face" d="M4 2h14v20H4z" />
    <path class="lever-slot" d="M6 4h3v5H6zM13 4h3v5h-3zM6 15h3v5H6zM13 15h3v5h-3z" />
    <path class="lever-blue" d="M6 4h1v4H6zM8 4h1v4H8zM13 4h1v4h-1zM15 4h1v4h-1z" />
    <path class="lever-red" d="M6 16h1v4H6zM8 16h1v4H8zM13 16h1v4h-1zM15 16h1v4h-1z" />
    <g class="lever-stick">
      <path class="lever-rod" d="M7 3h1v10H7zM14 3h1v10h-1z" />
      <path class="lever-knob" d="M5 1h12v3H5zM9 -3h4v4H9z" />
      <path class="lever-light" d="M5 1h12v1H5zM9 -3h4v1H9z" />
    </g>
    <path class="lever-rim" d="M6 11h3v2H6zM13 11h3v2h-3z" />`,
  // A switch on a wall. The handle covers one of two lamps.
  wall: `
    <path class="lever-rim" d="M6 0h12v1h1v1h1v20h-1v1h-1v1H6v-1H5v-1H4V2h1V1h1z" />
    <path class="lever-face" d="M7 1h10v1h1v1h1v18h-1v1h-1v1H7v-1H6v-1H5V3h1V2h1z" />
    <path class="lever-slot" d="M10 4h4v16h-4z" />
    <path class="lever-red" d="M11 6h2v3h-2z" />
    <path class="lever-blue" d="M11 15h2v3h-2z" />
    <g class="lever-stick">
      <path class="lever-knob" d="M3 5h18v1h1v4h-1v1H3v-1H2V6h1z" />
      <path class="lever-light" d="M3 5h18v1H3z" />
      <path class="lever-grip" d="M7 7h10v1H7zM7 9h10v1H7z" />
    </g>`,
};
