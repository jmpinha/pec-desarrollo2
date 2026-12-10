/**
 * svg.js
 * Ilustraciones vectoriales SVG limpias e integradas para la condición
 * Facilitadora (medios de transporte y edad del conductor) e iconos auxiliares.
 * Utilizan variables CSS (--svg-*) para adaptarse automáticamente a Modo Claro y Modo Oscuro.
 */
(function (global) {
  "use strict";

  const WasonApp = (global.WasonApp = global.WasonApp || {});

  const ICONS = {
    truck: `
      <svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="8" y="28" width="50" height="34" rx="5" fill="var(--svg-fill-primary)" stroke="var(--svg-stroke)" stroke-width="3.2"/>
        <path d="M58 38H74L85 50V62H58V38Z" fill="var(--svg-fill-secondary)" stroke="var(--svg-stroke)" stroke-width="3.2" stroke-linejoin="round"/>
        <path d="M64 43H72L79 50H64V43Z" fill="var(--svg-fill-window)"/>
        <circle cx="26" cy="66" r="8" fill="var(--svg-fill-surface)" stroke="var(--svg-stroke)" stroke-width="3.2"/>
        <circle cx="26" cy="66" r="3" fill="var(--svg-stroke)"/>
        <circle cx="72" cy="66" r="8" fill="var(--svg-fill-surface)" stroke="var(--svg-stroke)" stroke-width="3.2"/>
        <circle cx="72" cy="66" r="3" fill="var(--svg-stroke)"/>
        <line x1="16" y1="39" x2="48" y2="39" stroke="var(--svg-accent)" stroke-width="2.8" stroke-linecap="round"/>
        <line x1="16" y1="47" x2="38" y2="47" stroke="var(--svg-fill-window)" stroke-width="2.6" stroke-linecap="round"/>
      </svg>
    `,
    car: `
      <svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path d="M21 48L29 31C30.4 28 33.4 26 36.8 26H59.2C62.6 26 65.6 28 67 31L75 48H21Z" fill="var(--svg-fill-primary)" stroke="var(--svg-stroke)" stroke-width="3.2" stroke-linejoin="round"/>
        <rect x="12" y="46" width="72" height="20" rx="7" fill="var(--svg-fill-secondary)" stroke="var(--svg-stroke)" stroke-width="3.2"/>
        <path d="M32 33H46V43H27L32 33Z" fill="var(--svg-fill-window)"/>
        <path d="M50 33H64L69 43H50V33Z" fill="var(--svg-fill-window)"/>
        <circle cx="27" cy="67" r="8.5" fill="var(--svg-fill-surface)" stroke="var(--svg-stroke)" stroke-width="3.2"/>
        <circle cx="27" cy="67" r="3.2" fill="var(--svg-stroke)"/>
        <circle cx="69" cy="67" r="8.5" fill="var(--svg-fill-surface)" stroke="var(--svg-stroke)" stroke-width="3.2"/>
        <circle cx="69" cy="67" r="3.2" fill="var(--svg-stroke)"/>
        <rect x="75" y="52" width="6" height="4" rx="2" fill="var(--svg-accent)"/>
        <rect x="15" y="52" width="6" height="4" rx="2" fill="#F59E0B"/>
      </svg>
    `,
    bicycle: `
      <svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <circle cx="24" cy="62" r="14" fill="var(--svg-fill-secondary)" stroke="var(--svg-stroke)" stroke-width="3.2"/>
        <circle cx="72" cy="62" r="14" fill="var(--svg-fill-secondary)" stroke="var(--svg-stroke)" stroke-width="3.2"/>
        <circle cx="24" cy="62" r="3" fill="var(--svg-stroke)"/>
        <circle cx="72" cy="62" r="3" fill="var(--svg-stroke)"/>
        <path d="M24 62L42 40H60L72 62" stroke="var(--svg-accent)" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M42 40L48 62H24" stroke="var(--svg-stroke)" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
        <path d="M48 62L60 40" stroke="var(--svg-stroke)" stroke-width="3.2" stroke-linecap="round"/>
        <path d="M35 35H47" stroke="var(--svg-stroke)" stroke-width="3.5" stroke-linecap="round"/>
        <path d="M58 32H68C70.5 32 72 34 72 36" stroke="var(--svg-stroke)" stroke-width="3.2" stroke-linecap="round"/>
      </svg>
    `,
    age: `
      <svg viewBox="0 0 96 96" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <rect x="14" y="20" width="68" height="56" rx="10" fill="var(--svg-fill-secondary)" stroke="var(--svg-stroke)" stroke-width="3.2"/>
        <circle cx="35" cy="44" r="9" fill="var(--svg-fill-primary)" stroke="var(--svg-stroke)" stroke-width="2.8"/>
        <path d="M22 65C23.5 57.5 28.5 54 35 54C41.5 54 46.5 57.5 48 65" stroke="var(--svg-stroke)" stroke-width="2.8" stroke-linecap="round"/>
        <line x1="54" y1="38" x2="72" y2="38" stroke="var(--svg-accent)" stroke-width="3.2" stroke-linecap="round"/>
        <line x1="54" y1="48" x2="70" y2="48" stroke="var(--svg-muted)" stroke-width="2.8" stroke-linecap="round"/>
        <line x1="54" y1="58" x2="66" y2="58" stroke="var(--svg-fill-window)" stroke-width="2.8" stroke-linecap="round"/>
      </svg>
    `,
    flipCue: `
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
        <path d="M3 12a9 9 0 1 0 3-6.7L3 8"/>
        <path d="M3 3v5h5"/>
      </svg>
    `
  };

  /**
   * Devuelve el marcado SVG para una clave de icono conocida.
   * @param {string} name
   * @returns {string}
   */
  WasonApp.getSvg = function (name) {
    return ICONS[name] || "";
  };
})(window);
