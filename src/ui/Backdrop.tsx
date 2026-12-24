import type { ReactNode } from 'react';
import type { ThemeId } from '../game/theme';

/** Original artwork for each level. The middle stays simple, because the play field covers it. */
const SCENES: Record<ThemeId, ReactNode> = {
  lagoon: <>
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
  </>,
  dunes: <>
    <circle cx="900" cy="330" r="120" fill="#ffd75a" />
    <circle cx="900" cy="330" r="165" fill="#ffd75a" opacity="0.18" />
    <g fill="#ffb98a" opacity="0.4">
      <rect x="70" y="170" width="230" height="30" rx="15" /><rect x="150" y="215" width="150" height="24" rx="12" />
      <rect x="880" y="130" width="250" height="28" rx="14" />
    </g>
    <path fill="#a83a63" d="M0 600c140-110 260-90 400 0s260 60 400-30 280-70 400 30v200H0z" />
    <path fill="#7d2a5c" d="M0 690c170-90 330-70 520 0s420 40 680-60v170H0z" />
    <g className="backdrop-coral" stroke="#4d1c4a" strokeWidth="34">
      <path d="M170 800V520M170 660h-66v-70M170 620h64v-80" /><path d="M1050 800V560M1050 690h62v-76M1050 650h-56v-60" />
    </g>
    <path fill="#4d1c4a" d="M0 760c200-50 420-50 620-10s400 20 580-20v70H0z" />
  </>,
  meadow: <>
    <g fill="#f2fff0" opacity="0.5">
      <path d="M90 210a36 36 0 0 1 66-24 46 46 0 0 1 86 14 30 30 0 0 1 4 60H112a28 28 0 0 1-22-50z" />
      <path d="M930 150a32 32 0 0 1 60-20 42 42 0 0 1 78 12 28 28 0 0 1 4 54H950a26 26 0 0 1-20-46z" />
    </g>
    <path fill="#2f9a5c" d="M0 560c150-130 300-110 450 0s300 40 420-40 230-60 330 20v260H0z" />
    <g fill="#8a5a3a"><rect x="132" y="560" width="30" height="190" rx="12" /><rect x="1030" y="540" width="32" height="210" rx="12" /></g>
    <g fill="#5fcf5a">
      <circle cx="147" cy="500" r="82" /><circle cx="86" cy="550" r="54" /><circle cx="210" cy="550" r="58" />
      <circle cx="1046" cy="480" r="88" /><circle cx="982" cy="536" r="56" /><circle cx="1112" cy="534" r="60" />
    </g>
    <path fill="#1d7a4c" d="M0 720c180-80 360-60 560-10s420 20 640-40v130H0z" />
    <g fill="#ff8fbd"><circle cx="270" cy="722" r="13" /><circle cx="330" cy="742" r="10" /><circle cx="900" cy="735" r="13" /><circle cx="960" cy="752" r="10" /></g>
    <g fill="#ffe36b"><circle cx="300" cy="765" r="11" /><circle cx="70" cy="752" r="12" /><circle cx="930" cy="776" r="10" /><circle cx="1130" cy="738" r="13" /></g>
  </>,
  frost: <>
    <path d="M-20 230c200-120 330 70 560-20s380-110 680 20" fill="none" stroke="#7dffe0" strokeWidth="46" opacity="0.16" strokeLinecap="round" />
    <path fill="#5f8fd8" d="M0 640 170 330l130 190 90-110 180 240 210-220 100 110 160-250 160 330v180H0z" />
    <path fill="#dff3ff" d="m170 330 62 91-34 22-28-20-30 26-28-26zM1040 290l52 107-30 14-22-22-32 26-30-30z" />
    <g fill="#235a8c"><path d="M90 540l55 83h-23l41 74h-28l37 74h-166l37-74h-28l41-74h-23z" /><path d="M240 610l41 61h-17l31 54h-20l27 54h-122l27-54h-20l31-54h-17z" /><path d="M970 600l43 65h-18l32 58h-22l29 58h-130l29-58h-22l32-58h-18z" /><path d="M1110 530l58 86h-24l43 77h-29l38 77h-173l38-77h-29l43-77h-24z" /></g>
    <path fill="#cfeaff" d="M0 740c170-50 340-40 540-10s430 10 660-20v90H0z" />
    <path className="backdrop-flakes" d="M90 150L130 150M100 133L120 167M120 133L100 167M276 260L304 260M283 248L297 272M297 248L283 272M48 360L72 360M54 350L66 370M66 350L54 370M884 130L916 130M892 116L908 144M908 116L892 144M1098 190L1142 190M1109 171L1131 209M1131 171L1109 209M978 330L1002 330M984 320L996 340M996 320L984 340" />
  </>,
  cosmos: <>
    <g fill="#fff3c4"><circle cx="70" cy="90" r="4" /><circle cx="180" cy="210" r="2.5" /><circle cx="290" cy="70" r="3" /><circle cx="340" cy="330" r="4" /><circle cx="120" cy="420" r="2.5" /><circle cx="60" cy="300" r="3" /><circle cx="860" cy="60" r="4" /><circle cx="930" cy="240" r="2.5" /><circle cx="1040" cy="90" r="3" /><circle cx="1140" cy="200" r="4" /><circle cx="1090" cy="380" r="2.5" /><circle cx="1160" cy="520" r="3" /><circle cx="230" cy="500" r="4" /><circle cx="420" cy="160" r="2.5" /><circle cx="780" cy="170" r="3" /></g>
    <circle cx="170" cy="250" r="86" fill="#ff7d6b" /><path d="M96 208a86 86 0 0 0 128 109A100 100 0 0 1 96 208z" fill="#c9437a" />
    <ellipse cx="170" cy="256" rx="142" ry="26" fill="none" stroke="#ffd02e" strokeWidth="13" transform="rotate(-16 170 256)" />
    <circle cx="1050" cy="190" r="54" fill="#47f0c0" /><circle cx="1032" cy="176" r="12" fill="#1fae92" /><circle cx="1070" cy="208" r="9" fill="#1fae92" />
    <g fill="#4a2a92">
      <path d="M40 800V560h44v36h36v-36h44v36h36v-36h44v240z" /><path d="M96 560V450l46-60 46 60v110z" />
      <path d="M950 800V540h44v36h36v-36h44v36h36v-36h44v260z" /><path d="M1010 540V430l44-60 44 60v110z" />
    </g>
    <g fill="#ffd02e"><rect x="128" y="470" width="28" height="44" rx="14" /><rect x="1040" y="450" width="28" height="44" rx="14" /><rect x="70" y="650" width="26" height="42" rx="13" /><rect x="190" y="650" width="26" height="42" rx="13" /><rect x="980" y="640" width="26" height="42" rx="13" /><rect x="1100" y="640" width="26" height="42" rx="13" /></g>
    <path fill="#2b1662" d="M0 760c200-50 400-50 600-20s400 20 600-20v80H0z" />
  </>,
};

/** The menu shows the lagoon in brighter colours. */
export function Backdrop({ scene }: { scene: 'menu' | ThemeId }) {
  return (
    <div className={`backdrop backdrop-${scene}`} key={scene} aria-hidden="true">
      <div className="backdrop-rays" />
      <svg viewBox="0 0 1200 800" preserveAspectRatio="xMidYMax slice">{SCENES[scene === 'menu' ? 'lagoon' : scene]}</svg>
    </div>
  );
}
