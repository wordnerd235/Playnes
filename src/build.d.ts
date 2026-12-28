/** Build id (git commit + time), injected by vite.config.ts. */
declare const __BUILD__: string;
/** Content fingerprints of the model files ("models/ch47.glb" -> "1a2b3c4d"), from vite.config.ts. */
declare const __ASSET_V__: Record<string, string>;
/** True in the test copy (published at .../Playnes/test/), from vite.config.ts. */
declare const __TEST__: boolean;
/** Where a test copy keeps what is saved for offline play ("": the main game, whose service worker keeps everything itself). */
declare const __SAVED__: string;
/** True in Test2 (published at .../Playnes/test2/, the three.js engine). */
declare const __TEST2__: boolean;
/** True in Test3 (published at .../Playnes/test3/: Test2 plus the new playne models and pilot). */
declare const __TEST3__: boolean;
/** Which 3D engine this build draws with: "cesium" (the game, the test copy) or "three" (Test2). */
declare const __ENGINE__: "cesium" | "three";
