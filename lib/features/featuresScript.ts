/**
 * Runs before first paint (app/layout.tsx): hides Finances when the last known switches
 * (useFeatures keeps them in talos.features) have Plaid off. The tab bar is server-rendered
 * without knowing the user, so otherwise it shows Finances until the app starts.
 */
export const featuresScript = `try{var f=JSON.parse(localStorage.getItem("talos.features"));if(Array.isArray(f)&&f.indexOf("plaid")<0)document.documentElement.classList.add("no-plaid")}catch(e){}`;
