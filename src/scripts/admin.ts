import { EASE_OUT } from "./motion";

/** JSON request to an admin endpoint; throws with the server's message on failure. */
async function sendJson(url: string, method: "POST" | "PATCH" | "DELETE", body: unknown) {
  const response = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!response.ok) throw new Error((await response.text()) || `Error ${response.status}`);
  return response;
}
const errorText = (error: unknown, fallback: string) => (error instanceof Error ? error.message : fallback);

/** Run a save behind a button: "Saving…" while busy, then "Saved" or "Retry" (with the error in `status`). */
async function runButton(button: HTMLButtonElement, status: HTMLElement | null | undefined, action: () => Promise<unknown>) {
  button.disabled = true;
  button.textContent = "Saving…";
  if (status) status.textContent = "";
  try {
    await action();
    button.textContent = "Saved";
  } catch (error) {
    button.textContent = "Retry";
    if (status) status.textContent = errorText(error, "Unable to save");
  } finally {
    button.disabled = false;
  }
}
/** Any edit inside `scope` turns its button back into "Save". */
const resetOnInput = (scope: Element | null | undefined, button: HTMLButtonElement) =>
  scope?.addEventListener("input", () => { if (!button.disabled) button.textContent = "Save"; });

// ---- Photo rows.

const list = document.querySelector<HTMLElement>(".photos");
const rows = () => [...document.querySelectorAll<HTMLFieldSetElement>(".photo-row")];
const field = (row: Element, name: string) => row.querySelector<HTMLInputElement>(`[name="${name}"]`)!;

const patchPhoto = (id: string, body: Record<string, unknown>) => sendJson(`/api/admin/photos/${id}`, "PATCH", body);

function setRowState(row: HTMLElement, state: "" | "saving" | "saved" | "error", message = "") {
  const button = row.querySelector<HTMLButtonElement>(".save");
  const status = row.querySelector<HTMLElement>(".status");
  if (button) {
    button.dataset.state = state;
    button.disabled = state === "saving";
    button.textContent = { "": "Save", saving: "Saving…", saved: "Saved", error: "Retry" }[state];
  }
  if (status) {
    status.textContent = message;
    status.classList.toggle("ok", state !== "error");
  }
  if (state === "saved") {
    // Let "Saved" linger briefly, then the button fades away unless the row was edited again.
    setTimeout(() => { if (!row.dataset.dirty && button?.dataset.state === "saved") setRowState(row, ""); }, 1600);
  }
}

async function savePhoto(row: HTMLFieldSetElement) {
  const id = row.dataset.id;
  if (!id || row.querySelector<HTMLButtonElement>(".save")?.disabled) return false;
  const customMeta: Record<string, string | boolean> = {};
  row.querySelectorAll<HTMLInputElement>(".meta").forEach((input) => {
    if (input.dataset.key) customMeta[input.dataset.key] = input.type === "checkbox" ? input.checked : input.value;
  });
  const checkedIds = (selector: string) => [...row.querySelectorAll<HTMLInputElement>(`${selector}:checked`)].map((input) => Number(input.dataset.id));
  const published = field(row, "published").checked;
  setRowState(row, "saving");
  try {
    await patchPhoto(id, {
      orderPriority: Number(field(row, "orderPriority").value),
      bgColor: field(row, "bgColor").value,
      published,
      showOnHome: field(row, "showOnHome").checked,
      customMeta,
      series: checkedIds(".series-assignment"),
    });
    delete row.dataset.dirty;
    const title = typeof customMeta.title === "string" ? customMeta.title.trim() : "";
    if (title) row.querySelector(".photo-name strong")!.textContent = title;
    row.querySelector(".badge")?.toggleAttribute("hidden", published);
    setRowState(row, "saved");
    return true;
  } catch (error) {
    setRowState(row, "error", errorText(error, "Save failed"));
    return false;
  }
}

rows().forEach((row) => {
  const markDirty = (event: Event) => {
    if ((event.target as Element).closest(".handle")) return;
    row.dataset.dirty = "true";
    if (row.querySelector<HTMLButtonElement>(".save")?.dataset.state !== "saving") setRowState(row, "");
  };
  row.addEventListener("input", markDirty);
  row.addEventListener("change", markDirty);
  row.querySelector(".save")?.addEventListener("click", () => { void savePhoto(row); });
  const toggle = row.querySelector<HTMLButtonElement>(".details-toggle");
  const fields = row.querySelector<HTMLElement>(".meta-fields");
  toggle?.addEventListener("click", () => {
    const open = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(open));
    if (fields) fields.hidden = !open;
  });
});

// Save only rows with unsaved edits, four at a time.
const saveAllButton = document.querySelector<HTMLButtonElement>("#save-all");
const saveAllStatus = document.querySelector<HTMLElement>("#save-all-status");
saveAllButton?.addEventListener("click", async () => {
  const dirty = rows().filter((row) => row.dataset.dirty);
  if (saveAllButton.disabled) return;
  if (!dirty.length) {
    if (saveAllStatus) saveAllStatus.textContent = "Nothing to save.";
    return;
  }
  saveAllButton.disabled = true;
  let next = 0;
  let failed = 0;
  const worker = async () => {
    while (next < dirty.length) if (!await savePhoto(dirty[next++]!)) failed += 1;
  };
  await Promise.all(Array.from({ length: Math.min(4, dirty.length) }, worker));
  saveAllButton.disabled = false;
  if (saveAllStatus) saveAllStatus.textContent = failed ? `${failed} failed; see the rows marked Retry.` : `Saved ${dirty.length}.`;
});

// ---- Reordering: drag the ⋮⋮ handle (or focus it and use ↑/↓). The new position is saved at once
// as a fractional priority between its neighbours, so only the moved photo is written.

/** Move a row in the DOM, gliding the displaced rows into place (FLIP). */
function moveRow(row: HTMLElement, before: Element | null) {
  if (!list) return;
  const others = rows().filter((item) => item !== row);
  const firstTop = new Map(others.map((item) => [item, item.offsetTop]));
  list.insertBefore(row, before);
  for (const item of others) {
    const delta = firstTop.get(item)! - item.offsetTop;
    if (delta) item.animate([{ transform: `translateY(${delta}px)` }, { transform: "none" }], { duration: 220, easing: EASE_OUT });
  }
}

async function persistOrder(row: HTMLFieldSetElement) {
  const priority = (item: Element | null) => (item ? Number(field(item, "orderPriority").value) : undefined);
  const prev = priority(row.previousElementSibling);
  const next = priority(row.nextElementSibling);
  let value = prev === undefined ? (next ?? 0) - 1 : next === undefined ? prev + 1 : (prev + next) / 2;
  const changed: [HTMLFieldSetElement, number][] = [];
  if (prev !== undefined && next !== undefined && !(prev < value && value < next)) {
    // Neighbours share a priority (or the gap is exhausted): renumber the whole list once.
    rows().forEach((item, index) => { if (priority(item) !== index) changed.push([item, index]); });
  } else {
    changed.push([row, value]);
  }
  const status = row.querySelector<HTMLElement>(".status");
  if (status) { status.classList.add("ok"); status.textContent = "Saving order…"; }
  try {
    for (const [item, newValue] of changed) {
      await patchPhoto(item.dataset.id!, { orderPriority: newValue });
      field(item, "orderPriority").value = String(newValue);
    }
    if (status) status.textContent = "Order saved";
    setTimeout(() => { if (status?.textContent === "Order saved") status.textContent = ""; }, 1600);
  } catch (error) {
    if (status) { status.classList.remove("ok"); status.textContent = errorText(error, "Could not save order"); }
  }
}

let dragging: { row: HTMLFieldSetElement; pointerId: number; startY: number; startTop: number; startIndex: number } | undefined;
let autoScroll = 0;
let lastPointerY = 0;

function updateDrag() {
  if (!dragging) return;
  const { row, startY, startTop } = dragging;
  const desiredTop = startTop + (lastPointerY + window.scrollY - startY);
  const center = desiredTop + row.offsetHeight / 2;
  const before = rows().find((item) => item !== row && center < item.offsetTop + item.offsetHeight / 2) ?? null;
  if (before !== row.nextElementSibling && before !== row) moveRow(row, before);
  row.style.transform = `translateY(${desiredTop - row.offsetTop}px)`;
}

function scrollLoop() {
  const edge = 90;
  const speed = lastPointerY < edge ? -(edge - lastPointerY) / 6 : lastPointerY > window.innerHeight - edge ? (lastPointerY - (window.innerHeight - edge)) / 6 : 0;
  if (speed) { window.scrollBy(0, speed); updateDrag(); }
  autoScroll = requestAnimationFrame(scrollLoop);
}

list?.addEventListener("pointerdown", (event) => {
  const handle = (event.target as Element).closest<HTMLElement>(".handle");
  if (!handle || event.button !== 0) return;
  const row = handle.closest<HTMLFieldSetElement>(".photo-row")!;
  event.preventDefault();
  handle.setPointerCapture(event.pointerId);
  lastPointerY = event.clientY;
  dragging = { row, pointerId: event.pointerId, startY: event.clientY + window.scrollY, startTop: row.offsetTop, startIndex: rows().indexOf(row) };
  row.classList.remove("is-dropped");
  row.classList.add("is-dragging");
  autoScroll = requestAnimationFrame(scrollLoop);
});
list?.addEventListener("pointermove", (event) => {
  if (!dragging || event.pointerId !== dragging.pointerId) return;
  lastPointerY = event.clientY;
  updateDrag();
});
const endReorder = (event: PointerEvent) => {
  if (!dragging || event.pointerId !== dragging.pointerId) return;
  const { row, startIndex } = dragging;
  dragging = undefined;
  cancelAnimationFrame(autoScroll);
  row.classList.add("is-dropped");
  row.classList.remove("is-dragging");
  row.style.transform = "";
  row.addEventListener("transitionend", () => row.classList.remove("is-dropped"), { once: true });
  if (rows().indexOf(row) !== startIndex) void persistOrder(row);
};
list?.addEventListener("pointerup", endReorder);
list?.addEventListener("pointercancel", endReorder);
list?.addEventListener("keydown", (event) => {
  const handle = (event.target as Element).closest<HTMLElement>(".handle");
  if (!handle || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
  event.preventDefault();
  const row = handle.closest<HTMLFieldSetElement>(".photo-row")!;
  const target = event.key === "ArrowUp" ? row.previousElementSibling : row.nextElementSibling?.nextElementSibling ?? null;
  if (event.key === "ArrowUp" && !target) return;
  if (event.key === "ArrowDown" && !row.nextElementSibling) return;
  moveRow(row, target);
  handle.focus();
  void persistOrder(row);
});

// ---- Home page heading/description.

const homeSettings = document.querySelector<HTMLElement>("#home-settings");
const homeSave = document.querySelector<HTMLButtonElement>("#home-save");
if (homeSettings && homeSave) {
  const value = (name: string) => homeSettings.querySelector<HTMLInputElement>(`[name="${name}"]`)!.value;
  homeSave.addEventListener("click", () => runButton(homeSave, homeSettings.querySelector<HTMLElement>(".home-status"), async () => {
    await sendJson("/api/admin/settings", "PATCH", { home_heading: value("home_heading"), home_description: value("home_description") });
    homeSettings.querySelector(".home-preview")!.textContent = value("home_heading").trim() || "No heading";
  }));
  resetOnInput(homeSettings, homeSave);
}

// ---- Series.

const seriesStatus = document.querySelector<HTMLElement>(".series-status");

document.querySelector<HTMLFormElement>("#series-create")?.addEventListener("submit", async (event) => {
  event.preventDefault();
  const form = event.currentTarget as HTMLFormElement;
  const status = form.querySelector<HTMLElement>(".series-create-status");
  if (status) status.textContent = "Adding…";
  try {
    await sendJson("/api/admin/series", "POST", { title: new FormData(form).get("title") });
    window.location.reload();
  } catch (error) {
    if (status) status.textContent = errorText(error, "Unable to add series");
  }
});

document.querySelectorAll<HTMLElement>(".series-item").forEach((item) => {
  const id = Number(item.dataset.id);
  const name = item.querySelector(".series-name")?.textContent?.trim() ?? "this series";
  const textarea = item.querySelector<HTMLTextAreaElement>(".series-description")!;
  const save = item.querySelector<HTMLButtonElement>(".series-save")!;
  const remove = item.querySelector<HTMLButtonElement>(".series-delete")!;
  save.addEventListener("click", () => runButton(save, seriesStatus, () => sendJson("/api/admin/series", "PATCH", { id, description: textarea.value })));
  resetOnInput(textarea, save);
  remove.addEventListener("click", async () => {
    if (!window.confirm(`Remove the series “${name}”? Its photos stay; they are just no longer in this series.`)) return;
    remove.disabled = true;
    if (seriesStatus) seriesStatus.textContent = "Removing series…";
    try {
      await sendJson("/api/admin/series", "DELETE", { id });
      window.location.reload();
    } catch (error) {
      remove.disabled = false;
      if (seriesStatus) seriesStatus.textContent = errorText(error, "Unable to remove series");
    }
  });
});