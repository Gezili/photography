// Shared motion settings for the client scripts; CSS mirrors these as --ease-out / --ease-soft.
export const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
/** A duration in ms, collapsed to 0 when the visitor prefers reduced motion. */
export const ms = (duration: number) => (reducedMotion.matches ? 0 : duration);
export const EASE_OUT = "cubic-bezier(.22,.61,.36,1)";
