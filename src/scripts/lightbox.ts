// Full-screen photo viewer. Motion is deliberately quiet: the viewer fades in, photos fade
// in once decoded, navigating slides the photo a short way while cross-fading (dragging with
// mouse or finger does the same, following the pointer), and the viewer fades out on close.
// Only transform/opacity are animated, so it stays on the GPU. Durations mirror the CSS.
import { EASE_OUT as EASE, ms } from "./motion";

const tiles = [...document.querySelectorAll<HTMLElement>("art-tile")];
const dialog = document.querySelector<HTMLDialogElement>(".lightbox");
const image = dialog?.querySelector<HTMLImageElement>("img");
const details = dialog?.querySelector<HTMLElement>(".lightbox-details");
const titleLabel = details?.querySelector("h2");
const descriptionLabel = details?.querySelector("p");
const closeButton = dialog?.querySelector<HTMLButtonElement>(".lightbox-close");
const prevButton = dialog?.querySelector<HTMLButtonElement>(".lightbox-prev");
const nextButton = dialog?.querySelector<HTMLButtonElement>(".lightbox-next");
if (tiles.length < 2) { prevButton?.setAttribute("hidden", ""); nextButton?.setAttribute("hidden", ""); }

const DIALOG_FADE = 420;
const SLIDE_OUT = 260;
const SLIDE_DISTANCE = 56; // px a photo travels when it leaves or arrives

let activeIndex = -1;
let generation = 0; // Invalidates in-flight loads when the user moves on.
let closing = false;
let suppressClickUntil = 0;

const wait = (duration: number) => new Promise((resolve) => setTimeout(resolve, ms(duration)));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

// Hide the page scrollbar while open, padding by its width so nothing behind reflows.
function lockPageScroll(locked: boolean) {
  const root = document.documentElement;
  const scrollbar = window.innerWidth - root.clientWidth;
  root.style.overflow = locked ? "hidden" : "";
  document.body.style.paddingRight = locked && scrollbar > 0 ? `${scrollbar}px` : "";
}

function setCaption(tile: HTMLElement) {
  if (!details || !titleLabel || !descriptionLabel) return;
  const title = tile.dataset.title?.trim() ?? "";
  const description = tile.dataset.description?.trim() ?? "";
  titleLabel.textContent = title;
  titleLabel.hidden = !title;
  descriptionLabel.textContent = description;
  descriptionLabel.hidden = !description;
  details.hidden = !title && !description;
}

/** Inline styles override the CSS states while a gesture or slide is in progress. */
function styleImage(transform: string, opacity: string, transition: string) {
  if (!image) return;
  image.style.transition = transition;
  image.style.transform = transform;
  image.style.opacity = opacity;
}

/** Swap in a tile's photo; `enterFrom` (+1 right, -1 left, 0 none) offsets its arrival. */
async function loadPhoto(tile: HTMLElement, token: number, enterFrom = 0) {
  if (!dialog || !image) return;
  image.classList.remove("is-loaded");
  styleImage(enterFrom ? `translateX(${enterFrom * SLIDE_DISTANCE}px)` : "", "0", "none");
  dialog.style.setProperty("--bg-lightbox", tile.dataset.bg || "#0A0A0A");
  setCaption(tile);
  delete dialog.dataset.captionVisible;
  dialog.scrollTop = 0;
  image.alt = tile.dataset.alt ?? "";
  image.sizes = "100vw";
  image.srcset = tile.dataset.srcset ?? "";
  image.src = tile.dataset.full ?? "";
  try { await image.decode(); } catch { /* Broken or superseded image: reveal whatever we have. */ }
  if (token !== generation || !dialog.open) return;
  styleImage("", "", ""); // Hand back to the CSS transition from the inline start state.
  image.classList.add("is-loaded");
}

/** Move by `step` photos. `fromX` is where a drag left the photo, so it continues from there. */
async function navigate(step: 1 | -1, fromX = 0) {
  if (!dialog || !image || !tiles.length || closing) return;
  activeIndex = (activeIndex + step + tiles.length) % tiles.length;
  const token = ++generation;
  if (image.classList.contains("is-loaded") || fromX) {
    styleImage(`translateX(${fromX - step * SLIDE_DISTANCE}px)`, "0", `transform ${ms(SLIDE_OUT)}ms ${EASE}, opacity ${ms(SLIDE_OUT)}ms ${EASE}`);
    await wait(SLIDE_OUT);
    if (token !== generation) return;
  }
  await loadPhoto(tiles[activeIndex]!, token, step);
}

async function openLightbox(index: number) {
  if (!dialog || !image || dialog.open) return;
  closing = false;
  activeIndex = index;
  const token = ++generation;
  // Colour is set while the dialog is still hidden, so it doesn't animate from the last photo.
  dialog.style.setProperty("--bg-lightbox", tiles[index]!.dataset.bg || "#0A0A0A");
  lockPageScroll(true);
  dialog.showModal();
  dialog.focus(); // Keep focus off the close button so no focus ring shows on open.
  await nextFrame();
  dialog.classList.add("is-open");
  await loadPhoto(tiles[index]!, token);
}

async function closeLightbox() {
  if (!dialog?.open || closing) return;
  closing = true;
  generation += 1;
  styleImage("", "", "");
  image?.classList.remove("is-loaded");
  dialog.classList.remove("is-open");
  await wait(DIALOG_FADE);
  if (closing) dialog.close();
}

tiles.forEach((tile, index) => {
  tile.addEventListener("click", (event) => {
    event.preventDefault();
    void openLightbox(index);
  });
});

dialog?.addEventListener("cancel", (event) => {
  // Escape: fade out instead of the browser's instant close.
  event.preventDefault();
  void closeLightbox();
});
dialog?.addEventListener("close", () => {
  closing = false;
  lockPageScroll(false);
  dialog.classList.remove("is-open", "is-dragging");
  image?.classList.remove("is-loaded");
});
closeButton?.addEventListener("click", () => { void closeLightbox(); });
prevButton?.addEventListener("click", () => { void navigate(-1); });
nextButton?.addEventListener("click", () => { void navigate(1); });
dialog?.addEventListener("click", (event) => {
  if (performance.now() < suppressClickUntil) return; // The click that ends a drag.
  if (!(event.target as Element).closest("img, .lightbox-details, .lightbox-control")) void closeLightbox();
});
dialog?.addEventListener("scroll", () => {
  if (dialog.scrollTop > 24) dialog.dataset.captionVisible = "true";
  else delete dialog.dataset.captionVisible;
}, { passive: true });
window.addEventListener("keydown", (event) => {
  if (!dialog?.open || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
  event.preventDefault();
  void navigate(event.key === "ArrowRight" ? 1 : -1);
});
image?.addEventListener("dragstart", (event) => event.preventDefault());

// Drag (mouse or touch) to move between photos. Vertical touch movement stays native scrolling.
let drag: { id: number; x: number; y: number; dx: number; active: boolean; lastX: number; lastT: number; velocity: number } | undefined;
dialog?.addEventListener("pointerdown", (event) => {
  if (closing || event.button !== 0 || (event.target as Element).closest(".lightbox-details, .lightbox-control")) return;
  drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, active: false, lastX: event.clientX, lastT: event.timeStamp, velocity: 0 };
});
dialog?.addEventListener("pointermove", (event) => {
  if (!drag || drag.id !== event.pointerId || !image) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (!drag.active) {
    if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = undefined; return; } // Scrolling, not swiping.
    if (Math.abs(dx) < 6) return;
    drag.active = true;
    try { dialog.setPointerCapture(event.pointerId); } catch { /* Pointer already released. */ }
    dialog.classList.add("is-dragging");
  }
  const elapsed = event.timeStamp - drag.lastT;
  if (elapsed > 0) drag.velocity = (event.clientX - drag.lastX) / elapsed;
  drag.lastX = event.clientX;
  drag.lastT = event.timeStamp;
  drag.dx = dx;
  const fade = Math.min(Math.abs(dx) / (window.innerWidth * 0.5), 1);
  styleImage(`translateX(${dx}px)`, String(1 - fade * 0.7), "none");
});
const endDrag = (event: PointerEvent) => {
  if (!drag || drag.id !== event.pointerId) return;
  const { active, dx, velocity } = drag;
  drag = undefined;
  if (!active) return;
  dialog?.classList.remove("is-dragging");
  suppressClickUntil = performance.now() + 350;
  const flick = Math.abs(velocity) > 0.5 && Math.abs(dx) > 30;
  if (event.type === "pointerup" && (Math.abs(dx) > window.innerWidth * 0.12 || flick)) {
    void navigate(dx < 0 ? 1 : -1, dx);
  } else {
    styleImage("", "", `transform ${ms(420)}ms ${EASE}, opacity ${ms(420)}ms ${EASE}`); // Settle back.
  }
};
dialog?.addEventListener("pointerup", endDrag);
dialog?.addEventListener("pointercancel", endDrag);
