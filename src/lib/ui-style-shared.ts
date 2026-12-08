/** Shared (server-safe) constants for the interface-style switch. */
export const UI_STYLE_STORAGE_KEY = 'opencalory:ui-style';

/** Inline script for <head>: applies the saved choice before first paint to avoid a flash. */
export const UI_STYLE_BOOT_SCRIPT = `try{var s=localStorage.getItem('${UI_STYLE_STORAGE_KEY}');document.documentElement.dataset.ui=s==='classic'?'classic':'mf';}catch(e){}`;
