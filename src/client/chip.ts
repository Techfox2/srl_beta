/**
 * Which graphics chip the browser draws with. Many laptops have two, and the browser takes the small one without a word: then a game that the machine could show with ease stutters. No setting of ours helps there, but one of
 * the computer's does, so the picture settings name the chip and say where that is.
 */
export type Chip = "none" | "small" | "fine";
/** The name without what the driver wraps around it. */
export function plain(raw: string): string { const m = /^ANGLE \([^,]*, (.*)$/.exec(raw), s = m ? m[1]! : raw; return s.replace(/ANGLE Metal Renderer: /, "").replace(/\((R|TM)\)/gi, "").replace(/\s*\(0x.*$/i, "").replace(/\s*(Direct3D|OpenGL|Vulkan|D3D|\/PCIe|, Unspecified).*$/i, "").replace(/\s+/g, " ").replace(/[,)\s]+$/, "").trim().slice(0, 60); }
/** none: the processor paints every dot. small: the chip that is part of the processor. */
export function judge(raw: string): Chip {
  if (/swiftshader|llvmpipe|softpipe|software|basic render/i.test(raw)) return "none"; const s = plain(raw);
  if (/intel/i.test(s) && !/\barc\b/i.test(s)) return "small"; return /radeon( rx)?( vega( \d+)?)?( \d{3}m)?( graphics)?$/i.test(s) && !/\b(rx|pro) \d/i.test(s) ? "small" : "fine";
}
/** The name as the browser gives it, or nothing if it keeps it to itself. */
export function drawnBy(gl: WebGL2RenderingContext | WebGLRenderingContext): string { try { const x = gl.getExtension("WEBGL_debug_renderer_info"); return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? ""); } catch { return ""; } }
/** What somebody can do about it, or nothing. */
export const advice = (c: Chip): string => (c === "none" ? "Your browser draws without the graphics chip. Switch on hardware acceleration in the browser's settings and start it again." : c === "small" ? "That is the small chip inside the processor. If this computer has a stronger one as well, give it to the browser: in Windows under Settings, System, Display, Graphics, choose your browser and then High performance. Start the browser again afterwards." : "");
