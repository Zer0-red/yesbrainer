/* Small DOM helpers shared by the UI modules. */

export const $ = id => document.getElementById(id);

export function setPressed(b, on) { if (b) b.setAttribute("aria-pressed", on ? "true" : "false"); }

export function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]); }
