/**
 * The grown-up "Clouds" setting, shared by the puffy clouds and the cruise cloud layer, and
 * (Test2) the "Cloud look": real 3D clouds, lighter ("light", the default) or at full detail
 * ("full", as before 22 Dec), or the painted ones ("painted", the fastest).
 */
export type CloudStyle = "light" | "full" | "painted";
export const cloudPrefs: { on: boolean; style: CloudStyle } = { on: true, style: "light" };
