/**
 * Runs before first paint (app/layout.tsx): defaults to dark when no choice is saved,
 * applies explicit "dark" or "light", and removes data-theme for "system" so CSS follows
 * prefers-color-scheme. Also keeps meta[name="theme-color"] in sync.
 */
export const themeScript = `try{var t=localStorage.getItem("talos.theme");var r=document.documentElement;if(t==="system")delete r.dataset.theme;else if(t==="light"||t==="dark")r.dataset.theme=t;else r.dataset.theme="dark";var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute("content",t==="light"||(t==="system"&&matchMedia("(prefers-color-scheme:light)").matches)?"#f5f6f8":"#3d1a78")}catch(e){}`;
