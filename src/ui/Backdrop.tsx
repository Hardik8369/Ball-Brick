/** Original artwork behind the menu and the first level: a sunlit lagoon with rounded coral. */
export function Backdrop({ scene }: { scene: 'menu' | 'lagoon' }) {
  return (
    <div className={`backdrop backdrop-${scene}`} aria-hidden="true">
      <div className="backdrop-rays" />
      <svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMax slice">
        <g className="backdrop-bubbles">
          <circle cx="120" cy="190" r="26" /><circle cx="172" cy="120" r="12" /><circle cx="90" cy="420" r="15" />
          <circle cx="1060" cy="150" r="20" /><circle cx="1110" cy="230" r="34" /><circle cx="1015" cy="330" r="11" />
          <circle cx="300" cy="300" r="10" /><circle cx="900" cy="90" r="13" />
        </g>
        <path fill="#0b5a68" d="M0 610c120-90 230-80 330-20s210 60 320-10 220-80 330-20 150 40 220 0v240H0z" />
        <g className="backdrop-coral" stroke="#13908c" strokeWidth="17">
          <path d="M58 800q26 -30 0 -60q-26 -30 0 -60q26 -30 0 -60q-26 -30 0 -60q26 -30 0 -60M108 800q30 -30 0 -60q-30 -30 0 -60q30 -30 0 -60q-30 -30 0 -60q30 -30 0 -60q-30 -30 0 -60q30 -30 0 -60M156 800q24 -30 0 -60q-24 -30 0 -60q24 -30 0 -60q-24 -30 0 -60q24 -30 0 -60" />
          <path d="M1042 800q24 -30 0 -60q-24 -30 0 -60q24 -30 0 -60q-24 -30 0 -60q24 -30 0 -60M1094 800q30 -30 0 -60q-30 -30 0 -60q30 -30 0 -60q-30 -30 0 -60q30 -30 0 -60q-30 -30 0 -60q30 -30 0 -60M1146 800q26 -30 0 -60q-26 -30 0 -60q26 -30 0 -60q-26 -30 0 -60q26 -30 0 -60q-26 -30 0 -60" />
        </g>
        <g className="backdrop-coral" stroke="#e2566c" strokeWidth="13">
          <path d="M268 770L268 704M268 704L291 664M291 664L318 646M291 664L305 636M291 664L292 631M268 704L265 660M265 660L278 632M265 660L262 631M265 660L249 634M268 704L244 664M244 664L241 632M244 664L226 639M244 664L215 648" />
          <path d="M934 765L934 695M934 695L958 652M958 652L987 633M958 652L973 623M958 652L959 618M934 695L931 649M931 649L944 619M931 649L928 618M931 649L914 621M934 695L908 653M908 653L905 619M908 653L890 626M908 653L878 636" />
        </g>
        <path fill="#083c4b" d="M0 730c150-60 280-40 420-10s260 20 390-10 270-30 390 20v70H0z" />
      </svg>
    </div>
  );
}
